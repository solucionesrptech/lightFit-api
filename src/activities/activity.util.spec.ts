import { PrimaryGoal } from '@prisma/client';
import {
  addDaysIso,
  availableRoutineIds,
  buildWeekDays,
  computeStreak,
  CORE_ROUTINE_ID,
  LEGS_ROUTINE_ID,
  mondayOfWeek,
  pickTodayRoutine,
  resolveProgression,
  WALK_ROUTINE_ID,
} from './activity.util';

describe('activity.util', () => {
  const today = '2026-08-17';

  it('lunes de la semana (lunes=inicio)', () => {
    expect(mondayOfWeek('2026-08-17')).toBe('2026-08-17');
    expect(mondayOfWeek('2026-08-19')).toBe('2026-08-17');
    expect(addDaysIso('2026-08-17', 1)).toBe('2026-08-18');
  });

  it('sin historial: bajar/salud → caminata; músculo → piernas; mantener → core', () => {
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.LOSE_WEIGHT,
        lastCompleted: null,
        today,
      }),
    ).toBe(WALK_ROUTINE_ID);
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.GAIN_MUSCLE,
        lastCompleted: null,
        today,
      }),
    ).toBe(LEGS_ROUTINE_ID);
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.MAINTAIN_WEIGHT,
        lastCompleted: null,
        today,
      }),
    ).toBe(CORE_ROUTINE_ID);
  });

  it('ayer fuerza y objetivo bajar → caminata de recuperación', () => {
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.LOSE_WEIGHT,
        lastCompleted: {
          routineId: LEGS_ROUTINE_ID,
          calendarDate: '2026-08-16',
        },
        today,
      }),
    ).toBe(WALK_ROUTINE_ID);
  });

  it('ayer piernas y objetivo músculo → core', () => {
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.GAIN_MUSCLE,
        lastCompleted: {
          routineId: LEGS_ROUTINE_ID,
          calendarDate: '2026-08-16',
        },
        today,
      }),
    ).toBe(CORE_ROUTINE_ID);
  });

  it('hoy ya caminó → core corto', () => {
    expect(
      pickTodayRoutine({
        primaryGoal: PrimaryGoal.LOSE_WEIGHT,
        lastCompleted: { routineId: WALK_ROUTINE_ID, calendarDate: today },
        today,
      }),
    ).toBe(CORE_ROUTINE_ID);
  });

  it('disponibles excluyen la de hoy', () => {
    expect(availableRoutineIds(WALK_ROUTINE_ID)).toEqual([
      LEGS_ROUTINE_ID,
      CORE_ROUTINE_ID,
      'indoor-cardio',
      'mobility-chair',
    ]);
  });

  it('fácil en piernas suma 1 ronda con tope', () => {
    const plus = resolveProgression(LEGS_ROUTINE_ID, {
      effort: 'EASY',
      feltPain: false,
      plannedRoundCount: 3,
      completedRoundCount: 3,
      plannedDurationSeconds: null,
    });
    expect(plus.roundCount).toBe(4);
    expect(plus.applied).toBe('plus_round');

    const capped = resolveProgression(LEGS_ROUTINE_ID, {
      effort: 'EASY',
      feltPain: false,
      plannedRoundCount: 5,
      completedRoundCount: 5,
      plannedDurationSeconds: null,
    });
    expect(capped.roundCount).toBe(5);
    expect(capped.applied).toBe('none');
  });

  it('duro en core activa bajo impacto', () => {
    const hard = resolveProgression(CORE_ROUTINE_ID, {
      effort: 'HARD',
      feltPain: false,
      plannedRoundCount: 2,
      completedRoundCount: 2,
      plannedDurationSeconds: null,
    });
    expect(hard.useLowImpact).toBe(true);
    expect(hard.applied).toBe('low_impact');
  });

  it('fácil en caminata suma 60 s', () => {
    const walk = resolveProgression(WALK_ROUTINE_ID, {
      effort: 'EASY',
      feltPain: false,
      plannedRoundCount: null,
      completedRoundCount: null,
      plannedDurationSeconds: 900,
    });
    expect(walk.durationSeconds).toBe(960);
    expect(walk.applied).toBe('plus_duration');
  });

  it('dolor no sube volumen y fuerza bajo impacto', () => {
    const pain = resolveProgression(LEGS_ROUTINE_ID, {
      effort: 'EASY',
      feltPain: true,
      plannedRoundCount: 3,
      completedRoundCount: 3,
      plannedDurationSeconds: null,
    });
    expect(pain.roundCount).toBe(3);
    expect(pain.useLowImpact).toBe(true);
    expect(pain.applied).toBe('low_impact');
  });

  it('racha consecutiva y quiebre', () => {
    const dates = new Set(['2026-08-15', '2026-08-16', '2026-08-17']);
    expect(computeStreak({ today, completedDates: dates })).toEqual({
      currentDays: 3,
      label: '3 días seguidos',
    });
    expect(
      computeStreak({
        today,
        completedDates: new Set(['2026-08-14']),
      }).currentDays,
    ).toBe(0);
    expect(
      computeStreak({
        today,
        completedDates: new Set(['2026-08-16']),
      }),
    ).toEqual({ currentDays: 1, label: '1 día seguido' });
  });

  it('semana lunes–domingo marca hoy y completados', () => {
    const week = buildWeekDays({
      today,
      completedDates: new Set(['2026-08-17']),
    });
    expect(week).toHaveLength(7);
    expect(week[0]).toMatchObject({
      id: 'lun',
      date: '2026-08-17',
      isToday: true,
      completed: true,
    });
    expect(week[1]?.isToday).toBe(false);
    expect(week[1]?.completed).toBe(false);
  });
});
