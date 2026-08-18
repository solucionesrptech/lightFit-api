import { normalizeMetricValue } from './metric-normalizer';

describe('normalizeMetricValue', () => {
  it('acepta punto decimal', () => {
    expect(normalizeMetricValue('108.3')).toBe(108.3);
  });

  it('acepta coma decimal', () => {
    expect(normalizeMetricValue('108,3')).toBe(108.3);
  });

  it('acepta porcentaje', () => {
    expect(normalizeMetricValue('34.8 %')).toBe(34.8);
    expect(normalizeMetricValue('34,8%')).toBe(34.8);
  });

  it('acepta kilogramos', () => {
    expect(normalizeMetricValue('3.7 kg')).toBe(3.7);
    expect(normalizeMetricValue('60.40kg')).toBe(60.4);
  });

  it('tolera espacios', () => {
    expect(normalizeMetricValue('  72.4  ')).toBe(72.4);
  });

  it('interpreta 1,834 kcal como miles → 1834', () => {
    expect(
      normalizeMetricValue('1,834 kcal', {
        metric: 'basalMetabolismKcal',
        unitHint: 'kcal',
      }),
    ).toBe(1834);
    expect(normalizeMetricValue('1,834 kcal')).toBe(1834);
  });

  it('no trata 34,8% como miles', () => {
    expect(normalizeMetricValue('34,8%')).toBe(34.8);
  });

  it('no inventa decimales en enteros', () => {
    expect(normalizeMetricValue('348')).toBe(348);
  });

  it('devuelve null para valor inválido', () => {
    expect(normalizeMetricValue('')).toBeNull();
    expect(normalizeMetricValue('abc')).toBeNull();
    expect(normalizeMetricValue('Muy alto')).toBeNull();
  });
});
