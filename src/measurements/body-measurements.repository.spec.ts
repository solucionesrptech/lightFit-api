import { BodyMeasurementsRepository } from './body-measurements.repository';
import type { PrismaService } from '../prisma/prisma.service';

describe('BodyMeasurementsRepository ownership', () => {
  it('findPageForUser filtra siempre por userId y deletedAt null', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      $transaction: jest.fn(async (ops: unknown[]) => {
        // Ejecuta las promesas simuladas del patrón Prisma
        return Promise.all(ops as Promise<unknown>[]);
      }),
      bodyMeasurement: { findMany, count },
    };

    // findMany/count se pasan como promesas en $transaction real;
    // aquí interceptamos las llamadas directas al construir el repo.
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );

    // Reimplementación: $transaction de Prisma recibe array de promesas ya creadas.
    // Forzamos findMany/count a devolver promesas y capturar args.
    findMany.mockImplementation((args: unknown) => {
      void args;
      return Promise.resolve([]);
    });
    count.mockImplementation((args: unknown) => {
      void args;
      return Promise.resolve(0);
    });

    await repo.findPageForUser('jwt-user-a', { limit: 20, offset: 0 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'jwt-user-a', deletedAt: null },
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: { userId: 'jwt-user-a', deletedAt: null },
    });
  });

  it('findByIdForUser exige id + userId + deletedAt null', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = {
      bodyMeasurement: { findFirst },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );

    await repo.findByIdForUser('jwt-user-b', 'meas-1');

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'meas-1',
          userId: 'jwt-user-b',
          deletedAt: null,
        },
      }),
    );
  });

  it('findLatestTwoForUser filtra userId + deletedAt y take 2', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      bodyMeasurement: { findMany },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );

    await repo.findLatestTwoForUser('jwt-user-c');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'jwt-user-c', deletedAt: null },
        take: 2,
        orderBy: [
          { measuredAt: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
      }),
    );
  });

  it('findLatestWeightPointsForUser filtra ownership, soft-delete y take', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      bodyMeasurement: { findMany },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );

    await repo.findLatestWeightPointsForUser('roberto', 30);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'roberto', deletedAt: null },
        take: 30,
        orderBy: [
          { measuredAt: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        select: {
          id: true,
          measuredAt: true,
          createdAt: true,
          weightKg: true,
        },
      }),
    );
  });

  it('findLatestWeightPointsForUser Cirmarly no usa userId de Roberto', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      bodyMeasurement: { findMany },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );

    await repo.findLatestWeightPointsForUser('cirmarly', 5);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'cirmarly', deletedAt: null },
        take: 5,
      }),
    );
  });

  it('findMetricPointsInRangeForUser filtra rango, métrica no nula y ownership', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      bodyMeasurement: { findMany },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );
    const from = new Date('2026-07-14T12:00:00.000Z');
    const toExclusive = new Date('2026-08-13T12:00:00.000Z');

    await repo.findMetricPointsInRangeForUser('roberto', {
      metric: 'bodyFatPercent',
      fromMeasuredAt: from,
      toMeasuredAtExclusive: toExclusive,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'roberto',
          deletedAt: null,
          measuredAt: { gte: from, lt: toExclusive },
          bodyFatPercent: { not: null },
        },
        orderBy: [{ measuredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('findMetricPointsInRangeForUser no aplica not-null a weightKg requerido', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      bodyMeasurement: { findMany },
    };
    const repo = new BodyMeasurementsRepository(
      prisma as unknown as PrismaService,
    );
    const from = new Date('2026-07-14T12:00:00.000Z');
    const toExclusive = new Date('2026-08-13T12:00:00.000Z');

    await repo.findMetricPointsInRangeForUser('roberto', {
      metric: 'weightKg',
      fromMeasuredAt: from,
      toMeasuredAtExclusive: toExclusive,
    });

    expect(findMany).toHaveBeenCalledTimes(1);
    const calls = findMany.mock.calls as Array<
      [{ where: { weightKg?: unknown; userId: string; deletedAt: null } }]
    >;
    const where = calls[0][0].where;
    expect(where.userId).toBe('roberto');
    expect(where.deletedAt).toBeNull();
    expect(where.weightKg).toBeUndefined();
  });
});
