import { Injectable } from '@nestjs/common';
import {
  ActivityLevel,
  BmrSource,
  Prisma,
  PrimaryGoal,
  Sex,
  UserEnergyTarget,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type EnergyMeasurementSnapshot = {
  id: string;
  measuredAt: Date;
  weightKg: Prisma.Decimal;
  basalMetabolismKcal: Prisma.Decimal | null;
};

export type EnergyWeightPoint = {
  measuredAt: Date;
  weightKg: Prisma.Decimal;
};

export type UpsertEnergyTargetData = {
  weightKg: Prisma.Decimal;
  heightCm: Prisma.Decimal;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  bmrKcal: Prisma.Decimal;
  bmrSource: BmrSource;
  activityMultiplier: Prisma.Decimal;
  tdeeKcal: Prisma.Decimal;
  targetKcal: number;
  proteinG: number;
  deltaKcal: number;
  weightTrendKgPerWeek: Prisma.Decimal | null;
  recalibrationApplied: boolean;
  formulaVersion: number;
  sourceMeasurementId: string | null;
  calculatedAt: Date;
};

@Injectable()
export class EnergyTargetRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string): Promise<UserEnergyTarget | null> {
    return this.prisma.userEnergyTarget.findUnique({
      where: { userId },
    });
  }

  findLatestMeasurementForEnergy(
    userId: string,
  ): Promise<EnergyMeasurementSnapshot | null> {
    return this.prisma.bodyMeasurement.findFirst({
      where: { userId, deletedAt: null },
      select: {
        id: true,
        measuredAt: true,
        weightKg: true,
        basalMetabolismKcal: true,
      },
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  findWeightPointsSince(
    userId: string,
    fromMeasuredAt: Date,
  ): Promise<EnergyWeightPoint[]> {
    return this.prisma.bodyMeasurement.findMany({
      where: {
        userId,
        deletedAt: null,
        measuredAt: { gte: fromMeasuredAt },
      },
      select: {
        measuredAt: true,
        weightKg: true,
      },
      orderBy: [{ measuredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  upsertForUser(
    userId: string,
    data: UpsertEnergyTargetData,
  ): Promise<UserEnergyTarget> {
    const persist = {
      weightKg: data.weightKg,
      heightCm: data.heightCm,
      ageYears: data.ageYears,
      sex: data.sex,
      activityLevel: data.activityLevel,
      primaryGoal: data.primaryGoal,
      bmrKcal: data.bmrKcal,
      bmrSource: data.bmrSource,
      activityMultiplier: data.activityMultiplier,
      tdeeKcal: data.tdeeKcal,
      targetKcal: data.targetKcal,
      proteinG: data.proteinG,
      deltaKcal: data.deltaKcal,
      weightTrendKgPerWeek: data.weightTrendKgPerWeek,
      recalibrationApplied: data.recalibrationApplied,
      formulaVersion: data.formulaVersion,
      sourceMeasurementId: data.sourceMeasurementId,
      calculatedAt: data.calculatedAt,
    };

    return this.prisma.userEnergyTarget.upsert({
      where: { userId },
      create: {
        userId,
        ...persist,
      },
      update: persist,
    });
  }
}
