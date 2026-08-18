import type { MeasurementMetricKey } from './measurement-parser.types';
import type { MeasurementTemplate } from './measurement-template';

const CORE_EXPECTED: MeasurementMetricKey[] = [
  'weightKg',
  'bmi',
  'bodyFatPercent',
  'muscleMassKg',
  'bodyWaterPercent',
  'proteinPercent',
  'boneMassKg',
  'visceralFatLevel',
  'basalMetabolismKcal',
];

/** Aliases comunes ES/EN (claves ya normalizadas: lowercase, sin acentos). */
const SHARED_ALIASES: Record<string, MeasurementMetricKey> = {
  peso: 'weightKg',
  weight: 'weightKg',
  imc: 'bmi',
  bmi: 'bmi',
  'grasa corporal': 'bodyFatPercent',
  'body fat': 'bodyFatPercent',
  bodyfat: 'bodyFatPercent',
  'masa muscular': 'muscleMassKg',
  'muscle mass': 'muscleMassKg',
  musculo: 'muscleMassKg',
  muscle: 'muscleMassKg',
  'agua corporal': 'bodyWaterPercent',
  'body water': 'bodyWaterPercent',
  'nivel de agua': 'bodyWaterPercent',
  proteina: 'proteinPercent',
  proteinas: 'proteinPercent',
  protein: 'proteinPercent',
  'masa osea': 'boneMassKg',
  'bone mass': 'boneMassKg',
  'grasa visceral': 'visceralFatLevel',
  'visceral fat': 'visceralFatLevel',
  'metabolismo basal': 'basalMetabolismKcal',
  'basal metabolism': 'basalMetabolismKcal',
  bmr: 'basalMetabolismKcal',
  'edad corporal': 'bodyAgeYears',
  'body age': 'bodyAgeYears',
  'edad metabolica': 'bodyAgeYears',
};

/**
 * Etiquetas reales de captura Mi Fitness (EN).
 * No mapear: body water mass, protein mass, bone mineral %, muscle %, etc.
 */
const MI_FITNESS_ALIASES: Record<string, MeasurementMetricKey> = {
  ...SHARED_ALIASES,
  'body fat percentage': 'bodyFatPercent',
  'protein percentage': 'proteinPercent',
  'visceral fat rating': 'visceralFatLevel',
  'basal metabolic rate': 'basalMetabolismKcal',
  'bone mineral content': 'boneMassKg',
};

export const MI_FITNESS_TEMPLATE: MeasurementTemplate = {
  key: 'XIAOMI_S400_MI_FITNESS',
  brand: 'XIAOMI',
  sourceApp: 'MI_FITNESS',
  strongSignals: ['mi fitness', 'mifitness', 'mi fit'],
  secondarySignals: [
    'body score',
    'body composition',
    'body type',
    'weight suggestion',
    'compared to 7 days ago',
  ],
  weakSignals: ['s400', 'xiaomi s400'],
  labelAliases: { ...MI_FITNESS_ALIASES },
  expectedMetrics: [...CORE_EXPECTED, 'bodyAgeYears'],
};

export const ZEPP_LIFE_TEMPLATE: MeasurementTemplate = {
  key: 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE',
  brand: 'XIAOMI',
  sourceApp: 'ZEPP_LIFE',
  strongSignals: ['zepp life', 'zepplife'],
  secondarySignals: [
    'puntuacion corporal',
    'complexion fisica',
    'alcanzaste objetivos',
    'elementos no alcanzaron los objetivos',
  ],
  weakSignals: [],
  labelAliases: {
    ...SHARED_ALIASES,
    // Aliases reales de captura Zepp (ya cubiertos en SHARED; explicitados por claridad)
    'nivel de agua': 'bodyWaterPercent',
    proteinas: 'proteinPercent',
    musculo: 'muscleMassKg',
  },
  // Zepp Life / Mi Body Composition Scale 2 no muestra Edad corporal en capturas reales.
  expectedMetrics: [...CORE_EXPECTED],
};

export const MEASUREMENT_TEMPLATES: MeasurementTemplate[] = [
  MI_FITNESS_TEMPLATE,
  ZEPP_LIFE_TEMPLATE,
];

export function findTemplateByKey(
  key: MeasurementTemplate['key'],
): MeasurementTemplate | null {
  return MEASUREMENT_TEMPLATES.find((t) => t.key === key) ?? null;
}
