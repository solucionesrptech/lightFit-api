-- CreateTable
CREATE TABLE "UserWaterIntakeEstimate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weightKg" DECIMAL(8,3) NOT NULL,
    "activityMinutes" INTEGER NOT NULL,
    "hotWeather" BOOLEAN NOT NULL,
    "totalMl" INTEGER NOT NULL,
    "formulaVersion" INTEGER NOT NULL DEFAULT 1,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserWaterIntakeEstimate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserWaterIntakeEstimate_userId_key" ON "UserWaterIntakeEstimate"("userId");

-- AddForeignKey
ALTER TABLE "UserWaterIntakeEstimate" ADD CONSTRAINT "UserWaterIntakeEstimate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
