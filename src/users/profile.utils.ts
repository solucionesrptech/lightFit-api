import { Prisma } from '@prisma/client';

/** Edad en años cumplidos (UTC). `null` si la fecha es inválida o futura. */
export function ageYearsFromBirthDate(
  birthDate: Date,
  now: Date,
): number | null {
  if (Number.isNaN(birthDate.getTime())) {
    return null;
  }
  if (birthDate.getTime() >= now.getTime()) {
    return null;
  }

  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birthDate.getUTCMonth();
  const dayDiff = now.getUTCDate() - birthDate.getUTCDate();
  if (monthDiff < 0 || (monthDiff === 0 && dayDiff < 0)) {
    age -= 1;
  }

  return age;
}

/** Edad inclusive en [minAge, maxAge] respecto a `now`. */
export function isBirthDateAgeInRange(
  birthDate: Date,
  now: Date,
  minAge: number,
  maxAge: number,
): boolean {
  const age = ageYearsFromBirthDate(birthDate, now);
  return age !== null && age >= minAge && age <= maxAge;
}

export function parseIsoDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return null;
  }
  return date;
}

export function dateToIsoDateOnly(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function decimalToNumberOrNull(
  value: Prisma.Decimal | number | null | undefined,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const n = value.toNumber();
  return Number.isFinite(n) ? n : null;
}

/**
 * Onboarding completo cuando hay birthDate, heightCm y primaryGoal.
 * UNSPECIFIED se permite (opción explícita "Prefiero no indicarlo").
 * No distingue "nunca respondió" vs "eligió no indicarlo" sin sexSelectedAt.
 */
export function isOnboardingComplete(input: {
  birthDate: Date | null;
  heightCm: Prisma.Decimal | number | null;
  primaryGoal: string | null;
}): boolean {
  if (input.birthDate === null) {
    return false;
  }
  if (input.primaryGoal === null) {
    return false;
  }
  const height = decimalToNumberOrNull(input.heightCm);
  return height !== null;
}
