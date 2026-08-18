import { Injectable } from '@nestjs/common';
import { Prisma, StorageProviderKind, UploadedImage } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class UploadedImagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lookup por clave unique sin filtrar deletedAt (precheck / post-P2002).
   */
  findByUserAndContentHash(
    userId: string,
    contentHashSha256: string,
  ): Promise<UploadedImage | null> {
    return this.prisma.uploadedImage.findUnique({
      where: {
        userId_contentHashSha256: { userId, contentHashSha256 },
      },
    });
  }

  createInTx(
    tx: Prisma.TransactionClient,
    data: {
      userId: string;
      storageProvider: StorageProviderKind;
      storageKey: string;
      originalFileName: string | null;
      mimeType: string;
      byteSize: number;
      contentHashSha256: string;
    },
  ): Promise<UploadedImage> {
    return tx.uploadedImage.create({
      data: {
        userId: data.userId,
        storageProvider: data.storageProvider,
        storageKey: data.storageKey,
        originalFileName: data.originalFileName,
        mimeType: data.mimeType,
        byteSize: data.byteSize,
        widthPx: null,
        heightPx: null,
        contentHashSha256: data.contentHashSha256,
      },
    });
  }

  findByIdForUser(
    userId: string,
    imageId: string,
  ): Promise<UploadedImage | null> {
    return this.prisma.uploadedImage.findFirst({
      where: {
        id: imageId,
        userId,
        deletedAt: null,
      },
    });
  }
}
