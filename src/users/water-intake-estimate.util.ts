/**
 * Fórmula v1 de meta de agua (equivalente a lightfit-web/src/lib/hydration).
 * Sin paquete compartido en el monorepo: mantener tests alineados en ambos lados.
 */
export const WATER_INTAKE_FORMULA_VERSION = 1;

export const ML_PER_KG = 33;
export const ML_PER_ACTIVITY_MINUTE = 10;
export const MAX_ACTIVITY_ML = 1000;
export const HOT_WEATHER_ML = 500;
export const MIN_TOTAL_ML = 1500;
export const MAX_TOTAL_ML = 5000;

export type WaterIntakeEstimateInput = {
  weightKg: number;
  activityMinutes: number;
  hotWeather: boolean;
};

export type WaterIntakeEstimateResult = {
  totalMl: number;
  formulaVersion: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isValidWaterIntakeInput(
  input: WaterIntakeEstimateInput,
): boolean {
  return (
    Number.isFinite(input.weightKg) &&
    input.weightKg > 0 &&
    Number.isFinite(input.activityMinutes) &&
    input.activityMinutes >= 0 &&
    typeof input.hotWeather === 'boolean'
  );
}

/**
 * Recalcula siempre totalMl en servidor. Redondeo consistente con Math.round.
 */
export function estimateWaterIntakeMl(
  input: WaterIntakeEstimateInput,
): WaterIntakeEstimateResult {
  const baseMl = input.weightKg * ML_PER_KG;
  const activityMl = Math.min(
    input.activityMinutes * ML_PER_ACTIVITY_MINUTE,
    MAX_ACTIVITY_ML,
  );
  const climateMl = input.hotWeather ? HOT_WEATHER_ML : 0;
  const rawTotal = baseMl + activityMl + climateMl;
  const totalMl = Math.round(clamp(rawTotal, MIN_TOTAL_ML, MAX_TOTAL_ML));
  return {
    totalMl,
    formulaVersion: WATER_INTAKE_FORMULA_VERSION,
  };
}
