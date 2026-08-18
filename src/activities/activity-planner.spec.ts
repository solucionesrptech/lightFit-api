import { PrimaryGoal } from '@prisma/client';
import {
  adaptChallenge,
  challengeWeekIndex,
  createEmptyBodyTrend,
  planChallenge,
  type PlannerContext,
} from './activity-planner';
import {
  INDOOR_CARDIO_ROUTINE_ID,
  LEGS_ROUTINE_ID,
  WALK_ROUTINE_ID,
} from './activity.util';

function context(overrides: Partial<PlannerContext> = {}): PlannerContext {
  return {
    today: '2026-08-17',
    primaryGoal: PrimaryGoal.LOSE_WEIGHT,
    activityLevel: null,
    onboardingCompletedAt: new Date('2026-08-17T12:00:00.000Z'),
    birthDate: new Date('1983-03-01T00:00:00.000Z'),
    heightCm: 175,
    timeZone: 'America/Santiago',
    now: new Date('2026-08-17T20:00:00.000Z'),
    bodyTrend: {
      ...createEmptyBodyTrend(),
      weightKg: 109,
      measuredAt: '2026-08-16',
      sampleCount: 1,
    },
    completedRoutineIdsByDate: new Map(),
    ...overrides,
  };
}

describe('activity-planner', () => {
  it('semana 1 con objetivo bajar: lun caminata, no fuerza consecutiva, domingo descanso', () => {
    const plan = planChallenge(context());
    expect(plan.weekIndex).toBe(1);
    expect(plan.weekPlan).toHaveLength(7);
    expect(plan.weekPlan.map((day) => day.sessionType)).toEqual([
      'WALK',
      'STRENGTH',
      'WALK',
      'CORE',
      'STRENGTH',
      'WALK',
      'REST',
    ]);
    expect(plan.today.routineId).toBe(WALK_ROUTINE_ID);
    expect(plan.today.name).toContain('Caminata');
    expect(plan.summary).toMatch(/2 sesiones de fuerza/);
    expect(plan.summary).toMatch(/3 actividades aeróbicas/);
    expect(plan.today.badges).toEqual(
      expect.arrayContaining(['bajo impacto', 'sin saltos']),
    );
    expect(plan.today.badges).not.toContain('con silla');
  });

  it('lluvia sustituye caminata por cardio en casa equivalente', () => {
    const planned = planChallenge(context());
    const adapted = adaptChallenge(planned, 'RAIN');
    expect(adapted.today.routineId).toBe(INDOOR_CARDIO_ROUTINE_ID);
    expect(adapted.today.sessionType).toBe('INDOOR_CARDIO');
    expect(adapted.today.why).toMatch(/no puedes salir/);
    expect(adapted.today.badges).toEqual(
      expect.arrayContaining(['sin saltos', 'con silla']),
    );
    expect(adapted.today.adaptedFrom?.reason).toBe('RAIN');
    expect(adapted.weekPlan[1]?.routineId).toBe(LEGS_ROUTINE_ID);
  });

  it('molestia bloquea progresión', () => {
    const adapted = adaptChallenge(planChallenge(context()), 'DISCOMFORT');
    expect(adapted.today.blocksProgression).toBe(true);
    expect(adapted.today.why).toMatch(/molestia/);
  });

  it('una sola pesada no cambia el plan semanal', () => {
    const heavy = planChallenge(context());
    const light = planChallenge(
      context({
        bodyTrend: { ...createEmptyBodyTrend(), weightKg: 72, sampleCount: 1 },
      }),
    );
    expect(heavy.weekPlan.map((day) => day.sessionType)).toEqual(
      light.weekPlan.map((day) => day.sessionType),
    );
    expect(heavy.conservativeLoad).toBe(true);
    expect(light.conservativeLoad).toBe(false);
  });

  it('cardio en casa cuenta la caminata del día como hecha', () => {
    const plan = planChallenge(
      context({
        completedRoutineIdsByDate: new Map([
          ['2026-08-17', [INDOOR_CARDIO_ROUTINE_ID]],
        ]),
      }),
    );
    expect(plan.weekPlan[0]?.completed).toBe(true);
    expect(plan.today.completed).toBe(true);
  });

  it('índice de semana se queda en 4', () => {
    expect(
      challengeWeekIndex(
        new Date('2026-06-01T00:00:00.000Z'),
        '2026-08-17',
        'America/Santiago',
      ),
    ).toBe(4);
  });
});
