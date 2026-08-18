import { validateMetricRange, METRIC_OCR_RANGES } from './metric-ranges';

describe('validateMetricRange', () => {
  it('acepta valores dentro de rango', () => {
    expect(validateMetricRange('weightKg', 72.4).inRange).toBe(true);
    expect(validateMetricRange('bmi', 24).inRange).toBe(true);
    expect(validateMetricRange('bodyFatPercent', 22).inRange).toBe(true);
  });

  it('marca fuera de rango en los bordes exteriores', () => {
    expect(validateMetricRange('weightKg', 19.9).inRange).toBe(false);
    expect(validateMetricRange('weightKg', 350.1).inRange).toBe(false);
    expect(validateMetricRange('basalMetabolismKcal', 400).inRange).toBe(false);
  });

  it('acepta bordes inclusive', () => {
    const w = METRIC_OCR_RANGES.weightKg;
    expect(validateMetricRange('weightKg', w.min).inRange).toBe(true);
    expect(validateMetricRange('weightKg', w.max).inRange).toBe(true);
  });
});
