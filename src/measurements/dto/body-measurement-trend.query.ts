import { IsIn } from 'class-validator';

export const TREND_PERIODS = ['week', 'month', 'year'] as const;
export type TrendPeriod = (typeof TREND_PERIODS)[number];

export const TREND_METRICS = [
  'weightKg',
  'bodyFatPercent',
  'muscleMassKg',
  'bodyWaterPercent',
  'visceralFatLevel',
] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

/**
 * Query de evolución corporal por periodo y métrica.
 * Ambos campos son obligatorios.
 */
export class BodyMeasurementTrendQueryDto {
  @IsIn(TREND_PERIODS)
  period!: TrendPeriod;

  @IsIn(TREND_METRICS)
  metric!: TrendMetric;
}
