/**
 * Contrato de parseo OCR → preview.
 * Claves alineadas con BodyMeasurement (Prisma). No persiste aquí.
 *
 * Métricas futuras detectables en Mi Fitness / Zepp (fuera de ParsedMeasurement.metrics
 * y del schema Prisma en esta etapa — no extraer ni persistir aún):
 * - bodyScore / "Body score" / "Puntuación corporal"
 * - fatMass / "Fat mass"
 * - fatFreeBodyWeight / "Fat-free body weight"
 * - musclePercentage / "Muscle percentage"
 * - skeletalMuscleMass / "Skeletal muscle mass"
 * - heartRate / "Heart rate"
 * - bodyType / "Body type" / "Complexión física"
 * - weightSuggestion / "Weight suggestion"
 * - weightControl / fatControl / muscleControl
 * - progressWeight / "Increase by … compared to 7 days ago"
 * - estado textual por métrica ("High", "Good", "Standard", etc.)
 */

export type MeasurementMetricKey =
  | 'weightKg'
  | 'bmi'
  | 'bodyFatPercent'
  | 'muscleMassKg'
  | 'bodyWaterPercent'
  | 'proteinPercent'
  | 'boneMassKg'
  | 'visceralFatLevel'
  | 'basalMetabolismKcal'
  | 'bodyAgeYears';

export const MEASUREMENT_METRIC_KEYS: readonly MeasurementMetricKey[] = [
  'weightKg',
  'bmi',
  'bodyFatPercent',
  'muscleMassKg',
  'bodyWaterPercent',
  'proteinPercent',
  'boneMassKg',
  'visceralFatLevel',
  'basalMetabolismKcal',
  'bodyAgeYears',
] as const;

export type MeasurementTemplateKey =
  'XIAOMI_S400_MI_FITNESS' | 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE' | 'UNKNOWN';

export type MeasurementSourceApp = 'MI_FITNESS' | 'ZEPP_LIFE' | 'UNKNOWN';

export type MeasurementBrand = 'XIAOMI' | 'UNKNOWN';

export type ParsedMeasurementTemplate = {
  key: MeasurementTemplateKey;
  brand: MeasurementBrand;
  scaleModel: string | null;
  sourceApp: MeasurementSourceApp;
};

export type ParsedMeasurement = {
  template: ParsedMeasurementTemplate;
  measurementDate: string | null;
  metrics: Record<MeasurementMetricKey, number | null>;
  warnings: string[];
  fieldsNeedingReview: MeasurementMetricKey[];
  sourceText: string;
};

export type NormalizeMetricContext = {
  metric?: MeasurementMetricKey;
  unitHint?: string;
};

export type RangeValidation = {
  inRange: boolean;
  min: number;
  max: number;
};

export type DetectedTemplate = {
  key: MeasurementTemplateKey;
  brand: MeasurementBrand;
  sourceApp: MeasurementSourceApp;
  scaleModel: string | null;
  score: number;
};
