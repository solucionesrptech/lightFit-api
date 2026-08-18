import { HttpException, HttpStatus } from '@nestjs/common';
import { ImportJobStatus, Prisma } from '@prisma/client';
import { MeasurementImportsService } from './measurement-imports.service';

function jpegFile(name = 'captura.jpg'): {
  buffer: Buffer;
  size: number;
  originalname: string;
  mimetype: string;
} {
  const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  return {
    buffer,
    size: buffer.length,
    originalname: name,
    mimetype: 'image/jpeg',
  };
}

describe('MeasurementImportsService', () => {
  const storage = {
    kind: 'LOCAL' as const,
    put: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
  };

  const uploadedImages = {
    findByUserAndContentHash: jest.fn(),
    createInTx: jest.fn(),
  };

  const importJobs = {
    findActiveByUploadedImage: jest.fn(),
    createUploadedInTx: jest.fn(),
    createUploaded: jest.fn(),
  };

  const prisma = {
    $transaction: jest.fn(),
  };

  let service: MeasurementImportsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MeasurementImportsService(
      prisma as never,
      uploadedImages as never,
      importJobs as never,
      storage,
    );
  });

  it('crea imagen+job nueva (201)', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue(null);
    storage.put.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(
      (fn: (tx: unknown) => Promise<unknown>) => fn({}),
    );
    uploadedImages.createInTx.mockResolvedValue({
      id: 'img1',
      originalFileName: 'captura.jpg',
      mimeType: 'image/jpeg',
      byteSize: 6,
    });
    importJobs.createUploadedInTx.mockResolvedValue({
      id: 'job1',
      status: ImportJobStatus.UPLOADED,
    });

    const result = await service.uploadCapture('user1', jpegFile());
    expect(result.httpStatus).toBe(HttpStatus.CREATED);
    expect(result.body.duplicate).toBe(false);
    expect(storage.put).toHaveBeenCalled();
  });

  it('duplicado activo UPLOADED → 200 duplicate', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue({
      id: 'img1',
      deletedAt: null,
      originalFileName: 'captura.jpg',
      mimeType: 'image/jpeg',
      byteSize: 6,
    });
    importJobs.findActiveByUploadedImage.mockResolvedValue([
      {
        id: 'job-old',
        status: ImportJobStatus.UPLOADED,
        createdAt: new Date(),
      },
    ]);

    const result = await service.uploadCapture('user1', jpegFile());
    expect(result.httpStatus).toBe(HttpStatus.OK);
    expect(result.body.duplicate).toBe(true);
    expect(result.body.importId).toBe('job-old');
    expect(result.body.alreadyProcessed).toBe(false);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('duplicado NEEDS_REVIEW → alreadyProcessed true', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue({
      id: 'img1',
      deletedAt: null,
      originalFileName: 'captura.jpg',
      mimeType: 'image/jpeg',
      byteSize: 6,
    });
    importJobs.findActiveByUploadedImage.mockResolvedValue([
      {
        id: 'job-nr',
        status: ImportJobStatus.NEEDS_REVIEW,
        createdAt: new Date(),
      },
    ]);

    const result = await service.uploadCapture('user1', jpegFile());
    expect(result.httpStatus).toBe(HttpStatus.OK);
    expect(result.body.duplicate).toBe(true);
    expect(result.body.alreadyProcessed).toBe(true);
    expect(result.body.importId).toBe('job-nr');
  });

  it('duplicado PARSED → alreadyProcessed true', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue({
      id: 'img1',
      deletedAt: null,
      originalFileName: 'captura.jpg',
      mimeType: 'image/jpeg',
      byteSize: 6,
    });
    importJobs.findActiveByUploadedImage.mockResolvedValue([
      {
        id: 'job-p',
        status: ImportJobStatus.PARSED,
        createdAt: new Date(),
      },
    ]);

    const result = await service.uploadCapture('user1', jpegFile());
    expect(result.body.alreadyProcessed).toBe(true);
    expect(result.body.duplicate).toBe(true);
  });

  it('soft-deleted mismo hash → 409', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue({
      id: 'img1',
      deletedAt: new Date(),
    });

    try {
      await service.uploadCapture('user1', jpegFile());
      fail('debía lanzar');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(HttpException);
      const httpError = error as HttpException;
      expect(httpError.getStatus()).toBe(HttpStatus.CONFLICT);
      const response = httpError.getResponse();
      const code =
        typeof response === 'object' && response !== null && 'code' in response
          ? String(response.code)
          : '';
      expect(code).toBe('UPLOAD_IMAGE_CONFLICT');
    }
  });

  it('CONFIRMED → alreadyProcessed true', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue({
      id: 'img1',
      deletedAt: null,
      originalFileName: null,
      mimeType: 'image/jpeg',
      byteSize: 6,
    });
    importJobs.findActiveByUploadedImage.mockResolvedValue([
      {
        id: 'job-c',
        status: ImportJobStatus.CONFIRMED,
        createdAt: new Date(),
      },
    ]);

    const result = await service.uploadCapture('user1', jpegFile());
    expect(result.body.alreadyProcessed).toBe(true);
    expect(result.body.duplicate).toBe(true);
  });

  it('TX fail → delete storage key nueva', async () => {
    uploadedImages.findByUserAndContentHash.mockResolvedValue(null);
    storage.put.mockResolvedValue(undefined);
    prisma.$transaction.mockRejectedValue(new Error('tx fail'));
    storage.delete.mockResolvedValue(undefined);

    await expect(
      service.uploadCapture('user1', jpegFile()),
    ).rejects.toMatchObject({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
    });
    expect(storage.delete).toHaveBeenCalledTimes(1);
  });

  it('P2002 → cleanup y resolve duplicate activo', async () => {
    uploadedImages.findByUserAndContentHash
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'img-win',
        deletedAt: null,
        originalFileName: 'captura.jpg',
        mimeType: 'image/jpeg',
        byteSize: 6,
      });
    storage.put.mockResolvedValue(undefined);
    const p2002 = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
    });
    prisma.$transaction.mockRejectedValue(p2002);
    storage.delete.mockResolvedValue(undefined);
    importJobs.findActiveByUploadedImage.mockResolvedValue([
      {
        id: 'job-win',
        status: ImportJobStatus.PARSED,
        createdAt: new Date(),
      },
    ]);

    const result = await service.uploadCapture('user1', jpegFile());
    expect(storage.delete).toHaveBeenCalled();
    expect(result.httpStatus).toBe(HttpStatus.OK);
    expect(result.body.importId).toBe('job-win');
    expect(result.body.alreadyProcessed).toBe(true);
  });
});
