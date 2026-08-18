import { ActivityLevel, PrimaryGoal, Sex } from '@prisma/client';
import {
  applyRecalibration,
  computeBmr,
  computeEnergyTarget,
  ENERGY_TARGET_FORMULA_VERSION,
  isEnergyTargetStale,
  kcalFloor,
  proteinGrams,
  STALE_AFTER_MS,
  weeklyWeightTrend,
} from './energy-target.util';

describe('energy-target.util', () => {
  const now = new Date('2026-08-17T16:00:00.000Z');

  it('usa BMR de báscula cuando está en rango', () => {
    expect(
      computeBmr({
        weightKg: 90,
        heightCm: 180,
        ageYears: 30,
        sex: Sex.MALE,
        scaleBmrKcal: 1834,
      }),
    ).toEqual({ bmrKcal: 1834, bmrSource: 'SCALE' });
  });

  it('Mifflin hombre 90 kg / 180 cm / 30 años = 1880', () => {
    expect(
      computeBmr({
        weightKg: 90,
        heightCm: 180,
        ageYears: 30,
        sex: Sex.MALE,
        scaleBmrKcal: null,
      }),
    ).toEqual({ bmrKcal: 1880, bmrSource: 'MIFFLIN_ST_JEOR' });
  });

  it('Mifflin mujer resta 161 respecto al hombre', () => {
    expect(
      computeBmr({
        weightKg: 90,
        heightCm: 180,
        ageYears: 30,
        sex: Sex.FEMALE,
        scaleBmrKcal: null,
      }),
    ).toEqual({ bmrKcal: 1714, bmrSource: 'MIFFLIN_ST_JEOR' });
  });

  it('sexo no binario promedia Mifflin', () => {
    expect(
      computeBmr({
        weightKg: 90,
        heightCm: 180,
        ageYears: 30,
        sex: Sex.UNSPECIFIED,
        scaleBmrKcal: null,
      }).bmrKcal,
    ).toBe(1797);
  });

  it('meta bajar: TDEE − 500 si queda sobre el suelo', () => {
    const result = computeEnergyTarget({
      weightKg: 90,
      heightCm: 180,
      ageYears: 30,
      sex: Sex.MALE,
      activityLevel: ActivityLevel.MODERATE,
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      scaleBmrKcal: null,
      targetWeightKg: null,
      trendPoints: [],
      now,
    });

    expect(result.bmrKcal).toBe(1880);
    expect(result.tdeeKcal).toBe(2914);
    expect(result.deltaKcal).toBe(-500);
    expect(result.targetKcal).toBe(2414);
    expect(result.proteinG).toBe(144);
    expect(result.formulaVersion).toBe(ENERGY_TARGET_FORMULA_VERSION);
  });

  it('aplica suelo cuando el déficit dejaría kcal demasiado bajas', () => {
    const result = computeEnergyTarget({
      weightKg: 70,
      heightCm: 165,
      ageYears: 40,
      sex: Sex.FEMALE,
      activityLevel: ActivityLevel.LIGHT,
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      scaleBmrKcal: 1450,
      targetWeightKg: null,
      trendPoints: [],
      now,
    });

    expect(result.bmrSource).toBe('SCALE');
    expect(result.tdeeKcal).toBe(1993.75);
    expect(kcalFloor(1450, Sex.FEMALE)).toBe(1740);
    expect(result.targetKcal).toBe(1740);
    expect(result.deltaKcal).toBe(-500);
  });

  it('proteína usa min(peso, meta) si el objetivo es bajar', () => {
    expect(
      proteinGrams({
        weightKg: 110,
        targetWeightKg: 90,
        primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      }),
    ).toBe(144);
  });

  it('actividad vacía se resuelve a LIGHT', () => {
    const result = computeEnergyTarget({
      weightKg: 90,
      heightCm: 180,
      ageYears: 30,
      sex: Sex.MALE,
      activityLevel: null,
      primaryGoal: PrimaryGoal.MAINTAIN_WEIGHT,
      scaleBmrKcal: null,
      targetWeightKg: null,
      trendPoints: [],
      now,
    });
    expect(result.activityLevel).toBe(ActivityLevel.LIGHT);
    expect(result.activityMultiplier).toBe(1.375);
    expect(result.deltaKcal).toBe(0);
  });

  it('tendencia semanal entre dos puntos en 14 días', () => {
    const trend = weeklyWeightTrend({
      now,
      points: [
        { measuredAt: new Date('2026-08-03T16:00:00.000Z'), weightKg: 92 },
        { measuredAt: new Date('2026-08-17T16:00:00.000Z'), weightKg: 90 },
      ],
    });
    expect(trend).not.toBeNull();
    expect(trend?.spanDays).toBe(14);
    expect(trend?.kgPerWeek).toBe(-1);
  });

  it('recalibra al alza si la pérdida es > 1 % del peso por semana', () => {
    const applied = applyRecalibration({
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      baseDeltaKcal: -500,
      weightKg: 90,
      trend: { kgPerWeek: -1.2, spanDays: 7 },
    });
    expect(applied).toEqual({
      deltaKcal: -300,
      recalibrationApplied: true,
    });
  });

  it('recalibra a más déficit si hay estancamiento en ≥14 días', () => {
    const applied = applyRecalibration({
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      baseDeltaKcal: -500,
      weightKg: 90,
      trend: { kgPerWeek: 0, spanDays: 14 },
    });
    expect(applied).toEqual({
      deltaKcal: -700,
      recalibrationApplied: true,
    });
  });

  it('quita el superávit si el músculo sube > 0,5 % por semana', () => {
    const applied = applyRecalibration({
      primaryGoal: PrimaryGoal.GAIN_MUSCLE,
      baseDeltaKcal: 200,
      weightKg: 80,
      trend: { kgPerWeek: 0.5, spanDays: 7 },
    });
    expect(applied).toEqual({
      deltaKcal: 0,
      recalibrationApplied: true,
    });
  });

  it('stale a los 7 días o si cambia la medición fuente', () => {
    const snapshot = {
      formulaVersion: ENERGY_TARGET_FORMULA_VERSION,
      heightCm: 180,
      ageYears: 30,
      sex: Sex.MALE,
      activityLevel: ActivityLevel.MODERATE,
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      sourceMeasurementId: 'm1',
      calculatedAt: now,
    };
    const same = {
      snapshot,
      heightCm: 180,
      ageYears: 30,
      sex: Sex.MALE,
      activityLevel: ActivityLevel.MODERATE,
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      sourceMeasurementId: 'm1',
      now,
    };
    expect(isEnergyTargetStale(same)).toBe(false);
    expect(isEnergyTargetStale({ ...same, sourceMeasurementId: 'm2' })).toBe(
      true,
    );
    expect(
      isEnergyTargetStale({
        ...same,
        now: new Date(now.getTime() + STALE_AFTER_MS),
      }),
    ).toBe(true);
  });
});
