import { validateConfirmImportBody } from './confirm-import.validation';

describe('validateConfirmImportBody', () => {
  const validMetrics = {
    weightKg: 72.4,
    bmi: 24.1,
    bodyFatPercent: 22.5,
    muscleMassKg: 48.2,
    bodyWaterPercent: 55,
    proteinPercent: 16.2,
    boneMassKg: 2.8,
    visceralFatLevel: 8,
    basalMetabolismKcal: 1450,
    bodyAgeYears: 35,
  };

  it('acepta body válido', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-07-09',
      metrics: validMetrics,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.measurementDate).toBe('2026-07-09');
      expect(result.value.measuredAt.toISOString()).toBe(
        '2026-07-09T12:00:00.000Z',
      );
      expect(result.value.metrics.weightKg).toBe(72.4);
    }
  });

  it('exige measurementDate', () => {
    const result = validateConfirmImportBody({
      measurementDate: '',
      metrics: validMetrics,
    });
    expect(result.ok).toBe(false);
  });

  it('exige weightKg y no convierte vacío en 0', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-07-09',
      metrics: { ...validMetrics, weightKg: '', bmi: '' },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.details.some((d) => d.includes('weightKg'))).toBe(
        true,
      );
    }
  });

  it('string vacío en métrica opcional → null', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-07-09',
      metrics: { ...validMetrics, bodyAgeYears: '' },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.metrics.bodyAgeYears).toBeNull();
    }
  });

  it('rechaza clave no permitida', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-07-09',
      metrics: { ...validMetrics, heartRateBpm: 70 },
    });
    expect(result.ok).toBe(false);
  });

  it('rechaza fecha imposible', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-02-31',
      metrics: validMetrics,
    });
    expect(result.ok).toBe(false);
  });

  it('rechaza fuera de rango', () => {
    const result = validateConfirmImportBody({
      measurementDate: '2026-07-09',
      metrics: { ...validMetrics, weightKg: 10 },
    });
    expect(result.ok).toBe(false);
  });
});
