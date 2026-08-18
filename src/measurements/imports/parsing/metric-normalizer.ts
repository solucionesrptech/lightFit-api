import type {
  MeasurementMetricKey,
  NormalizeMetricContext,
} from './measurement-parser.types';
import { normalizeText } from './text-normalize';

/**
 * Normaliza un valor OCR a number | null.
 * - Decimales con coma/punto.
 * - Miles con coma/punto + contexto kcal / basalMetabolismKcal → entero (1,834 → 1834).
 * - No convierte "348" en "34.8" por intuición.
 */
export function normalizeMetricValue(
  raw: string,
  context?: NormalizeMetricContext,
): number | null {
  if (raw === undefined || raw === null) {
    return null;
  }

  let text = raw.replace(/\u00a0/g, ' ').trim();
  if (text === '') {
    return null;
  }

  const unitHint = detectUnitHint(text, context);
  text = stripUnitsAndNoise(text);

  if (text === '' || !/\d/.test(text)) {
    return null;
  }

  // Espacios como miles: "1 234,5" o "1 234"
  text = text.replace(/(\d)\s+(\d{3})\b/g, '$1$2');

  const thousandsCandidate = tryParseThousands(text, unitHint, context?.metric);
  if (thousandsCandidate !== null) {
    return thousandsCandidate;
  }

  return tryParseDecimal(text);
}

function detectUnitHint(
  text: string,
  context?: NormalizeMetricContext,
): string | undefined {
  if (context?.unitHint) {
    return normalizeText(context.unitHint);
  }
  const lower = normalizeText(text);
  if (/\bkcal\b/.test(lower) || /\bcal\b/.test(lower)) {
    return 'kcal';
  }
  if (/%/.test(text)) {
    return '%';
  }
  if (/\bkg\b/.test(lower)) {
    return 'kg';
  }
  return undefined;
}

function stripUnitsAndNoise(text: string): string {
  return text
    .replace(/%/g, '')
    .replace(/\b(kcal|cal|kg|g|años|anos|years|yrs?)\b/gi, '')
    .replace(/[^\d.,\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isKcalContext(
  unitHint: string | undefined,
  metric?: MeasurementMetricKey,
): boolean {
  if (metric === 'basalMetabolismKcal') {
    return true;
  }
  return unitHint === 'kcal' || unitHint === 'cal';
}

/**
 * Miles: 1,834 o 1.834 con contexto kcal → 1834.
 * No aplica a porcentajes ni a un solo dígito tras separador (34,8).
 */
function tryParseThousands(
  text: string,
  unitHint: string | undefined,
  metric?: MeasurementMetricKey,
): number | null {
  if (!isKcalContext(unitHint, metric)) {
    return null;
  }

  const compact = text.replace(/\s/g, '');
  // N,NNN o N.NNN (exactamente 3 dígitos tras el separador, sin más decimales)
  const match = /^(-?\d{1,3})([.,])(\d{3})$/.exec(compact);
  if (!match) {
    return null;
  }

  const whole = match[1];
  const fraction = match[3];
  // Evitar tratar decimales cortos: ya exigimos 3 dígitos
  const value = Number(`${whole}${fraction}`);
  return Number.isFinite(value) ? value : null;
}

function tryParseDecimal(text: string): number | null {
  const compact = text.replace(/\s/g, '');

  // Ambos separadores: el último es decimal; el otro es miles
  if (compact.includes(',') && compact.includes('.')) {
    const lastComma = compact.lastIndexOf(',');
    const lastDot = compact.lastIndexOf('.');
    if (lastComma > lastDot) {
      // 1.234,56
      const normalized = compact.replace(/\./g, '').replace(',', '.');
      return toFiniteNumber(normalized);
    }
    // 1,234.56
    const normalized = compact.replace(/,/g, '');
    return toFiniteNumber(normalized);
  }

  if (compact.includes(',')) {
    // Una sola coma: decimal (34,8) — no asumir miles sin contexto kcal
    const parts = compact.split(',');
    if (parts.length !== 2) {
      return null;
    }
    const normalized = `${parts[0]}.${parts[1]}`;
    return toFiniteNumber(normalized);
  }

  return toFiniteNumber(compact);
}

function toFiniteNumber(raw: string): number | null {
  if (raw === '' || raw === '-' || raw === '.') {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return null;
  }
  return value;
}
