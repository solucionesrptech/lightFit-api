import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ImportJobStatus, MeasurementSource, Prisma } from '@prisma/client';
import { STORAGE_PROVIDER } from '../../storage/storage.tokens';
import type { StorageProvider } from '../../storage/storage-provider';
import { OCR_PROVIDER } from '../../ocr/ocr.tokens';
import type { OcrProvider } from '../../ocr/ocr-provider';
import { OcrError } from '../../ocr/ocr-errors';
import { mapTemplateToDetectedSource } from './detected-source.mapper';
import {
  asParsedMeasurement,
  mapJobToPreview,
  parsedPayloadForDb,
  sanitizeFailureMessage,
} from './import-preview.mapper';
import { validateConfirmImportBody } from './confirm-import.validation';
import {
  ConfirmClaimFailedError,
  MeasurementImportsRepository,
} from './measurement-imports.repository';
import { parseXiaomiMeasurement } from './parsing/xiaomi-measurement.parser';
import type { MeasurementImportPreview } from './process-status.policy';
import {
  CONFIRMABLE_STATUSES,
  resolvePostParseStatus,
} from './process-status.policy';
import { resolveConfirmSource } from './resolve-confirm-source';
import { EnergyTargetService } from '../../users/energy-target.service';

export type ConfirmImportResult = {
  importId: string;
  status: 'CONFIRMED';
  measurementId: string;
  measurementDate: string;
  alreadyConfirmed: boolean;
  source?: MeasurementSource;
};

@Injectable()
export class MeasurementImportFacade {
  private readonly logger = new Logger(MeasurementImportFacade.name);

  constructor(
    private readonly importJobs: MeasurementImportsRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(OCR_PROVIDER) private readonly ocr: OcrProvider,
    private readonly energyTargetService: EnergyTargetService,
  ) {}

  async getPreview(
    userId: string,
    importId: string,
  ): Promise<MeasurementImportPreview> {
    const job = await this.importJobs.findByIdForUser(userId, importId);
    if (!job) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_FOUND',
          message: 'Importación no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }
    return mapJobToPreview(job);
  }

  async confirm(
    userId: string,
    importId: string,
    body: unknown,
  ): Promise<ConfirmImportResult> {
    const job = await this.importJobs.findByIdForUser(userId, importId);
    if (!job) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_FOUND',
          message: 'Importación no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }

    if (job.status === ImportJobStatus.CONFIRMED) {
      return this.buildAlreadyConfirmedResult(userId, importId, job);
    }

    if (!CONFIRMABLE_STATUSES.includes(job.status)) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_CONFIRMABLE',
          message: 'Esta importación no se puede confirmar en su estado actual',
        },
        HttpStatus.CONFLICT,
      );
    }

    const validated = validateConfirmImportBody(body);
    if (!validated.ok) {
      throw new HttpException(
        {
          code: validated.failure.code,
          message: validated.failure.message,
          details: validated.failure.details,
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const parsed = asParsedMeasurement(job.parsedPayload);
    const source = resolveConfirmSource({
      detectedSource: job.detectedSource,
      templateKey: parsed?.template.key,
    });
    if (!source) {
      throw new HttpException(
        {
          code: 'IMPORT_SOURCE_UNKNOWN',
          message:
            'No se puede confirmar: la fuente de la captura no es válida',
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    try {
      const created = await this.importJobs.confirmMeasurementInTransaction(
        userId,
        importId,
        {
          source,
          validated: validated.value,
        },
      );
      try {
        await this.energyTargetService.recalculateForUser(userId);
      } catch (error: unknown) {
        this.logger.warn(
          `No se pudo recalcular la meta energética tras confirmar medición: ${
            error instanceof Error ? error.message : 'error desconocido'
          }`,
        );
      }
      return {
        importId,
        status: 'CONFIRMED',
        measurementId: created.measurementId,
        measurementDate: validated.value.measurementDate,
        alreadyConfirmed: false,
        source,
      };
    } catch (error: unknown) {
      if (error instanceof ConfirmClaimFailedError) {
        const after = await this.importJobs.findByIdForUser(userId, importId);
        if (after?.status === ImportJobStatus.CONFIRMED) {
          return this.buildAlreadyConfirmedResult(userId, importId, after);
        }
        throw new HttpException(
          {
            code: 'IMPORT_NOT_CONFIRMABLE',
            message:
              'Esta importación no se puede confirmar en su estado actual',
          },
          HttpStatus.CONFLICT,
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const target = error.meta?.target;
        const targets = Array.isArray(target)
          ? target.map(String)
          : typeof target === 'string'
            ? [target]
            : [];
        const isImportJobUnique =
          targets.includes('importJobId') ||
          targets.some((t) => t.includes('importJobId'));

        if (isImportJobUnique) {
          const existing =
            await this.importJobs.findConfirmedMeasurementForUser(
              userId,
              importId,
            );
          if (existing) {
            const after = await this.importJobs.findByIdForUser(
              userId,
              importId,
            );
            if (after) {
              return this.buildAlreadyConfirmedResult(userId, importId, after);
            }
          }
        }
      }

      throw error;
    }
  }

  private async buildAlreadyConfirmedResult(
    userId: string,
    importId: string,
    job: {
      detectedSource: MeasurementSource | null;
      parsedPayload: unknown;
    },
  ): Promise<ConfirmImportResult> {
    const measurement = await this.importJobs.findConfirmedMeasurementForUser(
      userId,
      importId,
    );
    if (!measurement) {
      throw new HttpException(
        {
          code: 'IMPORT_CONFIRM_INCONSISTENT',
          message: 'La importación está confirmada pero falta la medición',
        },
        HttpStatus.CONFLICT,
      );
    }

    const measurementDate = measurement.measuredAt.toISOString().slice(0, 10);
    const parsed = asParsedMeasurement(job.parsedPayload);
    const source =
      resolveConfirmSource({
        detectedSource: job.detectedSource,
        templateKey: parsed?.template.key,
      }) ?? measurement.source;

    return {
      importId,
      status: 'CONFIRMED',
      measurementId: measurement.id,
      measurementDate,
      alreadyConfirmed: true,
      source,
    };
  }

  async reject(
    userId: string,
    importId: string,
  ): Promise<MeasurementImportPreview> {
    const existing = await this.importJobs.findByIdForUser(userId, importId);
    if (!existing) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_FOUND',
          message: 'Importación no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }

    const rejected = await this.importJobs.tryReject(userId, importId);
    if (!rejected) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_REJECTABLE',
          message: 'Esta importación no se puede cancelar en su estado actual',
        },
        HttpStatus.CONFLICT,
      );
    }

    const job = await this.importJobs.findByIdForUser(userId, importId);
    if (!job) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_FOUND',
          message: 'Importación no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }
    return mapJobToPreview(job);
  }

  async process(
    userId: string,
    importId: string,
  ): Promise<MeasurementImportPreview> {
    const existing = await this.importJobs.findByIdForUser(userId, importId);
    if (!existing) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_FOUND',
          message: 'Importación no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }

    const claimed = await this.importJobs.tryClaimForProcessing(
      userId,
      importId,
    );
    if (!claimed) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_PROCESSABLE',
          message:
            'Esta importación no se puede procesar ahora (estado inválido o en curso)',
        },
        HttpStatus.CONFLICT,
      );
    }

    const job = await this.importJobs.findByIdForUser(userId, importId);
    if (!job || job.status !== ImportJobStatus.PROCESSING) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_PROCESSABLE',
          message: 'No se pudo reclamar la importación para procesar',
        },
        HttpStatus.CONFLICT,
      );
    }

    const existingRaw = job.ocrRawText?.trim() ?? '';
    if (existingRaw.length > 0) {
      return this.finishFromOcrText(userId, importId, {
        provider: job.ocrProvider ?? 'cached',
        rawText: job.ocrRawText,
        providerPayload: job.ocrProviderPayload ?? {},
        confidence: decimalToNumber(job.ocrConfidence),
      });
    }

    const sibling = await this.importJobs.findLatestWithOcrByUploadedImage(
      userId,
      job.uploadedImageId,
    );
    const siblingRaw = sibling?.ocrRawText?.trim() ?? '';
    if (sibling && siblingRaw.length > 0) {
      this.logger.log(
        'Reutilizando ocrRawText de un job previo de la misma imagen',
      );
      return this.finishFromOcrText(userId, importId, {
        provider: sibling.ocrProvider ?? 'cached',
        rawText: sibling.ocrRawText,
        providerPayload: sibling.ocrProviderPayload ?? {},
        confidence: decimalToNumber(sibling.ocrConfidence),
      });
    }

    const image = job.uploadedImage;
    if (image.deletedAt != null) {
      await this.failIfProcessing(userId, importId, {
        code: 'STORAGE_NOT_FOUND',
        message: 'La imagen de la captura no está disponible',
      });
      return this.getPreviewAfterFail(userId, importId);
    }

    let imageBuffer: Buffer;
    try {
      imageBuffer = await this.storage.get(image.storageKey);
    } catch (error: unknown) {
      const code =
        error instanceof Error && error.message === 'STORAGE_NOT_FOUND'
          ? 'STORAGE_NOT_FOUND'
          : 'STORAGE_READ_FAILED';
      await this.failIfProcessing(userId, importId, {
        code,
        message:
          code === 'STORAGE_NOT_FOUND'
            ? 'No se encontró la imagen de la captura'
            : 'No se pudo leer la imagen de la captura',
      });
      return this.getPreviewAfterFail(userId, importId, code);
    }

    let ocrResult;
    try {
      ocrResult = await this.ocr.read({
        image: imageBuffer,
        mimeType: image.mimeType,
      });
    } catch (error: unknown) {
      const mapped = mapOcrFailure(error);
      this.logger.warn(`OCR falló: ${mapped.code}`);
      await this.failIfProcessing(userId, importId, mapped);
      return this.getPreviewAfterFail(userId, importId, mapped.code);
    }

    return this.finishFromOcrText(userId, importId, {
      provider: ocrResult.provider,
      rawText: ocrResult.rawText,
      providerPayload: ocrResult.providerPayload,
      confidence: ocrResult.confidence,
    });
  }

  private async finishFromOcrText(
    userId: string,
    importId: string,
    ocr: {
      provider: string;
      rawText: string | null;
      providerPayload: unknown;
      confidence: number | null;
    },
  ): Promise<MeasurementImportPreview> {
    let parsed: ReturnType<typeof parseXiaomiMeasurement>;
    try {
      parsed = parseXiaomiMeasurement(ocr.rawText ?? '');
    } catch {
      await this.failIfProcessing(userId, importId, {
        code: 'IMPORT_PARSE_FAILED',
        message: 'No se pudo interpretar el texto de la captura',
      });
      return this.getPreviewAfterFail(userId, importId, 'IMPORT_PARSE_FAILED');
    }

    const status: ImportJobStatus = resolvePostParseStatus(parsed);
    const detectedSource = mapTemplateToDetectedSource(parsed.template.key);

    const updated = await this.importJobs.markParsedSuccess(userId, importId, {
      status,
      ocrProvider: ocr.provider,
      ocrRawText: ocr.rawText,
      ocrConfidence: ocr.confidence,
      ocrProviderPayload: toJsonValue(ocr.providerPayload),
      parsedPayload: parsedPayloadForDb(parsed),
      fieldsNeedingReview: parsed.fieldsNeedingReview,
      warnings: parsed.warnings,
      detectedSource,
    });

    if (!updated) {
      throw new HttpException(
        {
          code: 'IMPORT_NOT_PROCESSABLE',
          message: 'El estado de la importación cambió durante el proceso',
        },
        HttpStatus.CONFLICT,
      );
    }

    return mapJobToPreview(updated);
  }

  private async failIfProcessing(
    userId: string,
    importId: string,
    failure: { code: string; message: string },
  ): Promise<void> {
    await this.importJobs.tryMarkFailedIfProcessing(userId, importId, {
      failureCode: failure.code,
      failureMessage: sanitizeFailureMessage(failure.message),
    });
  }

  private async getPreviewAfterFail(
    userId: string,
    importId: string,
    errorCode?: string,
  ): Promise<MeasurementImportPreview> {
    const preview = await this.getPreview(userId, importId);
    if (preview.status === 'FAILED') {
      throw new HttpException(
        {
          code: preview.errorCode ?? errorCode ?? 'IMPORT_PROCESS_FAILED',
          message: preview.errorMessage ?? 'No se pudo procesar la captura',
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return preview;
  }
}

function mapOcrFailure(error: unknown): { code: string; message: string } {
  if (error instanceof OcrError) {
    const messages: Record<string, string> = {
      OCR_TIMEOUT: 'La lectura de la captura tardó demasiado',
      OCR_HTTP_ERROR: 'No se pudo leer la captura',
      OCR_QUOTA_EXCEEDED:
        'La cuota de Gemini está agotada o no disponible. Revisa el plan/billing de la API key',
      OCR_MODEL_UNAVAILABLE:
        'Ningún modelo OCR está disponible para esta cuenta',
      OCR_INVALID_RESPONSE: 'La respuesta del OCR no es válida',
      OCR_EMPTY_TEXT: 'No se pudo extraer texto de la captura',
      OCR_CONFIG: 'El OCR no está configurado correctamente',
      OCR_NOT_CONFIGURED: 'El OCR no está configurado en el servidor',
    };
    return {
      code: error.code,
      message: messages[error.code] ?? 'No se pudo leer la captura',
    };
  }
  return {
    code: 'IMPORT_PROCESS_FAILED',
    message: 'No se pudo procesar la captura',
  };
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  if (value === undefined) {
    return {};
  }
  return value as Prisma.InputJsonValue;
}

function decimalToNumber(
  value: { toNumber: () => number } | number | null | undefined,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const n = value.toNumber();
  return Number.isFinite(n) ? n : null;
}
