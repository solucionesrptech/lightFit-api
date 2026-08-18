import { MealLogSource, MealSlot, Prisma } from '@prisma/client';
import { NutritionService } from './nutrition.service';
import { NutritionRepository } from './nutrition.repository';
import { OpenFoodFactsClient } from './open-food-facts.client';
import { EnergyTargetService } from '../users/energy-target.service';
import { UsersRepository } from '../users/users.repository';
import {
  ActivityLevel,
  PrimaryGoal,
  Sex,
  UnitSystem,
  User,
} from '@prisma/client';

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

describe('NutritionService', () => {
  const findById = jest.fn();
  const findPlanByUserAndWeek = jest.fn();
  const upsertPlan = jest.fn();
  const findLogsOnDate = jest.fn();
  const findLogsBetween = jest.fn();
  const createLog = jest.fn();
  const findLogById = jest.fn();
  const softDeleteLog = jest.fn();
  const getForUser = jest.fn();
  const listWeightKgSince = jest.fn();
  const lookupBarcode = jest.fn();

  const users = { findById } as unknown as UsersRepository;
  const nutritionRepo = {
    findPlanByUserAndWeek,
    upsertPlan,
    findLogsOnDate,
    findLogsBetween,
    createLog,
    findLogById,
    softDeleteLog,
  } as unknown as NutritionRepository;
  const energyTargets = {
    getForUser,
    listWeightKgSince,
  } as unknown as EnergyTargetService;
  const openFoodFacts = { lookupBarcode } as unknown as OpenFoodFactsClient;
  const service = new NutritionService(
    nutritionRepo,
    energyTargets,
    users,
    openFoodFacts,
  );
  const now = new Date('2026-08-17T16:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    findById.mockResolvedValue(buildUser());
    findPlanByUserAndWeek.mockResolvedValue(null);
    findLogsOnDate.mockResolvedValue([]);
    findLogsBetween.mockResolvedValue([]);
    listWeightKgSince.mockResolvedValue([{ measuredAt: now, weightKg: 90 }]);
    upsertPlan.mockImplementation(
      async (
        _userId: string,
        weekStartDate: Date,
        data: { targetKcal: number; proteinG: number; days: unknown },
      ) => ({
        id: 'plan-1',
        userId: 'user-1',
        weekStartDate,
        weeklyWeightKg: new Prisma.Decimal('90.000'),
        targetKcal: data.targetKcal,
        proteinG: data.proteinG,
        rotationOffset: 0,
        days: data.days,
        sourceEnergyCalculatedAt: now,
        createdAt: now,
        updatedAt: now,
      }),
    );
    getForUser.mockResolvedValue({
      target: {
        weightKg: 90,
        heightCm: 180,
        ageYears: 30,
        sex: 'MALE',
        activityLevel: 'MODERATE',
        primaryGoal: 'LOSE_WEIGHT',
        bmrKcal: 1880,
        bmrSource: 'MIFFLIN_ST_JEOR',
        activityMultiplier: 1.55,
        tdeeKcal: 2914,
        targetKcal: 2414,
        proteinG: 144,
        deltaKcal: -500,
        weightTrendKgPerWeek: null,
        recalibrationApplied: false,
        formulaVersion: 1,
        sourceMeasurementId: 'm1',
        calculatedAt: now.toISOString(),
      },
      reason: 'OK',
    });
  });

  it('sin meta energética no crea plan', async () => {
    getForUser.mockResolvedValue({
      target: null,
      reason: 'ENERGY_TARGET_NO_WEIGHT',
    });
    const result = await service.getWeek('user-1', now);
    expect(result.plan).toBeNull();
    expect(result.reason).toBe('ENERGY_TARGET_NO_WEIGHT');
    expect(upsertPlan).not.toHaveBeenCalled();
  });

  it('GET crea y congela el plan de la semana', async () => {
    const result = await service.getWeek('user-1', now);
    expect(result.reason).toBe('OK');
    expect(result.plan?.weekStartDate).toBe('2026-08-17');
    expect(result.plan?.targetKcal).toBe(2414);
    expect(result.plan?.days).toHaveLength(7);
    expect(result.plan?.days[0]?.slots).toHaveLength(4);
    expect(upsertPlan).toHaveBeenCalledTimes(1);
  });

  it('GET no regenera si el plan de la semana ya existe', async () => {
    const days = (await service.getWeek('user-1', now)).plan?.days.map(
      (day) => ({
        date: day.date,
        slots: day.slots,
      }),
    );
    findPlanByUserAndWeek.mockResolvedValue({
      id: 'plan-1',
      userId: 'user-1',
      weekStartDate: new Date('2026-08-17T00:00:00.000Z'),
      weeklyWeightKg: new Prisma.Decimal('90.000'),
      targetKcal: 2414,
      proteinG: 144,
      rotationOffset: 0,
      days,
      sourceEnergyCalculatedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    upsertPlan.mockClear();
    getForUser.mockClear();
    const result = await service.getWeek('user-1', now);
    expect(result.plan?.targetKcal).toBe(2414);
    expect(upsertPlan).not.toHaveBeenCalled();
    expect(getForUser).not.toHaveBeenCalled();
  });

  it('registra una plantilla y aísla por userId', async () => {
    createLog.mockImplementation(
      async (userId: string, data: { name: string; kcal: number }) => ({
        id: 'log-1',
        userId,
        eatenOn: new Date('2026-08-17T00:00:00.000Z'),
        slot: MealSlot.BREAKFAST,
        name: data.name,
        kcal: data.kcal,
        proteinG: 22,
        source: MealLogSource.TEMPLATE,
        templateId: 'huevos-pan-palta',
        barcode: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      }),
    );
    const log = await service.createLog(
      'user-a',
      {
        slot: MealSlot.BREAKFAST,
        source: MealLogSource.TEMPLATE,
        templateId: 'huevos-pan-palta',
      },
      now,
    );
    expect(findById).toHaveBeenCalledWith('user-a');
    expect(createLog).toHaveBeenCalledWith(
      'user-a',
      expect.objectContaining({
        templateId: 'huevos-pan-palta',
        kcal: 420,
      }),
    );
    expect(log.kcal).toBe(420);
  });
});
