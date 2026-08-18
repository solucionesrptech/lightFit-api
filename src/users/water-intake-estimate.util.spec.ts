import {
  HOT_WEATHER_ML,
  MAX_ACTIVITY_ML,
  MAX_TOTAL_ML,
  MIN_TOTAL_ML,
  ML_PER_ACTIVITY_MINUTE,
  ML_PER_KG,
  WATER_INTAKE_FORMULA_VERSION,
  estimateWaterIntakeMl,
  isValidWaterIntakeInput,
} from './water-intake-estimate.util';

describe('water-intake-estimate.util', () => {
  it('calcula base weightKg * 33', () => {
    const result = estimateWaterIntakeMl({
      weightKg: 70,
      activityMinutes: 0,
      hotWeather: false,
    });
    expect(result.totalMl).toBe(70 * ML_PER_KG);
    expect(result.formulaVersion).toBe(WATER_INTAKE_FORMULA_VERSION);
  });

  it('suma actividad y aplica tope 1000 ml', () => {
    const withActivity = estimateWaterIntakeMl({
      weightKg: 70,
      activityMinutes: 30,
      hotWeather: false,
    });
    expect(withActivity.totalMl).toBe(
      70 * ML_PER_KG + 30 * ML_PER_ACTIVITY_MINUTE,
    );

    const capped = estimateWaterIntakeMl({
      weightKg: 70,
      activityMinutes: 200,
      hotWeather: false,
    });
    expect(capped.totalMl).toBe(70 * ML_PER_KG + MAX_ACTIVITY_ML);
  });

  it('suma clima caluroso', () => {
    const result = estimateWaterIntakeMl({
      weightKg: 70,
      activityMinutes: 0,
      hotWeather: true,
    });
    expect(result.totalMl).toBe(70 * ML_PER_KG + HOT_WEATHER_ML);
  });

  it('aplica límite mínimo y máximo', () => {
    expect(
      estimateWaterIntakeMl({
        weightKg: 20,
        activityMinutes: 0,
        hotWeather: false,
      }).totalMl,
    ).toBe(MIN_TOTAL_ML);

    expect(
      estimateWaterIntakeMl({
        weightKg: 150,
        activityMinutes: 200,
        hotWeather: true,
      }).totalMl,
    ).toBe(MAX_TOTAL_ML);
  });

  it('valida entradas', () => {
    expect(
      isValidWaterIntakeInput({
        weightKg: 70,
        activityMinutes: 0,
        hotWeather: false,
      }),
    ).toBe(true);
    expect(
      isValidWaterIntakeInput({
        weightKg: 0,
        activityMinutes: 0,
        hotWeather: false,
      }),
    ).toBe(false);
    expect(
      isValidWaterIntakeInput({
        weightKg: 70,
        activityMinutes: -1,
        hotWeather: false,
      }),
    ).toBe(false);
  });
});
