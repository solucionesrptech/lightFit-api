import {
  IsEnum,
  IsNumber,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ActivityLevel, PrimaryGoal, Sex, UnitSystem } from '@prisma/client';

/**
 * PATCH parcial del perfil autenticado.
 * targetWeightKg vive en UserGoal (activo); no en User.
 * No acepta userId ni onboardingCompletedAt desde el cliente.
 */
export class UpdateProfileDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'birthDate debe ser YYYY-MM-DD',
  })
  birthDate?: string;

  @IsOptional()
  @IsEnum(Sex)
  sex?: Sex;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(100)
  @Max(250)
  heightCm?: number;

  @IsOptional()
  @IsEnum(PrimaryGoal)
  primaryGoal?: PrimaryGoal;

  @IsOptional()
  @IsEnum(ActivityLevel)
  activityLevel?: ActivityLevel;

  @IsOptional()
  @IsEnum(UnitSystem)
  unitSystem?: UnitSystem;

  /**
   * Si viene informado (number), upsert del UserGoal activo.
   * Si se omite, no se toca UserGoal.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(30)
  @Max(350)
  targetWeightKg?: number;
}
