import { MEAL_SLOTS } from './meal-catalog';
import {
  averageWeightKg,
  buildWeekPlanDays,
  parsePlannedDays,
  pickTemplateForSlot,
  splitDailyBudget,
} from './meal-plan.util';

describe('meal-plan.util', () => {
  it('reparte kcal y proteína en 4 slots sin perder el resto', () => {
    const budgets = splitDailyBudget(2000, 130);
    expect(budgets).toHaveLength(4);
    expect(budgets.map((item) => item.slot)).toEqual([...MEAL_SLOTS]);
    expect(budgets.reduce((sum, item) => sum + item.kcal, 0)).toBe(2000);
    expect(budgets.reduce((sum, item) => sum + item.proteinG, 0)).toBe(130);
    expect(budgets[0]?.kcal).toBe(500);
    expect(budgets[1]?.kcal).toBe(700);
    expect(budgets[2]?.kcal).toBe(600);
    expect(budgets[3]?.kcal).toBe(200);
  });

  it('rota plantillas por día y offset', () => {
    const first = pickTemplateForSlot('BREAKFAST', 0, 0);
    const rotated = pickTemplateForSlot('BREAKFAST', 0, 1);
    expect(first.id).not.toBe(rotated.id);
  });

  it('arma 7 días con 4 slots', () => {
    const days = buildWeekPlanDays({
      weekStartDate: '2026-08-17',
      rotationOffset: 0,
    });
    expect(days).toHaveLength(7);
    expect(days[0]?.date).toBe('2026-08-17');
    expect(days[6]?.date).toBe('2026-08-23');
    expect(days[0]?.slots).toHaveLength(4);
    const parsed = parsePlannedDays(days);
    expect(parsed).toEqual(days);
  });

  it('promedia pesos válidos', () => {
    expect(averageWeightKg([90, 91, 89])).toBe(90);
    expect(averageWeightKg([])).toBeNull();
    expect(averageWeightKg([-1, 0])).toBeNull();
  });

  it('rechaza JSON de plan incompleto', () => {
    expect(parsePlannedDays([])).toBeNull();
    expect(parsePlannedDays([{ date: '2026-08-17', slots: [] }])).toBeNull();
  });
});
