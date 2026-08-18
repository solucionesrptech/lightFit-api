import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MealLogSource, MealSlot } from '@prisma/client';
import {
  MAX_LOG_KCAL,
  MAX_LOG_NAME_LENGTH,
  MAX_LOG_PROTEIN_G,
  MIN_LOG_KCAL,
  MIN_LOG_PROTEIN_G,
} from '../meal-plan.util';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateMealLogDto {
  @IsOptional()
  @Matches(ISO_DATE)
  eatenOn?: string;

  @IsEnum(MealSlot)
  slot!: MealSlot;

  @IsEnum(MealLogSource)
  source!: MealLogSource;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  templateId?: string;

  @IsOptional()
  @Matches(/^\d{8,14}$/)
  barcode?: string;

  @ValidateIf(
    (body: CreateMealLogDto) =>
      body.source !== MealLogSource.TEMPLATE || body.name !== undefined,
  )
  @IsString()
  @MaxLength(MAX_LOG_NAME_LENGTH)
  name?: string;

  @ValidateIf(
    (body: CreateMealLogDto) =>
      body.source !== MealLogSource.TEMPLATE || body.kcal !== undefined,
  )
  @Type(() => Number)
  @IsInt()
  @Min(MIN_LOG_KCAL)
  @Max(MAX_LOG_KCAL)
  kcal?: number;

  @ValidateIf(
    (body: CreateMealLogDto) =>
      body.source !== MealLogSource.TEMPLATE || body.proteinG !== undefined,
  )
  @Type(() => Number)
  @IsInt()
  @Min(MIN_LOG_PROTEIN_G)
  @Max(MAX_LOG_PROTEIN_G)
  proteinG?: number;
}

export class NutritionDayQueryDto {
  @IsOptional()
  @Matches(ISO_DATE)
  date?: string;
}
