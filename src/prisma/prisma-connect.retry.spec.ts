import {
  connectPrismaWithRetry,
  isRetryablePrismaInitError,
} from './prisma-connect.retry';

describe('isRetryablePrismaInitError', () => {
  it('acepta P1001 y P1017', () => {
    expect(isRetryablePrismaInitError({ errorCode: 'P1001' })).toBe(true);
    expect(isRetryablePrismaInitError({ errorCode: 'P1017' })).toBe(true);
  });

  it('rechaza otros errores', () => {
    expect(isRetryablePrismaInitError({ errorCode: 'P1000' })).toBe(false);
    expect(isRetryablePrismaInitError(new Error('fail'))).toBe(false);
    expect(isRetryablePrismaInitError(null)).toBe(false);
  });
});

describe('connectPrismaWithRetry', () => {
  it('reintenta P1001 y termina si conecta', async () => {
    const delays: number[] = [];
    const retries: number[] = [];
    let calls = 0;
    const connect = jest.fn(async () => {
      calls += 1;
      if (calls < 3) {
        throw { errorCode: 'P1001' };
      }
    });

    await connectPrismaWithRetry(connect, {
      attempts: 5,
      delayMs: 10,
      sleep: async (ms) => {
        delays.push(ms);
      },
      onRetry: (attempt) => {
        retries.push(attempt);
      },
    });

    expect(connect).toHaveBeenCalledTimes(3);
    expect(retries).toEqual([1, 2]);
    expect(delays).toEqual([10, 20]);
  });

  it('no reintenta errores no recuperables', async () => {
    const connect = jest.fn(async () => {
      throw { errorCode: 'P1000' };
    });

    await expect(
      connectPrismaWithRetry(connect, {
        attempts: 5,
        delayMs: 10,
        sleep: async () => undefined,
      }),
    ).rejects.toEqual({ errorCode: 'P1000' });
    expect(connect).toHaveBeenCalledTimes(1);
  });
});
