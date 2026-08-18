import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { WorkoutEffort, WorkoutSession } from '@prisma/client';
import { UsersRepository } from '../users/users.repository';
import { EnergyTargetService } from '../users/energy-target.service';
import { decimalToNumberOrNull } from '../users/profile.utils';
import { CreateWorkoutSessionDto } from './dto/create-workout-session.dto';
import {
  ActivityHubDto,
  ActivityWeekPlanDayDto,
  WorkoutSessionDto,
} from './dto/activity-hub.dto';
import { WorkoutSessionsRepository } from './workout-sessions.repository';
import {
  ALL_ROUTINE_IDS,
  availableRoutineIds,
  buildWeekDays,
  calendarDateInTimeZone,
  COMPLETED_LOOKBACK_DAYS,
  computeStreak,
  isCatalogRoutineId,
  pickTodayRoutine,
  resolveProgression,
  ROUTINE_CATALOG,
  type CatalogRoutineId,
} from './activity.util';
import {
  ActivityPlanner,
  createEmptyBodyTrend,
  isAdaptReason,
  type BodyTrendInput,
} from './activity-planner';

const BODY_TREND_LOOKBACK_DAYS = 56;

@Injectable()
export class WorkoutSessionsService {
  constructor(
    private readonly sessions: WorkoutSessionsRepository,
    private readonly users: UsersRepository,
    private readonly energyTargets: EnergyTargetService,
    private readonly planner: ActivityPlanner,
  ) {}

  async getHub(
    userId: string,
    now = new Date(),
    adapt?: string,
  ): Promise<ActivityHubDto> {
    const user = await this.requireActiveUser(userId);
    const timeZone = user.timezone || 'America/Santiago';
    const today = calendarDateInTimeZone(now, timeZone);
    const fromEndedAt = new Date(
      now.getTime() - COMPLETED_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
    );
    const trendFrom = new Date(
      now.getTime() - BODY_TREND_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
    );

    const [recent, lastByRoutine, weightPoints] = await Promise.all([
      this.sessions.findCompletedSince(userId, fromEndedAt),
      this.loadLastByRoutine(userId),
      this.energyTargets.listWeightKgSince(userId, trendFrom),
    ]);

    const completedDates = new Set(
      recent.map((row) => calendarDateInTimeZone(row.endedAt, timeZone)),
    );
    const completedRoutineIdsByDate = new Map<string, string[]>();
    for (const row of recent) {
      const date = calendarDateInTimeZone(row.endedAt, timeZone);
      const ids = completedRoutineIdsByDate.get(date) ?? [];
      ids.push(row.routineId);
      completedRoutineIdsByDate.set(date, ids);
    }

    const last = recent[0]
      ? {
          routineId: recent[0].routineId,
          calendarDate: calendarDateInTimeZone(recent[0].endedAt, timeZone),
        }
      : null;

    const fallbackTodayId = pickTodayRoutine({
      primaryGoal: user.primaryGoal,
      lastCompleted: last,
      today,
    });

    let planned = this.planner.plan({
      today,
      primaryGoal: user.primaryGoal,
      activityLevel: user.activityLevel,
      onboardingCompletedAt: user.onboardingCompletedAt,
      birthDate: user.birthDate,
      heightCm: decimalToNumberOrNull(user.heightCm),
      timeZone,
      now,
      bodyTrend: toBodyTrend(weightPoints),
      completedRoutineIdsByDate,
    });

    if (isAdaptReason(adapt)) {
      planned = this.planner.adapt(planned, adapt);
    }

    const progressions = ALL_ROUTINE_IDS.map((routineId) =>
      resolveProgression(routineId, lastByRoutine[routineId] ?? null),
    );
    const todayProgression = progressions.find(
      (item) => item.routineId === planned.today.routineId,
    );
    if (
      planned.today.sessionType === 'WALK' &&
      planned.today.adaptedFrom === null &&
      todayProgression?.durationSeconds
    ) {
      planned = {
        ...planned,
        today: {
          ...planned.today,
          durationMinutes: Math.round(todayProgression.durationSeconds / 60),
        },
      };
    }

    planned = {
      ...planned,
      today: {
        ...planned.today,
        startPath: withDurationQuery(
          planned.today.startPath,
          planned.today.sessionType,
          planned.today.durationMinutes,
        ),
      },
    };

    const todayRoutineId = planned.today.routineId;
    const catalogToday = isCatalogRoutineId(todayRoutineId)
      ? todayRoutineId
      : fallbackTodayId;

    return {
      streak: computeStreak({ today, completedDates }),
      weekDays: buildWeekDays({ today, completedDates }),
      todayRoutineId,
      availableRoutineIds: availableRoutineIds(
        isCatalogRoutineId(todayRoutineId) ? todayRoutineId : catalogToday,
      ),
      progressions,
      completedToday: planned.today.completed || completedDates.has(today),
      challenge: {
        weekIndex: planned.weekIndex,
        weekCount: planned.weekCount,
        title: planned.title,
        summary: planned.summary,
        primaryGoalLabel: planned.primaryGoalLabel,
        completedCount: planned.completedCount,
        plannedActiveCount: planned.plannedActiveCount,
        usedSafeDefaults: planned.usedSafeDefaults,
        safetyNote: planned.safetyNote,
        conservativeLoad: planned.conservativeLoad,
        bodyTrend: planned.bodyTrend,
      },
      todaySession: planned.today,
      weekPlan: planned.weekPlan.map(toWeekPlanDay),
    };
  }

  async createSession(
    userId: string,
    dto: CreateWorkoutSessionDto,
  ): Promise<WorkoutSessionDto> {
    await this.requireActiveUser(userId);

    if (!isCatalogRoutineId(dto.routineId)) {
      throw new BadRequestException({
        code: 'ACTIVITY_ROUTINE_UNKNOWN',
        message: 'Rutina desconocida',
      });
    }

    const catalog = ROUTINE_CATALOG[dto.routineId];
    if (catalog.kind !== dto.kind) {
      throw new BadRequestException({
        code: 'ACTIVITY_SESSION_INVALID',
        message: 'El tipo no coincide con la rutina',
      });
    }

    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    if (
      Number.isNaN(startedAt.getTime()) ||
      Number.isNaN(endedAt.getTime()) ||
      endedAt.getTime() < startedAt.getTime()
    ) {
      throw new BadRequestException({
        code: 'ACTIVITY_SESSION_INVALID',
        message: 'El intervalo de la sesión no es válido',
      });
    }

    const feltPain = dto.feltPain === true;
    const row = await this.sessions.createForUser(userId, {
      kind: dto.kind,
      status: dto.status,
      routineId: dto.routineId,
      routineSlug: catalog.slug,
      titleSnapshot: catalog.title,
      startedAt,
      endedAt,
      plannedRoundCount: dto.plannedRoundCount ?? catalog.baseRounds,
      completedRoundCount: dto.completedRoundCount ?? null,
      plannedDurationSeconds:
        dto.plannedDurationSeconds ?? catalog.baseDurationSeconds,
      durationSeconds: dto.durationSeconds,
      effort: dto.effort ?? null,
      usedLowImpact: dto.usedLowImpact ?? false,
      feltPain,
      progressionApplied: feltPain
        ? 'blocked_pain'
        : (dto.progressionApplied ?? null),
    });

    return this.toDto(row);
  }

  private async loadLastByRoutine(userId: string) {
    const entries = await Promise.all(
      ALL_ROUTINE_IDS.map(async (routineId) => {
        const row = await this.sessions.findLatestCompletedByRoutine(
          userId,
          routineId,
        );
        return [routineId, row] as const;
      }),
    );

    const map: Partial<
      Record<
        CatalogRoutineId,
        {
          effort: WorkoutEffort | null;
          feltPain: boolean;
          plannedRoundCount: number | null;
          completedRoundCount: number | null;
          plannedDurationSeconds: number | null;
        }
      >
    > = {};

    for (const [routineId, row] of entries) {
      if (!row) {
        continue;
      }
      map[routineId] = {
        effort: row.effort,
        feltPain: row.feltPain,
        plannedRoundCount: row.plannedRoundCount,
        completedRoundCount: row.completedRoundCount,
        plannedDurationSeconds: row.plannedDurationSeconds,
      };
    }
    return map;
  }

  private async requireActiveUser(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'AUTH_UNAUTHORIZED',
        message: 'No autorizado',
      });
    }
    return user;
  }

  private toDto(row: WorkoutSession): WorkoutSessionDto {
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      routineId: row.routineId,
      routineSlug: row.routineSlug,
      titleSnapshot: row.titleSnapshot,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt.toISOString(),
      plannedRoundCount: row.plannedRoundCount,
      completedRoundCount: row.completedRoundCount,
      plannedDurationSeconds: row.plannedDurationSeconds,
      durationSeconds: row.durationSeconds,
      effort: row.effort,
      usedLowImpact: row.usedLowImpact,
      feltPain: row.feltPain,
      progressionApplied: row.progressionApplied,
    };
  }
}

function toBodyTrend(
  points: Array<{ measuredAt: Date; weightKg: number }>,
): BodyTrendInput {
  const latest = points[points.length - 1] ?? points[0];
  if (!latest) {
    return createEmptyBodyTrend();
  }
  return {
    ...createEmptyBodyTrend(),
    weightKg: latest.weightKg,
    measuredAt: latest.measuredAt.toISOString(),
    sampleCount: points.length,
  };
}

function withDurationQuery(
  path: string | null,
  sessionType: ActivityWeekPlanDayDto['sessionType'],
  minutes: number | null,
): string | null {
  if (!path || minutes === null || sessionType !== 'WALK') {
    return path;
  }
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}minutes=${minutes}`;
}

function toWeekPlanDay(day: {
  date: string;
  label: string;
  sessionType: ActivityWeekPlanDayDto['sessionType'];
  title: string;
  durationMinutes: number | null;
  isToday: boolean;
  isRest: boolean;
  completed: boolean;
}): ActivityWeekPlanDayDto {
  let status: ActivityWeekPlanDayDto['status'] = 'pending';
  if (day.isRest) {
    status = 'rest';
  } else if (day.completed) {
    status = 'completed';
  } else if (day.isToday) {
    status = 'today';
  }
  return {
    date: day.date,
    label: day.label,
    sessionType: day.sessionType,
    title: day.title,
    durationMinutes: day.durationMinutes,
    isToday: day.isToday,
    isRest: day.isRest,
    completed: day.completed,
    status,
  };
}
