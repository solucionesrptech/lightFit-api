-- CreateEnum
CREATE TYPE "WorkoutKind" AS ENUM ('GUIDED_ROUTINE', 'WALK');

-- CreateEnum
CREATE TYPE "WorkoutSessionStatus" AS ENUM ('COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "WorkoutEffort" AS ENUM ('EASY', 'OK', 'HARD');

-- CreateTable
CREATE TABLE "WorkoutSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "WorkoutKind" NOT NULL,
    "status" "WorkoutSessionStatus" NOT NULL,
    "routineId" TEXT NOT NULL,
    "routineSlug" TEXT NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,
    "plannedRoundCount" INTEGER,
    "completedRoundCount" INTEGER,
    "plannedDurationSeconds" INTEGER,
    "durationSeconds" INTEGER NOT NULL,
    "effort" "WorkoutEffort",
    "usedLowImpact" BOOLEAN NOT NULL DEFAULT false,
    "progressionApplied" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkoutSession_userId_endedAt_idx" ON "WorkoutSession"("userId", "endedAt");

-- CreateIndex
CREATE INDEX "WorkoutSession_userId_routineId_endedAt_idx" ON "WorkoutSession"("userId", "routineId", "endedAt");

-- AddForeignKey
ALTER TABLE "WorkoutSession" ADD CONSTRAINT "WorkoutSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
