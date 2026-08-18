-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('FEMALE', 'MALE', 'OTHER', 'UNSPECIFIED');

-- CreateEnum
CREATE TYPE "MeasurementSource" AS ENUM ('MANUAL', 'XIAOMI_S400');

-- CreateEnum
CREATE TYPE "StorageProviderKind" AS ENUM ('LOCAL', 'R2');

-- CreateEnum
CREATE TYPE "ImportJobStatus" AS ENUM ('UPLOADED', 'PROCESSING', 'PARSED', 'NEEDS_REVIEW', 'CONFIRMED', 'REJECTED', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "heightCm" DECIMAL(5,2),
    "sex" "Sex" NOT NULL DEFAULT 'UNSPECIFIED',
    "birthDate" DATE,
    "timezone" TEXT NOT NULL DEFAULT 'America/Santiago',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,
    "ipAddress" TEXT,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetWeightKg" DECIMAL(8,3),
    "targetBodyFatPercent" DECIMAL(6,2),
    "targetDate" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UploadedImage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storageProvider" "StorageProviderKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalFileName" TEXT,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "widthPx" INTEGER,
    "heightPx" INTEGER,
    "contentHashSha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "UploadedImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeasurementImportJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "uploadedImageId" TEXT NOT NULL,
    "status" "ImportJobStatus" NOT NULL DEFAULT 'UPLOADED',
    "detectedSource" "MeasurementSource",
    "ocrProvider" TEXT,
    "ocrRawText" TEXT,
    "ocrConfidence" DECIMAL(5,4),
    "ocrProviderPayload" JSONB,
    "parsedPayload" JSONB,
    "editedPayload" JSONB,
    "fieldsNeedingReview" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "possibleDuplicateMeasurementId" TEXT,
    "duplicateSignals" JSONB,
    "forceConfirmedDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "forceConfirmedAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MeasurementImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BodyMeasurement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "measuredAt" TIMESTAMP(3) NOT NULL,
    "source" "MeasurementSource" NOT NULL DEFAULT 'MANUAL',
    "importJobId" TEXT,
    "weightKg" DECIMAL(8,3) NOT NULL,
    "bodyScore" DECIMAL(6,2),
    "bmi" DECIMAL(6,2),
    "bodyFatPercent" DECIMAL(6,2),
    "fatMassKg" DECIMAL(8,3),
    "muscleMassKg" DECIMAL(8,3),
    "musclePercent" DECIMAL(6,2),
    "bodyWaterPercent" DECIMAL(6,2),
    "bodyWaterMassKg" DECIMAL(8,3),
    "proteinPercent" DECIMAL(6,2),
    "proteinMassKg" DECIMAL(8,3),
    "boneMassKg" DECIMAL(8,3),
    "boneMineralPercent" DECIMAL(6,2),
    "fatFreeMassKg" DECIMAL(8,3),
    "subcutaneousFatPercent" DECIMAL(6,2),
    "visceralFatLevel" DECIMAL(6,2),
    "basalMetabolismKcal" DECIMAL(8,2),
    "waistHipRatioEstimated" DECIMAL(6,3),
    "bodyAgeYears" INTEGER,
    "heartRateBpm" INTEGER,
    "bodyType" TEXT,
    "standardWeightKg" DECIMAL(8,3),
    "weightControlKg" DECIMAL(8,3),
    "fatControlKg" DECIMAL(8,3),
    "muscleControl" TEXT,
    "metricRanges" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BodyMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE INDEX "UserGoal_userId_isActive_idx" ON "UserGoal"("userId", "isActive");

-- CreateIndex
CREATE INDEX "UploadedImage_userId_createdAt_idx" ON "UploadedImage"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UploadedImage_userId_contentHashSha256_key" ON "UploadedImage"("userId", "contentHashSha256");

-- CreateIndex
CREATE INDEX "MeasurementImportJob_userId_status_createdAt_idx" ON "MeasurementImportJob"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MeasurementImportJob_uploadedImageId_idx" ON "MeasurementImportJob"("uploadedImageId");

-- CreateIndex
CREATE UNIQUE INDEX "BodyMeasurement_importJobId_key" ON "BodyMeasurement"("importJobId");

-- CreateIndex
CREATE INDEX "BodyMeasurement_userId_measuredAt_idx" ON "BodyMeasurement"("userId", "measuredAt");

-- CreateIndex
CREATE INDEX "BodyMeasurement_userId_source_measuredAt_idx" ON "BodyMeasurement"("userId", "source", "measuredAt");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserGoal" ADD CONSTRAINT "UserGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadedImage" ADD CONSTRAINT "UploadedImage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeasurementImportJob" ADD CONSTRAINT "MeasurementImportJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeasurementImportJob" ADD CONSTRAINT "MeasurementImportJob_uploadedImageId_fkey" FOREIGN KEY ("uploadedImageId") REFERENCES "UploadedImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeasurementImportJob" ADD CONSTRAINT "MeasurementImportJob_possibleDuplicateMeasurementId_fkey" FOREIGN KEY ("possibleDuplicateMeasurementId") REFERENCES "BodyMeasurement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BodyMeasurement" ADD CONSTRAINT "BodyMeasurement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BodyMeasurement" ADD CONSTRAINT "BodyMeasurement_importJobId_fkey" FOREIGN KEY ("importJobId") REFERENCES "MeasurementImportJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
