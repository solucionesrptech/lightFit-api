import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, UserWaterIntakeEstimate } from '@prisma/client';
import { UpsertWaterIntakeEstimateDto } from './dto/upsert-water-intake-estimate.dto';
import { WaterIntakeEstimateDto } from './dto/water-intake-estimate.dto';
import { WaterIntakeEstimateRepository } from './water-intake-estimate.repository';
import {
  estimateWaterIntakeMl,
  isValidWaterIntakeInput,
} from './water-intake-estimate.util';

@Injectable()
export class WaterIntakeEstimateService {
  constructor(private readonly repository: WaterIntakeEstimateRepository) {}

  async getForUser(userId: string): Promise<WaterIntakeEstimateDto | null> {
    const row = await this.repository.findByUserId(userId);
    if (!row) {
      return null;
    }
    return this.toDto(row);
  }

  async upsertForUser(
    userId: string,
    dto: UpsertWaterIntakeEstimateDto,
  ): Promise<WaterIntakeEstimateDto> {
    const input = {
      weightKg: dto.weightKg,
      activityMinutes: dto.activityMinutes,
      hotWeather: dto.hotWeather,
    };

    if (!isValidWaterIntakeInput(input)) {
      throw new BadRequestException({
        code: 'WATER_INTAKE_INVALID_INPUT',
        message: 'Peso y minutos de actividad no son válidos',
      });
    }

    const { totalMl, formulaVersion } = estimateWaterIntakeMl(input);
    const calculatedAt = new Date();

    const row = await this.repository.upsertForUser(userId, {
      weightKg: new Prisma.Decimal(dto.weightKg.toFixed(3)),
      activityMinutes: Math.trunc(dto.activityMinutes),
      hotWeather: dto.hotWeather,
      totalMl,
      formulaVersion,
      calculatedAt,
    });

    return this.toDto(row);
  }

  private toDto(row: UserWaterIntakeEstimate): WaterIntakeEstimateDto {
    return {
      weightKg: Number(row.weightKg),
      activityMinutes: row.activityMinutes,
      hotWeather: row.hotWeather,
      totalMl: row.totalMl,
      formulaVersion: row.formulaVersion,
      calculatedAt: row.calculatedAt.toISOString(),
    };
  }
}
