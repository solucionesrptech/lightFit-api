import { Injectable, Logger } from '@nestjs/common';
import { OcrError } from './ocr-errors';
import type { OcrProvider, OcrReadInput, OcrResult } from './ocr-provider';
import {
  MAX_GENERATE_CONTENT_ATTEMPTS,
  bucketFromReason,
  classifyGenerateContentFailure,
  defaultSleep,
  filterModelsAgainstList,
  resolveConfiguredGeminiModels,
  resolveExhaustedError,
  type FailureBucket,
  type SleepFn,
} from './gemini-ocr-fallback.policy';

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ERROR_BODY_CHARS = 500;
const LIST_TIMEOUT_MS = 8_000;

/**
 * Limitación pendiente: Controller → Facade → OcrProvider no transporta
 * AbortSignal de la request HTTP. Solo se aplica timeout interno OCR_TIMEOUT_MS.
 * Propagar cancelación del cliente exigiría cambiar contratos en varias capas.
 */

const OCR_PROMPT = [
  'Extract all visible text from this image exactly as shown.',
  'Do not interpret, correct, translate, or normalize any values or labels.',
  'Return only the raw text content found in the image.',
].join(' ');

type GeminiGenerateResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
};

type ListedModel = {
  name: string;
  supportedGenerationMethods?: string[];
};

export type GeminiOcrProviderDeps = {
  fetchFn?: typeof fetch;
  sleepFn?: SleepFn;
};

@Injectable()
export class GeminiOcrProvider implements OcrProvider {
  readonly name = 'gemini';
  private readonly logger = new Logger(GeminiOcrProvider.name);
  private readonly apiKey: string;
  private readonly configuredModels: string[];
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly sleepFn: SleepFn;
  private listedModelsCache: ListedModel[] | null = null;
  private listedModelsFetchedOk = false;

  constructor(deps: GeminiOcrProviderDeps = {}) {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      throw new OcrError(
        'OCR_CONFIG',
        'GEMINI_API_KEY es obligatoria cuando se usa GeminiOcrProvider',
      );
    }
    this.apiKey = key;
    this.configuredModels = resolveConfiguredGeminiModels({
      ocrGeminiModels: process.env.OCR_GEMINI_MODELS,
      geminiModel: process.env.GEMINI_MODEL,
    });
    this.timeoutMs = readTimeoutMs();
    this.fetchFn = deps.fetchFn ?? fetch.bind(globalThis);
    this.sleepFn = deps.sleepFn ?? defaultSleep;
  }

  async read(input: OcrReadInput): Promise<OcrResult> {
    const models = await this.resolveModelsForAttempt();
    if (models.length === 0) {
      throw new OcrError(
        'OCR_CONFIG',
        'Ningún modelo Gemini configurado es compatible según models.list',
      );
    }

    const imageBase64 = input.image.toString('base64');
    let generateAttempts = 0;
    const failureBuckets: FailureBucket[] = [];

    for (const model of models) {
      let sameModelRetryUsed = false;

      for (;;) {
        if (generateAttempts >= MAX_GENERATE_CONTENT_ATTEMPTS) {
          const exhausted = resolveExhaustedError(failureBuckets);
          throw new OcrError(exhausted.code, exhausted.message);
        }

        generateAttempts += 1;
        const attempt = generateAttempts;

        const outcome = await this.attemptGenerateContent({
          model,
          mimeType: input.mimeType,
          imageBase64,
          attempt,
        });

        if (outcome.kind === 'success') {
          this.logger.log(
            `OCR ok model=${model} attempt=${String(attempt)} status=200`,
          );
          return outcome.result;
        }

        if (outcome.kind === 'stop') {
          this.logger.warn(
            `OCR stop model=${model} attempt=${String(attempt)} status=${outcome.statusLabel} reason=${outcome.reason}`,
          );
          throw new OcrError(outcome.code, outcome.message);
        }

        const action = classifyGenerateContentFailure({
          status: outcome.status,
          body: outcome.body,
          retryAfterHeader: outcome.retryAfter,
          isTimeout: outcome.isTimeout,
          sameModelRetryUsed,
        });

        this.logger.warn(
          `OCR fallback model=${model} attempt=${String(attempt)} status=${outcome.statusLabel} reason=${action.reason}`,
        );

        if (action.type === 'stop') {
          throw new OcrError(action.code, action.message);
        }

        failureBuckets.push(bucketFromReason(action.reason));

        if (action.type === 'retry_same') {
          sameModelRetryUsed = true;
          await this.sleepFn(action.delayMs);
          continue;
        }

        // next_model
        break;
      }
    }

    const exhausted = resolveExhaustedError(failureBuckets);
    throw new OcrError(exhausted.code, exhausted.message);
  }

  private async resolveModelsForAttempt(): Promise<string[]> {
    const listed = await this.fetchModelsList();
    if (listed === null) {
      // Degradación: timeout/429/5xx → lista configurada sin filtrar
      this.logger.warn(
        'OCR models.list degradado; usando lista configurada sin filtrar',
      );
      return [...this.configuredModels];
    }
    if (listed === 'auth') {
      throw new OcrError(
        'OCR_HTTP_ERROR',
        'El proveedor OCR rechazó la autenticación',
      );
    }
    const filtered = filterModelsAgainstList(this.configuredModels, listed);
    return filtered;
  }

  /**
   * @returns listed models | null (degraded) | 'auth'
   */
  private async fetchModelsList(): Promise<ListedModel[] | null | 'auth'> {
    if (this.listedModelsFetchedOk && this.listedModelsCache) {
      return this.listedModelsCache;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, LIST_TIMEOUT_MS);

    try {
      const response = await this.fetchFn(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
          signal: controller.signal,
        },
      );

      if (response.status === 401 || response.status === 403) {
        return 'auth';
      }
      if (response.status === 429 || response.status >= 500) {
        return null;
      }
      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as {
        models?: ListedModel[];
      };
      const models = Array.isArray(payload.models) ? payload.models : [];
      this.listedModelsCache = models;
      this.listedModelsFetchedOk = true;
      return models;
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return null;
      }
      this.logger.warn('OCR models.list fallo de red; degradando');
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async attemptGenerateContent(input: {
    model: string;
    mimeType: string;
    imageBase64: string;
    attempt: number;
  }): Promise<
    | { kind: 'success'; result: OcrResult }
    | {
        kind: 'failure';
        status: number | null;
        statusLabel: string;
        body: string;
        retryAfter: string | null;
        isTimeout: boolean;
        reason: string;
      }
    | {
        kind: 'stop';
        code: import('./ocr-errors').OcrErrorCode;
        message: string;
        reason: string;
        statusLabel: string;
      }
  > {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: OCR_PROMPT },
                {
                  inline_data: {
                    mime_type: input.mimeType,
                    data: input.imageBase64,
                  },
                },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });
    } catch (error: unknown) {
      clearTimeout(timer);
      if (isAbortError(error)) {
        return {
          kind: 'failure',
          status: null,
          statusLabel: 'timeout',
          body: '',
          retryAfter: null,
          isTimeout: true,
          reason: 'timeout',
        };
      }
      this.logger.warn(
        `OCR network model=${input.model} attempt=${String(input.attempt)}`,
      );
      return {
        kind: 'failure',
        status: null,
        statusLabel: 'network',
        body: '',
        retryAfter: null,
        isTimeout: false,
        reason: 'network',
      };
    } finally {
      clearTimeout(timer);
    }

    const rawBody = await safeReadBody(response);
    const body = redactSecrets(truncateBody(rawBody), this.apiKey);
    const retryAfter = response.headers.get('retry-after');

    if (response.ok) {
      let payload: unknown;
      try {
        payload = JSON.parse(rawBody) as unknown;
      } catch {
        return {
          kind: 'stop',
          code: 'OCR_INVALID_RESPONSE',
          message: 'Respuesta del proveedor OCR no es JSON válido',
          reason: 'invalid_json',
          statusLabel: String(response.status),
        };
      }

      if (!isGeminiGenerateResponse(payload)) {
        return {
          kind: 'stop',
          code: 'OCR_INVALID_RESPONSE',
          message: 'Respuesta del proveedor OCR con forma inválida',
          reason: 'invalid_shape',
          statusLabel: String(response.status),
        };
      }

      if (isSafetyPayload(payload)) {
        return {
          kind: 'stop',
          code: 'OCR_HTTP_ERROR',
          message: 'El proveedor OCR bloqueó el contenido por seguridad',
          reason: 'safety',
          statusLabel: String(response.status),
        };
      }

      const rawText = extractText(payload);
      if (rawText === null || rawText.trim() === '') {
        return {
          kind: 'stop',
          code: 'OCR_EMPTY_TEXT',
          message: 'El proveedor OCR no devolvió texto utilizable',
          reason: 'empty_text',
          statusLabel: String(response.status),
        };
      }

      return {
        kind: 'success',
        result: {
          provider: this.name,
          rawText: rawText.trim(),
          providerPayload: payload,
          confidence: normalizeConfidence(undefined),
        },
      };
    }

    // Pre-classify stop cases that shouldn't go through retry matrix oddly
    if (response.status === 401 || response.status === 403) {
      return {
        kind: 'stop',
        code: 'OCR_HTTP_ERROR',
        message: 'El proveedor OCR rechazó la autenticación',
        reason: 'auth',
        statusLabel: String(response.status),
      };
    }

    return {
      kind: 'failure',
      status: response.status,
      statusLabel: String(response.status),
      body,
      retryAfter,
      isTimeout: false,
      reason: 'http',
    };
  }
}

function readTimeoutMs(): number {
  const timeoutRaw = process.env.OCR_TIMEOUT_MS?.trim();
  if (timeoutRaw === undefined || timeoutRaw === '') {
    return DEFAULT_TIMEOUT_MS;
  }
  const parsed = Number(timeoutRaw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new OcrError(
      'OCR_CONFIG',
      'OCR_TIMEOUT_MS debe ser un entero positivo',
    );
  }
  return parsed;
}

function isAbortError(error: unknown): boolean {
  if (error instanceof Error && error.name === 'AbortError') {
    return true;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    String(error.name) === 'AbortError'
  ) {
    return true;
  }
  return false;
}

async function safeReadBody(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

function truncateBody(body: string): string {
  if (body.length <= MAX_ERROR_BODY_CHARS) {
    return body;
  }
  return `${body.slice(0, MAX_ERROR_BODY_CHARS)}…`;
}

function redactSecrets(body: string, apiKey: string): string {
  if (!apiKey) {
    return body;
  }
  return body.split(apiKey).join('[REDACTED]');
}

function isGeminiGenerateResponse(
  value: unknown,
): value is GeminiGenerateResponse {
  return typeof value === 'object' && value !== null;
}

function isSafetyPayload(payload: GeminiGenerateResponse): boolean {
  if (payload.promptFeedback?.blockReason) {
    return true;
  }
  const finish = payload.candidates?.[0]?.finishReason;
  return typeof finish === 'string' && finish.toUpperCase() === 'SAFETY';
}

function extractText(payload: GeminiGenerateResponse): string | null {
  const parts = payload.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return null;
  }
  const texts = parts
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .filter((t) => t.length > 0);
  if (texts.length === 0) {
    return null;
  }
  return texts.join('\n');
}

/**
 * Normaliza confidence a null o [0, 1]. Exportada para tests.
 */
export function normalizeConfidence(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}
