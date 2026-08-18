import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  WorkoutEffort,
  WorkoutKind,
  WorkoutSessionStatus,
} from '@prisma/client';
import { MAX_SESSION_DURATION_SECONDS } from '../activity.util';

/**
 * POST body de una sesión terminada. No acepta userId.
 */
export class CreateWorkoutSessionDto {
  @IsEnum(WorkoutKind)
  kind!: WorkoutKind;

  @IsEnum(WorkoutSessionStatus)
  status!: WorkoutSessionStatus;

  @IsString()
  routineId!: string;

  @IsDateString()
  startedAt!: string;

  @IsDateString()
  endedAt!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SESSION_DURATION_SECONDS)
  durationSeconds!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8)
  plannedRoundCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(8)
  completedRoundCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(30)
  @Max(MAX_SESSION_DURATION_SECONDS)
  plannedDurationSeconds?: number;

  @IsOptional()
  @IsEnum(WorkoutEffort)
  effort?: WorkoutEffort;

  @IsOptional()
  @IsBoolean()
  usedLowImpact?: boolean;

  @IsOptional()
  @IsBoolean()
  feltPain?: boolean;

  @IsOptional()
  @IsString()
  progressionApplied?: string;
}
