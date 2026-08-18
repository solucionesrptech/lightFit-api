import type { OcrErrorCode } from './ocr-errors';

/** Orden default aprobado para OCR Gemini. */
export const DEFAULT_GEMINI_MODELS: readonly string[] = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

/** Máximo de llamadas generateContent por read() (models.list no cuenta). */
export const MAX_GENERATE_CONTENT_ATTEMPTS = 8;

const NON_VISION_NAME_RE =
  /(tts|native-audio|live|veo|imagen|image-generation)/i;

/**
 * Precedencia exacta:
 * OCR_GEMINI_MODELS > GEMINI_MODEL > lista default completa.
 * CSV vacío o solo espacios → ausente.
 */
export function resolveConfiguredGeminiModels(input: {
  ocrGeminiModels?: string | null;
  geminiModel?: string | null;
}): string[] {
  const fromList = parseModelCsv(input.ocrGeminiModels);
  if (fromList !== null) {
    return fromList;
  }
  const single = input.geminiModel?.trim();
  if (single !== undefined && single.length > 0) {
    return [single];
  }
  return [...DEFAULT_GEMINI_MODELS];
}

export function parseModelCsv(raw: string | null | undefined): string[] | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (raw.trim() === '') {
    return null;
  }
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) {
    return null;
  }
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const part of parts) {
    if (seen.has(part)) {
      continue;
    }
    seen.add(part);
    ordered.push(part);
  }
  return ordered;
}

export function normalizeListedModelName(name: string): string {
  return name.replace(/^models\//, '').trim();
}

/**
 * Filtra tras models.list 200: debe estar listado, soportar generateContent
 * y no ser familia claramente no OCR-visión.
 */
export function filterModelsAgainstList(
  configured: string[],
  listed: ReadonlyArray<{
    name: string;
    supportedGenerationMethods?: string[];
  }>,
): string[] {
  const byName = new Map<string, { methods: string[] }>();
  for (const entry of listed) {
    const id = normalizeListedModelName(entry.name);
    byName.set(id, {
      methods: entry.supportedGenerationMethods ?? [],
    });
  }

  const result: string[] = [];
  for (const id of configured) {
    const meta = byName.get(id);
    if (!meta) {
      continue;
    }
    if (!meta.methods.includes('generateContent')) {
      continue;
    }
    if (NON_VISION_NAME_RE.test(id)) {
      continue;
    }
    result.push(id);
  }
  return result;
}

export type RateLimitKind = 'rpd' | 'rpm_tpm' | 'unknown';

export function classifyRateLimitBody(
  body: string,
  retryAfterHeader: string | null,
): RateLimitKind {
  const text = body.toLowerCase();
  if (
    /rpd|per\s*day|daily\s*quota|quota.*day|day.*quota|generations?\s*per\s*day/.test(
      text,
    )
  ) {
    return 'rpd';
  }
  if (
    retryAfterHeader !== null &&
    retryAfterHeader.trim() !== '' &&
    Number.isFinite(Number(retryAfterHeader))
  ) {
    return 'rpm_tpm';
  }
  if (/rpm|tpm|rate[\s_-]*limit|too many requests|quota/.test(text)) {
    return 'rpm_tpm';
  }
  return 'unknown';
}

export function parseRetryAfterMs(
  retryAfterHeader: string | null,
): number | null {
  if (retryAfterHeader === null || retryAfterHeader.trim() === '') {
    return null;
  }
  const asInt = Number(retryAfterHeader.trim());
  if (Number.isInteger(asInt) && asInt >= 0) {
    return Math.min(asInt * 1000, 5_000);
  }
  return null;
}

export type GenerateFailureAction =
  | { type: 'next_model'; reason: string }
  | { type: 'retry_same'; reason: string; delayMs: number }
  | {
      type: 'stop';
      code: OcrErrorCode;
      message: string;
      reason: string;
    };

export type FailureBucket =
  'not_found' | 'quota' | 'timeout' | 'server' | 'other';

/**
 * Clasifica un fallo de generateContent (sin body sensible en el reason).
 */
export function classifyGenerateContentFailure(input: {
  status: number | null;
  body: string;
  retryAfterHeader: string | null;
  isTimeout: boolean;
  sameModelRetryUsed: boolean;
}): GenerateFailureAction {
  if (input.isTimeout) {
    if (!input.sameModelRetryUsed) {
      return { type: 'retry_same', reason: 'timeout', delayMs: 0 };
    }
    return { type: 'next_model', reason: 'timeout' };
  }

  const status = input.status;
  if (status === null) {
    if (!input.sameModelRetryUsed) {
      return { type: 'retry_same', reason: 'network', delayMs: 0 };
    }
    return { type: 'next_model', reason: 'network' };
  }

  if (status === 401 || status === 403) {
    return {
      type: 'stop',
      code: 'OCR_HTTP_ERROR',
      message: 'El proveedor OCR rechazó la autenticación',
      reason: 'auth',
    };
  }

  if (status === 400) {
    return {
      type: 'stop',
      code: 'OCR_HTTP_ERROR',
      message: 'El proveedor OCR rechazó la solicitud',
      reason: 'bad_request',
    };
  }

  if (isSafetyBlocked(input.body)) {
    return {
      type: 'stop',
      code: 'OCR_HTTP_ERROR',
      message: 'El proveedor OCR bloqueó el contenido por seguridad',
      reason: 'safety',
    };
  }

  if (status === 404) {
    return { type: 'next_model', reason: 'not_found' };
  }

  if (status === 429) {
    const kind = classifyRateLimitBody(input.body, input.retryAfterHeader);
    if (kind === 'rpd') {
      return { type: 'next_model', reason: 'rpd' };
    }
    if (!input.sameModelRetryUsed) {
      const retryAfterMs = parseRetryAfterMs(input.retryAfterHeader);
      const delayMs = kind === 'rpm_tpm' ? (retryAfterMs ?? 250) : 250;
      return {
        type: 'retry_same',
        reason: kind === 'rpm_tpm' ? 'rpm_tpm' : 'rate_limit_unknown',
        delayMs,
      };
    }
    return {
      type: 'next_model',
      reason: kind === 'rpm_tpm' ? 'rpm_tpm' : 'rate_limit_unknown',
    };
  }

  if (status === 500 || status === 503) {
    if (!input.sameModelRetryUsed) {
      return { type: 'retry_same', reason: 'server_error', delayMs: 0 };
    }
    return { type: 'next_model', reason: 'server_error' };
  }

  return {
    type: 'stop',
    code: 'OCR_HTTP_ERROR',
    message: `Proveedor OCR respondió HTTP ${String(status)}`,
    reason: 'http_other',
  };
}

export function isSafetyBlocked(body: string): boolean {
  const text = body.toLowerCase();
  return (
    text.includes('"finishreason":"safety"') ||
    text.includes('"finish_reason":"safety"') ||
    text.includes('blockreason') ||
    text.includes('blockedreason') ||
    (text.includes('promptfeedback') && text.includes('block'))
  );
}

export function bucketFromReason(reason: string): FailureBucket {
  if (reason === 'not_found') {
    return 'not_found';
  }
  if (
    reason === 'rpd' ||
    reason === 'rpm_tpm' ||
    reason === 'rate_limit_unknown'
  ) {
    return 'quota';
  }
  if (reason === 'timeout') {
    return 'timeout';
  }
  if (reason === 'server_error' || reason === 'network') {
    return 'server';
  }
  return 'other';
}

/**
 * Elige el código final cuando se agotan modelos/intentos.
 */
export function resolveExhaustedError(buckets: readonly FailureBucket[]): {
  code: OcrErrorCode;
  message: string;
} {
  if (buckets.length === 0) {
    return {
      code: 'OCR_HTTP_ERROR',
      message: 'No se pudo leer la captura',
    };
  }
  const allNotFound = buckets.every((b) => b === 'not_found');
  if (allNotFound) {
    return {
      code: 'OCR_MODEL_UNAVAILABLE',
      message: 'Ningún modelo OCR disponible para esta cuenta',
    };
  }
  const allQuota = buckets.every((b) => b === 'quota');
  if (allQuota) {
    return {
      code: 'OCR_QUOTA_EXCEEDED',
      message: 'Cuota del proveedor OCR agotada o no disponible',
    };
  }
  const allTimeout = buckets.every((b) => b === 'timeout');
  if (allTimeout) {
    return {
      code: 'OCR_TIMEOUT',
      message: 'Tiempo de espera agotado al llamar al proveedor OCR',
    };
  }
  const allServer = buckets.every((b) => b === 'server');
  if (allServer) {
    return {
      code: 'OCR_HTTP_ERROR',
      message: 'El proveedor OCR no está disponible temporalmente',
    };
  }
  // Preferencia: si hubo algún not_found dominante con mixto, mirar mayoría
  const counts = countBuckets(buckets);
  if (
    counts.quota >= counts.not_found &&
    counts.quota >= counts.timeout &&
    counts.quota >= counts.server
  ) {
    return {
      code: 'OCR_QUOTA_EXCEEDED',
      message: 'Cuota del proveedor OCR agotada o no disponible',
    };
  }
  if (counts.not_found >= counts.timeout && counts.not_found >= counts.server) {
    return {
      code: 'OCR_MODEL_UNAVAILABLE',
      message: 'Ningún modelo OCR disponible para esta cuenta',
    };
  }
  if (counts.timeout >= counts.server) {
    return {
      code: 'OCR_TIMEOUT',
      message: 'Tiempo de espera agotado al llamar al proveedor OCR',
    };
  }
  return {
    code: 'OCR_HTTP_ERROR',
    message: 'El proveedor OCR no está disponible temporalmente',
  };
}

function countBuckets(
  buckets: readonly FailureBucket[],
): Record<FailureBucket, number> {
  const counts: Record<FailureBucket, number> = {
    not_found: 0,
    quota: 0,
    timeout: 0,
    server: 0,
    other: 0,
  };
  for (const b of buckets) {
    counts[b] += 1;
  }
  return counts;
}

export type SleepFn = (ms: number) => Promise<void>;

export async function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}
