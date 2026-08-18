import { PrimaryGoal } from '@prisma/client';
import {
  addDaysIso,
  calendarDateInTimeZone,
  mondayOfWeek,
} from '../common/calendar-date';

export { addDaysIso, calendarDateInTimeZone, mondayOfWeek };

export const WALK_ROUTINE_ID = 'walk';
export const LEGS_ROUTINE_ID = 'beginner-legs';
export const CORE_ROUTINE_ID = 'core-inicial';
export const INDOOR_CARDIO_ROUTINE_ID = 'indoor-cardio';
export const MOBILITY_ROUTINE_ID = 'mobility-chair';
export const REST_ROUTINE_ID = 'rest';

export const ALL_ROUTINE_IDS = [
  LEGS_ROUTINE_ID,
  CORE_ROUTINE_ID,
  WALK_ROUTINE_ID,
  INDOOR_CARDIO_ROUTINE_ID,
  MOBILITY_ROUTINE_ID,
] as const;

export type CatalogRoutineId = (typeof ALL_ROUTINE_IDS)[number];

export type CatalogKind = 'GUIDED_ROUTINE' | 'WALK';

export type RoutineCatalogEntry = {
  id: CatalogRoutineId;
  kind: CatalogKind;
  slug: string;
  title: string;
  baseRounds: number | null;
  maxRounds: number | null;
  baseDurationSeconds: number | null;
  maxDurationSeconds: number | null;
  stepDurationSeconds: number | null;
};

export const ROUTINE_CATALOG: Record<CatalogRoutineId, RoutineCatalogEntry> = {
  'beginner-legs': {
    id: 'beginner-legs',
    kind: 'GUIDED_ROUTINE',
    slug: 'piernas-inicial',
    title: 'Fuerza de cuerpo completo',
    baseRounds: 3,
    maxRounds: 5,
    baseDurationSeconds: null,
    maxDurationSeconds: null,
    stepDurationSeconds: null,
  },
  'core-inicial': {
    id: 'core-inicial',
    kind: 'GUIDED_ROUTINE',
    slug: 'core-inicial',
    title: 'Core y estabilidad',
    baseRounds: 2,
    maxRounds: 4,
    baseDurationSeconds: null,
    maxDurationSeconds: null,
    stepDurationSeconds: null,
  },
  walk: {
    id: 'walk',
    kind: 'WALK',
    slug: 'caminar',
    title: 'Caminata suave',
    baseRounds: null,
    maxRounds: null,
    baseDurationSeconds: 15 * 60,
    maxDurationSeconds: 30 * 60,
    stepDurationSeconds: 60,
  },
  'indoor-cardio': {
    id: 'indoor-cardio',
    kind: 'GUIDED_ROUTINE',
    slug: 'cardio-casa',
    title: 'Cardio de bajo impacto en casa',
    baseRounds: 3,
    maxRounds: 3,
    baseDurationSeconds: 18 * 60,
    maxDurationSeconds: 18 * 60,
    stepDurationSeconds: null,
  },
  'mobility-chair': {
    id: 'mobility-chair',
    kind: 'GUIDED_ROUTINE',
    slug: 'movilidad-silla',
    title: 'Movilidad con silla',
    baseRounds: 2,
    maxRounds: 2,
    baseDurationSeconds: 10 * 60,
    maxDurationSeconds: 10 * 60,
    stepDurationSeconds: null,
  },
};

export const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
export const WEEKDAY_IDS = [
  'lun',
  'mar',
  'mie',
  'jue',
  'vie',
  'sab',
  'dom',
] as const;

export const MAX_SESSION_DURATION_SECONDS = 3 * 60 * 60;
export const COMPLETED_LOOKBACK_DAYS = 60;

export type LastCompletedSummary = {
  routineId: string;
  calendarDate: string;
};

export type LastSameRoutineSummary = {
  effort: 'EASY' | 'OK' | 'HARD' | null;
  feltPain: boolean;
  plannedRoundCount: number | null;
  completedRoundCount: number | null;
  plannedDurationSeconds: number | null;
};

export type ProgressionApplied =
  'none' | 'plus_round' | 'plus_duration' | 'low_impact';

export type RoutineProgression = {
  routineId: CatalogRoutineId;
  roundCount: number | null;
  durationSeconds: number | null;
  useLowImpact: boolean;
  applied: ProgressionApplied;
  hint: string | null;
};

export type WeekDaySnapshot = {
  id: string;
  date: string;
  label: string;
  completed: boolean;
  isToday: boolean;
};

export function isCatalogRoutineId(value: string): value is CatalogRoutineId {
  return (ALL_ROUTINE_IDS as readonly string[]).includes(value);
}

function otherGuided(routineId: string): CatalogRoutineId {
  return routineId === LEGS_ROUTINE_ID ? CORE_ROUTINE_ID : LEGS_ROUTINE_ID;
}

export function pickTodayRoutine(input: {
  primaryGoal: PrimaryGoal | null;
  lastCompleted: LastCompletedSummary | null;
  today: string;
}): CatalogRoutineId {
  const goal = input.primaryGoal ?? PrimaryGoal.IMPROVE_HEALTH;
  const last = input.lastCompleted;

  if (last && last.calendarDate === input.today) {
    return last.routineId === WALK_ROUTINE_ID
      ? CORE_ROUTINE_ID
      : WALK_ROUTINE_ID;
  }

  const lastWasYesterday =
    last !== null && addDaysIso(last.calendarDate, 1) === input.today;

  if (lastWasYesterday && last.routineId !== WALK_ROUTINE_ID) {
    if (goal === PrimaryGoal.GAIN_MUSCLE) {
      return otherGuided(last.routineId);
    }
    return WALK_ROUTINE_ID;
  }

  if (lastWasYesterday && last.routineId === WALK_ROUTINE_ID) {
    return LEGS_ROUTINE_ID;
  }

  if (goal === PrimaryGoal.GAIN_MUSCLE) {
    return LEGS_ROUTINE_ID;
  }
  if (goal === PrimaryGoal.MAINTAIN_WEIGHT) {
    return CORE_ROUTINE_ID;
  }
  return WALK_ROUTINE_ID;
}

export function availableRoutineIds(
  todayRoutineId: CatalogRoutineId,
): CatalogRoutineId[] {
  return ALL_ROUTINE_IDS.filter((id) => id !== todayRoutineId);
}

export function resolveProgression(
  routineId: CatalogRoutineId,
  lastSame: LastSameRoutineSummary | null,
): RoutineProgression {
  const catalog = ROUTINE_CATALOG[routineId];
  const baseRounds = catalog.baseRounds;
  const baseDuration = catalog.baseDurationSeconds;

  if (lastSame?.feltPain) {
    return {
      routineId,
      roundCount: baseRounds,
      durationSeconds: baseDuration,
      useLowImpact: true,
      applied: 'low_impact',
      hint: 'Hoy versión suave: en la última sesión hubo molestia. No subimos carga.',
    };
  }

  if (lastSame?.effort === 'EASY') {
    if (catalog.kind === 'WALK' && baseDuration !== null) {
      const previous = lastSame.plannedDurationSeconds ?? baseDuration;
      const step = catalog.stepDurationSeconds ?? 60;
      const max = catalog.maxDurationSeconds ?? previous;
      const durationSeconds = Math.min(previous + step, max);
      const minutes = Math.round(durationSeconds / 60);
      return {
        routineId,
        roundCount: null,
        durationSeconds,
        useLowImpact: false,
        applied: durationSeconds > previous ? 'plus_duration' : 'none',
        hint:
          durationSeconds > previous
            ? `Hoy ${minutes} min: la última caminata te resultó fácil`
            : null,
      };
    }
    if (baseRounds !== null && catalog.maxRounds !== null) {
      const previous =
        lastSame.completedRoundCount ??
        lastSame.plannedRoundCount ??
        baseRounds;
      const roundCount = Math.min(previous + 1, catalog.maxRounds);
      return {
        routineId,
        roundCount,
        durationSeconds: null,
        useLowImpact: false,
        applied: roundCount > previous ? 'plus_round' : 'none',
        hint:
          roundCount > previous
            ? `Hoy ${roundCount} rondas: la última te resultó fácil`
            : null,
      };
    }
  }

  if (lastSame?.effort === 'HARD' && catalog.kind === 'GUIDED_ROUTINE') {
    return {
      routineId,
      roundCount: baseRounds,
      durationSeconds: null,
      useLowImpact: true,
      applied: 'low_impact',
      hint: 'Hoy versión suave: la última te resultó dura',
    };
  }

  return {
    routineId,
    roundCount: baseRounds,
    durationSeconds: baseDuration,
    useLowImpact: false,
    applied: 'none',
    hint: null,
  };
}

export function buildWeekDays(input: {
  today: string;
  completedDates: ReadonlySet<string>;
}): WeekDaySnapshot[] {
  const monday = mondayOfWeek(input.today);
  return WEEKDAY_IDS.map((id, index) => {
    const date = addDaysIso(monday, index);
    return {
      id,
      date,
      label: WEEKDAY_LABELS[index],
      completed: input.completedDates.has(date),
      isToday: date === input.today,
    };
  });
}

export function computeStreak(input: {
  today: string;
  completedDates: ReadonlySet<string>;
}): { currentDays: number; label: string } {
  const hasToday = input.completedDates.has(input.today);
  const yesterday = addDaysIso(input.today, -1);
  const hasYesterday = input.completedDates.has(yesterday);

  if (!hasToday && !hasYesterday) {
    return { currentDays: 0, label: 'Sin racha aún' };
  }

  let cursor = hasToday ? input.today : yesterday;
  let count = 0;
  while (input.completedDates.has(cursor)) {
    count += 1;
    cursor = addDaysIso(cursor, -1);
  }

  const label = count === 1 ? '1 día seguido' : `${count} días seguidos`;
  return { currentDays: count, label };
}
