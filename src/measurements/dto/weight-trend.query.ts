import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { parseQueryInt } from './list-measurements.query';

/**
 * Query de tendencia de peso. Ausente → undefined (controller aplica default 30).
 * Presente e inválido → fallo de validación (no truncar).
 */
export class WeightTrendQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return parseQueryInt(value);
  })
  @IsInt()
  @Min(2)
  @Max(100)
  limit?: number;
}

export const DEFAULT_WEIGHT_TREND_LIMIT = 30;
