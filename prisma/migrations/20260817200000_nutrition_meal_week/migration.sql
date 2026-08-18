-- CreateEnum
CREATE TYPE "MealSlot" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');

-- CreateEnum
CREATE TYPE "MealLogSource" AS ENUM ('TEMPLATE', 'BARCODE', 'MANUAL');

-- CreateTable
CREATE TABLE "MealWeekPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekStartDate" DATE NOT NULL,
    "weeklyWeightKg" DECIMAL(8,3) NOT NULL,
    "targetKcal" INTEGER NOT NULL,
    "proteinG" INTEGER NOT NULL,
    "rotationOffset" INTEGER NOT NULL DEFAULT 0,
    "days" JSONB NOT NULL,
    "sourceEnergyCalculatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealWeekPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eatenOn" DATE NOT NULL,
    "slot" "MealSlot" NOT NULL,
    "name" TEXT NOT NULL,
    "kcal" INTEGER NOT NULL,
    "proteinG" INTEGER NOT NULL,
    "source" "MealLogSource" NOT NULL,
    "templateId" TEXT,
    "barcode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MealLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MealWeekPlan_userId_weekStartDate_key" ON "MealWeekPlan"("userId", "weekStartDate");

-- CreateIndex
CREATE INDEX "MealLog_userId_eatenOn_idx" ON "MealLog"("userId", "eatenOn");

-- AddForeignKey
ALTER TABLE "MealWeekPlan" ADD CONSTRAINT "MealWeekPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealLog" ADD CONSTRAINT "MealLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
