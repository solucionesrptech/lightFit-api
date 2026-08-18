import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  ImportJobStatus,
  Prisma,
  StorageProviderKind,
  UploadedImage,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_PROVIDER } from '../../storage/storage.tokens';
import type { StorageProvider } from '../../storage/storage-provider';
import {
  FileValidationError,
  validateImageBuffer,
  type ValidatedImageFile,
} from './file-validation.util';
import { sanitizeOriginalFileName } from './original-filename.util';
import { buildStorageKey, sha256Buffer } from './upload-hash.util';
import { decideDuplicateJobAction } from './duplicate-job-policy';
import { UploadedImagesRepository } from './uploaded-images.repository';
import { MeasurementImportsRepository } from './measurement-imports.repository';

export type ImportUploadResult = {
  httpStatus: HttpStatus.CREATED | HttpStatus.OK;
  body: {
    importId: string;
    status: ImportJobStatus;
    duplicate: boolean;
    alreadyProcessed: boolean;
    image: {
      id: string;
      originalFileName: string | null;
      mimeType: string;
      byteSize: number;
    };
  };
};

type MulterMemoryFile = {
  buffer: Buffer;
  size: number;
  originalname: string;
  mimetype: string;
};

@Injectable()
export class MeasurementImportsService {
  private readonly logger = new Logger(MeasurementImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadedImages: UploadedImagesRepository,
    private readonly importJobs: MeasurementImportsRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async uploadCapture(
    userId: string,
    file: MulterMemoryFile | undefined,
  ): Promise<ImportUploadResult> {
    if (!file) {
      throw new HttpException(
        {
          code: 'UPLOAD_INVALID',
          message: 'Debes adjuntar un archivo en el campo file',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    let validated: ValidatedImageFile;
    try {
      validated = validateImageBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        declaredMime: file.mimetype,
        size: file.size,
      });
    } catch (error: unknown) {
      this.rethrowValidation(error);
    }

    const contentHashSha256 = sha256Buffer(file.buffer);
    const existing = await this.uploadedImages.findByUserAndContentHash(
      userId,
      contentHashSha256,
    );

    if (existing) {
      if (existing.deletedAt != null) {
        this.throwSoftDeletedConflict();
      }
      return this.resolveActiveDuplicate(userId, existing);
    }

    const storageKey = buildStorageKey({
      userId,
      extension: validated.extension,
    });
    const originalFileName = sanitizeOriginalFileName(file.originalname);

    await this.storage.put({
      key: storageKey,
      body: file.buffer,
      contentType: validated.mimeType,
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const image = await this.uploadedImages.createInTx(tx, {
          userId,
          storageProvider: StorageProviderKind.LOCAL,
          storageKey,
          originalFileName,
          mimeType: validated.mimeType,
          byteSize: validated.byteSize,
          contentHashSha256,
        });
        const job = await this.importJobs.createUploadedInTx(tx, {
          userId,
          uploadedImageId: image.id,
        });
        return { image, job };
      });

      return {
        httpStatus: HttpStatus.CREATED,
        body: {
          importId: created.job.id,
          status: created.job.status,
          duplicate: false,
          alreadyProcessed: false,
          image: {
            id: created.image.id,
            originalFileName: created.image.originalFileName,
            mimeType: created.image.mimeType,
            byteSize: created.image.byteSize,
          },
        },
      };
    } catch (error: unknown) {
      await this.compensateDeleteNewKey(storageKey);

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.uploadedImages.findByUserAndContentHash(
          userId,
          contentHashSha256,
        );
        if (!winner || winner.deletedAt != null) {
          this.throwSoftDeletedConflict();
        }
        return this.resolveActiveDuplicate(userId, winner);
      }

      this.logger.error('Fallo al persistir captura tras put en storage');
      throw new HttpException(
        {
          code: 'UPLOAD_FAILED',
          message: 'No se pudo guardar la captura',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async resolveActiveDuplicate(
    userId: string,
    image: UploadedImage,
  ): Promise<ImportUploadResult> {
    const jobs = await this.importJobs.findActiveByUploadedImage(
      userId,
      image.id,
    );
    const decision = decideDuplicateJobAction(jobs);

    if (decision.kind === 'reuse') {
      return {
        httpStatus: HttpStatus.OK,
        body: {
          importId: decision.job.id,
          status: decision.job.status,
          duplicate: true,
          alreadyProcessed: decision.alreadyProcessed,
          image: {
            id: image.id,
            originalFileName: image.originalFileName,
            mimeType: image.mimeType,
            byteSize: image.byteSize,
          },
        },
      };
    }

    const job = await this.importJobs.createUploaded({
      userId,
      uploadedImageId: image.id,
    });

    return {
      httpStatus: HttpStatus.OK,
      body: {
        importId: job.id,
        status: job.status,
        duplicate: true,
        alreadyProcessed: false,
        image: {
          id: image.id,
          originalFileName: image.originalFileName,
          mimeType: image.mimeType,
          byteSize: image.byteSize,
        },
      },
    };
  }

  private async compensateDeleteNewKey(storageKey: string): Promise<void> {
    try {
      await this.storage.delete(storageKey);
    } catch {
      this.logger.warn(
        'Compensación: no se pudo eliminar la clave de storage recién creada',
      );
    }
  }

  private throwSoftDeletedConflict(): never {
    throw new HttpException(
      {
        code: 'UPLOAD_IMAGE_CONFLICT',
        message:
          'Esta captura no se puede reutilizar ni volver a registrar en esta versión',
      },
      HttpStatus.CONFLICT,
    );
  }

  private rethrowValidation(error: unknown): never {
    if (error instanceof FileValidationError) {
      const status =
        error.code === 'UPLOAD_TOO_LARGE'
          ? HttpStatus.PAYLOAD_TOO_LARGE
          : error.code === 'UPLOAD_UNSUPPORTED_MEDIA'
            ? HttpStatus.UNSUPPORTED_MEDIA_TYPE
            : HttpStatus.BAD_REQUEST;
      throw new HttpException(
        { code: error.code, message: error.message },
        status,
      );
    }
    throw error;
  }
}
