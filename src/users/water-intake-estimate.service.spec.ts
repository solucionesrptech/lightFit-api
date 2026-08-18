import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WaterIntakeEstimateService } from './water-intake-estimate.service';
import { WaterIntakeEstimateRepository } from './water-intake-estimate.repository';
import { MAX_TOTAL_ML, MIN_TOTAL_ML } from './water-intake-estimate.util';

describe('WaterIntakeEstimateService', () => {
  const repository = {
    findByUserId: jest.fn(),
    upsertForUser: jest.fn(),
  };

  const service = new WaterIntakeEstimateService(
    repository as unknown as WaterIntakeEstimateRepository,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('usuario sin estimación → null', async () => {
    repository.findByUserId.mockResolvedValue(null);
    await expect(service.getForUser('user-a')).resolves.toBeNull();
    expect(repository.findByUserId).toHaveBeenCalledWith('user-a');
  });

  it('creación inicial recalcula totalMl en servidor', async () => {
    const calculatedAt = new Date('2026-08-15T12:00:00.000Z');
    repository.upsertForUser.mockImplementation(
      async (
        _userId: string,
        data: { totalMl: number; calculatedAt: Date },
      ) => ({
        id: 'est-1',
        userId: 'user-a',
        weightKg: new Prisma.Decimal('70.000'),
        activityMinutes: 0,
        hotWeather: false,
        totalMl: data.totalMl,
        formulaVersion: 1,
        calculatedAt: data.calculatedAt,
        createdAt: calculatedAt,
        updatedAt: calculatedAt,
      }),
    );

    const result = await service.upsertForUser('user-a', {
      weightKg: 70,
      activityMinutes: 0,
      hotWeather: false,
    });

    expect(result.totalMl).toBe(2310);
    expect(result.formulaVersion).toBe(1);
    expect(repository.upsertForUser).toHaveBeenCalledWith(
      'user-a',
      expect.objectContaining({
        totalMl: 2310,
        formulaVersion: 1,
      }),
    );
  });

  it('actualización via upsert ignora totalMl del cliente (recalcula)', async () => {
    repository.upsertForUser.mockImplementation(
      async (
        userId: string,
        data: { totalMl: number; calculatedAt: Date },
      ) => ({
        id: 'est-1',
        userId,
        weightKg: new Prisma.Decimal('80.000'),
        activityMinutes: 200,
        hotWeather: true,
        totalMl: data.totalMl,
        formulaVersion: 1,
        calculatedAt: data.calculatedAt,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const result = await service.upsertForUser('user-a', {
      weightKg: 80,
      activityMinutes: 200,
      hotWeather: true,
    });

    // raw = 80*33 + 1000 + 500 = 4140 → no max; ensure server value
    expect(result.totalMl).toBe(4140);
  });

  it('aplica límites mínimo y máximo', async () => {
    repository.upsertForUser.mockImplementation(
      async (
        userId: string,
        data: { totalMl: number; calculatedAt: Date },
      ) => ({
        id: 'est-1',
        userId,
        weightKg: new Prisma.Decimal('1.000'),
        activityMinutes: 0,
        hotWeather: false,
        totalMl: data.totalMl,
        formulaVersion: 1,
        calculatedAt: data.calculatedAt,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const min = await service.upsertForUser('user-a', {
      weightKg: 20,
      activityMinutes: 0,
      hotWeather: false,
    });
    expect(min.totalMl).toBe(MIN_TOTAL_ML);

    const max = await service.upsertForUser('user-a', {
      weightKg: 150,
      activityMinutes: 200,
      hotWeather: true,
    });
    expect(max.totalMl).toBe(MAX_TOTAL_ML);
  });

  it('aísla lecturas por userId del JWT', async () => {
    repository.findByUserId.mockResolvedValue({
      id: 'est-1',
      userId: 'user-a',
      weightKg: new Prisma.Decimal('70.000'),
      activityMinutes: 0,
      hotWeather: false,
      totalMl: 2310,
      formulaVersion: 1,
      calculatedAt: new Date('2026-08-15T12:00:00.000Z'),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.getForUser('user-a');
    expect(repository.findByUserId).toHaveBeenCalledWith('user-a');

    repository.findByUserId.mockResolvedValue(null);
    await expect(service.getForUser('user-b')).resolves.toBeNull();
    expect(repository.findByUserId).toHaveBeenCalledWith('user-b');
  });

  it('rechaza peso inválido', async () => {
    await expect(
      service.upsertForUser('user-a', {
        weightKg: 0,
        activityMinutes: 0,
        hotWeather: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.upsertForUser).not.toHaveBeenCalled();
  });
});
