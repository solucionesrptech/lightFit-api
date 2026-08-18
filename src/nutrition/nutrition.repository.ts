import { Injectable } from '@nestjs/common';
import {
  MealLog,
  MealLogSource,
  MealSlot,
  MealWeekPlan,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type CreateMealLogData = {
  eatenOn: Date;
  slot: MealSlot;
  name: string;
  kcal: number;
  proteinG: number;
  source: MealLogSource;
  templateId: string | null;
  barcode: string | null;
};

export type UpsertMealWeekPlanData = {
  weeklyWeightKg: Prisma.Decimal;
  targetKcal: number;
  proteinG: number;
  rotationOffset: number;
  days: Prisma.InputJsonValue;
  sourceEnergyCalculatedAt: Date;
};

@Injectable()
export class NutritionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPlanByUserAndWeek(
    userId: string,
    weekStartDate: Date,
  ): Promise<MealWeekPlan | null> {
    return this.prisma.mealWeekPlan.findUnique({
      where: {
        userId_weekStartDate: { userId, weekStartDate },
      },
    });
  }

  upsertPlan(
    userId: string,
    weekStartDate: Date,
    data: UpsertMealWeekPlanData,
  ): Promise<MealWeekPlan> {
    const persist = {
      weeklyWeightKg: data.weeklyWeightKg,
      targetKcal: data.targetKcal,
      proteinG: data.proteinG,
      rotationOffset: data.rotationOffset,
      days: data.days,
      sourceEnergyCalculatedAt: data.sourceEnergyCalculatedAt,
    };

    return this.prisma.mealWeekPlan.upsert({
      where: {
        userId_weekStartDate: { userId, weekStartDate },
      },
      create: {
        userId,
        weekStartDate,
        ...persist,
      },
      update: persist,
    });
  }

  findLogsOnDate(userId: string, eatenOn: Date): Promise<MealLog[]> {
    return this.prisma.mealLog.findMany({
      where: { userId, eatenOn, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  findLogsBetween(
    userId: string,
    fromEatenOn: Date,
    toEatenOn: Date,
  ): Promise<MealLog[]> {
    return this.prisma.mealLog.findMany({
      where: {
        userId,
        deletedAt: null,
        eatenOn: { gte: fromEatenOn, lte: toEatenOn },
      },
      orderBy: [{ eatenOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  createLog(userId: string, data: CreateMealLogData): Promise<MealLog> {
    return this.prisma.mealLog.create({
      data: {
        userId,
        ...data,
      },
    });
  }

  findLogById(id: string): Promise<MealLog | null> {
    return this.prisma.mealLog.findUnique({
      where: { id },
    });
  }

  softDeleteLog(id: string, deletedAt: Date): Promise<MealLog> {
    return this.prisma.mealLog.update({
      where: { id },
      data: { deletedAt },
    });
  }
}
