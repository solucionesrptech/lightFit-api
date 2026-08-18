import { ActivityLevel, PrimaryGoal, Sex } from '@prisma/client';

export const ENERGY_TARGET_FORMULA_VERSION = 1;

export const ACTIVITY_MULTIPLIERS = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
} as const satisfies Record<ActivityLevel, number>;

export const DEFAULT_ACTIVITY_LEVEL: ActivityLevel = ActivityLevel.LIGHT;

export const SCALE_BMR_MIN = 500;
export const SCALE_BMR_MAX = 5000;

export const LOSE_WEIGHT_DELTA_KCAL = -500;
export const GAIN_MUSCLE_DELTA_KCAL = 200;
export const RECALIBRATION_KCAL = 200;
export const MAX_DEFICIT_KCAL = 750;

export const PROTEIN_G_PER_KG = 1.6;

export const MIN_KCAL_FEMALE = 1200;
export const MIN_KCAL_MALE = 1500;
export const MIN_KCAL_OTHER = 1400;

export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const TREND_WINDOW_DAYS = 14;
export const MIN_TREND_SPAN_DAYS = 1;
export const STALL_MIN_SPAN_DAYS = 14;
export const RAPID_LOSS_FRACTION_PER_WEEK = 0.01;
export const STALL_KG_PER_WEEK = -0.1;
export const FAST_GAIN_FRACTION_PER_WEEK = 0.005;

export type BmrSourceCode = 'SCALE' | 'MIFFLIN_ST_JEOR';

export type EnergyTargetReason =
  'OK' | 'ENERGY_TARGET_INSUFFICIENT_PROFILE' | 'ENERGY_TARGET_NO_WEIGHT';

export type WeightTrendPoint = {
  measuredAt: Date;
  weightKg: number;
};

export type EnergyTargetComputeInput = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel | null;
  primaryGoal: PrimaryGoal;
  scaleBmrKcal: number | null;
  targetWeightKg: number | null;
  trendPoints: WeightTrendPoint[];
  now: Date;
};

export type EnergyTargetComputeResult = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  bmrKcal: number;
  bmrSource: BmrSourceCode;
  activityMultiplier: number;
  tdeeKcal: number;
  targetKcal: number;
  proteinG: number;
  deltaKcal: number;
  weightTrendKgPerWeek: number | null;
  trendSpanDays: number | null;
  recalibrationApplied: boolean;
  formulaVersion: number;
};

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function resolveActivityLevel(
  activityLevel: ActivityLevel | null,
): ActivityLevel {
  return activityLevel ?? DEFAULT_ACTIVITY_LEVEL;
}

export function activityMultiplier(activityLevel: ActivityLevel): number {
  return ACTIVITY_MULTIPLIERS[activityLevel];
}

export function isValidScaleBmr(value: number | null): value is number {
  return (
    value !== null &&
    Number.isFinite(value) &&
    value >= SCALE_BMR_MIN &&
    value <= SCALE_BMR_MAX
  );
}

function mifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sexOffset: 5 | -161,
): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexOffset;
}

export function computeBmr(input: {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  scaleBmrKcal: number | null;
}): { bmrKcal: number; bmrSource: BmrSourceCode } {
  if (isValidScaleBmr(input.scaleBmrKcal)) {
    return {
      bmrKcal: roundTo(input.scaleBmrKcal, 2),
      bmrSource: 'SCALE',
    };
  }

  const male = mifflinStJeor(input.weightKg, input.heightCm, input.ageYears, 5);
  const female = mifflinStJeor(
    input.weightKg,
    input.heightCm,
    input.ageYears,
    -161,
  );

  if (input.sex === Sex.MALE) {
    return { bmrKcal: roundTo(male, 2), bmrSource: 'MIFFLIN_ST_JEOR' };
  }
  if (input.sex === Sex.FEMALE) {
    return { bmrKcal: roundTo(female, 2), bmrSource: 'MIFFLIN_ST_JEOR' };
  }

  return {
    bmrKcal: roundTo((male + female) / 2, 2),
    bmrSource: 'MIFFLIN_ST_JEOR',
  };
}

export function goalDeltaKcal(primaryGoal: PrimaryGoal): number {
  if (primaryGoal === PrimaryGoal.LOSE_WEIGHT) {
    return LOSE_WEIGHT_DELTA_KCAL;
  }
  if (primaryGoal === PrimaryGoal.GAIN_MUSCLE) {
    return GAIN_MUSCLE_DELTA_KCAL;
  }
  return 0;
}

export function kcalFloor(bmrKcal: number, sex: Sex): number {
  const metabolicFloor = 1.2 * bmrKcal;
  const sexFloor =
    sex === Sex.MALE
      ? MIN_KCAL_MALE
      : sex === Sex.FEMALE
        ? MIN_KCAL_FEMALE
        : MIN_KCAL_OTHER;
  return Math.max(metabolicFloor, sexFloor);
}

export function proteinGrams(input: {
  weightKg: number;
  targetWeightKg: number | null;
  primaryGoal: PrimaryGoal;
}): number {
  const baseKg =
    input.primaryGoal === PrimaryGoal.LOSE_WEIGHT &&
    input.targetWeightKg !== null &&
    Number.isFinite(input.targetWeightKg)
      ? Math.min(input.weightKg, input.targetWeightKg)
      : input.weightKg;
  return Math.round(PROTEIN_G_PER_KG * baseKg);
}

export function weeklyWeightTrend(input: {
  points: WeightTrendPoint[];
  now: Date;
  windowDays?: number;
}): { kgPerWeek: number; spanDays: number } | null {
  const windowDays = input.windowDays ?? TREND_WINDOW_DAYS;
  const fromMs = input.now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const inWindow = input.points.filter(
    (point) =>
      Number.isFinite(point.weightKg) &&
      point.measuredAt.getTime() >= fromMs &&
      point.measuredAt.getTime() <= input.now.getTime(),
  );
  if (inWindow.length < 2) {
    return null;
  }

  const sorted = [...inWindow].sort(
    (a, b) => a.measuredAt.getTime() - b.measuredAt.getTime(),
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const spanDays =
    (last.measuredAt.getTime() - first.measuredAt.getTime()) /
    (24 * 60 * 60 * 1000);
  if (spanDays < MIN_TREND_SPAN_DAYS) {
    return null;
  }

  const kgPerWeek = ((last.weightKg - first.weightKg) / spanDays) * 7;
  return {
    kgPerWeek: roundTo(kgPerWeek, 3),
    spanDays,
  };
}

export function applyRecalibration(input: {
  primaryGoal: PrimaryGoal;
  baseDeltaKcal: number;
  weightKg: number;
  trend: { kgPerWeek: number; spanDays: number } | null;
}): { deltaKcal: number; recalibrationApplied: boolean } {
  const { primaryGoal, baseDeltaKcal, weightKg, trend } = input;
  if (
    trend === null ||
    (primaryGoal !== PrimaryGoal.LOSE_WEIGHT &&
      primaryGoal !== PrimaryGoal.GAIN_MUSCLE)
  ) {
    return { deltaKcal: baseDeltaKcal, recalibrationApplied: false };
  }

  const fractionPerWeek = trend.kgPerWeek / weightKg;

  if (primaryGoal === PrimaryGoal.LOSE_WEIGHT) {
    if (fractionPerWeek < -RAPID_LOSS_FRACTION_PER_WEEK) {
      return {
        deltaKcal: baseDeltaKcal + RECALIBRATION_KCAL,
        recalibrationApplied: true,
      };
    }
    if (
      trend.spanDays >= STALL_MIN_SPAN_DAYS &&
      trend.kgPerWeek >= STALL_KG_PER_WEEK
    ) {
      return {
        deltaKcal: Math.max(
          baseDeltaKcal - RECALIBRATION_KCAL,
          -MAX_DEFICIT_KCAL,
        ),
        recalibrationApplied: true,
      };
    }
  }

  if (
    primaryGoal === PrimaryGoal.GAIN_MUSCLE &&
    fractionPerWeek > FAST_GAIN_FRACTION_PER_WEEK
  ) {
    return { deltaKcal: 0, recalibrationApplied: true };
  }

  return { deltaKcal: baseDeltaKcal, recalibrationApplied: false };
}

export function computeEnergyTarget(
  input: EnergyTargetComputeInput,
): EnergyTargetComputeResult {
  const resolvedActivity = resolveActivityLevel(input.activityLevel);
  const multiplier = activityMultiplier(resolvedActivity);
  const { bmrKcal, bmrSource } = computeBmr({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    ageYears: input.ageYears,
    sex: input.sex,
    scaleBmrKcal: input.scaleBmrKcal,
  });
  const tdeeKcal = roundTo(bmrKcal * multiplier, 2);
  const trend = weeklyWeightTrend({
    points: input.trendPoints,
    now: input.now,
  });
  const recalibrated = applyRecalibration({
    primaryGoal: input.primaryGoal,
    baseDeltaKcal: goalDeltaKcal(input.primaryGoal),
    weightKg: input.weightKg,
    trend,
  });
  const floor = kcalFloor(bmrKcal, input.sex);
  const targetKcal = Math.round(
    Math.max(tdeeKcal + recalibrated.deltaKcal, floor),
  );

  return {
    weightKg: roundTo(input.weightKg, 3),
    heightCm: roundTo(input.heightCm, 2),
    ageYears: input.ageYears,
    sex: input.sex,
    activityLevel: resolvedActivity,
    primaryGoal: input.primaryGoal,
    bmrKcal,
    bmrSource,
    activityMultiplier: multiplier,
    tdeeKcal,
    targetKcal,
    proteinG: proteinGrams({
      weightKg: input.weightKg,
      targetWeightKg: input.targetWeightKg,
      primaryGoal: input.primaryGoal,
    }),
    deltaKcal: recalibrated.deltaKcal,
    weightTrendKgPerWeek: trend?.kgPerWeek ?? null,
    trendSpanDays: trend?.spanDays ?? null,
    recalibrationApplied: recalibrated.recalibrationApplied,
    formulaVersion: ENERGY_TARGET_FORMULA_VERSION,
  };
}

export type EnergyTargetSnapshot = {
  formulaVersion: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  sourceMeasurementId: string | null;
  calculatedAt: Date;
};

export function isEnergyTargetStale(input: {
  snapshot: EnergyTargetSnapshot;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  sourceMeasurementId: string | null;
  now: Date;
}): boolean {
  const { snapshot } = input;
  if (snapshot.formulaVersion !== ENERGY_TARGET_FORMULA_VERSION) {
    return true;
  }
  if (snapshot.heightCm !== input.heightCm) {
    return true;
  }
  if (snapshot.ageYears !== input.ageYears) {
    return true;
  }
  if (snapshot.sex !== input.sex) {
    return true;
  }
  if (snapshot.activityLevel !== input.activityLevel) {
    return true;
  }
  if (snapshot.primaryGoal !== input.primaryGoal) {
    return true;
  }
  if (snapshot.sourceMeasurementId !== input.sourceMeasurementId) {
    return true;
  }
  return (
    input.now.getTime() - snapshot.calculatedAt.getTime() >= STALE_AFTER_MS
  );
}
