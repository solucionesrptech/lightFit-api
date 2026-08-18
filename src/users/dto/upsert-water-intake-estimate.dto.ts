import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, Max, Min } from 'class-validator';

/**
 * PUT body: solo inputs del cálculo.
 * No acepta userId, totalMl, formulaVersion ni calculatedAt.
 */
export class UpsertWaterIntakeEstimateDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(500)
  weightKg!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  @Max(24 * 60)
  activityMinutes!: number;

  @IsBoolean()
  hotWeather!: boolean;
}
