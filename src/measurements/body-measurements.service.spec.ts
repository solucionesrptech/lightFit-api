import { HttpException, HttpStatus } from '@nestjs/common';
import { MeasurementSource, Prisma } from '@prisma/client';
import { BodyMeasurementsService } from './body-measurements.service';
import type { BodyMeasurementsRepository } from './body-measurements.repository';

describe('BodyMeasurementsService', () => {
  const repository = {
    findPageForUser: jest.fn(),
    findLatestTwoForUser: jest.fn(),
    findByIdForUser: jest.fn(),
    findLatestWeightPointsForUser: jest.fn(),
    findMetricPointsInRangeForUser: jest.fn(),
  };

  const service = new BodyMeasurementsService(
    repository as unknown as BodyMeasurementsRepository,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    repository.findLatestTwoForUser.mockResolvedValue([]);
  });

  it('listForUser pasa userId del servicio al repository (nunca query userId)', async () => {
    repository.findPageForUser.mockResolvedValue({ rows: [], total: 0 });

    await service.listForUser('user-jwt-1', { limit: 20, offset: 0 });

    expect(repository.findPageForUser).toHaveBeenCalledTimes(1);
    expect(repository.findPageForUser).toHaveBeenCalledWith('user-jwt-1', {
      limit: 20,
      offset: 0,
    });
    expect(repository.findLatestTwoForUser).toHaveBeenCalledWith('user-jwt-1');
  });

  it('listForUser 0 mediciones → summary null', async () => {
    repository.findPageForUser.mockResolvedValue({ rows: [], total: 0 });
    repository.findLatestTwoForUser.mockResolvedValue([]);

    const result = await service.listForUser('u1', { limit: 20, offset: 0 });
    expect(result.summary).toBeNull();
    expect(result.items).toEqual([]);
  });

  it('listForUser 1 medición → current sin previous/deltas', async () => {
    repository.findPageForUser.mockResolvedValue({ rows: [], total: 1 });
    repository.findLatestTwoForUser.mockResolvedValue([
      {
        id: 'only',
        measuredAt: new Date('2026-07-12T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(111.2),
        bodyFatPercent: new Prisma.Decimal(34.1),
        muscleMassKg: new Prisma.Decimal(69.5),
      },
    ]);

    const result = await service.listForUser('u1', { limit: 20, offset: 0 });
    expect(result.summary).toEqual({
      current: {
        id: 'only',
        measurementDate: '2026-07-12',
        weightKg: 111.2,
        bodyFatPercent: 34.1,
        muscleMassKg: 69.5,
      },
      previous: null,
      deltas: null,
    });
  });

  it('listForUser 2+ → deltas; offset no cambia summary global', async () => {
    repository.findPageForUser.mockResolvedValue({ rows: [], total: 25 });
    repository.findLatestTwoForUser.mockResolvedValue([
      {
        id: 'newest',
        measuredAt: new Date('2026-07-12T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(111.2),
        bodyFatPercent: new Prisma.Decimal(34.1),
        muscleMassKg: new Prisma.Decimal(69.5),
      },
      {
        id: 'prev',
        measuredAt: new Date('2026-07-09T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(112.3),
        bodyFatPercent: new Prisma.Decimal(34.5),
        muscleMassKg: new Prisma.Decimal(69.5),
      },
    ]);

    const result = await service.listForUser('u1', { limit: 20, offset: 20 });
    expect(repository.findLatestTwoForUser).toHaveBeenCalledWith('u1');
    expect(repository.findPageForUser).toHaveBeenCalledWith('u1', {
      limit: 20,
      offset: 20,
    });
    expect(result.summary?.current.id).toBe('newest');
    expect(result.summary?.previous?.id).toBe('prev');
    expect(result.summary?.deltas).toEqual({
      weightKg: -1.1,
      bodyFatPercentagePoints: -0.4,
      muscleMassKg: 0,
    });
  });

  it('listForUser mapea items y pagination.hasMore', async () => {
    repository.findPageForUser.mockResolvedValue({
      rows: [
        {
          id: 'm1',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          source: MeasurementSource.XIAOMI_S400,
          weightKg: new Prisma.Decimal(111.2),
          bmi: new Prisma.Decimal(36.3),
          bodyFatPercent: null,
          muscleMassKg: new Prisma.Decimal(69.5),
          createdAt: new Date(),
        },
      ],
      total: 21,
    });
    repository.findLatestTwoForUser.mockResolvedValue([
      {
        id: 'm1',
        measuredAt: new Date('2026-07-12T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(111.2),
        bodyFatPercent: null,
        muscleMassKg: new Prisma.Decimal(69.5),
      },
    ]);

    const result = await service.listForUser('u1', { limit: 20, offset: 0 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].bodyFatPercent).toBeNull();
    expect(result.pagination).toEqual({
      limit: 20,
      offset: 0,
      total: 21,
      hasMore: true,
    });
  });

  it('getByIdForUser pasa userId JWT al repository', async () => {
    repository.findByIdForUser.mockResolvedValue({
      id: 'm1',
      measuredAt: new Date('2026-07-12T12:00:00.000Z'),
      source: MeasurementSource.MANUAL,
      weightKg: new Prisma.Decimal(80),
      bmi: null,
      bodyFatPercent: null,
      muscleMassKg: null,
      bodyWaterPercent: null,
      proteinPercent: null,
      boneMassKg: null,
      visceralFatLevel: null,
      basalMetabolismKcal: null,
      bodyAgeYears: null,
    });

    await service.getByIdForUser('user-jwt-2', 'm1');
    expect(repository.findByIdForUser).toHaveBeenCalledWith('user-jwt-2', 'm1');
  });

  it('getByIdForUser → mismo 404 si no existe', async () => {
    repository.findByIdForUser.mockResolvedValue(null);
    try {
      await service.getByIdForUser('u1', 'missing');
      fail('expected HttpException');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(HttpException);
      const http = error as HttpException;
      expect(http.getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect(http.getResponse()).toEqual({
        code: 'MEASUREMENT_NOT_FOUND',
        message: 'Medición no encontrada',
      });
    }
  });

  it('getByIdForUser → mismo 404 si pertenece a otro usuario (repo null)', async () => {
    repository.findByIdForUser.mockResolvedValue(null);
    try {
      await service.getByIdForUser('victim', 'other-user-measurement');
      fail('expected HttpException');
    } catch (error: unknown) {
      const http = error as HttpException;
      expect(http.getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect(http.getResponse()).toMatchObject({
        code: 'MEASUREMENT_NOT_FOUND',
      });
    }
  });

  it('getWeightTrendForUser pasa userId JWT y limit; invierte a ASC', async () => {
    repository.findLatestWeightPointsForUser.mockResolvedValue([
      {
        id: 'new',
        measuredAt: new Date('2026-07-12T12:00:00.000Z'),
        createdAt: new Date('2026-07-12T13:00:00.000Z'),
        weightKg: new Prisma.Decimal(111.2),
      },
      {
        id: 'old',
        measuredAt: new Date('2026-07-09T12:00:00.000Z'),
        createdAt: new Date('2026-07-09T13:00:00.000Z'),
        weightKg: new Prisma.Decimal(112.3),
      },
    ]);

    const result = await service.getWeightTrendForUser('roberto', 30);

    expect(repository.findLatestWeightPointsForUser).toHaveBeenCalledWith(
      'roberto',
      30,
    );
    expect(result).toEqual({
      metric: 'weightKg',
      points: [
        {
          measurementId: 'old',
          measurementDate: '2026-07-09',
          weightKg: 112.3,
        },
        {
          measurementId: 'new',
          measurementDate: '2026-07-12',
          weightKg: 111.2,
        },
      ],
    });
  });

  it('getWeightTrendForUser 0 → points []', async () => {
    repository.findLatestWeightPointsForUser.mockResolvedValue([]);
    const result = await service.getWeightTrendForUser('cirmarly', 30);
    expect(result.points).toEqual([]);
    expect(result.metric).toBe('weightKg');
  });

  it('getWeightTrendForUser ownership: Cirmarly solo ve su userId', async () => {
    repository.findLatestWeightPointsForUser.mockResolvedValue([]);
    await service.getWeightTrendForUser('cirmarly', 10);
    expect(repository.findLatestWeightPointsForUser).toHaveBeenCalledWith(
      'cirmarly',
      10,
    );
    expect(repository.findLatestWeightPointsForUser).not.toHaveBeenCalledWith(
      'roberto',
      expect.anything(),
    );
  });

  it('getMetricTrendForUser filtra por userId JWT, periodo y métrica', async () => {
    repository.findMetricPointsInRangeForUser.mockResolvedValue([
      {
        id: 'm1',
        measuredAt: new Date('2026-08-01T12:00:00.000Z'),
        createdAt: new Date('2026-08-01T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(92.4),
        bodyFatPercent: null,
        muscleMassKg: null,
        bodyWaterPercent: null,
        visceralFatLevel: null,
      },
      {
        id: 'm2',
        measuredAt: new Date('2026-08-10T12:00:00.000Z'),
        createdAt: new Date('2026-08-10T12:00:00.000Z'),
        weightKg: new Prisma.Decimal(90.8),
        bodyFatPercent: null,
        muscleMassKg: null,
        bodyWaterPercent: null,
        visceralFatLevel: null,
      },
    ]);

    const result = await service.getMetricTrendForUser('roberto', {
      period: 'month',
      metric: 'weightKg',
    });

    expect(repository.findMetricPointsInRangeForUser).toHaveBeenCalledWith(
      'roberto',
      expect.objectContaining({ metric: 'weightKg' }),
    );
    expect(result.metric).toBe('weightKg');
    expect(result.period).toBe('month');
    expect(result.points).toEqual([
      {
        measurementId: 'm1',
        measurementDate: '2026-08-01',
        value: 92.4,
      },
      {
        measurementId: 'm2',
        measurementDate: '2026-08-10',
        value: 90.8,
      },
    ]);
  });
});
