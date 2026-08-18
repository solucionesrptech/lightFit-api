import { Injectable } from '@nestjs/common';
import {
  BodyMeasurement,
  ImportJobStatus,
  MeasurementImportJob,
  MeasurementSource,
  Prisma,
  UploadedImage,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { ConfirmImportValidated } from './confirm-import.validation';
import {
  CONFIRMABLE_STATUSES,
  PROCESSABLE_STATUSES,
  REJECTABLE_STATUSES,
} from './process-status.policy';

export type JobWithImage = MeasurementImportJob & {
  uploadedImage: UploadedImage;
};

export class ConfirmClaimFailedError extends Error {
  constructor() {
    super('CONFIRM_CLAIM_FAILED');
    this.name = 'ConfirmClaimFailedError';
  }
}

@Injectable()
export class MeasurementImportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findActiveByUploadedImage(
    userId: string,
    uploadedImageId: string,
  ): Promise<MeasurementImportJob[]> {
    return this.prisma.measurementImportJob.findMany({
      where: {
        userId,
        uploadedImageId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  findByIdForUser(
    userId: string,
    importId: string,
  ): Promise<JobWithImage | null> {
    return this.prisma.measurementImportJob.findFirst({
      where: {
        id: importId,
        userId,
        deletedAt: null,
      },
      include: { uploadedImage: true },
    });
  }

  findConfirmedMeasurementForUser(
    userId: string,
    importId: string,
  ): Promise<BodyMeasurement | null> {
    return this.prisma.bodyMeasurement.findFirst({
      where: {
        userId,
        importJobId: importId,
        deletedAt: null,
      },
    });
  }

  /**
   * Último job de la misma imagen con OCR ya guardado (p.ej. tras REJECTED + nueva subida).
   */
  findLatestWithOcrByUploadedImage(
    userId: string,
    uploadedImageId: string,
  ): Promise<MeasurementImportJob | null> {
    return this.prisma.measurementImportJob.findFirst({
      where: {
        userId,
        uploadedImageId,
        deletedAt: null,
        ocrRawText: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  createUploadedInTx(
    tx: Prisma.TransactionClient,
    data: { userId: string; uploadedImageId: string },
  ): Promise<MeasurementImportJob> {
    return tx.measurementImportJob.create({
      data: {
        userId: data.userId,
        uploadedImageId: data.uploadedImageId,
        status: ImportJobStatus.UPLOADED,
      },
    });
  }

  createUploaded(data: {
    userId: string;
    uploadedImageId: string;
  }): Promise<MeasurementImportJob> {
    return this.prisma.measurementImportJob.create({
      data: {
        userId: data.userId,
        uploadedImageId: data.uploadedImageId,
        status: ImportJobStatus.UPLOADED,
      },
    });
  }

  /**
   * Claim atómico UPLOADED|FAILED → PROCESSING.
   * @returns true si se reclamó exactamente una fila.
   */
  async tryClaimForProcessing(
    userId: string,
    importId: string,
  ): Promise<boolean> {
    const result = await this.prisma.measurementImportJob.updateMany({
      where: {
        id: importId,
        userId,
        deletedAt: null,
        status: { in: PROCESSABLE_STATUSES },
      },
      data: {
        status: ImportJobStatus.PROCESSING,
        failureCode: null,
        failureMessage: null,
      },
    });
    return result.count === 1;
  }

  async markParsedSuccess(
    userId: string,
    importId: string,
    data: {
      status: ImportJobStatus;
      ocrProvider: string;
      ocrRawText: string | null;
      ocrConfidence: number | null;
      ocrProviderPayload: Prisma.InputJsonValue;
      parsedPayload: Prisma.InputJsonValue;
      fieldsNeedingReview: string[];
      warnings: string[];
      detectedSource: MeasurementSource | null;
    },
  ): Promise<MeasurementImportJob | null> {
    const result = await this.prisma.measurementImportJob.updateMany({
      where: {
        id: importId,
        userId,
        deletedAt: null,
        status: ImportJobStatus.PROCESSING,
      },
      data: {
        status: data.status,
        ocrProvider: data.ocrProvider,
        ocrRawText: data.ocrRawText,
        ocrConfidence: data.ocrConfidence,
        ocrProviderPayload: data.ocrProviderPayload,
        parsedPayload: data.parsedPayload,
        fieldsNeedingReview: data.fieldsNeedingReview,
        warnings: data.warnings,
        detectedSource: data.detectedSource,
        processedAt: new Date(),
        failureCode: null,
        failureMessage: null,
      },
    });
    if (result.count !== 1) {
      return null;
    }
    return this.prisma.measurementImportJob.findFirst({
      where: { id: importId, userId, deletedAt: null },
    });
  }

  /**
   * FAILED solo si el job sigue en PROCESSING.
   */
  async tryMarkFailedIfProcessing(
    userId: string,
    importId: string,
    data: { failureCode: string; failureMessage: string },
  ): Promise<boolean> {
    const result = await this.prisma.measurementImportJob.updateMany({
      where: {
        id: importId,
        userId,
        deletedAt: null,
        status: ImportJobStatus.PROCESSING,
      },
      data: {
        status: ImportJobStatus.FAILED,
        failureCode: data.failureCode,
        failureMessage: data.failureMessage,
        processedAt: new Date(),
      },
    });
    return result.count === 1;
  }

  /**
   * Reject atómico desde estados rechazables.
   */
  async tryReject(userId: string, importId: string): Promise<boolean> {
    const result = await this.prisma.measurementImportJob.updateMany({
      where: {
        id: importId,
        userId,
        deletedAt: null,
        status: { in: REJECTABLE_STATUSES },
      },
      data: {
        status: ImportJobStatus.REJECTED,
      },
    });
    return result.count === 1;
  }

  /**
   * Crea BodyMeasurement y reclama el job a CONFIRMED en la misma tx.
   * Si el claim no actualiza exactamente 1 fila, hace rollback.
   */
  async confirmMeasurementInTransaction(
    userId: string,
    importId: string,
    data: {
      source: MeasurementSource;
      validated: ConfirmImportValidated;
    },
  ): Promise<{ measurementId: string }> {
    const metrics = data.validated.metrics;
    return this.prisma.$transaction(async (tx) => {
      const measurement = await tx.bodyMeasurement.create({
        data: {
          userId,
          importJobId: importId,
          measuredAt: data.validated.measuredAt,
          source: data.source,
          weightKg: metrics.weightKg!,
          bmi: metrics.bmi,
          bodyFatPercent: metrics.bodyFatPercent,
          muscleMassKg: metrics.muscleMassKg,
          bodyWaterPercent: metrics.bodyWaterPercent,
          proteinPercent: metrics.proteinPercent,
          boneMassKg: metrics.boneMassKg,
          visceralFatLevel: metrics.visceralFatLevel,
          basalMetabolismKcal: metrics.basalMetabolismKcal,
          bodyAgeYears: metrics.bodyAgeYears,
        },
      });

      const claim = await tx.measurementImportJob.updateMany({
        where: {
          id: importId,
          userId,
          deletedAt: null,
          status: { in: CONFIRMABLE_STATUSES },
        },
        data: {
          status: ImportJobStatus.CONFIRMED,
          confirmedAt: new Date(),
          editedPayload: data.validated.editedPayload,
        },
      });

      if (claim.count !== 1) {
        throw new ConfirmClaimFailedError();
      }

      return { measurementId: measurement.id };
    });
  }
}
