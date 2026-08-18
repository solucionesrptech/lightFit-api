import { validateEnv } from './validate-env';

const BASE_ENV = {
  DATABASE_URL: 'postgresql://u:p@localhost/db',
  JWT_ACCESS_SECRET: '1234567890123456',
  JWT_ACCESS_TTL_SECONDS: '900',
  REFRESH_TOKEN_TTL_SECONDS: '604800',
  COOKIE_SECURE: 'false',
  CORS_ORIGIN: 'http://localhost:3200',
};

describe('validateEnv OCR', () => {
  const previous = { ...process.env };

  beforeEach(() => {
    process.env = { ...previous, ...BASE_ENV };
    delete process.env.OCR_PROVIDER;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    delete process.env.OCR_GEMINI_MODELS;
    delete process.env.OCR_TIMEOUT_MS;
  });

  afterAll(() => {
    process.env = previous;
  });

  it('arranca sin OCR_PROVIDER', () => {
    const env = validateEnv();
    expect(env.ocrProvider).toBeNull();
    expect(env.geminiApiKey).toBeNull();
    expect(env.geminiModel).toBe('gemini-3.1-flash-lite');
    expect(env.ocrGeminiModels[0]).toBe('gemini-3.1-flash-lite');
    expect(env.ocrTimeoutMs).toBe(15_000);
  });

  it('exige GEMINI_API_KEY si OCR_PROVIDER=gemini', () => {
    process.env.OCR_PROVIDER = 'gemini';
    expect(() => validateEnv()).toThrow(/GEMINI_API_KEY/);
  });

  it('acepta OCR_PROVIDER=gemini con key', () => {
    process.env.OCR_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key-value';
    const env = validateEnv();
    expect(env.ocrProvider).toBe('gemini');
    expect(env.geminiApiKey).toBe('test-key-value');
  });

  it('rechaza proveedor OCR desconocido', () => {
    process.env.OCR_PROVIDER = 'tesseract';
    expect(() => validateEnv()).toThrow(/no soportado/);
  });

  it('aplica OCR_GEMINI_MODELS sobre GEMINI_MODEL', () => {
    process.env.OCR_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'k';
    process.env.GEMINI_MODEL = 'gemini-custom';
    process.env.OCR_GEMINI_MODELS = 'model-a, model-b';
    process.env.OCR_TIMEOUT_MS = '30000';
    const env = validateEnv();
    expect(env.ocrGeminiModels).toEqual(['model-a', 'model-b']);
    expect(env.geminiModel).toBe('model-a');
    expect(env.ocrTimeoutMs).toBe(30_000);
  });

  it('CSV vacío de OCR_GEMINI_MODELS cae a GEMINI_MODEL', () => {
    process.env.OCR_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'k';
    process.env.OCR_GEMINI_MODELS = '   ';
    process.env.GEMINI_MODEL = 'solo-model';
    const env = validateEnv();
    expect(env.ocrGeminiModels).toEqual(['solo-model']);
  });

  it('rechaza OCR_TIMEOUT_MS inválido', () => {
    process.env.OCR_TIMEOUT_MS = '0';
    expect(() => validateEnv()).toThrow(/OCR_TIMEOUT_MS/);
  });
});
