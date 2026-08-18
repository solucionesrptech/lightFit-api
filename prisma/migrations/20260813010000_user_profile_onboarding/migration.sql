-- CreateEnum
CREATE TYPE "PrimaryGoal" AS ENUM ('LOSE_WEIGHT', 'MAINTAIN_WEIGHT', 'GAIN_MUSCLE', 'IMPROVE_HEALTH');

-- CreateEnum
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE');

-- CreateEnum
CREATE TYPE "UnitSystem" AS ENUM ('METRIC', 'IMPERIAL');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "primaryGoal" "PrimaryGoal",
ADD COLUMN "activityLevel" "ActivityLevel",
ADD COLUMN "unitSystem" "UnitSystem" NOT NULL DEFAULT 'METRIC',
ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);
