import { Injectable } from '@nestjs/common';
import { Prisma, UserWaterIntakeEstimate } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type UpsertWaterIntakeEstimateData = {
  weightKg: Prisma.Decimal;
  activityMinutes: number;
  hotWeather: boolean;
  totalMl: number;
  formulaVersion: number;
  calculatedAt: Date;
};

@Injectable()
export class WaterIntakeEstimateRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string): Promise<UserWaterIntakeEstimate | null> {
    return this.prisma.userWaterIntakeEstimate.findUnique({
      where: { userId },
    });
  }

  upsertForUser(
    userId: string,
    data: UpsertWaterIntakeEstimateData,
  ): Promise<UserWaterIntakeEstimate> {
    return this.prisma.userWaterIntakeEstimate.upsert({
      where: { userId },
      create: {
        userId,
        weightKg: data.weightKg,
        activityMinutes: data.activityMinutes,
        hotWeather: data.hotWeather,
        totalMl: data.totalMl,
        formulaVersion: data.formulaVersion,
        calculatedAt: data.calculatedAt,
      },
      update: {
        weightKg: data.weightKg,
        activityMinutes: data.activityMinutes,
        hotWeather: data.hotWeather,
        totalMl: data.totalMl,
        formulaVersion: data.formulaVersion,
        calculatedAt: data.calculatedAt,
      },
    });
  }
}
