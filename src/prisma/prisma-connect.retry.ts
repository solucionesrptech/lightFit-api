export const PRISMA_CONNECT_ATTEMPTS = 5;
export const PRISMA_CONNECT_BASE_DELAY_MS = 2_000;

export type PrismaConnectRetryOptions = {
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, error: unknown) => void;
};

export function isRetryablePrismaInitError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const code =
    'errorCode' in error && typeof error.errorCode === 'string'
      ? error.errorCode
      : undefined;

  return code === 'P1001' || code === 'P1017';
}

export async function connectPrismaWithRetry(
  connect: () => Promise<void>,
  options?: PrismaConnectRetryOptions,
): Promise<void> {
  const attempts = options?.attempts ?? PRISMA_CONNECT_ATTEMPTS;
  const delayMs = options?.delayMs ?? PRISMA_CONNECT_BASE_DELAY_MS;
  const sleep = options?.sleep ?? defaultSleep;
  const onRetry = options?.onRetry;

  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await connect();
      return;
    } catch (error) {
      lastError = error;
      const canRetry = isRetryablePrismaInitError(error) && attempt < attempts;
      if (!canRetry) {
        throw error;
      }
      onRetry?.(attempt, error);
      await sleep(delayMs * attempt);
    }
  }

  throw lastError;
}

async function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}
