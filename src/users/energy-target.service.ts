import { Injectable } from '@nestjs/common';
import {
  ActivityLevel,
  BmrSource,
  Prisma,
  PrimaryGoal,
  Sex,
  User,
  UserEnergyTarget,
  UserGoal,
} from '@prisma/client';
import { EnergyTargetResponseDto } from './dto/energy-target.dto';
import {
  EnergyTargetRepository,
  type EnergyMeasurementSnapshot,
} from './energy-target.repository';
import { UsersRepository } from './users.repository';
import { ageYearsFromBirthDate, decimalToNumberOrNull } from './profile.utils';
import {
  computeEnergyTarget,
  isEnergyTargetStale,
  resolveActivityLevel,
  TREND_WINDOW_DAYS,
  type EnergyTargetComputeResult,
  type EnergyTargetReason,
} from './energy-target.util';

@Injectable()
export class EnergyTargetService {
  constructor(
    private readonly energyTargets: EnergyTargetRepository,
    private readonly users: UsersRepository,
  ) {}

  async getForUser(
    userId: string,
    now = new Date(),
  ): Promise<EnergyTargetResponseDto> {
    return this.resolveForUser(userId, { force: false, now });
  }

  async listWeightKgSince(
    userId: string,
    fromMeasuredAt: Date,
  ): Promise<Array<{ measuredAt: Date; weightKg: number }>> {
    const rows = await this.energyTargets.findWeightPointsSince(
      userId,
      fromMeasuredAt,
    );
    const points: Array<{ measuredAt: Date; weightKg: number }> = [];
    for (const row of rows) {
      const weightKg = Number(row.weightKg);
      if (Number.isFinite(weightKg) && weightKg > 0) {
        points.push({ measuredAt: row.measuredAt, weightKg });
      }
    }
    return points;
  }

  async recalculateForUser(
    userId: string,
    now = new Date(),
  ): Promise<EnergyTargetResponseDto> {
    return this.resolveForUser(userId, { force: true, now });
  }

  private async resolveForUser(
    userId: string,
    options: { force: boolean; now: Date },
  ): Promise<EnergyTargetResponseDto> {
    const now = options.now;
    const [user, activeGoal, existing, latest] = await Promise.all([
      this.users.findById(userId),
      this.users.findActiveGoalForUser(userId),
      this.energyTargets.findByUserId(userId),
      this.energyTargets.findLatestMeasurementForEnergy(userId),
    ]);

    if (!user || !user.isActive) {
      return this.existingOrMissing(
        existing,
        'ENERGY_TARGET_INSUFFICIENT_PROFILE',
      );
    }

    const prepared = this.prepareComputeInput(user, activeGoal, latest, now);
    if (!prepared.ok) {
      return this.existingOrMissing(existing, prepared.reason);
    }

    const activityLevel = resolveActivityLevel(user.activityLevel);
    const stale =
      existing === null ||
      isEnergyTargetStale({
        snapshot: {
          formulaVersion: existing.formulaVersion,
          heightCm: decimalToNumberOrNull(existing.heightCm) ?? 0,
          ageYears: existing.ageYears,
          sex: existing.sex,
          activityLevel: existing.activityLevel,
          primaryGoal: existing.primaryGoal,
          sourceMeasurementId: existing.sourceMeasurementId,
          calculatedAt: existing.calculatedAt,
        },
        heightCm: prepared.input.heightCm,
        ageYears: prepared.input.ageYears,
        sex: prepared.input.sex,
        activityLevel,
        primaryGoal: prepared.input.primaryGoal,
        sourceMeasurementId: latest?.id ?? null,
        now,
      });

    if (!options.force && existing && !stale) {
      return { target: this.toDto(existing), reason: 'OK' };
    }

    const fromMeasuredAt = new Date(
      now.getTime() - TREND_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    );
    const trendRows = await this.energyTargets.findWeightPointsSince(
      userId,
      fromMeasuredAt,
    );
    const computed = computeEnergyTarget({
      ...prepared.input,
      trendPoints: trendRows.map((row) => ({
        measuredAt: row.measuredAt,
        weightKg: Number(row.weightKg),
      })),
    });

    const row = await this.energyTargets.upsertForUser(
      userId,
      this.toPersist(computed, latest?.id ?? null, now),
    );
    return { target: this.toDto(row), reason: 'OK' };
  }

  private prepareComputeInput(
    user: User,
    activeGoal: UserGoal | null,
    latest: EnergyMeasurementSnapshot | null,
    now: Date,
  ):
    | {
        ok: true;
        input: {
          weightKg: number;
          heightCm: number;
          ageYears: number;
          sex: Sex;
          activityLevel: ActivityLevel | null;
          primaryGoal: PrimaryGoal;
          scaleBmrKcal: number | null;
          targetWeightKg: number | null;
          now: Date;
        };
      }
    | { ok: false; reason: EnergyTargetReason } {
    if (
      user.birthDate === null ||
      user.heightCm === null ||
      user.primaryGoal === null
    ) {
      return { ok: false, reason: 'ENERGY_TARGET_INSUFFICIENT_PROFILE' };
    }

    const ageYears = ageYearsFromBirthDate(user.birthDate, now);
    const heightCm = decimalToNumberOrNull(user.heightCm);
    if (ageYears === null || heightCm === null) {
      return { ok: false, reason: 'ENERGY_TARGET_INSUFFICIENT_PROFILE' };
    }

    if (latest === null) {
      return { ok: false, reason: 'ENERGY_TARGET_NO_WEIGHT' };
    }

    const weightKg = decimalToNumberOrNull(latest.weightKg);
    if (weightKg === null || weightKg <= 0) {
      return { ok: false, reason: 'ENERGY_TARGET_NO_WEIGHT' };
    }

    return {
      ok: true,
      input: {
        weightKg,
        heightCm,
        ageYears,
        sex: user.sex,
        activityLevel: user.activityLevel,
        primaryGoal: user.primaryGoal,
        scaleBmrKcal: decimalToNumberOrNull(latest.basalMetabolismKcal),
        targetWeightKg: decimalToNumberOrNull(activeGoal?.targetWeightKg),
        now,
      },
    };
  }

  private existingOrMissing(
    existing: UserEnergyTarget | null,
    reason: EnergyTargetReason,
  ): EnergyTargetResponseDto {
    if (existing) {
      return { target: this.toDto(existing), reason: 'OK' };
    }
    return { target: null, reason };
  }

  private toPersist(
    computed: EnergyTargetComputeResult,
    sourceMeasurementId: string | null,
    calculatedAt: Date,
  ) {
    return {
      weightKg: new Prisma.Decimal(computed.weightKg.toFixed(3)),
      heightCm: new Prisma.Decimal(computed.heightCm.toFixed(2)),
      ageYears: computed.ageYears,
      sex: computed.sex,
      activityLevel: computed.activityLevel,
      primaryGoal: computed.primaryGoal,
      bmrKcal: new Prisma.Decimal(computed.bmrKcal.toFixed(2)),
      bmrSource: computed.bmrSource,
      activityMultiplier: new Prisma.Decimal(
        computed.activityMultiplier.toFixed(3),
      ),
      tdeeKcal: new Prisma.Decimal(computed.tdeeKcal.toFixed(2)),
      targetKcal: computed.targetKcal,
      proteinG: computed.proteinG,
      deltaKcal: computed.deltaKcal,
      weightTrendKgPerWeek:
        computed.weightTrendKgPerWeek === null
          ? null
          : new Prisma.Decimal(computed.weightTrendKgPerWeek.toFixed(3)),
      recalibrationApplied: computed.recalibrationApplied,
      formulaVersion: computed.formulaVersion,
      sourceMeasurementId,
      calculatedAt,
    };
  }

  private toDto(row: UserEnergyTarget): EnergyTargetResponseDto['target'] {
    return {
      weightKg: Number(row.weightKg),
      heightCm: Number(row.heightCm),
      ageYears: row.ageYears,
      sex: row.sex,
      activityLevel: row.activityLevel,
      primaryGoal: row.primaryGoal,
      bmrKcal: Number(row.bmrKcal),
      bmrSource: row.bmrSource,
      activityMultiplier: Number(row.activityMultiplier),
      tdeeKcal: Number(row.tdeeKcal),
      targetKcal: row.targetKcal,
      proteinG: row.proteinG,
      deltaKcal: row.deltaKcal,
      weightTrendKgPerWeek:
        row.weightTrendKgPerWeek === null
          ? null
          : Number(row.weightTrendKgPerWeek),
      recalibrationApplied: row.recalibrationApplied,
      formulaVersion: row.formulaVersion,
      sourceMeasurementId: row.sourceMeasurementId,
      calculatedAt: row.calculatedAt.toISOString(),
    };
  }
}
