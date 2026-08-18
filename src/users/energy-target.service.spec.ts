import {
  ActivityLevel,
  BmrSource,
  Prisma,
  PrimaryGoal,
  Sex,
  UnitSystem,
  User,
  UserEnergyTarget,
  UserGoal,
} from '@prisma/client';
import { EnergyTargetService } from './energy-target.service';
import { EnergyTargetRepository } from './energy-target.repository';
import { UsersRepository } from './users.repository';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'roberto@example.com',
    displayName: 'Roberto',
    passwordHash: 'hash',
    heightCm: new Prisma.Decimal('180.00'),
    sex: Sex.MALE,
    birthDate: new Date('1996-08-17T00:00:00.000Z'),
    timezone: 'America/Santiago',
    primaryGoal: PrimaryGoal.LOSE_WEIGHT,
    activityLevel: ActivityLevel.MODERATE,
    unitSystem: UnitSystem.METRIC,
    onboardingCompletedAt: new Date('2026-08-12T12:00:00.000Z'),
    avatarStorageKey: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function buildGoal(): UserGoal {
  return {
    id: 'goal-1',
    userId: 'user-1',
    targetWeightKg: new Prisma.Decimal('90.000'),
    targetBodyFatPercent: null,
    targetDate: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

function buildRow(overrides: Partial<UserEnergyTarget> = {}): UserEnergyTarget {
  return {
    id: 'energy-1',
    userId: 'user-1',
    weightKg: new Prisma.Decimal('90.000'),
    heightCm: new Prisma.Decimal('180.00'),
    ageYears: 30,
    sex: Sex.MALE,
    activityLevel: ActivityLevel.MODERATE,
    primaryGoal: PrimaryGoal.LOSE_WEIGHT,
    bmrKcal: new Prisma.Decimal('1880.00'),
    bmrSource: BmrSource.MIFFLIN_ST_JEOR,
    activityMultiplier: new Prisma.Decimal('1.550'),
    tdeeKcal: new Prisma.Decimal('2914.00'),
    targetKcal: 2414,
    proteinG: 144,
    deltaKcal: -500,
    weightTrendKgPerWeek: null,
    recalibrationApplied: false,
    formulaVersion: 1,
    sourceMeasurementId: 'm1',
    calculatedAt: new Date('2026-08-17T12:00:00.000Z'),
    createdAt: new Date('2026-08-17T12:00:00.000Z'),
    updatedAt: new Date('2026-08-17T12:00:00.000Z'),
    ...overrides,
  };
}

describe('EnergyTargetService', () => {
  const findById = jest.fn();
  const findActiveGoalForUser = jest.fn();
  const findByUserId = jest.fn();
  const findLatestMeasurementForEnergy = jest.fn();
  const findWeightPointsSince = jest.fn();
  const upsertForUser = jest.fn();

  const users = {
    findById,
    findActiveGoalForUser,
  } as unknown as UsersRepository;

  const energyTargets = {
    findByUserId,
    findLatestMeasurementForEnergy,
    findWeightPointsSince,
    upsertForUser,
  } as unknown as EnergyTargetRepository;

  const service = new EnergyTargetService(energyTargets, users);
  const now = new Date('2026-08-17T16:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    findById.mockResolvedValue(buildUser());
    findActiveGoalForUser.mockResolvedValue(buildGoal());
    findByUserId.mockResolvedValue(null);
    findLatestMeasurementForEnergy.mockResolvedValue({
      id: 'm1',
      measuredAt: new Date('2026-08-17T12:00:00.000Z'),
      weightKg: new Prisma.Decimal('90.000'),
      basalMetabolismKcal: null,
    });
    findWeightPointsSince.mockResolvedValue([]);
    upsertForUser.mockImplementation(
      async (_userId: string, data: { targetKcal: number }) =>
        buildRow({ targetKcal: data.targetKcal }),
    );
  });

  it('sin perfil completo → reason INSUFFICIENT_PROFILE', async () => {
    findById.mockResolvedValue(buildUser({ birthDate: null, heightCm: null }));
    const result = await service.getForUser('user-1', now);
    expect(result).toEqual({
      target: null,
      reason: 'ENERGY_TARGET_INSUFFICIENT_PROFILE',
    });
    expect(upsertForUser).not.toHaveBeenCalled();
  });

  it('sin medición → reason NO_WEIGHT', async () => {
    findLatestMeasurementForEnergy.mockResolvedValue(null);
    const result = await service.getForUser('user-1', now);
    expect(result).toEqual({
      target: null,
      reason: 'ENERGY_TARGET_NO_WEIGHT',
    });
    expect(upsertForUser).not.toHaveBeenCalled();
  });

  it('GET calcula y persiste cuando no hay fila', async () => {
    const result = await service.getForUser('user-1', now);
    expect(result.reason).toBe('OK');
    expect(result.target?.targetKcal).toBe(2414);
    expect(upsertForUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        targetKcal: 2414,
        formulaVersion: 1,
        sourceMeasurementId: 'm1',
      }),
    );
  });

  it('GET no reescribe si el snapshot no está stale', async () => {
    findByUserId.mockResolvedValue(buildRow());
    const result = await service.getForUser('user-1', now);
    expect(result.target?.targetKcal).toBe(2414);
    expect(upsertForUser).not.toHaveBeenCalled();
    expect(findWeightPointsSince).not.toHaveBeenCalled();
  });

  it('POST fuerza recálculo aunque no esté stale', async () => {
    findByUserId.mockResolvedValue(buildRow());
    await service.recalculateForUser('user-1', now);
    expect(upsertForUser).toHaveBeenCalledTimes(1);
  });

  it('aísla lecturas por userId', async () => {
    await service.getForUser('user-a', now);
    expect(findById).toHaveBeenCalledWith('user-a');
    expect(findLatestMeasurementForEnergy).toHaveBeenCalledWith('user-a');
  });
});
