import {
  ActivityLevel,
  PrimaryGoal,
  Prisma,
  Sex,
  UnitSystem,
  User,
  WorkoutKind,
  WorkoutSession,
  WorkoutSessionStatus,
} from '@prisma/client';
import { WorkoutSessionsService } from './workout-sessions.service';
import { WorkoutSessionsRepository } from './workout-sessions.repository';
import { UsersRepository } from '../users/users.repository';
import { WALK_ROUTINE_ID } from './activity.util';
import { DeterministicActivityPlanner } from './activity-planner';
import { EnergyTargetService } from '../users/energy-target.service';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'a@example.com',
    displayName: 'Ana',
    passwordHash: 'hash',
    heightCm: new Prisma.Decimal('165.00'),
    sex: Sex.FEMALE,
    birthDate: new Date('1990-01-01T00:00:00.000Z'),
    timezone: 'America/Santiago',
    primaryGoal: PrimaryGoal.LOSE_WEIGHT,
    activityLevel: ActivityLevel.LIGHT,
    unitSystem: UnitSystem.METRIC,
    onboardingCompletedAt: new Date('2026-08-01T00:00:00.000Z'),
    avatarStorageKey: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function buildSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 's1',
    userId: 'user-1',
    kind: WorkoutKind.WALK,
    status: WorkoutSessionStatus.COMPLETED,
    routineId: WALK_ROUTINE_ID,
    routineSlug: 'caminar',
    titleSnapshot: 'Caminata',
    startedAt: new Date('2026-08-17T12:00:00.000Z'),
    endedAt: new Date('2026-08-17T12:20:00.000Z'),
    plannedRoundCount: null,
    completedRoundCount: null,
    plannedDurationSeconds: 900,
    durationSeconds: 900,
    effort: null,
    usedLowImpact: false,
    feltPain: false,
    progressionApplied: null,
    createdAt: new Date('2026-08-17T12:20:00.000Z'),
    updatedAt: new Date('2026-08-17T12:20:00.000Z'),
    ...overrides,
  };
}

describe('WorkoutSessionsService', () => {
  const findById = jest.fn();
  const findCompletedSince = jest.fn();
  const findLatestCompleted = jest.fn();
  const findLatestCompletedByRoutine = jest.fn();
  const createForUser = jest.fn();

  const listWeightKgSince = jest.fn();

  const users = { findById } as unknown as UsersRepository;
  const sessions = {
    findCompletedSince,
    findLatestCompleted,
    findLatestCompletedByRoutine,
    createForUser,
  } as unknown as WorkoutSessionsRepository;
  const energyTargets = {
    listWeightKgSince,
  } as unknown as EnergyTargetService;
  const planner = new DeterministicActivityPlanner();

  const service = new WorkoutSessionsService(
    sessions,
    users,
    energyTargets,
    planner,
  );
  const now = new Date('2026-08-17T20:00:00.000Z');

  beforeEach(() => {
    jest.clearAllMocks();
    findById.mockResolvedValue(buildUser());
    findCompletedSince.mockResolvedValue([]);
    findLatestCompletedByRoutine.mockResolvedValue(null);
    listWeightKgSince.mockResolvedValue([]);
    createForUser.mockImplementation((_id: string, data: object) =>
      buildSession(data),
    );
  });

  it('hub sin historial propone caminata si el objetivo es bajar', async () => {
    const hub = await service.getHub('user-1', now);
    expect(hub.todayRoutineId).toBe(WALK_ROUTINE_ID);
    expect(hub.streak.currentDays).toBe(0);
    expect(hub.completedToday).toBe(false);
    expect(hub.weekDays).toHaveLength(7);
    expect(hub.progressions).toHaveLength(5);
    expect(hub.todaySession.sessionType).toBe('WALK');
    expect(hub.challenge.weekCount).toBe(4);
    expect(hub.weekPlan).toHaveLength(7);
  });

  it('hub aísla por userId del JWT', async () => {
    await service.getHub('user-a', now);
    expect(findById).toHaveBeenCalledWith('user-a');
    expect(findCompletedSince).toHaveBeenCalledWith('user-a', expect.any(Date));
  });

  it('crea sesión validando catálogo y persiste snapshot', async () => {
    const created = await service.createSession('user-1', {
      kind: WorkoutKind.WALK,
      status: WorkoutSessionStatus.COMPLETED,
      routineId: WALK_ROUTINE_ID,
      startedAt: '2026-08-17T12:00:00.000Z',
      endedAt: '2026-08-17T12:15:00.000Z',
      durationSeconds: 900,
    });
    expect(createForUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        routineId: WALK_ROUTINE_ID,
        routineSlug: 'caminar',
        titleSnapshot: 'Caminata suave',
        durationSeconds: 900,
      }),
    );
    expect(created.routineId).toBe(WALK_ROUTINE_ID);
  });

  it('rechaza rutina desconocida', async () => {
    await expect(
      service.createSession('user-1', {
        kind: WorkoutKind.GUIDED_ROUTINE,
        status: WorkoutSessionStatus.COMPLETED,
        routineId: 'unknown',
        startedAt: '2026-08-17T12:00:00.000Z',
        endedAt: '2026-08-17T12:10:00.000Z',
        durationSeconds: 600,
      }),
    ).rejects.toMatchObject({ response: { code: 'ACTIVITY_ROUTINE_UNKNOWN' } });
    expect(createForUser).not.toHaveBeenCalled();
  });

  it('si ya caminó hoy, el plan de lunes queda completado y no salta a otra rutina', async () => {
    findCompletedSince.mockResolvedValue([
      buildSession({
        endedAt: new Date('2026-08-17T16:00:00.000Z'),
      }),
    ]);
    const hub = await service.getHub('user-1', now);
    expect(hub.todayRoutineId).toBe(WALK_ROUTINE_ID);
    expect(hub.todaySession.completed).toBe(true);
    expect(hub.completedToday).toBe(true);
    expect(hub.streak.currentDays).toBeGreaterThanOrEqual(1);
  });

  it('adapt=RAIN sustituye la caminata de hoy', async () => {
    const hub = await service.getHub('user-1', now, 'RAIN');
    expect(hub.todayRoutineId).toBe('indoor-cardio');
    expect(hub.todaySession.sessionType).toBe('INDOOR_CARDIO');
    expect(hub.todaySession.adaptedFrom?.reason).toBe('RAIN');
  });
});
