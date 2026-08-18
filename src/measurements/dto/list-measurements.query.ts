import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Parsea enteros de query string.
 * Rechaza decimales, NaN y no-numéricos devolviendo NaN
 * para que @IsInt falle (sin truncar en silencio).
 */
export function parseQueryInt(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      return Number.NaN;
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return undefined;
    }
    if (!/^-?\d+$/.test(trimmed)) {
      return Number.NaN;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n) || !Number.isInteger(n)) {
      return Number.NaN;
    }
    return n;
  }
  return Number.NaN;
}

/**
 * Query de listado. Ausente → undefined (el controller aplica default 20/0).
 * Presente e inválido → fallo de validación (no truncar).
 */
export class ListMeasurementsQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return parseQueryInt(value);
  })
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return parseQueryInt(value);
  })
  @IsInt()
  @Min(0)
  offset?: number;
}

export const DEFAULT_MEASUREMENTS_LIMIT = 20;
export const DEFAULT_MEASUREMENTS_OFFSET = 0;
