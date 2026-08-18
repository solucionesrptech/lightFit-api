import { MealLogSource, MealSlot } from '@prisma/client';
import type { EnergyTargetReason } from '../../users/energy-target.util';
import type { MealSlotId } from '../meal-catalog';

export type PlannedSlotDto = {
  slot: MealSlotId;
  templateId: string;
  name: string;
  kcal: number;
  proteinG: number;
};

export type MealLogDto = {
  id: string;
  eatenOn: string;
  slot: MealSlot;
  name: string;
  kcal: number;
  proteinG: number;
  source: MealLogSource;
  templateId: string | null;
  barcode: string | null;
};

export type NutritionWeekDayDto = {
  id: string;
  date: string;
  label: string;
  isToday: boolean;
  eatenKcal: number;
  eatenProteinG: number;
  slots: PlannedSlotDto[];
};

export type MealWeekPlanDto = {
  weekStartDate: string;
  weeklyWeightKg: number;
  targetKcal: number;
  proteinG: number;
  days: NutritionWeekDayDto[];
  generatedAt: string;
};

export type NutritionTodayDto = {
  date: string;
  logs: MealLogDto[];
  eatenKcal: number;
  eatenProteinG: number;
  remainingKcal: number | null;
  remainingProteinG: number | null;
};

export type NutritionWeekResponseDto = {
  plan: MealWeekPlanDto | null;
  reason: EnergyTargetReason;
  today: NutritionTodayDto;
};

export type NutritionDayResponseDto = {
  date: string;
  slots: PlannedSlotDto[] | null;
  logs: MealLogDto[];
  eatenKcal: number;
  eatenProteinG: number;
  remainingKcal: number | null;
  remainingProteinG: number | null;
  targetKcal: number | null;
  proteinG: number | null;
};

export type MealTemplateDto = {
  id: string;
  name: string;
  slots: MealSlotId[];
  kcal: number;
  proteinG: number;
  portionLabel: string;
};

export type BarcodeProductDto = {
  barcode: string;
  name: string;
  brands: string | null;
  kcalPer100g: number | null;
  proteinGPer100g: number | null;
  servingSize: string | null;
  kcalPerServing: number | null;
  proteinGPerServing: number | null;
};
