import { parseXiaomiMeasurement } from './xiaomi-measurement.parser';

const ZEPP_SAMPLE = `
Zepp Life
Peso 108.3
IMC 37.4
Grasa corporal 49.1% Muy alto
Nivel de agua 38.0%
Proteínas 13.0%
Músculo 60.40kg
Masa ósea 3.20kg
Metabolismo basal 1,834 kcal
Grasa visceral 16 Alto
Puntuación corporal 60
Complexión física Sobrepeso
`;

const MI_FITNESS_ES = `
Mi Fitness
Fecha 15/07/2026
Peso 72,4 kg
IMC 24,1
Grasa corporal 22,5 %
Masa muscular 48,2 kg
Agua corporal 55,0 %
Proteína 16,2 %
Masa ósea 2,8 kg
Grasa visceral 8
Metabolismo basal 1450 kcal
Edad corporal 35
`;

const MI_FITNESS_EN = `
Mi Fitness
Weight 70.5 kg
BMI 23.2
Body fat 18.1%
Muscle mass 50.0 kg
Body water 54.0%
Protein 17.0%
Bone mass 3.1 kg
Visceral fat 6
Basal metabolism 1600 kcal
Body age 30
`;

/**
 * OCR real cacheado de captura Mi Fitness EN (Gemini).
 * Deltas inline (↑ 0.1), composición valor→etiqueta extranjera, gráfico Body type.
 */
const MI_FITNESS_EN_REAL_LAYOUT = `
r
roberto peña
07/12/2026 21:24

111.2 kg
High
Increase in 0.4kg compared to 7 days ago

Body score
74 Points

It is recommended to control dietary intake, reduce high-fat and high-calorie food intake, and increase exercise gradually.

36.3 ↑ 0.1
BMI
High

34.1 %
Body fat percentage
High

Body composition

49.4 kg
Body water mass

37.9 kg
Fat mass

3.8 kg
Bone mineral content

19.3 kg
Protein mass

69.5 kg ↑ 0.4
Muscle mass
Good

62.5 % ↑ 0.1
Muscle percentage
Good

44.4 % ↓ 1.1
Body water
Good

17.4 % ↑ 1.2
Protein percentage
Over

3.4 % ↓ 0.1
Bone mineral percentage
Standard

35.4 kg ↓ 1.1
Skeletal muscle mass
Standard

21 ↑ 1
Visceral fat rating
Dangerous

1953 Kcal ↑ 6
Basal metabolic rate
Over

1
Estimated waist-to-hip ratio
Over

41 years old
Body age

73.3 kg ↑ 0.3
Fat-free body weight

84 bpm
Heart rate
Standard

Body type

Athletic
Overweight
Obese

25.0
18.5
BMI

Body fat percentage
10%
20%

Weight suggestions

Standard weight:
66.5 kg

Weight control:
-44.7 kg
`;

/**
 * Variante real de Gemini OCR (job NEEDS_REVIEW):
 * - valor con chevron de detalle: "34.1% >"
 * - etiqueta partida: "Body fat" / "percentage"
 * - "62.5%" es Muscle percentage (no grasa)
 */
const MI_FITNESS_EN_GEMINI_OCR = `
r roberto peña
07/12/2026 21:24

111.2 kg

High
Increase in 0.4kg compared to 7 days ago

Body score
74 Points
It is recommended to control dietary intake, reduce high-fat and high-calorie food intake, and increase exercise gradually.

36.3 ↑0.1
BMI
High

34.1% >
Body fat
percentage
High

Body composition
49.4 kg
Body water mass
37.9 kg
Fat mass
3.8 kg
Bone mineral content
19.3 kg
Protein mass

69.5 kg ↑0.4
Muscle mass
Good

62.5% ↑0.1
Muscle percentage
Good

44.4% ↓1.1
Body water
Good

17.4% ↑1.2
Protein percentage
Over

3.4% ↓0.1
Bone mineral percentage
Standard

35.4 kg ↓1.1
Skeletal muscle mass
Standard

21 ↑1
Visceral fat rating
Dangerous

1953 Kcal ↑6
Basal metabolic rate
Over

1
Estimated waist-to-hip ratio
Over

41 years old
Body age

73.3 kg ↑0.3
Fat-free body weight

84 bpm
Heart rate
Standard

Body type
Athletic
`;

describe('parseXiaomiMeasurement — Zepp Life', () => {
  it('parsea captura representativa con métricas reales', () => {
    const result = parseXiaomiMeasurement(ZEPP_SAMPLE);
    expect(result.template.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
    expect(result.metrics.weightKg).toBe(108.3);
    expect(result.metrics.bmi).toBe(37.4);
    expect(result.metrics.bodyFatPercent).toBe(49.1);
    expect(result.metrics.bodyWaterPercent).toBe(38);
    expect(result.metrics.proteinPercent).toBe(13);
    expect(result.metrics.muscleMassKg).toBe(60.4);
    expect(result.metrics.boneMassKg).toBe(3.2);
    expect(result.metrics.basalMetabolismKcal).toBe(1834);
    expect(result.metrics.visceralFatLevel).toBe(16);
    expect(result.fieldsNeedingReview).not.toContain('weightKg');
    // Clasificaciones no deben aparecer como métricas ni romper valores
    expect(result.warnings).not.toContain('CONFLICTING_VALUES:bodyFatPercent');
  });

  it('parsea captura parcial', () => {
    const result = parseXiaomiMeasurement(`
Zepp Life
Peso 90.0
IMC 30.0
`);
    expect(result.template.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
    expect(result.metrics.weightKg).toBe(90);
    expect(result.metrics.bmi).toBe(30);
    expect(result.metrics.bodyFatPercent).toBeNull();
    expect(result.fieldsNeedingReview).toContain('bodyFatPercent');
  });

  it('soporta etiqueta y valor en líneas consecutivas', () => {
    const result = parseXiaomiMeasurement(`
Zepp Life
Peso
108.3
Grasa corporal
49.1%
Muy alto
`);
    expect(result.metrics.weightKg).toBe(108.3);
    expect(result.metrics.bodyFatPercent).toBe(49.1);
  });

  it('soporta valor y luego etiqueta Peso (layout hero Zepp real)', () => {
    const ocrRaw = `C

cirma

Puntuación corporal

46

Progreso: -2.20kg
09/07 09:42 p.m.

125.9 kg
Peso

Robusto
Complexión física

6 elementos no alcanzaron los objetivos

IMC 43.5
Muy alto

Grasa corporal 49.1 %
Alto

Nivel de agua 36.3 %
Insuficiente

Proteínas 11.6 %
Insuficiente

Metabolismo basal 1,834 kcalcanzaste los objetivos

Grasa visceral 14
Alta

Alcanzaste 2 objetivos

Músculo 60.40 kg
Bueno

Masa ósea 3.67 kg
Normal

Zepp Life`;
    const result = parseXiaomiMeasurement(ocrRaw, { referenceYear: 2026 });
    expect(result.template.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
    expect(result.measurementDate).toBe('2026-07-09');
    expect(result.warnings).toContain('YEAR_INFERRED:2026');
    expect(result.warnings).not.toContain('MISSING_DATE');
    expect(result.metrics.weightKg).toBe(125.9);
    expect(result.metrics.bmi).toBe(43.5);
    expect(result.metrics.bodyFatPercent).toBe(49.1);
    expect(result.metrics.bodyWaterPercent).toBe(36.3);
    expect(result.metrics.proteinPercent).toBe(11.6);
    expect(result.metrics.basalMetabolismKcal).toBe(1834);
    expect(result.metrics.visceralFatLevel).toBe(14);
    expect(result.metrics.muscleMassKg).toBe(60.4);
    expect(result.metrics.boneMassKg).toBe(3.67);
    expect(result.metrics.bodyAgeYears).toBeNull();
    expect(result.fieldsNeedingReview).not.toContain('weightKg');
    expect(result.fieldsNeedingReview).not.toContain('bodyAgeYears');
    expect(
      result.warnings.some(
        (w) => w.includes('bodyAgeYears') || w.includes('BODY_AGE'),
      ),
    ).toBe(false);
  });

  it('fecha DMY con espacios en p. m. → año inferido', () => {
    const result = parseXiaomiMeasurement(
      `
Zepp Life
09/07 09:42 p. m.
Peso 108.3
IMC 37.4
`,
      { referenceYear: 2026 },
    );
    expect(result.measurementDate).toBe('2026-07-09');
    expect(result.warnings).toContain('YEAR_INFERRED:2026');
  });

  it('fecha DMY con hora 24h → año inferido', () => {
    const result = parseXiaomiMeasurement(
      `
Zepp Life
09/07 21:42
Peso 108.3
IMC 37.4
`,
      { referenceYear: 2026 },
    );
    expect(result.measurementDate).toBe('2026-07-09');
    expect(result.warnings).toContain('YEAR_INFERRED:2026');
  });

  it('fecha completa con año → conserva año sin YEAR_INFERRED', () => {
    const result = parseXiaomiMeasurement(
      `
Zepp Life
09/07/2025 09:42 p.m.
Peso 108.3
IMC 37.4
`,
      { referenceYear: 2026 },
    );
    expect(result.measurementDate).toBe('2025-07-09');
    expect(result.warnings).not.toContain('YEAR_INFERRED:2026');
    expect(result.warnings.some((w) => w.startsWith('YEAR_INFERRED:'))).toBe(
      false,
    );
  });

  it('fecha DMY imposible → null + AMBIGUOUS_DATE', () => {
    const result = parseXiaomiMeasurement(
      `
Zepp Life
32/13 09:42 p.m.
Peso 108.3
IMC 37.4
`,
      { referenceYear: 2026 },
    );
    expect(result.measurementDate).toBeNull();
    expect(result.warnings).toContain('AMBIGUOUS_DATE');
    expect(result.warnings).not.toContain('MISSING_DATE');
    expect(result.warnings.some((w) => w.startsWith('YEAR_INFERRED:'))).toBe(
      false,
    );
  });

  it('Zepp sin fecha → null + MISSING_DATE (no inventa hoy)', () => {
    const result = parseXiaomiMeasurement(
      `
Zepp Life
Peso 108.3
IMC 37.4
`,
      { referenceYear: 2026 },
    );
    expect(result.measurementDate).toBeNull();
    expect(result.warnings).toContain('MISSING_DATE');
    expect(result.measurementDate).not.toBe('2026-07-09');
    const today = new Date().toISOString().slice(0, 10);
    expect(result.measurementDate).not.toBe(today);
  });

  it('Zepp Life sin Edad corporal no la marca para revisión', () => {
    const result = parseXiaomiMeasurement(`
Zepp Life
Peso 108.3
IMC 37.4
Grasa corporal 49.1%
Nivel de agua 38.0%
Proteínas 13.0%
Músculo 60.40kg
Masa ósea 3.20kg
Metabolismo basal 1,834 kcal
Grasa visceral 16
`);
    expect(result.template.key).toBe('XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE');
    expect(result.metrics.bodyAgeYears).toBeNull();
    expect(result.fieldsNeedingReview).not.toContain('bodyAgeYears');
    expect(result.warnings.join(' ')).not.toMatch(/bodyAge|edad corporal/i);
  });

  it('UNKNOWN con warnings cuando no hay evidencia de plantilla', () => {
    const result = parseXiaomiMeasurement(`
Peso 80 kg
IMC 25
`);
    expect(result.template.key).toBe('UNKNOWN');
    expect(result.warnings).toContain('TEMPLATE_UNKNOWN');
  });
});

describe('parseXiaomiMeasurement — Mi Fitness', () => {
  it('parsea captura completa en español', () => {
    const result = parseXiaomiMeasurement(MI_FITNESS_ES, {
      referenceYear: 2026,
    });
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.weightKg).toBe(72.4);
    expect(result.metrics.bmi).toBe(24.1);
    expect(result.metrics.bodyFatPercent).toBe(22.5);
    expect(result.metrics.muscleMassKg).toBe(48.2);
    expect(result.metrics.bodyWaterPercent).toBe(55);
    expect(result.metrics.proteinPercent).toBe(16.2);
    expect(result.metrics.boneMassKg).toBe(2.8);
    expect(result.metrics.visceralFatLevel).toBe(8);
    expect(result.metrics.basalMetabolismKcal).toBe(1450);
    expect(result.metrics.bodyAgeYears).toBe(35);
    expect(result.measurementDate).toBe('2026-07-15');
    expect(result.warnings.some((w) => w.startsWith('YEAR_INFERRED:'))).toBe(
      false,
    );
    expect(result.warnings).not.toContain('MISSING_DATE');
  });

  it('Mi Fitness no interpreta DD/MM sin año como fecha Zepp', () => {
    const result = parseXiaomiMeasurement(
      `
Mi Fitness
09/07 09:42 p.m.
Peso 72,4 kg
IMC 24,1
Grasa corporal 22,5 %
Masa muscular 48,2 kg
Agua corporal 55,0 %
Proteína 16,2 %
Masa ósea 2,8 kg
Grasa visceral 8
Metabolismo basal 1450 kcal
Edad corporal 35
`,
      { referenceYear: 2026 },
    );
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.measurementDate).toBeNull();
    expect(result.warnings.some((w) => w.startsWith('YEAR_INFERRED:'))).toBe(
      false,
    );
    expect(result.warnings).not.toContain('MISSING_DATE');
  });

  it('parsea captura completa en inglés', () => {
    const result = parseXiaomiMeasurement(MI_FITNESS_EN);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.weightKg).toBe(70.5);
    expect(result.metrics.bodyFatPercent).toBe(18.1);
    expect(result.metrics.bodyAgeYears).toBe(30);
  });

  it('parsea layout real EN sin "Mi Fitness": peso hero y body age', () => {
    const result = parseXiaomiMeasurement(MI_FITNESS_EN_REAL_LAYOUT);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.weightKg).toBe(111.2);
    expect(result.metrics.bmi).toBe(36.3);
    expect(result.metrics.bodyFatPercent).toBe(34.1);
    expect(result.metrics.muscleMassKg).toBe(69.5);
    expect(result.metrics.bodyWaterPercent).toBe(44.4);
    expect(result.metrics.proteinPercent).toBe(17.4);
    expect(result.metrics.boneMassKg).toBe(3.8);
    expect(result.metrics.visceralFatLevel).toBe(21);
    expect(result.metrics.basalMetabolismKcal).toBe(1953);
    expect(result.metrics.bodyAgeYears).toBe(41);
    expect(result.measurementDate).toBe('2026-07-12');
    expect(result.warnings).not.toContain('CONFLICTING_VALUES:weightKg');
    expect(result.warnings).not.toContain('CONFLICTING_VALUES:bmi');
    expect(result.warnings).not.toContain('CONFLICTING_VALUES:bodyFatPercent');
    expect(result.fieldsNeedingReview).not.toContain('weightKg');
    expect(result.fieldsNeedingReview).not.toContain('bmi');
    expect(result.fieldsNeedingReview).not.toContain('bodyFatPercent');
    expect(result.fieldsNeedingReview).not.toContain('bodyAgeYears');
  });

  it('parsea OCR Gemini real: chevron "34.1% >" y etiqueta partida Body fat / percentage', () => {
    const result = parseXiaomiMeasurement(MI_FITNESS_EN_GEMINI_OCR);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.bodyFatPercent).toBe(34.1);
    expect(result.metrics.bodyFatPercent).not.toBe(62.5);
    expect(result.metrics.muscleMassKg).toBe(69.5);
    expect(result.metrics.bmi).toBe(36.3);
    expect(result.fieldsNeedingReview).not.toContain('bodyFatPercent');
    expect(result.warnings).not.toContain('CONFLICTING_VALUES:bodyFatPercent');
  });

  it('acepta chevron tipográfico › en línea de valor sin contaminar Muscle percentage', () => {
    const result = parseXiaomiMeasurement(`
Body score
74 Points
36.3
BMI
High
34.1% ›
Body fat
percentage
High
Body composition
69.5 kg
Muscle mass
Good
62.5%
Muscle percentage
Good
44.4%
Body water
Good
`);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.bodyFatPercent).toBe(34.1);
    expect(result.metrics.muscleMassKg).toBe(69.5);
    expect(result.metrics.bodyWaterPercent).toBe(44.4);
    expect(result.fieldsNeedingReview).not.toContain('bodyFatPercent');
  });

  it('no toma protein mass / fat mass / deltas / eje del gráfico como métricas', () => {
    const result = parseXiaomiMeasurement(MI_FITNESS_EN_REAL_LAYOUT);
    expect(result.metrics.proteinPercent).toBe(17.4);
    expect(result.metrics.proteinPercent).not.toBe(19.3);
    expect(result.metrics.boneMassKg).toBe(3.8);
    expect(result.metrics.boneMassKg).not.toBe(19.3);
    expect(result.metrics.bmi).not.toBe(0.1);
    expect(result.metrics.bmi).not.toBe(25);
    expect(result.metrics.bmi).not.toBe(18.5);
    expect(result.metrics.weightKg).not.toBe(66.5);
    expect(result.metrics.weightKg).not.toBe(0.4);
    expect(result.metrics.bodyFatPercent).not.toBe(10);
  });

  it('no toma 0.4 kg de comparación como peso', () => {
    const result = parseXiaomiMeasurement(`
Body score
70
Body composition
111.2 kg
High
Increase by 0.4kg compared to 7 days ago
BMI 38.4
`);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.weightKg).toBe(111.2);
  });

  it('conflicto de peso hero si hay dos candidatos kg plausibles distintos', () => {
    const result = parseXiaomiMeasurement(`
Body score
70
Body composition
120.0 kg
111.2 kg
High
Increase by 0.4kg compared to 7 days ago
`);
    expect(result.template.key).toBe('XIAOMI_S400_MI_FITNESS');
    expect(result.metrics.weightKg).toBeNull();
    expect(result.warnings).toContain('CONFLICTING_VALUES:weightKg');
    expect(result.fieldsNeedingReview).toContain('weightKg');
  });

  it('conserva valor fuera de rango y lo marca para revisión', () => {
    const result = parseXiaomiMeasurement(`
Mi Fitness
Peso 500 kg
IMC 24
`);
    expect(result.metrics.weightKg).toBe(500);
    expect(result.warnings).toContain('OUT_OF_RANGE:weightKg');
    expect(result.fieldsNeedingReview).toContain('weightKg');
  });

  it('marca conflicto cuando hay valores distintos para la misma métrica', () => {
    const result = parseXiaomiMeasurement(`
Mi Fitness
Peso 72 kg
Peso 80 kg
`);
    expect(result.metrics.weightKg).toBeNull();
    expect(result.warnings).toContain('CONFLICTING_VALUES:weightKg');
    expect(result.fieldsNeedingReview).toContain('weightKg');
  });

  it('fecha ambigua → null + warning', () => {
    const result = parseXiaomiMeasurement(`
Mi Fitness
Fecha 32/13/2026
Peso 70 kg
`);
    expect(result.measurementDate).toBeNull();
    expect(result.warnings).toContain('AMBIGUOUS_DATE');
  });

  it('sin fecha → null sin warning de fecha', () => {
    const result = parseXiaomiMeasurement(`
Mi Fitness
Peso 70 kg
`);
    expect(result.measurementDate).toBeNull();
    expect(result.warnings).not.toContain('AMBIGUOUS_DATE');
  });

  it('no usa fecha actual como fallback', () => {
    const result = parseXiaomiMeasurement(`
Mi Fitness
Peso 70 kg
Body age 30
`);
    expect(result.measurementDate).toBeNull();
    const today = new Date().toISOString().slice(0, 10);
    expect(result.measurementDate).not.toBe(today);
  });
});
