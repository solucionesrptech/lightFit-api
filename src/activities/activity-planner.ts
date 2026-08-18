import { Injectable } from '@nestjs/common';
import { ActivityLevel, PrimaryGoal } from '@prisma/client';
import {
  addDaysIso,
  calendarDateInTimeZone,
  mondayOfWeek,
} from '../common/calendar-date';
import {
  CORE_ROUTINE_ID,
  INDOOR_CARDIO_ROUTINE_ID,
  LEGS_ROUTINE_ID,
  MOBILITY_ROUTINE_ID,
  REST_ROUTINE_ID,
  WALK_ROUTINE_ID,
} from './activity.util';

export type SessionType =
  'WALK' | 'STRENGTH' | 'CORE' | 'MOBILITY' | 'REST' | 'INDOOR_CARDIO';

export type AdaptReason =
  'RAIN' | 'SHORT_TIME' | 'TIRED' | 'DISCOMFORT' | 'OTHER';

export const ADAPT_REASONS: readonly AdaptReason[] = [
  'RAIN',
  'SHORT_TIME',
  'TIRED',
  'DISCOMFORT',
  'OTHER',
] as const;

export type BodyTrendInput = {
  weightKg: number | null;
  bodyFatPercent: number | null;
  muscleMassKg: number | null;
  bodyWaterPercent: number | null;
  visceralFatLevel: number | null;
  steps: number | null;
  activeMinutes: number | null;
  estimatedCalories: number | null;
  measuredAt: string | null;
  sampleCount: number;
};

export type PlannerContext = {
  today: string;
  primaryGoal: PrimaryGoal | null;
  activityLevel: ActivityLevel | null;
  onboardingCompletedAt: Date | null;
  birthDate: Date | null;
  heightCm: number | null;
  timeZone: string;
  now: Date;
  bodyTrend: BodyTrendInput;
  completedRoutineIdsByDate: ReadonlyMap<string, readonly string[]>;
};

export type PlannedDay = {
  date: string;
  weekdayIndex: number;
  label: string;
  sessionType: SessionType;
  routineId: string;
  title: string;
  durationMinutes: number | null;
  isToday: boolean;
  isRest: boolean;
  completed: boolean;
};

export type TodaySessionPlan = {
  routineId: string;
  sessionType: SessionType;
  name: string;
  durationMinutes: number | null;
  sessionGoal: string;
  why: string;
  equipment: string;
  badges: string[];
  startPath: string | null;
  isRest: boolean;
  completed: boolean;
  adaptedFrom: {
    routineId: string;
    reason: AdaptReason;
    explanation: string;
  } | null;
  blocksProgression: boolean;
};

export type PlannedChallenge = {
  weekIndex: number;
  weekCount: 4;
  title: string;
  summary: string;
  primaryGoal: PrimaryGoal | null;
  primaryGoalLabel: string;
  completedCount: number;
  plannedActiveCount: number;
  usedSafeDefaults: boolean;
  safetyNote: string;
  conservativeLoad: boolean;
  bodyTrend: BodyTrendInput;
  weekPlan: PlannedDay[];
  today: TodaySessionPlan;
};

export abstract class ActivityPlanner {
  abstract plan(context: PlannerContext): PlannedChallenge;
  abstract adapt(plan: PlannedChallenge, reason: AdaptReason): PlannedChallenge;
}

const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
const WEEK_COUNT = 4;
const HIGH_WEIGHT_KG = 100;
const WALK_MINUTES_BY_WEEK = [15, 16, 18, 20] as const;

type WeekSlot = {
  sessionType: Exclude<SessionType, 'INDOOR_CARDIO'>;
  routineId: string;
};

function goalLabel(goal: PrimaryGoal | null): string {
  switch (goal) {
    case PrimaryGoal.LOSE_WEIGHT:
      return 'Reducir peso';
    case PrimaryGoal.MAINTAIN_WEIGHT:
      return 'Mantener peso';
    case PrimaryGoal.GAIN_MUSCLE:
      return 'Ganar músculo';
    case PrimaryGoal.IMPROVE_HEALTH:
      return 'Mejorar salud';
    default:
      return 'Mejorar salud';
  }
}

function weekSlots(goal: PrimaryGoal | null): WeekSlot[] {
  if (goal === PrimaryGoal.GAIN_MUSCLE) {
    return [
      { sessionType: 'STRENGTH', routineId: LEGS_ROUTINE_ID },
      { sessionType: 'WALK', routineId: WALK_ROUTINE_ID },
      { sessionType: 'CORE', routineId: CORE_ROUTINE_ID },
      { sessionType: 'STRENGTH', routineId: LEGS_ROUTINE_ID },
      { sessionType: 'WALK', routineId: WALK_ROUTINE_ID },
      { sessionType: 'MOBILITY', routineId: MOBILITY_ROUTINE_ID },
      { sessionType: 'REST', routineId: REST_ROUTINE_ID },
    ];
  }
  return [
    { sessionType: 'WALK', routineId: WALK_ROUTINE_ID },
    { sessionType: 'STRENGTH', routineId: LEGS_ROUTINE_ID },
    { sessionType: 'WALK', routineId: WALK_ROUTINE_ID },
    { sessionType: 'CORE', routineId: CORE_ROUTINE_ID },
    { sessionType: 'STRENGTH', routineId: LEGS_ROUTINE_ID },
    { sessionType: 'WALK', routineId: WALK_ROUTINE_ID },
    { sessionType: 'REST', routineId: REST_ROUTINE_ID },
  ];
}

export function challengeWeekIndex(
  onboardingCompletedAt: Date | null,
  today: string,
  timeZone: string,
): number {
  if (onboardingCompletedAt === null) {
    return 1;
  }
  const startDay = calendarDateInTimeZone(onboardingCompletedAt, timeZone);
  const startMonday = mondayOfWeek(startDay);
  const todayMonday = mondayOfWeek(today);
  let weeks = 0;
  let cursor = startMonday;
  while (cursor < todayMonday && weeks < WEEK_COUNT - 1) {
    cursor = addDaysIso(cursor, 7);
    weeks += 1;
  }
  return weeks + 1;
}

function walkMinutesForWeek(weekIndex: number): number {
  const index = Math.min(Math.max(weekIndex, 1), WEEK_COUNT) - 1;
  return WALK_MINUTES_BY_WEEK[index];
}

function durationForSlot(slot: WeekSlot, weekIndex: number): number | null {
  if (slot.sessionType === 'REST') {
    return null;
  }
  if (slot.sessionType === 'WALK') {
    return walkMinutesForWeek(weekIndex);
  }
  if (slot.sessionType === 'STRENGTH') {
    return 12;
  }
  if (slot.sessionType === 'CORE') {
    return 7;
  }
  return 10;
}

function sessionTitle(sessionType: SessionType): string {
  switch (sessionType) {
    case 'WALK':
      return 'Caminata suave';
    case 'STRENGTH':
      return 'Fuerza de cuerpo completo';
    case 'CORE':
      return 'Core y estabilidad';
    case 'MOBILITY':
      return 'Movilidad con silla';
    case 'INDOOR_CARDIO':
      return 'Cardio de bajo impacto en casa';
    case 'REST':
      return 'Descanso';
  }
}

function sessionGoal(sessionType: SessionType): string {
  switch (sessionType) {
    case 'WALK':
      return 'Actividad aeróbica continua a ritmo cómodo';
    case 'STRENGTH':
      return 'Fuerza de piernas, cadera y tronco con apoyo';
    case 'CORE':
      return 'Estabilidad del tronco, no reducción local de grasa';
    case 'MOBILITY':
      return 'Movilidad suave y recuperación';
    case 'INDOOR_CARDIO':
      return 'Estímulo aeróbico en casa, sin saltos';
    case 'REST':
      return 'Recuperación: el descanso también es parte del reto';
  }
}

function equipmentFor(sessionType: SessionType): string {
  switch (sessionType) {
    case 'WALK':
      return 'Zapatillas cómodas';
    case 'STRENGTH':
    case 'CORE':
    case 'MOBILITY':
    case 'INDOOR_CARDIO':
      return 'Silla firme y una pared libre';
    case 'REST':
      return 'Ninguno';
  }
}

function startPathFor(
  routineId: string,
  sessionType: SessionType,
): string | null {
  if (sessionType === 'REST') {
    return null;
  }
  if (sessionType === 'WALK') {
    return '/actividad/caminar';
  }
  if (sessionType === 'INDOOR_CARDIO') {
    return '/actividad/rutinas/cardio-casa';
  }
  if (sessionType === 'MOBILITY') {
    return '/actividad/rutinas/movilidad-silla';
  }
  if (routineId === LEGS_ROUTINE_ID) {
    return '/actividad/rutinas/piernas-inicial';
  }
  if (routineId === CORE_ROUTINE_ID) {
    return '/actividad/rutinas/core-inicial';
  }
  return null;
}

function defaultBadges(sessionType: SessionType): string[] {
  if (sessionType === 'REST') {
    return [];
  }
  const badges = ['bajo impacto', 'sin saltos'];
  if (sessionType !== 'WALK') {
    badges.push('con silla');
  }
  return badges;
}

function whyForToday(input: {
  sessionType: SessionType;
  primaryGoalLabel: string;
  weekIndex: number;
  conservativeLoad: boolean;
}): string {
  const week = `Es el trabajo previsto para la semana ${input.weekIndex} de 4`;
  const goal = `y encaja con tu objetivo de ${input.primaryGoalLabel.toLowerCase()}`;
  if (input.sessionType === 'REST') {
    return `${week}: recuperar para poder repetir fuerza y caminata el resto de la semana.`;
  }
  if (input.sessionType === 'CORE') {
    return `${week} ${goal}. El core se entrena para estabilidad y control; no reduce grasa solo en el abdomen.`;
  }
  if (input.sessionType === 'WALK') {
    return `${week} ${goal}. La caminata es la actividad aeróbica más segura para empezar y mantener constancia.`;
  }
  if (input.conservativeLoad) {
    return `${week} ${goal}. Usamos movimientos controlados, con apoyo y sin saltos.`;
  }
  return `${week} ${goal}.`;
}

function weekSummary(input: {
  primaryGoalLabel: string;
  slots: WeekSlot[];
  conservativeLoad: boolean;
  usedSafeDefaults: boolean;
}): string {
  const aerobic = input.slots.filter(
    (slot) => slot.sessionType === 'WALK',
  ).length;
  const strength = input.slots.filter(
    (slot) => slot.sessionType === 'STRENGTH',
  ).length;
  const defaults = input.usedSafeDefaults
    ? ' Faltan algunos datos del perfil: partimos de una carga suave y segura.'
    : '';
  const load = input.conservativeLoad
    ? ' Priorizamos bajo impacto y apoyo con silla.'
    : '';
  return `Continuaremos trabajando en ${input.primaryGoalLabel.toLowerCase()} y en tu resistencia. Esta semana tendrás ${strength} sesiones de fuerza de cuerpo completo, ${aerobic} actividades aeróbicas y espacios de core, movilidad y recuperación.${load}${defaults}`;
}

function emptyBodyTrend(): BodyTrendInput {
  return {
    weightKg: null,
    bodyFatPercent: null,
    muscleMassKg: null,
    bodyWaterPercent: null,
    visceralFatLevel: null,
    steps: null,
    activeMinutes: null,
    estimatedCalories: null,
    measuredAt: null,
    sampleCount: 0,
  };
}

export function createEmptyBodyTrend(): BodyTrendInput {
  return emptyBodyTrend();
}

export function isAdaptReason(value: string | undefined): value is AdaptReason {
  return (
    value !== undefined && (ADAPT_REASONS as readonly string[]).includes(value)
  );
}

export function planChallenge(context: PlannerContext): PlannedChallenge {
  const goal = context.primaryGoal;
  const usedSafeDefaults =
    goal === null ||
    context.bodyTrend.weightKg === null ||
    context.onboardingCompletedAt === null;
  const conservativeLoad =
    context.bodyTrend.weightKg === null ||
    context.bodyTrend.weightKg >= HIGH_WEIGHT_KG;
  const weekIndex = challengeWeekIndex(
    context.onboardingCompletedAt,
    context.today,
    context.timeZone,
  );
  const slots = weekSlots(goal);
  const monday = mondayOfWeek(context.today);
  const primaryGoalLabel = goalLabel(goal);

  const weekPlan: PlannedDay[] = slots.map((slot, weekdayIndex) => {
    const date = addDaysIso(monday, weekdayIndex);
    const completedIds = context.completedRoutineIdsByDate.get(date) ?? [];
    const indoorCountsAsWalk =
      slot.sessionType === 'WALK' &&
      completedIds.includes(INDOOR_CARDIO_ROUTINE_ID);
    const completed =
      slot.sessionType === 'REST'
        ? false
        : completedIds.includes(slot.routineId) || indoorCountsAsWalk;
    return {
      date,
      weekdayIndex,
      label: WEEKDAY_LABELS[weekdayIndex],
      sessionType: slot.sessionType,
      routineId: slot.routineId,
      title: sessionTitle(slot.sessionType),
      durationMinutes: durationForSlot(slot, weekIndex),
      isToday: date === context.today,
      isRest: slot.sessionType === 'REST',
      completed,
    };
  });

  const todayDay = weekPlan.find((day) => day.isToday) ?? weekPlan[0];
  const plannedActiveCount = weekPlan.filter((day) => !day.isRest).length;
  const completedCount = weekPlan.filter((day) => day.completed).length;
  const badges = defaultBadges(todayDay.sessionType);

  const today: TodaySessionPlan = {
    routineId: todayDay.routineId,
    sessionType: todayDay.sessionType,
    name: todayDay.title,
    durationMinutes: todayDay.durationMinutes,
    sessionGoal: sessionGoal(todayDay.sessionType),
    why: whyForToday({
      sessionType: todayDay.sessionType,
      primaryGoalLabel,
      weekIndex,
      conservativeLoad,
    }),
    equipment: equipmentFor(todayDay.sessionType),
    badges,
    startPath: startPathFor(todayDay.routineId, todayDay.sessionType),
    isRest: todayDay.isRest,
    completed: todayDay.completed,
    adaptedFrom: null,
    blocksProgression: false,
  };

  return {
    weekIndex,
    weekCount: WEEK_COUNT,
    title: 'Tu reto de 4 semanas',
    summary: weekSummary({
      primaryGoalLabel,
      slots,
      conservativeLoad,
      usedSafeDefaults,
    }),
    primaryGoal: goal,
    primaryGoalLabel,
    completedCount,
    plannedActiveCount,
    usedSafeDefaults,
    safetyNote:
      'Si tienes hipertensión u otra condición de salud, consulta a un profesional antes de subir la intensidad. LightFit no diagnostica ni interpreta mediciones como resultados médicos.',
    conservativeLoad,
    bodyTrend: context.bodyTrend,
    weekPlan,
    today,
  };
}

function shortenMinutes(minutes: number | null, factor: number): number | null {
  if (minutes === null) {
    return null;
  }
  return Math.max(8, Math.round(minutes * factor));
}

export function adaptChallenge(
  plan: PlannedChallenge,
  reason: AdaptReason,
): PlannedChallenge {
  const today = plan.today;
  if (today.isRest) {
    return {
      ...plan,
      today: {
        ...today,
        adaptedFrom: {
          routineId: today.routineId,
          reason,
          explanation:
            'Hoy toca descanso. No lo sustituimos: recuperar también es entrenar.',
        },
      },
    };
  }

  if (
    reason === 'RAIN' ||
    (reason === 'OTHER' && today.sessionType === 'WALK')
  ) {
    if (today.sessionType === 'WALK' || today.sessionType === 'INDOOR_CARDIO') {
      const indoor: TodaySessionPlan = {
        routineId: INDOOR_CARDIO_ROUTINE_ID,
        sessionType: 'INDOOR_CARDIO',
        name: sessionTitle('INDOOR_CARDIO'),
        durationMinutes: 18,
        sessionGoal: sessionGoal('INDOOR_CARDIO'),
        why: 'Hoy estaba planificada una caminata. Como no puedes salir, la reemplazamos por una sesión doméstica que conserva el objetivo aeróbico, sin saltos y con ejercicios adecuados para comenzar.',
        equipment: equipmentFor('INDOOR_CARDIO'),
        badges: [
          'bajo impacto',
          'sin saltos',
          'con silla',
          'sin suelo obligatorio',
        ],
        startPath: startPathFor(INDOOR_CARDIO_ROUTINE_ID, 'INDOOR_CARDIO'),
        isRest: false,
        completed: today.completed,
        adaptedFrom: {
          routineId: today.routineId,
          reason,
          explanation:
            'Sustitución equivalente: mismo propósito aeróbico, en casa y con apoyo.',
        },
        blocksProgression: false,
      };
      return { ...plan, today: indoor };
    }
    return {
      ...plan,
      today: {
        ...today,
        badges: [...new Set([...today.badges, 'en casa'])],
        adaptedFrom: {
          routineId: today.routineId,
          reason,
          explanation:
            'Esta sesión ya se hace en casa. No hace falta cambiar el movimiento.',
        },
      },
    };
  }

  if (reason === 'SHORT_TIME') {
    return {
      ...plan,
      today: {
        ...today,
        durationMinutes: shortenMinutes(today.durationMinutes, 0.6),
        why: 'Acortamos la sesión para que puedas cumplir el estímulo del día sin rehacer el resto de la semana.',
        adaptedFrom: {
          routineId: today.routineId,
          reason,
          explanation:
            'Misma actividad, menos minutos. El plan semanal se mantiene.',
        },
        blocksProgression: false,
      },
    };
  }

  if (reason === 'TIRED') {
    return {
      ...plan,
      today: {
        ...today,
        durationMinutes: shortenMinutes(today.durationMinutes, 0.7),
        badges: [...new Set([...today.badges, 'versión suave'])],
        why: 'Bajamos el volumen y mantenemos movimientos controlados. Descansar un poco hoy evita forzar.',
        adaptedFrom: {
          routineId: today.routineId,
          reason,
          explanation: 'Misma sesión, más suave y más corta.',
        },
        blocksProgression: false,
      },
    };
  }

  const discomfortIndoor = today.sessionType === 'WALK';
  const nextType: SessionType = discomfortIndoor
    ? 'INDOOR_CARDIO'
    : today.sessionType;
  const nextRoutineId = discomfortIndoor
    ? INDOOR_CARDIO_ROUTINE_ID
    : today.routineId;

  return {
    ...plan,
    today: {
      ...today,
      routineId: nextRoutineId,
      sessionType: nextType,
      name: sessionTitle(nextType),
      durationMinutes: discomfortIndoor
        ? 12
        : shortenMinutes(today.durationMinutes, 0.7),
      sessionGoal: sessionGoal(nextType),
      why: 'Hay una molestia: no subimos intensidad ni cambiamos a un movimiento más exigente. Si el dolor continúa, detente y consulta a un profesional.',
      equipment: equipmentFor(nextType),
      badges: ['bajo impacto', 'sin saltos', 'con silla', 'sin progresión hoy'],
      startPath: startPathFor(nextRoutineId, nextType),
      adaptedFrom: {
        routineId: today.routineId,
        reason,
        explanation:
          'Sustitución conservadora. El dolor impide progresar volumen o dificultad.',
      },
      blocksProgression: true,
    },
  };
}

@Injectable()
export class DeterministicActivityPlanner extends ActivityPlanner {
  plan(context: PlannerContext): PlannedChallenge {
    return planChallenge(context);
  }

  adapt(plan: PlannedChallenge, reason: AdaptReason): PlannedChallenge {
    return adaptChallenge(plan, reason);
  }
}
