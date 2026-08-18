import type {
  MeasurementMetricKey,
  RangeValidation,
} from './measurement-parser.types';

/**
 * Rangos de plausibilidad OCR (técnicos, no diagnóstico médico).
 */
export const METRIC_OCR_RANGES: Record<
  MeasurementMetricKey,
  { min: number; max: number }
> = {
  weightKg: { min: 20, max: 350 },
  bmi: { min: 8, max: 80 },
  bodyFatPercent: { min: 2, max: 80 },
  muscleMassKg: { min: 5, max: 200 },
  bodyWaterPercent: { min: 10, max: 90 },
  proteinPercent: { min: 3, max: 50 },
  boneMassKg: { min: 0.5, max: 15 },
  visceralFatLevel: { min: 1, max: 60 },
  basalMetabolismKcal: { min: 500, max: 5000 },
  bodyAgeYears: { min: 5, max: 120 },
};

export function validateMetricRange(
  metric: MeasurementMetricKey,
  value: number,
): RangeValidation {
  const range = METRIC_OCR_RANGES[metric];
  return {
    inRange: value >= range.min && value <= range.max,
    min: range.min,
    max: range.max,
  };
}
