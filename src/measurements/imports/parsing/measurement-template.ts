import type {
  MeasurementMetricKey,
  MeasurementTemplateKey,
} from './measurement-parser.types';

export type MeasurementTemplate = {
  key: MeasurementTemplateKey;
  brand: 'XIAOMI' | 'UNKNOWN';
  sourceApp: 'MI_FITNESS' | 'ZEPP_LIFE' | 'UNKNOWN';
  /** Frases normalizadas (lowercase, sin acentos) que suman score fuerte. */
  strongSignals: string[];
  /** Frases específicas del formato (no métricas genéricas). */
  secondarySignals: string[];
  /** Bonus débil (p.ej. modelo de báscula); nunca suficiente solo. */
  weakSignals: string[];
  /** Alias de etiqueta (normalizados) → métrica. */
  labelAliases: Record<string, MeasurementMetricKey>;
  /** Métricas que la plantilla espera; faltantes van a fieldsNeedingReview. */
  expectedMetrics: MeasurementMetricKey[];
};
