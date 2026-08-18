import { detectMeasurementTemplate } from './measurement-template-detector';

describe('detectMeasurementTemplate', () => {
  it('detecta Mi Fitness con señales suficientes', () => {
    const text = `
Mi Fitness
Peso 72.4 kg
IMC 24.1
Grasa corporal 22.5%
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.sourceApp).toBe('MI_FITNESS');
  });

  it('detecta Mi Fitness sin nombre de app con varias señales secundarias EN', () => {
    const text = `
111.2 kg
High
Increase by 0.4kg compared to 7 days ago
Body score
72
Body composition
Body type
Overweight
Weight suggestion
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.sourceApp).toBe('MI_FITNESS');
  });

  it('una sola señal secundaria Mi Fitness no basta', () => {
    const text = `
Body score
72
Weight 111.2 kg
BMI 38.4
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('UNKNOWN');
  });

  it('no detecta Mi Fitness solo por BMI / muscle mass / body water', () => {
    const text = `
BMI 38.4
Muscle mass 55.2 kg
Body water 48.1%
Body fat 32.0%
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('UNKNOWN');
  });

  it('detecta Zepp Life con "Zepp Life"', () => {
    const text = `
Zepp Life
Peso 108.3
IMC 37.4
Grasa corporal 49.1%
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
    expect(result.sourceApp).toBe('ZEPP_LIFE');
  });

  it('detecta Zepp sin nombre de app si hay varias señales secundarias', () => {
    const text = `
Puntuación corporal 60
Complexión física Sobrepeso
Alcanzaste objetivos de peso
elementos no alcanzaron los objetivos
Peso 108.3
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
  });

  it('devuelve UNKNOWN cuando solo hay métricas genéricas', () => {
    const text = `
Peso 72.4 kg
IMC 24.1
Grasa corporal 22%
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('UNKNOWN');
  });

  it('no clasifica Zepp con una sola señal secundaria', () => {
    const text = `
Puntuación corporal 60
Peso 108.3
IMC 37.4
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('UNKNOWN');
  });

  it('no clasifica solo por S400 sin Mi Fitness', () => {
    const text = `
Xiaomi S400
Peso 70 kg
BMI 22
`;
    const result = detectMeasurementTemplate(text);
    expect(result.key).toBe('UNKNOWN');
  });
});
