import { Injectable } from '@nestjs/common';
import {
  WorkoutEffort,
  WorkoutKind,
  WorkoutSession,
  WorkoutSessionStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type CreateWorkoutSessionData = {
  kind: WorkoutKind;
  status: WorkoutSessionStatus;
  routineId: string;
  routineSlug: string;
  titleSnapshot: string;
  startedAt: Date;
  endedAt: Date;
  plannedRoundCount: number | null;
  completedRoundCount: number | null;
  plannedDurationSeconds: number | null;
  durationSeconds: number;
  effort: WorkoutEffort | null;
  usedLowImpact: boolean;
  feltPain: boolean;
  progressionApplied: string | null;
};

@Injectable()
export class WorkoutSessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  createForUser(
    userId: string,
    data: CreateWorkoutSessionData,
  ): Promise<WorkoutSession> {
    return this.prisma.workoutSession.create({
      data: {
        userId,
        ...data,
      },
    });
  }

  findCompletedSince(
    userId: string,
    fromEndedAt: Date,
  ): Promise<WorkoutSession[]> {
    return this.prisma.workoutSession.findMany({
      where: {
        userId,
        status: WorkoutSessionStatus.COMPLETED,
        endedAt: { gte: fromEndedAt },
      },
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
    });
  }

  findLatestCompleted(userId: string): Promise<WorkoutSession | null> {
    return this.prisma.workoutSession.findFirst({
      where: { userId, status: WorkoutSessionStatus.COMPLETED },
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
    });
  }

  findLatestCompletedByRoutine(
    userId: string,
    routineId: string,
  ): Promise<WorkoutSession | null> {
    return this.prisma.workoutSession.findFirst({
      where: {
        userId,
        routineId,
        status: WorkoutSessionStatus.COMPLETED,
      },
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
    });
  }
}
