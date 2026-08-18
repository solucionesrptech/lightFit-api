-- CreateEnum
CREATE TYPE "BmrSource" AS ENUM ('SCALE', 'MIFFLIN_ST_JEOR');

-- CreateTable
CREATE TABLE "UserEnergyTarget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weightKg" DECIMAL(8,3) NOT NULL,
    "heightCm" DECIMAL(5,2) NOT NULL,
    "ageYears" INTEGER NOT NULL,
    "sex" "Sex" NOT NULL,
    "activityLevel" "ActivityLevel" NOT NULL,
    "primaryGoal" "PrimaryGoal" NOT NULL,
    "bmrKcal" DECIMAL(8,2) NOT NULL,
    "bmrSource" "BmrSource" NOT NULL,
    "activityMultiplier" DECIMAL(4,3) NOT NULL,
    "tdeeKcal" DECIMAL(8,2) NOT NULL,
    "targetKcal" INTEGER NOT NULL,
    "proteinG" INTEGER NOT NULL,
    "deltaKcal" INTEGER NOT NULL,
    "weightTrendKgPerWeek" DECIMAL(6,3),
    "recalibrationApplied" BOOLEAN NOT NULL DEFAULT false,
    "formulaVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceMeasurementId" TEXT,
    "calculatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserEnergyTarget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserEnergyTarget_userId_key" ON "UserEnergyTarget"("userId");

-- AddForeignKey
ALTER TABLE "UserEnergyTarget" ADD CONSTRAINT "UserEnergyTarget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
