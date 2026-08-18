import type {
  MeasurementMetricKey,
  ParsedMeasurement,
} from './measurement-parser.types';
import { MEASUREMENT_METRIC_KEYS } from './measurement-parser.types';
import { detectMeasurementTemplate } from './measurement-template-detector';
import type { MeasurementTemplate } from './measurement-template';
import {
  findTemplateByKey,
  MI_FITNESS_TEMPLATE,
  ZEPP_LIFE_TEMPLATE,
} from './measurement-templates';
import { normalizeMetricValue } from './metric-normalizer';
import { validateMetricRange } from './metric-ranges';
import { normalizeText } from './text-normalize';

/** Clasificaciones textuales tras el valor — no son métricas. */
const LEVEL_LABELS = new Set([
  'muy alto',
  'alto',
  'alta',
  'insuficiente',
  'bueno',
  'buena',
  'normal',
  'muy bajo',
  'bajo',
  'baja',
  'estandar',
  'standard',
  'high',
  'low',
  'very high',
  'very low',
  'excellent',
  'good',
  'poor',
  'robusto',
  'ideal',
  'over',
  'dangerous',
  'keep it up',
]);

/**
 * Sufijos que desambiguán un alias corto hacia otra métrica (fuera de contrato
 * o distinta). Evita p.ej. "protein" → "protein mass".
 */
const ALIAS_FORBIDDEN_AFTER: Record<string, string[]> = {
  protein: ['mass'],
  proteina: ['masa'],
  'body water': ['mass'],
  'agua corporal': ['masa'],
  muscle: ['percentage', 'percent', '%'],
  musculo: ['porcentaje'],
  weight: ['control', 'suggestion', 'standard'],
  peso: ['control', 'sugerencia', 'estandar', 'ideal'],
  'bone mass': ['percentage', 'percent', '%'],
  'masa osea': ['porcentaje'],
  'body fat': ['mass'],
  'grasa corporal': ['masa'],
};

const VALUE_LINE_RE =
  /^[+-]?\d[\d\s.,]*(?:\s*(?:%|kg|g|kcal|cal|años|anos|years|yrs?))?(?:\s*[↑↓]\s*[+-]?\d[\d.,]*)?$/i;

/** Flechas / deltas de tile Mi Fitness: "↑ 0.1", "0.4", "+0.3" sin unidad. */
const DELTA_ARROW_RE = /^[↑↓]\s*[+-]?\d[\d.,]*$/;
const DELTA_SIGNED_RE = /^[+-]\d[\d.,]*$/;
/** Delta inline en la misma línea OCR: "36.3 ↑ 0.1", "69.5 kg ↑ 0.4". */
const INLINE_DELTA_RE = /\s*[↑↓⬆⬇]\s*[+-]?\d[\d.,]*\s*$/u;
/**
 * Chevron / affordance de detalle Mi Fitness en la misma línea del valor:
 * "34.1% >", "34.1 % ›".
 */
const TRAILING_UI_CHROME_RE = /\s*[>›»→▸]+\s*$/u;

/**
 * Secciones posteriores al grid de métricas (gráfico Body type, sugerencias).
 * Tras ellas BMI/grasa del eje no son mediciones.
 */
const MI_FITNESS_METRIC_STOP_SECTIONS = [
  'body type',
  'weight suggestions',
  'weight suggestion',
  'disclaimer',
];

type RawHit = { metric: MeasurementMetricKey; raw: string };

function emptyMetrics(): Record<MeasurementMetricKey, number | null> {
  const metrics = {} as Record<MeasurementMetricKey, number | null>;
  for (const key of MEASUREMENT_METRIC_KEYS) {
    metrics[key] = null;
  }
  return metrics;
}

function addReview(
  set: Set<MeasurementMetricKey>,
  key: MeasurementMetricKey,
): void {
  set.add(key);
}

function isLevelLabel(line: string): boolean {
  const n = normalizeText(line);
  return LEVEL_LABELS.has(n);
}

function lineHasUnit(line: string): boolean {
  return /(?:%|\bkg\b|\bg\b|\bkcal\b|\bcal\b|\baños\b|\banos\b|\byears?\b|\byrs?\b)/i.test(
    line,
  );
}

/**
 * Deltas de progreso en tiles (↑ 0.1 / 0.4 sin unidad tras un valor).
 * No confundir con visceral 21 o BMI 36.3.
 */
function isProgressDeltaLine(
  line: string,
  prevLine: string | undefined,
): boolean {
  const trimmed = line.trim();
  if (trimmed === '' || isLevelLabel(trimmed)) {
    return false;
  }
  if (DELTA_ARROW_RE.test(trimmed) || DELTA_SIGNED_RE.test(trimmed)) {
    return true;
  }
  if (lineHasUnit(trimmed)) {
    return false;
  }
  if (!isValueLine(trimmed)) {
    return false;
  }
  const value = normalizeMetricValue(trimmed, {});
  if (value === null || Math.abs(value) >= 20) {
    return false;
  }
  // Número pequeño sin unidad solo es delta si la línea anterior era un valor
  if (!prevLine) {
    return false;
  }
  return (
    isValueLine(prevLine) ||
    isBodyAgeValueLine(prevLine) ||
    lineHasUnit(prevLine)
  );
}

function isValueLine(line: string): boolean {
  const trimmed = stripValueDecorators(line);
  if (trimmed === '' || isLevelLabel(trimmed)) {
    return false;
  }
  return VALUE_LINE_RE.test(trimmed);
}

/** Quita chevron de detalle Mi Fitness al final ("34.1% >"). */
function stripTrailingUiChrome(line: string): string {
  return line.replace(TRAILING_UI_CHROME_RE, '').trim();
}

/**
 * Normaliza una línea de valor: chevron UI + deltas inline.
 * Orden: chrome primero para que "34.1% >" y "36.3 ↑0.1" sigan siendo valores.
 */
function stripValueDecorators(line: string): string {
  return stripInlineDelta(stripTrailingUiChrome(line.trim()));
}

/** Quita "↑ 0.1" / "↓ 1.1" al final de una línea de valor (también sin flecha). */
function stripInlineDelta(line: string): string {
  let cleaned = line.replace(INLINE_DELTA_RE, '').trim();
  // "69.5 kg 0.4" o "36.3 0.1" (OCR sin glifo de flecha)
  const trailing = /^(.*?)\s+[+-]?(\d+[.,]?\d*)\s*$/.exec(cleaned);
  if (trailing) {
    const head = trailing[1];
    const tail = Number(trailing[2].replace(',', '.'));
    if (
      Number.isFinite(tail) &&
      Math.abs(tail) < 20 &&
      (lineHasUnit(head) || VALUE_LINE_RE.test(head))
    ) {
      cleaned = head.trim();
    }
  }
  return cleaned;
}

function valueRawFromLine(line: string): string {
  return stripTrailingLevelLabel(stripValueDecorators(line));
}

function aliasAllowedAfter(alias: string, afterAliasNorm: string): boolean {
  if (afterAliasNorm === '' || afterAliasNorm === ' ') {
    return true;
  }
  if (!afterAliasNorm.startsWith(' ')) {
    return false;
  }
  const forbidden = ALIAS_FORBIDDEN_AFTER[alias];
  if (!forbidden) {
    return true;
  }
  const rest = afterAliasNorm.trim();
  for (const word of forbidden) {
    if (rest === word || rest.startsWith(`${word} `)) {
      return false;
    }
  }
  return true;
}

function findAliasForLabel(
  labelNorm: string,
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
): { alias: string; metric: MeasurementMetricKey } | null {
  for (const entry of aliases) {
    if (labelNorm === entry.alias) {
      return entry;
    }
  }
  return null;
}

function buildAliasList(
  template: MeasurementTemplate | null,
): Array<{ alias: string; metric: MeasurementMetricKey }> {
  const map: Record<string, MeasurementMetricKey> = {
    ...MI_FITNESS_TEMPLATE.labelAliases,
    ...ZEPP_LIFE_TEMPLATE.labelAliases,
    ...(template?.labelAliases ?? {}),
  };
  return Object.entries(map)
    .map(([alias, metric]) => ({ alias, metric }))
    .sort((a, b) => b.alias.length - a.alias.length);
}

function extractSameLine(
  line: string,
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
): RawHit | null {
  const norm = normalizeText(line);
  for (const { alias, metric } of aliases) {
    if (!norm.startsWith(alias)) {
      continue;
    }
    const afterAliasNorm = norm.slice(alias.length);
    if (!aliasAllowedAfter(alias, afterAliasNorm)) {
      continue;
    }

    const rest = stripTrailingLevelLabel(
      sliceOriginalAfterNormalizedPrefix(line, alias),
    );
    if (rest === '' || !/\d/.test(rest) || !looksLikeValueFragment(rest)) {
      continue;
    }
    return { metric, raw: rest };
  }
  return null;
}

/**
 * Devuelve el sufijo de `line` tras un prefijo cuya forma normalizada es `aliasNorm`.
 */
function sliceOriginalAfterNormalizedPrefix(
  line: string,
  aliasNorm: string,
): string {
  const tokens = line.trim().split(/\s+/);
  let built = '';
  let i = 0;
  while (i < tokens.length) {
    const piece = normalizeText(tokens[i]);
    built = built === '' ? piece : `${built} ${piece}`;
    i += 1;
    if (built === aliasNorm) {
      return tokens.slice(i).join(' ');
    }
    if (built.length > aliasNorm.length) {
      return '';
    }
  }
  return '';
}

function stripTrailingLevelLabel(rest: string): string {
  const parts = rest.trim().split(/\s+/);
  while (parts.length > 1) {
    const last = parts[parts.length - 1];
    const lastTwo =
      parts.length >= 2
        ? normalizeText(`${parts[parts.length - 2]} ${last}`)
        : '';
    if (LEVEL_LABELS.has(normalizeText(last))) {
      parts.pop();
      continue;
    }
    if (LEVEL_LABELS.has(lastTwo)) {
      parts.pop();
      parts.pop();
      continue;
    }
    break;
  }
  return parts.join(' ');
}

function looksLikeValueFragment(rest: string): boolean {
  const cleaned = stripTrailingLevelLabel(rest);
  return /\d/.test(cleaned) && !/^[a-záéíóúüñ]+$/i.test(cleaned.trim());
}

function extractHits(
  sourceText: string,
  template: MeasurementTemplate | null,
): RawHit[] {
  const aliases = buildAliasList(template);
  const allLines = sourceText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Mi Fitness: el gráfico Body type / Weight suggestions reutiliza BMI y grasa
  const lines =
    template?.key === 'XIAOMI_S400_MI_FITNESS'
      ? clipMiFitnessMetricLines(allLines)
      : allLines;

  const hits: RawHit[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prev = i > 0 ? lines[i - 1] : undefined;

    if (isLevelLabel(line) || isProgressDeltaLine(line, prev)) {
      continue;
    }

    const bodyAgeHit = extractBodyAgeHit(line, lines[i + 1], aliases);
    if (bodyAgeHit) {
      hits.push(bodyAgeHit.hit);
      if (bodyAgeHit.consumeNext) {
        i += 1;
      }
      continue;
    }

    // "41 years old" / "Body age" (valor → etiqueta)
    if (isBodyAgeValueLine(line)) {
      const labelSpan = findNextAliasLabelSpan(
        lines,
        i + 1,
        aliases,
        'bodyAgeYears',
      );
      if (labelSpan) {
        hits.push({
          metric: 'bodyAgeYears',
          raw: extractBodyAgeRaw(line),
        });
        i = labelSpan.endIndex;
        continue;
      }
    }

    const same = extractSameLine(line, aliases);
    if (same) {
      hits.push({
        metric: same.metric,
        raw: valueRawFromLine(same.raw),
      });
      continue;
    }

    // Etiqueta sola (o partida en 2 líneas) → valor en la siguiente
    const labelSpan = findAliasSpanAt(lines, i, aliases);
    if (labelSpan) {
      const valueIdx = findNextValueIndex(
        lines,
        labelSpan.endIndex + 1,
        labelSpan.metric,
      );
      if (valueIdx !== null) {
        const rawLine = lines[valueIdx];
        hits.push({
          metric: labelSpan.metric,
          raw:
            labelSpan.metric === 'bodyAgeYears'
              ? extractBodyAgeRaw(rawLine)
              : valueRawFromLine(rawLine),
        });
        i = valueIdx;
        if (lines[i + 1] && isLevelLabel(lines[i + 1])) {
          i += 1;
        }
      }
      continue;
    }

    // Valor → [delta] → etiqueta (tiles Mi Fitness / hero Zepp)
    // Layout real Gemini: "49.4 kg" / "Body water mass" — no enlazar a alias posterior.
    if (isValueLine(line)) {
      if (nextSignificantIsForeignLabel(lines, i + 1)) {
        continue;
      }
      const nextLabel = findNextAliasLabelSpan(lines, i + 1, aliases);
      if (nextLabel) {
        hits.push({
          metric: nextLabel.metric,
          raw: valueRawFromLine(line),
        });
        i = nextLabel.endIndex;
        if (lines[i + 1] && isLevelLabel(lines[i + 1])) {
          i += 1;
        }
      }
    }
  }

  if (template?.key === 'XIAOMI_S400_MI_FITNESS') {
    // Hero weight usa líneas completas (antes del clip de Body type)
    hits.push(...extractMiFitnessHeroWeight(allLines, aliases));
  }

  return hits;
}

function clipMiFitnessMetricLines(lines: string[]): string[] {
  const stopAt = lines.findIndex((line) => {
    const n = normalizeText(line);
    return MI_FITNESS_METRIC_STOP_SECTIONS.some(
      (section) => n === section || n.startsWith(`${section} `),
    );
  });
  if (stopAt <= 0) {
    return lines;
  }
  return lines.slice(0, stopAt);
}

function nextSignificantIsForeignLabel(lines: string[], from: number): boolean {
  const limit = Math.min(lines.length, from + 3);
  for (let j = from; j < limit; j += 1) {
    const line = lines[j];
    const prev = j > 0 ? lines[j - 1] : undefined;
    if (isLevelLabel(line) || isProgressDeltaLine(line, prev)) {
      continue;
    }
    return isForeignMetricLabel(line);
  }
  return false;
}

/**
 * Etiquetas reales fuera del contrato que "poseen" el valor siguiente
 * (no deben enlazarse al alias posterior).
 */
const FOREIGN_METRIC_LABELS = [
  'fat mass',
  'protein mass',
  'body water mass',
  'bone mineral percentage',
  'muscle percentage',
  'skeletal muscle mass',
  'fat-free body weight',
  'fat free body weight',
  'heart rate',
  'standard weight',
  'weight control',
  'fat control',
  'muscle control',
  'weight suggestion',
  'ideal weight',
  'estimated subcutaneous fat',
  'estimated healthy weight loss',
  'estimated waist-to-hip ratio',
];

function isForeignMetricLabel(line: string): boolean {
  const n = normalizeText(line);
  return FOREIGN_METRIC_LABELS.some(
    (label) => n === label || n.startsWith(`${label} `),
  );
}

/** Busca la siguiente línea de valor, saltando solo deltas (máx. 2 líneas). */
function findNextValueIndex(
  lines: string[],
  from: number,
  metric: MeasurementMetricKey,
): number | null {
  const limit = Math.min(lines.length, from + 2);
  for (let j = from; j < limit; j += 1) {
    const line = lines[j];
    const prev = j > 0 ? lines[j - 1] : undefined;
    // Level labels van DESPUÉS del valor en tiles; no saltarlos para robar el siguiente tile
    if (isLevelLabel(line)) {
      return null;
    }
    if (isProgressDeltaLine(line, prev)) {
      continue;
    }
    if (metric === 'bodyAgeYears' && isBodyAgeValueLine(line)) {
      return j;
    }
    if (isValueLine(line)) {
      return j;
    }
    return null;
  }
  return null;
}

/**
 * Busca etiqueta de alias tras un valor, saltando deltas y level labels.
 * Prefiere alias de dos líneas ("Body fat" + "percentage") cuando es más específico.
 * Si `onlyMetric` está definido, solo acepta esa métrica.
 */
function findNextAliasLabelSpan(
  lines: string[],
  from: number,
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
  onlyMetric?: MeasurementMetricKey,
): { metric: MeasurementMetricKey; endIndex: number } | null {
  const limit = Math.min(lines.length, from + 3);
  for (let j = from; j < limit; j += 1) {
    const line = lines[j];
    const prev = j > 0 ? lines[j - 1] : undefined;
    if (isLevelLabel(line) || isProgressDeltaLine(line, prev)) {
      continue;
    }
    const span = findAliasSpanAt(lines, j, aliases, onlyMetric);
    if (span) {
      return span;
    }
    return null;
  }
  return null;
}

/**
 * Alias en una línea, o uniendo con la siguiente si forma un alias más largo
 * (p. ej. "Body fat" + "percentage" → body fat percentage).
 */
function findAliasSpanAt(
  lines: string[],
  index: number,
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
  onlyMetric?: MeasurementMetricKey,
): { metric: MeasurementMetricKey; endIndex: number } | null {
  const single = findAliasForLabel(normalizeText(lines[index]), aliases);
  let best: {
    alias: string;
    metric: MeasurementMetricKey;
    endIndex: number;
  } | null = null;
  if (single && (onlyMetric === undefined || single.metric === onlyMetric)) {
    best = { alias: single.alias, metric: single.metric, endIndex: index };
  }

  const nextLine = index + 1 < lines.length ? lines[index + 1] : undefined;
  if (nextLine !== undefined) {
    const nextPrev = lines[index];
    if (
      !isLevelLabel(nextLine) &&
      !isProgressDeltaLine(nextLine, nextPrev) &&
      !isValueLine(nextLine) &&
      !isBodyAgeValueLine(nextLine)
    ) {
      const joined = normalizeText(`${lines[index]} ${nextLine}`);
      const longer = findAliasForLabel(joined, aliases);
      if (
        longer &&
        (onlyMetric === undefined || longer.metric === onlyMetric) &&
        (!best || longer.alias.length > best.alias.length)
      ) {
        best = {
          alias: longer.alias,
          metric: longer.metric,
          endIndex: index + 1,
        };
      }
    }
  }

  if (!best) {
    return null;
  }
  return { metric: best.metric, endIndex: best.endIndex };
}

/**
 * Peso hero Mi Fitness:
 *   111.2 kg
 *   High
 *   Increase by 0.4kg compared to 7 days ago
 * Solo para plantilla MI_FITNESS; no toma deltas ni otras masas en kg.
 * Si hay varios candidatos distintos → varios hits → CONFLICTING_VALUES.
 */
function extractMiFitnessHeroWeight(
  lines: string[],
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
): RawHit[] {
  const compareIdx = lines.findIndex((line) => {
    const n = normalizeText(line);
    return (
      n.includes('compared to 7 days ago') ||
      n.includes('compared to 7 day') ||
      (n.includes('compared to') && n.includes('day'))
    );
  });
  if (compareIdx < 0) {
    return [];
  }

  const candidates: number[] = [];
  const candidateRaws: string[] = [];

  for (let i = compareIdx - 1; i >= 0 && i >= compareIdx - 6; i -= 1) {
    const line = lines[i];
    const n = normalizeText(line);

    if (isLevelLabel(line)) {
      continue;
    }
    if (
      n.includes('increase by') ||
      n.includes('increase in') ||
      n.includes('decrease by') ||
      n.includes('decrease in') ||
      n.includes('changed by')
    ) {
      continue;
    }
    if (
      n.includes('weight control') ||
      n.includes('weight suggestion') ||
      n.includes('fat mass') ||
      n.includes('fat free') ||
      n.includes('fat-free') ||
      n.includes('muscle mass') ||
      n.includes('bone mass')
    ) {
      continue;
    }
    // Línea ya etiquetada como otra métrica (muscle mass, fat mass, etc.)
    if (extractSameLine(line, aliases)) {
      continue;
    }
    if (n.includes('muscle') || n.includes('fat') || n.includes('bone')) {
      continue;
    }
    if (!/\bkg\b/i.test(line)) {
      continue;
    }
    if (!isValueLine(line) && !/^[+-]?\d[\d\s.,]*\s*kg$/i.test(line.trim())) {
      continue;
    }

    const value = normalizeMetricValue(line, {
      metric: 'weightKg',
      unitHint: 'kg',
    });
    // Excluir deltas pequeños; el peso corporal suele estar en el rango OCR
    if (value === null || value < 20 || value > 350) {
      continue;
    }
    candidates.push(value);
    candidateRaws.push(line.trim());
  }

  if (candidates.length === 0) {
    return [];
  }

  const unique = [...new Set(candidates.map((v) => roundForCompare(v)))];
  if (unique.length > 1) {
    const seen = new Set<number>();
    const conflictHits: RawHit[] = [];
    for (let i = 0; i < candidates.length; i += 1) {
      const key = roundForCompare(candidates[i]);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      conflictHits.push({ metric: 'weightKg', raw: candidateRaws[i] });
    }
    return conflictHits;
  }

  // Candidato más cercano a la frase de comparación (primero en el scan inverso)
  return [{ metric: 'weightKg', raw: candidateRaws[0] }];
}

function isBodyAgeValueLine(line: string): boolean {
  return /\b\d{1,3}\s*years?\s*old\b/i.test(line.trim());
}

function extractBodyAgeRaw(line: string): string {
  const m = /\b(\d{1,3})\s*years?\s*old\b/i.exec(line);
  if (m) {
    return m[1];
  }
  return stripTrailingLevelLabel(line.trim());
}

function extractBodyAgeHit(
  line: string,
  nextLine: string | undefined,
  aliases: Array<{ alias: string; metric: MeasurementMetricKey }>,
): { hit: RawHit; consumeNext: boolean } | null {
  const norm = normalizeText(line);
  const bodyAgeAlias = aliases.find((a) => a.metric === 'bodyAgeYears');
  if (!bodyAgeAlias) {
    return null;
  }

  // "Body age 41 years old" o "Body age 41"
  if (norm.startsWith(bodyAgeAlias.alias)) {
    const after = sliceOriginalAfterNormalizedPrefix(line, bodyAgeAlias.alias);
    if (isBodyAgeValueLine(after) || /\b\d{1,3}\b/.test(after)) {
      return {
        hit: { metric: 'bodyAgeYears', raw: extractBodyAgeRaw(after || line) },
        consumeNext: false,
      };
    }
    if (nextLine && isBodyAgeValueLine(nextLine)) {
      return {
        hit: { metric: 'bodyAgeYears', raw: extractBodyAgeRaw(nextLine) },
        consumeNext: true,
      };
    }
  }

  // Solo "41 years old" con "Body age" en la línea anterior se maneja en el loop
  // vía aliasHit. Aquí: "Body age" exacto ya cubierto arriba.

  return null;
}

function resolveHits(hits: RawHit[]): {
  metrics: Record<MeasurementMetricKey, number | null>;
  warnings: string[];
  review: Set<MeasurementMetricKey>;
} {
  const grouped = new Map<MeasurementMetricKey, number[]>();
  const warnings: string[] = [];
  const review = new Set<MeasurementMetricKey>();

  for (const hit of hits) {
    const unitHint =
      hit.metric === 'basalMetabolismKcal'
        ? 'kcal'
        : hit.metric === 'bodyFatPercent' ||
            hit.metric === 'bodyWaterPercent' ||
            hit.metric === 'proteinPercent'
          ? '%'
          : hit.metric === 'weightKg' ||
              hit.metric === 'muscleMassKg' ||
              hit.metric === 'boneMassKg'
            ? 'kg'
            : undefined;

    const value = normalizeMetricValue(hit.raw, {
      metric: hit.metric,
      unitHint,
    });
    if (value === null) {
      continue;
    }
    const list = grouped.get(hit.metric) ?? [];
    list.push(value);
    grouped.set(hit.metric, list);
  }

  const metrics = emptyMetrics();

  for (const key of MEASUREMENT_METRIC_KEYS) {
    const values = grouped.get(key);
    if (!values || values.length === 0) {
      continue;
    }
    const unique = [...new Set(values.map((v) => roundForCompare(v)))];
    if (unique.length > 1) {
      metrics[key] = null;
      warnings.push(`CONFLICTING_VALUES:${key}`);
      addReview(review, key);
      continue;
    }
    const value = values[0];
    metrics[key] = value;
    const range = validateMetricRange(key, value);
    if (!range.inRange) {
      warnings.push(`OUT_OF_RANGE:${key}`);
      addReview(review, key);
    }
    if (key === 'bodyAgeYears' && !Number.isInteger(value)) {
      warnings.push(`NON_INTEGER_BODY_AGE`);
      addReview(review, key);
    }
  }

  return { metrics, warnings, review };
}

function roundForCompare(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export type ExtractMeasurementDateOptions = {
  preferMdy?: boolean;
  /**
   * Solo Zepp Life: permite DD/MM sin año (no aplicar a otras fuentes).
   * Requiere referenceYear.
   */
  allowYearlessDmy?: boolean;
  /** Año provisional cuando allowYearlessDmy (inyectado; no leer new Date aquí). */
  referenceYear?: number;
};

/**
 * Extrae fecha solo con patrón claro. Sin fallback a "hoy" ni a fecha de archivo.
 * La hora OCR (p. ej. 09:42 p. m.) se ignora: measurementDate es solo YYYY-MM-DD.
 */
export function extractMeasurementDate(
  sourceText: string,
  options?: ExtractMeasurementDateOptions,
): {
  date: string | null;
  warning: string | null;
} {
  const preferMdy = options?.preferMdy === true;
  const allowYearlessDmy = options?.allowYearlessDmy === true;
  const referenceYear = options?.referenceYear;

  // ISO-like YYYY-MM-DD
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(sourceText);
  if (iso) {
    const d = `${iso[1]}-${iso[2]}-${iso[3]}`;
    if (isValidIsoDate(d)) {
      return { date: d, warning: null };
    }
    return { date: null, warning: 'AMBIGUOUS_DATE' };
  }

  // YYYY/MM/DD (cabeceras Xiaomi)
  const ymd = /\b(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})\b/.exec(sourceText);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    const isoDate = `${String(year)}-${pad2(month)}-${pad2(day)}`;
    if (
      isValidIsoDate(isoDate) &&
      day >= 1 &&
      day <= 31 &&
      month >= 1 &&
      month <= 12
    ) {
      return { date: isoDate, warning: null };
    }
    return { date: null, warning: 'AMBIGUOUS_DATE' };
  }

  // EN: Jul 15, 2026 / July 15 2026 9:41 AM (cabecera Mi Fitness)
  const enMonthDayYear =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(
      sourceText,
    );
  if (enMonthDayYear) {
    const month = monthNameToNumber(enMonthDayYear[1]);
    const day = Number(enMonthDayYear[2]);
    const year = Number(enMonthDayYear[3]);
    if (month !== null) {
      const isoDate = `${String(year)}-${pad2(month)}-${pad2(day)}`;
      if (isValidIsoDate(isoDate) && day >= 1 && day <= 31) {
        return { date: isoDate, warning: null };
      }
      return { date: null, warning: 'AMBIGUOUS_DATE' };
    }
  }

  // EN: 15 Jul 2026
  const enDayMonthYear =
    /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i.exec(
      sourceText,
    );
  if (enDayMonthYear) {
    const day = Number(enDayMonthYear[1]);
    const month = monthNameToNumber(enDayMonthYear[2]);
    const year = Number(enDayMonthYear[3]);
    if (month !== null) {
      const isoDate = `${String(year)}-${pad2(month)}-${pad2(day)}`;
      if (isValidIsoDate(isoDate) && day >= 1 && day <= 31) {
        return { date: isoDate, warning: null };
      }
      return { date: null, warning: 'AMBIGUOUS_DATE' };
    }
  }

  // DD/MM/YYYY o MM/DD/YYYY (cabecera Mi Fitness EN: 07/19/2024)
  const dmy = /\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/.exec(sourceText);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    const year = Number(dmy[3]);
    let day: number;
    let month: number;
    if (b > 12 && a >= 1 && a <= 12) {
      // MM/DD/YYYY inequívoco
      month = a;
      day = b;
    } else if (a > 12 && b >= 1 && b <= 12) {
      // DD/MM/YYYY inequívoco
      day = a;
      month = b;
    } else if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      // Ambiguo: Mi Fitness EN → MDY; Zepp/ES → DMY
      if (preferMdy) {
        month = a;
        day = b;
      } else {
        day = a;
        month = b;
      }
    } else {
      return { date: null, warning: 'AMBIGUOUS_DATE' };
    }
    const isoDate = `${String(year)}-${pad2(month)}-${pad2(day)}`;
    if (
      isValidIsoDate(isoDate) &&
      day >= 1 &&
      day <= 31 &&
      month >= 1 &&
      month <= 12
    ) {
      return { date: isoDate, warning: null };
    }
    return { date: null, warning: 'AMBIGUOUS_DATE' };
  }

  // Zepp Life: DD/MM sin año (+ hora opcional). Solo `/` o `-` (no `.`: evita 43.5, 2.20).
  if (allowYearlessDmy && typeof referenceYear === 'number') {
    const yearlessDmy =
      /\b(\d{1,2})[/-](\d{1,2})(?![0-9./-])(?:\s+(\d{1,2}):(\d{2})(?:\s*([ap])\.?\s*m\.?)?)?/i.exec(
        sourceText,
      );
    if (yearlessDmy) {
      const day = Number(yearlessDmy[1]);
      const month = Number(yearlessDmy[2]);
      const isoDate = `${String(referenceYear)}-${pad2(month)}-${pad2(day)}`;
      if (
        isValidIsoDate(isoDate) &&
        day >= 1 &&
        day <= 31 &&
        month >= 1 &&
        month <= 12
      ) {
        return {
          date: isoDate,
          warning: `YEAR_INFERRED:${String(referenceYear)}`,
        };
      }
      return { date: null, warning: 'AMBIGUOUS_DATE' };
    }
  }

  // Algo que parece fecha pero no parseable
  if (/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/.test(sourceText)) {
    return { date: null, warning: 'AMBIGUOUS_DATE' };
  }

  return { date: null, warning: null };
}

function monthNameToNumber(name: string): number | null {
  const key = normalizeText(name).slice(0, 3);
  const map: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };
  return map[key] ?? null;
}

function pad2(n: number): string {
  return n < 10 ? `0${String(n)}` : String(n);
}

function isValidIsoDate(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    return false;
  }
  return d.toISOString().slice(0, 10) === iso;
}

export type ParseXiaomiMeasurementOptions = {
  /** Año de referencia para DMY sin año (Zepp). Default: año civil actual. */
  referenceYear?: number;
};

/**
 * Convierte texto OCR crudo en ParsedMeasurement tipado.
 * Puro: sin I/O, sin Prisma, sin red.
 */
export function parseXiaomiMeasurement(
  sourceText: string,
  options?: ParseXiaomiMeasurementOptions,
): ParsedMeasurement {
  const referenceYear = options?.referenceYear ?? new Date().getFullYear();
  const detected = detectMeasurementTemplate(sourceText);
  const template =
    detected.key === 'UNKNOWN' ? null : findTemplateByKey(detected.key);
  const isZeppLife = detected.key === 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE';

  const warnings: string[] = [];
  const review = new Set<MeasurementMetricKey>();

  if (detected.key === 'UNKNOWN') {
    warnings.push('TEMPLATE_UNKNOWN');
  }

  const hits = extractHits(sourceText, template);
  const resolved = resolveHits(hits);
  warnings.push(...resolved.warnings);
  for (const key of resolved.review) {
    addReview(review, key);
  }

  const expected =
    template?.expectedMetrics ??
    MEASUREMENT_METRIC_KEYS.filter((k) => k !== 'bodyAgeYears');

  for (const key of expected) {
    if (resolved.metrics[key] === null && !resolved.review.has(key)) {
      // faltante esperado (no conflicto previo)
      const hadConflict = resolved.warnings.some(
        (w) => w === `CONFLICTING_VALUES:${key}`,
      );
      if (!hadConflict) {
        addReview(review, key);
      }
    }
  }

  // Si hubo conflicto, ya está en review
  for (const key of MEASUREMENT_METRIC_KEYS) {
    if (
      resolved.warnings.includes(`CONFLICTING_VALUES:${key}`) &&
      resolved.metrics[key] === null
    ) {
      addReview(review, key);
    }
  }

  const dateResult = extractMeasurementDate(sourceText, {
    preferMdy: detected.key === 'XIAOMI_S400_MI_FITNESS',
    allowYearlessDmy: isZeppLife,
    referenceYear,
  });
  if (dateResult.warning) {
    warnings.push(dateResult.warning);
  } else if (isZeppLife && dateResult.date === null) {
    warnings.push('MISSING_DATE');
  }

  return {
    template: {
      key: detected.key,
      brand: detected.brand,
      scaleModel: detected.scaleModel,
      sourceApp: detected.sourceApp,
    },
    measurementDate: dateResult.date,
    metrics: resolved.metrics,
    warnings: [...new Set(warnings)],
    fieldsNeedingReview: [...review],
    sourceText,
  };
}
