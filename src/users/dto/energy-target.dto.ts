import { ActivityLevel, BmrSource, PrimaryGoal, Sex } from '@prisma/client';
import type { EnergyTargetReason } from '../energy-target.util';

export type EnergyTargetDto = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  primaryGoal: PrimaryGoal;
  bmrKcal: number;
  bmrSource: BmrSource;
  activityMultiplier: number;
  tdeeKcal: number;
  targetKcal: number;
  proteinG: number;
  deltaKcal: number;
  weightTrendKgPerWeek: number | null;
  recalibrationApplied: boolean;
  formulaVersion: number;
  sourceMeasurementId: string | null;
  calculatedAt: string;
};

export type EnergyTargetResponseDto = {
  target: EnergyTargetDto | null;
  reason: EnergyTargetReason;
};
