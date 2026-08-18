import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { MealLog, MealLogSource, MealWeekPlan, Prisma } from '@prisma/client';
import {
  addDaysIso,
  calendarDateInTimeZone,
  isoDateToUtcDate,
  mondayOfWeek,
  utcDateToIsoDate,
} from '../common/calendar-date';
import { EnergyTargetService } from '../users/energy-target.service';
import { UsersRepository } from '../users/users.repository';
import { parseIsoDateOnly } from '../users/profile.utils';
import { CreateMealLogDto } from './dto/create-meal-log.dto';
import type {
  BarcodeProductDto,
  MealLogDto,
  MealTemplateDto,
  MealWeekPlanDto,
  NutritionDayResponseDto,
  NutritionTodayDto,
  NutritionWeekDayDto,
  NutritionWeekResponseDto,
  PlannedSlotDto,
} from './dto/nutrition.dto';
import {
  MEAL_TEMPLATES,
  getTemplateById,
  type MealSlotId,
} from './meal-catalog';
import {
  WEEKDAY_IDS,
  WEEKDAY_LABELS,
  WEIGHT_WINDOW_DAYS,
  averageWeightKg,
  buildWeekPlanDays,
  parsePlannedDays,
  resolveTemplateNutrition,
} from './meal-plan.util';
import { NutritionRepository } from './nutrition.repository';
import { OpenFoodFactsClient } from './open-food-facts.client';

const DEFAULT_TIMEZONE = 'America/Santiago';

@Injectable()
export class NutritionService {
  constructor(
    private readonly nutrition: NutritionRepository,
    private readonly energyTargets: EnergyTargetService,
    private readonly users: UsersRepository,
    private readonly openFoodFacts: OpenFoodFactsClient,
  ) {}

  listTemplates(): MealTemplateDto[] {
    return MEAL_TEMPLATES.map((item) => ({
      id: item.id,
      name: item.name,
      slots: [...item.slots],
      kcal: item.kcal,
      proteinG: item.proteinG,
      portionLabel: item.portionLabel,
    }));
  }

  async lookupBarcode(
    userId: string,
    code: string,
  ): Promise<BarcodeProductDto> {
    await this.requireActiveUser(userId);
    const barcode = code.trim();
    if (!/^\d{8,14}$/.test(barcode)) {
      throw new BadRequestException({
        code: 'BARCODE_INVALID',
        message: 'El código de barras no es válido',
      });
    }
    const product = await this.openFoodFacts.lookupBarcode(barcode);
    if (product === null) {
      throw new NotFoundException({
        code: 'BARCODE_NOT_FOUND',
        message: 'No encontramos ese producto',
      });
    }
    return product;
  }

  async getWeek(
    userId: string,
    now = new Date(),
  ): Promise<NutritionWeekResponseDto> {
    return this.resolveWeek(userId, { force: false, now });
  }

  async regenerateWeek(
    userId: string,
    now = new Date(),
  ): Promise<NutritionWeekResponseDto> {
    return this.resolveWeek(userId, { force: true, now });
  }

  async getDay(
    userId: string,
    dateQuery: string | undefined,
    now = new Date(),
  ): Promise<NutritionDayResponseDto> {
    const user = await this.requireActiveUser(userId);
    const timeZone = user.timezone || DEFAULT_TIMEZONE;
    const today = calendarDateInTimeZone(now, timeZone);
    const isoDate = dateQuery?.trim() || today;
    const parsed = parseIsoDateOnly(isoDate);
    if (parsed === null) {
      throw new BadRequestException({
        code: 'NUTRITION_INVALID_DATE',
        message: 'La fecha no es válida',
      });
    }

    const week = await this.resolveWeek(userId, { force: false, now });
    const logs = await this.nutrition.findLogsOnDate(userId, parsed);
    const logDtos = logs.map((row) => this.toLogDto(row));
    const eaten = sumLogs(logDtos);
    const dayPlan = week.plan?.days.find((day) => day.date === isoDate);
    const targetKcal = week.plan?.targetKcal ?? null;
    const proteinG = week.plan?.proteinG ?? null;

    return {
      date: isoDate,
      slots: dayPlan?.slots ?? null,
      logs: logDtos,
      eatenKcal: eaten.kcal,
      eatenProteinG: eaten.proteinG,
      remainingKcal: targetKcal === null ? null : targetKcal - eaten.kcal,
      remainingProteinG: proteinG === null ? null : proteinG - eaten.proteinG,
      targetKcal,
      proteinG,
    };
  }

  async createLog(
    userId: string,
    dto: CreateMealLogDto,
    now = new Date(),
  ): Promise<MealLogDto> {
    const user = await this.requireActiveUser(userId);
    const timeZone = user.timezone || DEFAULT_TIMEZONE;
    const today = calendarDateInTimeZone(now, timeZone);
    const isoDate = dto.eatenOn ?? today;
    const eatenOn = parseIsoDateOnly(isoDate);
    if (eatenOn === null) {
      throw new BadRequestException({
        code: 'NUTRITION_INVALID_DATE',
        message: 'La fecha no es válida',
      });
    }

    const resolved = this.resolveLogNutrition(dto);
    const row = await this.nutrition.createLog(userId, {
      eatenOn,
      slot: dto.slot,
      name: resolved.name,
      kcal: resolved.kcal,
      proteinG: resolved.proteinG,
      source: dto.source,
      templateId: dto.templateId?.trim() || null,
      barcode: dto.barcode?.trim() || null,
    });
    return this.toLogDto(row);
  }

  async deleteLog(
    userId: string,
    logId: string,
    now = new Date(),
  ): Promise<void> {
    await this.requireActiveUser(userId);
    const row = await this.nutrition.findLogById(logId);
    if (row === null || row.userId !== userId || row.deletedAt !== null) {
      throw new NotFoundException({
        code: 'MEAL_LOG_NOT_FOUND',
        message: 'No encontramos ese registro',
      });
    }
    await this.nutrition.softDeleteLog(logId, now);
  }

  private async resolveWeek(
    userId: string,
    options: { force: boolean; now: Date },
  ): Promise<NutritionWeekResponseDto> {
    const user = await this.requireActiveUser(userId);
    const timeZone = user.timezone || DEFAULT_TIMEZONE;
    const today = calendarDateInTimeZone(options.now, timeZone);
    const weekStartDate = mondayOfWeek(today);
    const weekStart = isoDateToUtcDate(weekStartDate);
    const weekEnd = isoDateToUtcDate(addDaysIso(weekStartDate, 6));

    const existing = await this.nutrition.findPlanByUserAndWeek(
      userId,
      weekStart,
    );

    if (existing && !options.force) {
      const logs = await this.nutrition.findLogsBetween(
        userId,
        weekStart,
        weekEnd,
      );
      return this.toWeekResponse(existing, logs, today, 'OK');
    }

    const energy = await this.energyTargets.getForUser(userId, options.now);
    if (energy.target === null) {
      const todayLogs = await this.nutrition.findLogsOnDate(
        userId,
        isoDateToUtcDate(today),
      );
      const logDtos = todayLogs.map((row) => this.toLogDto(row));
      const eaten = sumLogs(logDtos);
      return {
        plan: null,
        reason: energy.reason,
        today: {
          date: today,
          logs: logDtos,
          eatenKcal: eaten.kcal,
          eatenProteinG: eaten.proteinG,
          remainingKcal: null,
          remainingProteinG: null,
        },
      };
    }

    const fromMeasuredAt = new Date(
      options.now.getTime() - WEIGHT_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    );
    const weightPoints = await this.energyTargets.listWeightKgSince(
      userId,
      fromMeasuredAt,
    );
    const weeklyWeightKg =
      averageWeightKg(weightPoints.map((point) => point.weightKg)) ??
      energy.target.weightKg;

    const previousOffset = existing?.rotationOffset ?? -1;
    const rotationOffset = options.force ? previousOffset + 1 : 0;
    const days = buildWeekPlanDays({
      weekStartDate,
      rotationOffset,
    });

    const saved = await this.nutrition.upsertPlan(userId, weekStart, {
      weeklyWeightKg: new Prisma.Decimal(weeklyWeightKg.toFixed(3)),
      targetKcal: energy.target.targetKcal,
      proteinG: energy.target.proteinG,
      rotationOffset,
      days,
      sourceEnergyCalculatedAt: new Date(energy.target.calculatedAt),
    });

    const logs = await this.nutrition.findLogsBetween(
      userId,
      weekStart,
      weekEnd,
    );
    return this.toWeekResponse(saved, logs, today, 'OK');
  }

  private resolveLogNutrition(dto: CreateMealLogDto): {
    name: string;
    kcal: number;
    proteinG: number;
  } {
    if (dto.source === MealLogSource.TEMPLATE) {
      const templateId = dto.templateId?.trim() ?? '';
      if (templateId.length === 0 || getTemplateById(templateId) === null) {
        throw new BadRequestException({
          code: 'MEAL_TEMPLATE_UNKNOWN',
          message: 'La plantilla no existe',
        });
      }
      const resolved = resolveTemplateNutrition(templateId, {
        kcal: dto.kcal,
        proteinG: dto.proteinG,
        name: dto.name,
      });
      if (resolved === null) {
        throw new BadRequestException({
          code: 'MEAL_TEMPLATE_UNKNOWN',
          message: 'La plantilla no existe',
        });
      }
      return resolved;
    }

    const name = dto.name?.trim() ?? '';
    if (name.length === 0) {
      throw new BadRequestException({
        code: 'MEAL_LOG_NAME_REQUIRED',
        message: 'Indica el nombre del alimento',
      });
    }
    if (dto.kcal === undefined || dto.proteinG === undefined) {
      throw new BadRequestException({
        code: 'MEAL_LOG_NUTRITION_REQUIRED',
        message: 'Indica calorías y proteína',
      });
    }
    if (dto.source === MealLogSource.BARCODE && !dto.barcode?.trim()) {
      throw new BadRequestException({
        code: 'MEAL_LOG_BARCODE_REQUIRED',
        message: 'Indica el código de barras',
      });
    }
    return { name, kcal: dto.kcal, proteinG: dto.proteinG };
  }

  private toWeekResponse(
    plan: MealWeekPlan,
    logs: MealLog[],
    today: string,
    reason: NutritionWeekResponseDto['reason'],
  ): NutritionWeekResponseDto {
    const planDto = this.toPlanDto(plan, logs, today);
    const todayLogs = logs
      .filter((row) => utcDateToIsoDate(row.eatenOn) === today)
      .map((row) => this.toLogDto(row));
    const eaten = sumLogs(todayLogs);
    const todaySummary: NutritionTodayDto = {
      date: today,
      logs: todayLogs,
      eatenKcal: eaten.kcal,
      eatenProteinG: eaten.proteinG,
      remainingKcal: planDto.targetKcal - eaten.kcal,
      remainingProteinG: planDto.proteinG - eaten.proteinG,
    };
    return { plan: planDto, reason, today: todaySummary };
  }

  private toPlanDto(
    plan: MealWeekPlan,
    logs: MealLog[],
    today: string,
  ): MealWeekPlanDto {
    const parsed = parsePlannedDays(plan.days);
    if (parsed === null) {
      throw new Error('MealWeekPlan.days inválido');
    }
    const weekStartDate = utcDateToIsoDate(plan.weekStartDate);
    const days: NutritionWeekDayDto[] = parsed.map((day, index) => {
      const dayLogs = logs.filter(
        (row) => utcDateToIsoDate(row.eatenOn) === day.date,
      );
      const eaten = sumLogs(dayLogs.map((row) => this.toLogDto(row)));
      return {
        id: WEEKDAY_IDS[index],
        date: day.date,
        label: WEEKDAY_LABELS[index],
        isToday: day.date === today,
        eatenKcal: eaten.kcal,
        eatenProteinG: eaten.proteinG,
        slots: day.slots.map((slot) => toPlannedSlotDto(slot)),
      };
    });

    return {
      weekStartDate,
      weeklyWeightKg: Number(plan.weeklyWeightKg),
      targetKcal: plan.targetKcal,
      proteinG: plan.proteinG,
      days,
      generatedAt: plan.updatedAt.toISOString(),
    };
  }

  private toLogDto(row: MealLog): MealLogDto {
    return {
      id: row.id,
      eatenOn: utcDateToIsoDate(row.eatenOn),
      slot: row.slot,
      name: row.name,
      kcal: row.kcal,
      proteinG: row.proteinG,
      source: row.source,
      templateId: row.templateId,
      barcode: row.barcode,
    };
  }

  private async requireActiveUser(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'AUTH_UNAUTHORIZED',
        message: 'No autorizado',
      });
    }
    return user;
  }
}

function toPlannedSlotDto(slot: {
  slot: MealSlotId;
  templateId: string;
  name: string;
  kcal: number;
  proteinG: number;
}): PlannedSlotDto {
  return {
    slot: slot.slot,
    templateId: slot.templateId,
    name: slot.name,
    kcal: slot.kcal,
    proteinG: slot.proteinG,
  };
}

function sumLogs(logs: Array<{ kcal: number; proteinG: number }>): {
  kcal: number;
  proteinG: number;
} {
  return logs.reduce(
    (total, log) => ({
      kcal: total.kcal + log.kcal,
      proteinG: total.proteinG + log.proteinG,
    }),
    { kcal: 0, proteinG: 0 },
  );
}
