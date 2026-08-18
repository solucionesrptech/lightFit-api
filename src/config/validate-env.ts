import {
  DEFAULT_GEMINI_MODELS,
  resolveConfiguredGeminiModels,
} from '../ocr/gemini-ocr-fallback.policy';

export type AppEnv = {
  DATABASE_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_SECONDS: number;
  COOKIE_SECURE: boolean;
  CORS_ORIGIN: string;
  PORT: number;
  /** Presente solo si OCR_PROVIDER está definido. */
  ocrProvider: string | null;
  /** Presente solo si OCR_PROVIDER=gemini. Nunca loguear. */
  geminiApiKey: string | null;
  /** Primer modelo de la lista resuelta (compat). */
  geminiModel: string;
  /** Lista ordenada: OCR_GEMINI_MODELS > GEMINI_MODEL > default. */
  ocrGeminiModels: string[];
  ocrTimeoutMs: number;
};

const DEFAULT_OCR_TIMEOUT_MS = 15_000;

function readRequired(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Variable de entorno requerida ausente o vacía: ${name}`);
  }
  return value.trim();
}

function readPositiveInt(name: string): number {
  const raw = readRequired(name);
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Variable de entorno inválida (entero positivo): ${name}`);
  }
  return parsed;
}

function readBoolean(name: string): boolean {
  const raw = readRequired(name).toLowerCase();
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`Variable de entorno inválida (true|false): ${name}`);
  }
  return raw === 'true';
}

function readOptionalOcrEnv(): {
  ocrProvider: string | null;
  geminiApiKey: string | null;
  geminiModel: string;
  ocrGeminiModels: string[];
  ocrTimeoutMs: number;
} {
  const rawProvider = process.env.OCR_PROVIDER?.trim();
  const ocrProvider =
    rawProvider === undefined || rawProvider === '' ? null : rawProvider;

  if (ocrProvider !== null && ocrProvider !== 'gemini') {
    throw new Error(
      `OCR_PROVIDER no soportado: ${ocrProvider}. Valores admitidos: gemini`,
    );
  }

  let geminiApiKey: string | null = null;
  if (ocrProvider === 'gemini') {
    geminiApiKey = readRequired('GEMINI_API_KEY');
  }

  const ocrGeminiModels = resolveConfiguredGeminiModels({
    ocrGeminiModels: process.env.OCR_GEMINI_MODELS,
    geminiModel: process.env.GEMINI_MODEL,
  });
  const geminiModel = ocrGeminiModels[0] ?? DEFAULT_GEMINI_MODELS[0];

  const timeoutRaw = process.env.OCR_TIMEOUT_MS?.trim();
  let ocrTimeoutMs = DEFAULT_OCR_TIMEOUT_MS;
  if (timeoutRaw !== undefined && timeoutRaw !== '') {
    const parsed = Number(timeoutRaw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(
        'Variable de entorno inválida (entero positivo): OCR_TIMEOUT_MS',
      );
    }
    ocrTimeoutMs = parsed;
  }

  return {
    ocrProvider,
    geminiApiKey,
    geminiModel,
    ocrGeminiModels,
    ocrTimeoutMs,
  };
}

/**
 * Valida variables críticas al arranque. No incluye ni imprime valores secretos.
 * OCR_PROVIDER es opcional: si no está definido, el backend arranca sin OCR.
 * Si OCR_PROVIDER=gemini, GEMINI_API_KEY es obligatoria.
 */
export function validateEnv(): AppEnv {
  const DATABASE_URL = readRequired('DATABASE_URL');
  const JWT_ACCESS_SECRET = readRequired('JWT_ACCESS_SECRET');
  if (JWT_ACCESS_SECRET.length < 16) {
    throw new Error('JWT_ACCESS_SECRET debe tener al menos 16 caracteres');
  }

  const JWT_ACCESS_TTL_SECONDS = readPositiveInt('JWT_ACCESS_TTL_SECONDS');
  const REFRESH_TOKEN_TTL_SECONDS = readPositiveInt(
    'REFRESH_TOKEN_TTL_SECONDS',
  );
  const COOKIE_SECURE = readBoolean('COOKIE_SECURE');
  const CORS_ORIGIN = readRequired('CORS_ORIGIN');

  const portRaw = process.env.PORT;
  const PORT =
    portRaw === undefined || portRaw.trim() === ''
      ? 3201
      : Number(portRaw.trim());
  if (!Number.isInteger(PORT) || PORT <= 0) {
    throw new Error('PORT inválido');
  }

  const ocr = readOptionalOcrEnv();

  return {
    DATABASE_URL,
    JWT_ACCESS_SECRET,
    JWT_ACCESS_TTL_SECONDS,
    REFRESH_TOKEN_TTL_SECONDS,
    COOKIE_SECURE,
    CORS_ORIGIN,
    PORT,
    ocrProvider: ocr.ocrProvider,
    geminiApiKey: ocr.geminiApiKey,
    geminiModel: ocr.geminiModel,
    ocrGeminiModels: ocr.ocrGeminiModels,
    ocrTimeoutMs: ocr.ocrTimeoutMs,
  };
}
