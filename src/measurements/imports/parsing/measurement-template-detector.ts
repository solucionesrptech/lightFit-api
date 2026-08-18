import type { DetectedTemplate } from './measurement-parser.types';
import type { MeasurementTemplate } from './measurement-template';
import {
  MI_FITNESS_TEMPLATE,
  ZEPP_LIFE_TEMPLATE,
} from './measurement-templates';
import { containsNormalizedPhrase, normalizeText } from './text-normalize';

const STRONG_SIGNAL_SCORE = 10;
const SECONDARY_SIGNAL_SCORE = 3;
const WEAK_SIGNAL_SCORE = 1;

/** Mínimo para aceptar una plantilla con señal fuerte. */
const STRONG_THRESHOLD = STRONG_SIGNAL_SCORE;

/**
 * Varias señales secundarias sin nombre de app.
 * 2 secundarias = 6; exigimos al menos 2 (score >= 6).
 */
const SECONDARY_ONLY_THRESHOLD = SECONDARY_SIGNAL_SCORE * 2;

/** Estados de tarjeta Mi Fitness (línea completa). */
const MI_STATUS_CARD_LABELS = new Set(['high', 'good', 'standard']);

function scoreTemplate(
  textNorm: string,
  template: MeasurementTemplate,
  sourceText: string,
): { score: number; strongHits: number; secondaryHits: number } {
  let score = 0;
  let strongHits = 0;
  let secondaryHits = 0;

  for (const signal of template.strongSignals) {
    if (containsNormalizedPhrase(textNorm, signal)) {
      score += STRONG_SIGNAL_SCORE;
      strongHits += 1;
    }
  }
  for (const signal of template.secondarySignals) {
    if (containsNormalizedPhrase(textNorm, signal)) {
      score += SECONDARY_SIGNAL_SCORE;
      secondaryHits += 1;
    }
  }
  for (const signal of template.weakSignals) {
    if (containsNormalizedPhrase(textNorm, signal)) {
      score += WEAK_SIGNAL_SCORE;
    }
  }

  // Mi Fitness: combinación de tarjetas High/Good/Standard cuenta como 1 secundaria.
  if (template.key === 'XIAOMI_S400_MI_FITNESS') {
    const statusCards = countMiStatusCards(sourceText);
    if (statusCards >= 2) {
      score += SECONDARY_SIGNAL_SCORE;
      secondaryHits += 1;
    }
  }

  return { score, strongHits, secondaryHits };
}

function countMiStatusCards(sourceText: string): number {
  const lines = sourceText
    .split(/\r?\n/)
    .map((l) => normalizeText(l))
    .filter((l) => l.length > 0);
  let count = 0;
  for (const line of lines) {
    if (MI_STATUS_CARD_LABELS.has(line)) {
      count += 1;
    }
  }
  return count;
}

function guessScaleModel(textNorm: string): string | null {
  if (textNorm.includes('s400') || textNorm.includes('xiaomi s400')) {
    return 'S400';
  }
  if (
    textNorm.includes('body composition scale 2') ||
    textNorm.includes('mi body composition scale 2')
  ) {
    return 'Mi Body Composition Scale 2';
  }
  return null;
}

/**
 * Detección determinista de plantilla. No clasifica solo por Peso/IMC/Grasa.
 */
export function detectMeasurementTemplate(
  sourceText: string,
): DetectedTemplate {
  const textNorm = normalizeText(sourceText);
  const scaleModel = guessScaleModel(textNorm);

  const mi = scoreTemplate(textNorm, MI_FITNESS_TEMPLATE, sourceText);
  const zepp = scoreTemplate(textNorm, ZEPP_LIFE_TEMPLATE, sourceText);

  const miAcceptStrong = mi.strongHits > 0 && mi.score >= STRONG_THRESHOLD;
  const miAcceptSecondaryOnly =
    mi.strongHits === 0 &&
    mi.secondaryHits >= 2 &&
    mi.score >= SECONDARY_ONLY_THRESHOLD;

  const miAccept = miAcceptStrong || miAcceptSecondaryOnly;

  const zeppAcceptStrong =
    zepp.strongHits > 0 && zepp.score >= STRONG_THRESHOLD;
  const zeppAcceptSecondaryOnly =
    zepp.strongHits === 0 &&
    zepp.secondaryHits >= 2 &&
    zepp.score >= SECONDARY_ONLY_THRESHOLD;

  const zeppAccept = zeppAcceptStrong || zeppAcceptSecondaryOnly;

  if (miAccept && !zeppAccept) {
    return {
      key: MI_FITNESS_TEMPLATE.key,
      brand: MI_FITNESS_TEMPLATE.brand,
      sourceApp: MI_FITNESS_TEMPLATE.sourceApp,
      scaleModel,
      score: mi.score,
    };
  }

  if (zeppAccept && !miAccept) {
    return {
      key: ZEPP_LIFE_TEMPLATE.key,
      brand: ZEPP_LIFE_TEMPLATE.brand,
      sourceApp: ZEPP_LIFE_TEMPLATE.sourceApp,
      scaleModel,
      score: zepp.score,
    };
  }

  if (miAccept && zeppAccept) {
    if (mi.score > zepp.score) {
      return {
        key: MI_FITNESS_TEMPLATE.key,
        brand: MI_FITNESS_TEMPLATE.brand,
        sourceApp: MI_FITNESS_TEMPLATE.sourceApp,
        scaleModel,
        score: mi.score,
      };
    }
    if (zepp.score > mi.score) {
      return {
        key: ZEPP_LIFE_TEMPLATE.key,
        brand: ZEPP_LIFE_TEMPLATE.brand,
        sourceApp: ZEPP_LIFE_TEMPLATE.sourceApp,
        scaleModel,
        score: zepp.score,
      };
    }
    // Empate: UNKNOWN (conservador)
  }

  return {
    key: 'UNKNOWN',
    brand: 'UNKNOWN',
    sourceApp: 'UNKNOWN',
    scaleModel,
    score: Math.max(mi.score, zepp.score),
  };
}
