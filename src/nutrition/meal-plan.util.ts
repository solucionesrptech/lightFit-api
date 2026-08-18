import { addDaysIso } from '../common/calendar-date';
import {
  getTemplateById,
  isMealSlotId,
  MEAL_SLOTS,
  templatesForSlot,
  type MealSlotId,
  type MealTemplate,
} from './meal-catalog';

export const SLOT_KCAL_RATIOS: Record<MealSlotId, number> = {
  BREAKFAST: 0.25,
  LUNCH: 0.35,
  DINNER: 0.3,
  SNACK: 0.1,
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

export const MIN_LOG_KCAL = 1;
export const MAX_LOG_KCAL = 5000;
export const MIN_LOG_PROTEIN_G = 0;
export const MAX_LOG_PROTEIN_G = 400;
export const MAX_LOG_NAME_LENGTH = 120;
export const WEIGHT_WINDOW_DAYS = 7;

export type PlannedSlot = {
  slot: MealSlotId;
  templateId: string;
  name: string;
  kcal: number;
  proteinG: number;
};

export type PlannedDay = {
  date: string;
  slots: PlannedSlot[];
};

export type SlotBudget = {
  slot: MealSlotId;
  kcal: number;
  proteinG: number;
};

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function splitDailyBudget(
  targetKcal: number,
  proteinG: number,
): SlotBudget[] {
  const budgets: SlotBudget[] = [];
  let kcalAssigned = 0;
  let proteinAssigned = 0;

  for (let index = 0; index < MEAL_SLOTS.length; index += 1) {
    const slot = MEAL_SLOTS[index];
    const isLast = index === MEAL_SLOTS.length - 1;
    const kcal = isLast
      ? Math.max(0, targetKcal - kcalAssigned)
      : Math.round(targetKcal * SLOT_KCAL_RATIOS[slot]);
    const protein = isLast
      ? Math.max(0, proteinG - proteinAssigned)
      : Math.round(proteinG * SLOT_KCAL_RATIOS[slot]);
    kcalAssigned += kcal;
    proteinAssigned += protein;
    budgets.push({ slot, kcal, proteinG: protein });
  }

  return budgets;
}

export function pickTemplateForSlot(
  slot: MealSlotId,
  dayIndex: number,
  rotationOffset: number,
): MealTemplate {
  const list = templatesForSlot(slot);
  if (list.length === 0) {
    throw new Error(`No hay plantillas para ${slot}`);
  }
  const index = (dayIndex + rotationOffset) % list.length;
  return list[index];
}

export function buildWeekPlanDays(input: {
  weekStartDate: string;
  rotationOffset: number;
}): PlannedDay[] {
  const days: PlannedDay[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
    const date = addDaysIso(input.weekStartDate, dayIndex);
    const slots: PlannedSlot[] = MEAL_SLOTS.map((slot) => {
      const template = pickTemplateForSlot(
        slot,
        dayIndex,
        input.rotationOffset,
      );
      return {
        slot,
        templateId: template.id,
        name: template.name,
        kcal: template.kcal,
        proteinG: template.proteinG,
      };
    });
    days.push({ date, slots });
  }
  return days;
}

export function averageWeightKg(weights: number[]): number | null {
  const valid = weights.filter(
    (weight) => Number.isFinite(weight) && weight > 0,
  );
  if (valid.length === 0) {
    return null;
  }
  const sum = valid.reduce((total, weight) => total + weight, 0);
  return roundTo(sum / valid.length, 3);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePlannedSlot(value: unknown): PlannedSlot | null {
  if (!isRecord(value)) {
    return null;
  }
  if (typeof value.slot !== 'string' || !isMealSlotId(value.slot)) {
    return null;
  }
  if (typeof value.templateId !== 'string' || value.templateId.length === 0) {
    return null;
  }
  if (typeof value.name !== 'string' || value.name.length === 0) {
    return null;
  }
  if (typeof value.kcal !== 'number' || !Number.isInteger(value.kcal)) {
    return null;
  }
  if (typeof value.proteinG !== 'number' || !Number.isInteger(value.proteinG)) {
    return null;
  }
  return {
    slot: value.slot,
    templateId: value.templateId,
    name: value.name,
    kcal: value.kcal,
    proteinG: value.proteinG,
  };
}

export function parsePlannedDays(value: unknown): PlannedDay[] | null {
  if (!Array.isArray(value) || value.length !== 7) {
    return null;
  }
  const days: PlannedDay[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.date !== 'string') {
      return null;
    }
    if (!Array.isArray(item.slots) || item.slots.length !== 4) {
      return null;
    }
    const slots: PlannedSlot[] = [];
    for (const slotValue of item.slots) {
      const slot = parsePlannedSlot(slotValue);
      if (slot === null) {
        return null;
      }
      slots.push(slot);
    }
    days.push({ date: item.date, slots });
  }
  return days;
}

export function plannedSlotsForDate(
  days: PlannedDay[],
  isoDate: string,
): PlannedSlot[] | null {
  const match = days.find((day) => day.date === isoDate);
  return match ? match.slots : null;
}

export function resolveTemplateNutrition(
  templateId: string,
  overrides: { kcal?: number; proteinG?: number; name?: string },
): { name: string; kcal: number; proteinG: number } | null {
  const template = getTemplateById(templateId);
  if (template === null) {
    return null;
  }
  return {
    name: overrides.name?.trim() || template.name,
    kcal: overrides.kcal ?? template.kcal,
    proteinG: overrides.proteinG ?? template.proteinG,
  };
}
