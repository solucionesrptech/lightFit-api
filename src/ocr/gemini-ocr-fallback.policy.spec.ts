import {
  DEFAULT_GEMINI_MODELS,
  classifyGenerateContentFailure,
  classifyRateLimitBody,
  filterModelsAgainstList,
  parseModelCsv,
  resolveConfiguredGeminiModels,
  resolveExhaustedError,
} from './gemini-ocr-fallback.policy';

describe('resolveConfiguredGeminiModels', () => {
  it('precedencia OCR_GEMINI_MODELS > GEMINI_MODEL > default', () => {
    expect(
      resolveConfiguredGeminiModels({
        ocrGeminiModels: 'a,b',
        geminiModel: 'c',
      }),
    ).toEqual(['a', 'b']);
    expect(
      resolveConfiguredGeminiModels({
        ocrGeminiModels: null,
        geminiModel: 'solo',
      }),
    ).toEqual(['solo']);
    expect(
      resolveConfiguredGeminiModels({
        ocrGeminiModels: null,
        geminiModel: null,
      }),
    ).toEqual([...DEFAULT_GEMINI_MODELS]);
  });

  it('CSV vacío o solo espacios se trata como ausente', () => {
    expect(parseModelCsv('')).toBeNull();
    expect(parseModelCsv('   ')).toBeNull();
    expect(parseModelCsv(' , , ')).toBeNull();
    expect(
      resolveConfiguredGeminiModels({
        ocrGeminiModels: '   ',
        geminiModel: 'fallback-one',
      }),
    ).toEqual(['fallback-one']);
  });

  it('dedupe preservando orden', () => {
    expect(parseModelCsv('a, b, a, c')).toEqual(['a', 'b', 'c']);
  });
});

describe('filterModelsAgainstList', () => {
  it('conserva orden y exige generateContent', () => {
    const filtered = filterModelsAgainstList(
      ['gemini-3.1-flash-lite', 'missing', 'gemini-2.5-flash-lite'],
      [
        {
          name: 'models/gemini-2.5-flash-lite',
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-3.1-flash-lite',
          supportedGenerationMethods: ['generateContent', 'countTokens'],
        },
      ],
    );
    expect(filtered).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash-lite',
    ]);
  });

  it('excluye familias no visión', () => {
    expect(
      filterModelsAgainstList(
        ['gemini-2.5-flash-preview-tts'],
        [
          {
            name: 'models/gemini-2.5-flash-preview-tts',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      ),
    ).toEqual([]);
  });
});

describe('classifyRateLimitBody', () => {
  it('detecta RPD / cuota diaria', () => {
    expect(classifyRateLimitBody('Per day quota exceeded RPD', null)).toBe(
      'rpd',
    );
    expect(classifyRateLimitBody('daily quota exhausted', null)).toBe('rpd');
  });

  it('detecta RPM/TPM o Retry-After', () => {
    expect(classifyRateLimitBody('rate limit rpm', null)).toBe('rpm_tpm');
    expect(classifyRateLimitBody('quota', '1')).toBe('rpm_tpm');
  });

  it('unknown si no clasifica', () => {
    expect(classifyRateLimitBody('busy', null)).toBe('unknown');
  });
});

describe('classifyGenerateContentFailure', () => {
  it('404 → next_model', () => {
    expect(
      classifyGenerateContentFailure({
        status: 404,
        body: 'not found',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }),
    ).toEqual({ type: 'next_model', reason: 'not_found' });
  });

  it('429 RPD → next inmediato sin retry', () => {
    expect(
      classifyGenerateContentFailure({
        status: 429,
        body: 'Per day quota RPD',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }),
    ).toEqual({ type: 'next_model', reason: 'rpd' });
  });

  it('429 RPM con Retry-After → un retry', () => {
    expect(
      classifyGenerateContentFailure({
        status: 429,
        body: 'rate limit',
        retryAfterHeader: '2',
        isTimeout: false,
        sameModelRetryUsed: false,
      }),
    ).toEqual({ type: 'retry_same', reason: 'rpm_tpm', delayMs: 2000 });
  });

  it('timeout interno → un retry luego next', () => {
    expect(
      classifyGenerateContentFailure({
        status: null,
        body: '',
        retryAfterHeader: null,
        isTimeout: true,
        sameModelRetryUsed: false,
      }).type,
    ).toBe('retry_same');
    expect(
      classifyGenerateContentFailure({
        status: null,
        body: '',
        retryAfterHeader: null,
        isTimeout: true,
        sameModelRetryUsed: true,
      }),
    ).toEqual({ type: 'next_model', reason: 'timeout' });
  });

  it('401/403/400/safety → stop', () => {
    expect(
      classifyGenerateContentFailure({
        status: 401,
        body: '',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }).type,
    ).toBe('stop');
    expect(
      classifyGenerateContentFailure({
        status: 400,
        body: '',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }).type,
    ).toBe('stop');
    expect(
      classifyGenerateContentFailure({
        status: 200,
        body: '{"promptFeedback":{"blockReason":"OTHER"}}',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }).type,
    ).toBe('stop');
  });

  it('500 → retry luego next', () => {
    expect(
      classifyGenerateContentFailure({
        status: 500,
        body: '',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: false,
      }).type,
    ).toBe('retry_same');
    expect(
      classifyGenerateContentFailure({
        status: 503,
        body: '',
        retryAfterHeader: null,
        isTimeout: false,
        sameModelRetryUsed: true,
      }),
    ).toEqual({ type: 'next_model', reason: 'server_error' });
  });
});

describe('resolveExhaustedError', () => {
  it('todos not_found → OCR_MODEL_UNAVAILABLE', () => {
    expect(resolveExhaustedError(['not_found', 'not_found']).code).toBe(
      'OCR_MODEL_UNAVAILABLE',
    );
  });

  it('todos quota → OCR_QUOTA_EXCEEDED', () => {
    expect(resolveExhaustedError(['quota', 'quota']).code).toBe(
      'OCR_QUOTA_EXCEEDED',
    );
  });

  it('todos timeout → OCR_TIMEOUT', () => {
    expect(resolveExhaustedError(['timeout']).code).toBe('OCR_TIMEOUT');
  });

  it('todos server → OCR_HTTP_ERROR transitorio', () => {
    const err = resolveExhaustedError(['server', 'server']);
    expect(err.code).toBe('OCR_HTTP_ERROR');
    expect(err.message).toMatch(/temporalmente/i);
  });
});
