import {
  WorkoutEffort,
  WorkoutKind,
  WorkoutSessionStatus,
} from '@prisma/client';
import type { ProgressionApplied } from '../activity.util';
import type {
  AdaptReason,
  BodyTrendInput,
  SessionType,
} from '../activity-planner';

export type WorkoutSessionDto = {
  id: string;
  kind: WorkoutKind;
  status: WorkoutSessionStatus;
  routineId: string;
  routineSlug: string;
  titleSnapshot: string;
  startedAt: string;
  endedAt: string;
  plannedRoundCount: number | null;
  completedRoundCount: number | null;
  plannedDurationSeconds: number | null;
  durationSeconds: number;
  effort: WorkoutEffort | null;
  usedLowImpact: boolean;
  feltPain: boolean;
  progressionApplied: string | null;
};

export type ActivityWeekDayDto = {
  id: string;
  date: string;
  label: string;
  completed: boolean;
  isToday: boolean;
};

export type ActivityProgressionDto = {
  routineId: string;
  roundCount: number | null;
  durationSeconds: number | null;
  useLowImpact: boolean;
  applied: ProgressionApplied;
  hint: string | null;
};

export type ActivityTodaySessionDto = {
  routineId: string;
  sessionType: SessionType;
  name: string;
  durationMinutes: number | null;
  sessionGoal: string;
  why: string;
  equipment: string;
  badges: string[];
  startPath: string | null;
  isRest: boolean;
  completed: boolean;
  blocksProgression: boolean;
  adaptedFrom: {
    routineId: string;
    reason: AdaptReason;
    explanation: string;
  } | null;
};

export type ActivityWeekPlanDayDto = {
  date: string;
  label: string;
  sessionType: SessionType;
  title: string;
  durationMinutes: number | null;
  isToday: boolean;
  isRest: boolean;
  completed: boolean;
  status: 'completed' | 'today' | 'pending' | 'rest';
};

export type ActivityChallengeDto = {
  weekIndex: number;
  weekCount: 4;
  title: string;
  summary: string;
  primaryGoalLabel: string;
  completedCount: number;
  plannedActiveCount: number;
  usedSafeDefaults: boolean;
  safetyNote: string;
  conservativeLoad: boolean;
  bodyTrend: BodyTrendInput;
};

export type ActivityHubDto = {
  streak: {
    currentDays: number;
    label: string;
  };
  weekDays: ActivityWeekDayDto[];
  todayRoutineId: string;
  availableRoutineIds: string[];
  progressions: ActivityProgressionDto[];
  completedToday: boolean;
  challenge: ActivityChallengeDto;
  todaySession: ActivityTodaySessionDto;
  weekPlan: ActivityWeekPlanDayDto[];
};
