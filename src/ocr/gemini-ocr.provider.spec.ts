import { OcrError } from './ocr-errors';
import { GeminiOcrProvider, normalizeConfidence } from './gemini-ocr.provider';
import { MAX_GENERATE_CONTENT_ATTEMPTS } from './gemini-ocr-fallback.policy';

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

describe('normalizeConfidence', () => {
  it('devuelve null para valores no utilizables', () => {
    expect(normalizeConfidence(undefined)).toBeNull();
    expect(normalizeConfidence(null)).toBeNull();
    expect(normalizeConfidence('0.5')).toBeNull();
    expect(normalizeConfidence(Number.NaN)).toBeNull();
  });

  it('clampa a [0, 1]', () => {
    expect(normalizeConfidence(-0.2)).toBe(0);
    expect(normalizeConfidence(1.5)).toBe(1);
    expect(normalizeConfidence(0.42)).toBe(0.42);
  });
});

describe('GeminiOcrProvider fallback', () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  const previousModels = process.env.OCR_GEMINI_MODELS;
  const previousTimeout = process.env.OCR_TIMEOUT_MS;
  const sleeps: number[] = [];

  beforeEach(() => {
    sleeps.length = 0;
    process.env.GEMINI_API_KEY = 'secret-test-key-do-not-leak';
    process.env.OCR_GEMINI_MODELS = 'gemini-3.1-flash-lite,gemini-3.5-flash';
    delete process.env.GEMINI_MODEL;
    delete process.env.OCR_TIMEOUT_MS;
  });

  afterEach(() => {
    if (previousKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = previousKey;
    }
    if (previousModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = previousModel;
    }
    if (previousModels === undefined) {
      delete process.env.OCR_GEMINI_MODELS;
    } else {
      process.env.OCR_GEMINI_MODELS = previousModels;
    }
    if (previousTimeout === undefined) {
      delete process.env.OCR_TIMEOUT_MS;
    } else {
      process.env.OCR_TIMEOUT_MS = previousTimeout;
    }
  });

  function listOkResponse(): Response {
    return new Response(
      JSON.stringify({
        models: [
          {
            name: 'models/gemini-3.1-flash-lite',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-3.5-flash',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash-lite',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function successText(text: string): Response {
    return jsonResponse({
      candidates: [{ content: { parts: [{ text }] } }],
    });
  }

  function createProvider(fetchFn: typeof fetch): GeminiOcrProvider {
    return new GeminiOcrProvider({
      fetchFn,
      sleepFn: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    });
  }

  it('exige GEMINI_API_KEY al construir', () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => new GeminiOcrProvider()).toThrow(OcrError);
  });

  it('404 en primer modelo → usa el segundo', async () => {
    const calls: string[] = [];
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      calls.push(url);
      if (url.includes('gemini-3.1-flash-lite')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                message: 'This model is no longer available to new users',
              },
            }),
            { status: 404 },
          ),
        );
      }
      return Promise.resolve(successText('Peso 72.4'));
    };

    const provider = createProvider(fetchFn);
    const result = await provider.read({
      image: Buffer.from('img'),
      mimeType: 'image/jpeg',
    });
    expect(result.provider).toBe('gemini');
    expect(result.rawText).toContain('Peso 72.4');
    expect(calls.some((u) => u.includes('gemini-3.1-flash-lite'))).toBe(true);
    expect(calls.some((u) => u.includes('gemini-3.5-flash'))).toBe(true);
  });

  it('429 RPD → siguiente modelo sin sleep', async () => {
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      if (url.includes('gemini-3.1-flash-lite')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { message: 'Per day quota RPD exceeded' },
            }),
            { status: 429 },
          ),
        );
      }
      return Promise.resolve(successText('ok'));
    };
    const provider = createProvider(fetchFn);
    await provider.read({ image: Buffer.from('x'), mimeType: 'image/jpeg' });
    expect(sleeps).toEqual([]);
  });

  it('429 RPM → un retry con delay y luego siguiente', async () => {
    let liteCalls = 0;
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      if (url.includes('gemini-3.1-flash-lite')) {
        liteCalls += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { message: 'rate limit rpm' } }),
            { status: 429, headers: { 'Retry-After': '1' } },
          ),
        );
      }
      return Promise.resolve(successText('ok'));
    };
    const provider = createProvider(fetchFn);
    await provider.read({ image: Buffer.from('x'), mimeType: 'image/jpeg' });
    expect(liteCalls).toBe(2);
    expect(sleeps).toEqual([1000]);
  });

  it('timeout interno → un retry luego fallback', async () => {
    process.env.OCR_TIMEOUT_MS = '15';
    let liteCalls = 0;
    const fetchFn: typeof fetch = (_input, init) => {
      const url = requestUrl(_input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      if (url.includes('gemini-3.1-flash-lite')) {
        liteCalls += 1;
        const signal = init?.signal;
        return new Promise<Response>((_resolve, reject) => {
          if (signal?.aborted) {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
            return;
          }
          signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          });
        });
      }
      return Promise.resolve(successText('recovered'));
    };
    const provider = createProvider(fetchFn);
    const result = await provider.read({
      image: Buffer.from('x'),
      mimeType: 'image/jpeg',
    });
    expect(result.rawText).toBe('recovered');
    expect(liteCalls).toBe(2);
  });

  it('models.list 500 degrada a lista configurada', async () => {
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(new Response('err', { status: 500 }));
      }
      return Promise.resolve(successText('degraded-ok'));
    };
    const provider = createProvider(fetchFn);
    const result = await provider.read({
      image: Buffer.from('x'),
      mimeType: 'image/jpeg',
    });
    expect(result.rawText).toBe('degraded-ok');
  });

  it('models.list 401 → stop auth', async () => {
    const fetchFn: typeof fetch = (input) => {
      if (requestUrl(input).includes('/models?')) {
        return Promise.resolve(new Response('no', { status: 401 }));
      }
      return Promise.reject(new Error('generateContent no debería llamarse'));
    };
    const provider = createProvider(fetchFn);
    await expect(
      provider.read({ image: Buffer.from('x'), mimeType: 'image/jpeg' }),
    ).rejects.toMatchObject({ code: 'OCR_HTTP_ERROR' });
  });

  it('agotamiento solo 404 → OCR_MODEL_UNAVAILABLE', async () => {
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            error: { message: 'no longer available to new users' },
          }),
          { status: 404 },
        ),
      );
    };
    const provider = createProvider(fetchFn);
    await expect(
      provider.read({ image: Buffer.from('x'), mimeType: 'image/jpeg' }),
    ).rejects.toMatchObject({ code: 'OCR_MODEL_UNAVAILABLE' });
  });

  it('respeta máximo global de generateContent', async () => {
    process.env.OCR_GEMINI_MODELS = 'm1,m2,m3,m4,m5,m6,m7,m8,m9';
    let generateCalls = 0;
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(new Response('err', { status: 503 }));
      }
      generateCalls += 1;
      return Promise.resolve(new Response('err', { status: 500 }));
    };
    const provider = createProvider(fetchFn);
    await expect(
      provider.read({ image: Buffer.from('x'), mimeType: 'image/jpeg' }),
    ).rejects.toBeInstanceOf(OcrError);
    expect(generateCalls).toBeLessThanOrEqual(MAX_GENERATE_CONTENT_ATTEMPTS);
  });

  it('logs no contienen secretos ni payload sensible', async () => {
    const lines: string[] = [];
    const provider = createProvider((input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      return Promise.resolve(successText('Peso 1'));
    });
    const spy = jest
      .spyOn(provider['logger'], 'log')
      .mockImplementation((message: unknown) => {
        lines.push(String(message));
      });
    const warnSpy = jest
      .spyOn(provider['logger'], 'warn')
      .mockImplementation((message: unknown) => {
        lines.push(String(message));
      });

    const image = Buffer.from('SENSITIVE_IMAGE_BYTES');
    await provider.read({ image, mimeType: 'image/jpeg' });

    const joined = lines.join('\n');
    expect(joined).not.toContain('secret-test-key-do-not-leak');
    expect(joined).not.toContain(image.toString('base64'));
    expect(joined).not.toContain('SENSITIVE_IMAGE_BYTES');
    expect(joined).not.toContain('exactly as shown');
    expect(joined).not.toContain('Peso 1');
    expect(joined).toMatch(/model=/);

    spy.mockRestore();
    warnSpy.mockRestore();
  });

  it('no incluye la key en la URL de generateContent', async () => {
    let capturedUrl = '';
    const fetchFn: typeof fetch = (input) => {
      const url = requestUrl(input);
      if (url.includes('/models?')) {
        return Promise.resolve(listOkResponse());
      }
      capturedUrl = url;
      return Promise.resolve(successText('ok'));
    };
    await createProvider(fetchFn).read({
      image: Buffer.from([1, 2, 3]),
      mimeType: 'image/png',
    });
    expect(capturedUrl).not.toContain('secret-test-key');
    expect(capturedUrl).toContain('generativelanguage.googleapis.com');
  });
});
