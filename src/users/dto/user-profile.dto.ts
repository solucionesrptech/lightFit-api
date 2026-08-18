import { ActivityLevel, PrimaryGoal, Sex, UnitSystem } from '@prisma/client';

export type UserProfileGoalDto = {
  id: string;
  targetWeightKg: number | null;
  targetBodyFatPercent: number | null;
  targetDate: string | null;
  isActive: boolean;
};

export type UserProfileDto = {
  id: string;
  email: string;
  displayName: string;
  birthDate: string | null;
  sex: Sex;
  heightCm: number | null;
  primaryGoal: PrimaryGoal | null;
  activityLevel: ActivityLevel | null;
  unitSystem: UnitSystem;
  timezone: string;
  onboardingCompletedAt: string | null;
  /**
   * Ruta relativa al API (`/users/me/avatar`) cuando hay avatar.
   * No es URL absoluta: evita acoplar al host. El binario vive en StorageProvider
   * bajo `avatarStorageKey` (no se expone la key al cliente).
   */
  avatarUrl: string | null;
  activeGoal: UserProfileGoalDto | null;
};
