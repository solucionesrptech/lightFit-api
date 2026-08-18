import { HttpException, HttpStatus } from '@nestjs/common';
import { ImportJobStatus, MeasurementSource, Prisma } from '@prisma/client';
import { OcrError } from '../../ocr/ocr-errors';
import { MeasurementImportFacade } from './measurement-import.facade';

describe('MeasurementImportFacade', () => {
  const importJobs = {
    findByIdForUser: jest.fn(),
    tryClaimForProcessing: jest.fn(),
    markParsedSuccess: jest.fn(),
    tryMarkFailedIfProcessing: jest.fn(),
    tryReject: jest.fn(),
    findLatestWithOcrByUploadedImage: jest.fn(),
    findConfirmedMeasurementForUser: jest.fn(),
    confirmMeasurementInTransaction: jest.fn(),
  };

  const storage = {
    kind: 'LOCAL' as const,
    put: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
  };

  const ocr = {
    name: 'test-ocr',
    read: jest.fn(),
  };

  const energyTarget = {
    recalculateForUser: jest.fn().mockResolvedValue({
      target: null,
      reason: 'ENERGY_TARGET_NO_WEIGHT',
    }),
  };

  let facade: MeasurementImportFacade;

  const baseImage = {
    id: 'img1',
    userId: 'user1',
    storageKey: 'users/user1/2026/07/a.jpg',
    mimeType: 'image/jpeg',
    deletedAt: null,
    originalFileName: 'a.jpg',
    byteSize: 10,
  };

  const baseJob = {
    id: 'job1',
    userId: 'user1',
    status: ImportJobStatus.UPLOADED,
    uploadedImage: baseImage,
    parsedPayload: null,
    fieldsNeedingReview: [] as string[],
    warnings: [] as string[],
    ocrConfidence: null,
    failureCode: null,
    failureMessage: null,
    deletedAt: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    facade = new MeasurementImportFacade(
      importJobs as never,
      storage,
      ocr,
      energyTarget as never,
    );
  });

  it('404 si el job no es del usuario', async () => {
    importJobs.findByIdForUser.mockResolvedValue(null);
    await expect(facade.process('user1', 'job1')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
  });

  it('conflicto si no puede reclamar el job', async () => {
    importJobs.findByIdForUser.mockResolvedValue(baseJob);
    importJobs.tryClaimForProcessing.mockResolvedValue(false);
    await expect(facade.process('user1', 'job1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('storage not found → FAILED y error controlado', async () => {
    importJobs.findByIdForUser
      .mockResolvedValueOnce(baseJob)
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PROCESSING,
      })
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.FAILED,
        failureCode: 'STORAGE_NOT_FOUND',
        failureMessage: 'No se encontró la imagen de la captura',
      });
    importJobs.tryClaimForProcessing.mockResolvedValue(true);
    storage.get.mockRejectedValue(new Error('STORAGE_NOT_FOUND'));
    importJobs.tryMarkFailedIfProcessing.mockResolvedValue(true);

    await expect(facade.process('user1', 'job1')).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(importJobs.tryMarkFailedIfProcessing).toHaveBeenCalledWith(
      'user1',
      'job1',
      expect.objectContaining({ failureCode: 'STORAGE_NOT_FOUND' }),
    );
  });

  it('OCR_NOT_CONFIGURED → FAILED sanitizado', async () => {
    importJobs.findByIdForUser
      .mockResolvedValueOnce(baseJob)
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PROCESSING,
      })
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.FAILED,
        failureCode: 'OCR_NOT_CONFIGURED',
        failureMessage: 'El OCR no está configurado en el servidor',
      });
    importJobs.tryClaimForProcessing.mockResolvedValue(true);
    storage.get.mockResolvedValue(Buffer.from('img'));
    ocr.read.mockRejectedValue(
      new OcrError(
        'OCR_NOT_CONFIGURED',
        'El OCR no está configurado en el servidor',
      ),
    );
    importJobs.tryMarkFailedIfProcessing.mockResolvedValue(true);

    try {
      await facade.process('user1', 'job1');
      fail('debía fallar');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(HttpException);
      const http = error as HttpException;
      const body = http.getResponse() as { code: string; message: string };
      expect(body.code).toBe('OCR_NOT_CONFIGURED');
      expect(JSON.stringify(body)).not.toContain('GEMINI');
      expect(JSON.stringify(body)).not.toContain('users/user1');
    }
  });

  it('OCR exitoso + parser limpio → PARSED sin providerPayload en preview', async () => {
    const ocrText = `
Mi Fitness
Peso 72.4 kg
IMC 24.1
Grasa corporal 22.5 %
Masa muscular 48.2 kg
Agua corporal 55.0 %
Proteína 16.2 %
Masa ósea 2.8 kg
Grasa visceral 8
Metabolismo basal 1450 kcal
Edad corporal 35
Fecha 15/07/2026
`;
    importJobs.findByIdForUser
      .mockResolvedValueOnce(baseJob)
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PROCESSING,
      });
    importJobs.tryClaimForProcessing.mockResolvedValue(true);
    storage.get.mockResolvedValue(Buffer.from('img'));
    ocr.read.mockResolvedValue({
      provider: 'gemini',
      rawText: ocrText,
      providerPayload: { secret: 'should-not-leak' },
      confidence: 0.9,
    });
    importJobs.markParsedSuccess.mockImplementation(
      (
        _u: string,
        _id: string,
        data: { status: ImportJobStatus; detectedSource?: unknown },
      ) =>
        Promise.resolve({
          ...baseJob,
          status: data.status,
          parsedPayload: {
            template: {
              key: 'XIAOMI_S400_MI_FITNESS',
              brand: 'XIAOMI',
              scaleModel: null,
              sourceApp: 'MI_FITNESS',
            },
            measurementDate: '2026-07-15',
            metrics: {
              weightKg: 72.4,
              bmi: 24.1,
              bodyFatPercent: 22.5,
              muscleMassKg: 48.2,
              bodyWaterPercent: 55,
              proteinPercent: 16.2,
              boneMassKg: 2.8,
              visceralFatLevel: 8,
              basalMetabolismKcal: 1450,
              bodyAgeYears: 35,
            },
            warnings: [],
            fieldsNeedingReview: [],
            sourceText: ocrText,
          },
          fieldsNeedingReview: [],
          warnings: [],
          ocrConfidence: 0.9,
          failureCode: null,
          failureMessage: null,
          ocrProviderPayload: { secret: 'should-not-leak' },
        }),
    );

    const preview = await facade.process('user1', 'job1');
    expect(preview.status).toBe('PARSED');
    expect(preview.metrics?.weightKg).toBe(72.4);
    expect(JSON.stringify(preview)).not.toContain('should-not-leak');
    expect(JSON.stringify(preview)).not.toContain('providerPayload');
    expect(importJobs.markParsedSuccess).toHaveBeenCalledWith(
      'user1',
      'job1',
      expect.objectContaining({
        status: ImportJobStatus.PARSED,
        detectedSource: MeasurementSource.XIAOMI_S400,
      }),
    );
  });

  it('plantilla UNKNOWN → NEEDS_REVIEW y detectedSource null', async () => {
    importJobs.findByIdForUser
      .mockResolvedValueOnce(baseJob)
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PROCESSING,
      });
    importJobs.tryClaimForProcessing.mockResolvedValue(true);
    storage.get.mockResolvedValue(Buffer.from('img'));
    ocr.read.mockResolvedValue({
      provider: 'gemini',
      rawText: 'Peso 80 kg\nIMC 25',
      providerPayload: {},
      confidence: null,
    });
    importJobs.markParsedSuccess.mockImplementation(
      (
        _u: string,
        _id: string,
        data: { detectedSource: MeasurementSource | null },
      ) =>
        Promise.resolve({
          ...baseJob,
          status: ImportJobStatus.NEEDS_REVIEW,
          parsedPayload: {
            template: {
              key: 'UNKNOWN',
              brand: 'UNKNOWN',
              scaleModel: null,
              sourceApp: 'UNKNOWN',
            },
            measurementDate: null,
            metrics: {
              weightKg: 80,
              bmi: 25,
              bodyFatPercent: null,
              muscleMassKg: null,
              bodyWaterPercent: null,
              proteinPercent: null,
              boneMassKg: null,
              visceralFatLevel: null,
              basalMetabolismKcal: null,
              bodyAgeYears: null,
            },
            warnings: ['TEMPLATE_UNKNOWN'],
            fieldsNeedingReview: ['bodyFatPercent'],
            sourceText: 'Peso 80 kg',
          },
          fieldsNeedingReview: ['bodyFatPercent'],
          warnings: ['TEMPLATE_UNKNOWN'],
          ocrConfidence: null,
          failureCode: null,
          failureMessage: null,
          detectedSource: data.detectedSource,
        }),
    );

    const preview = await facade.process('user1', 'job1');
    expect(preview.status).toBe('NEEDS_REVIEW');
    expect(importJobs.markParsedSuccess).toHaveBeenCalledWith(
      'user1',
      'job1',
      expect.objectContaining({ detectedSource: null }),
    );
  });

  it('reparsea desde ocrRawText cacheado sin llamar OCR', async () => {
    const ocrRaw = `
Zepp Life
125.9 kg
Peso
IMC 43.5
`;
    importJobs.findByIdForUser
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.NEEDS_REVIEW,
        ocrRawText: ocrRaw,
        ocrProvider: 'gemini',
        ocrProviderPayload: {},
        ocrConfidence: null,
      })
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PROCESSING,
        ocrRawText: ocrRaw,
        ocrProvider: 'gemini',
        ocrProviderPayload: {},
        ocrConfidence: null,
      });
    importJobs.tryClaimForProcessing.mockResolvedValue(true);
    importJobs.markParsedSuccess.mockImplementation(
      (_u: string, _id: string, data: { status: ImportJobStatus }) =>
        Promise.resolve({
          ...baseJob,
          status: data.status,
          parsedPayload: {
            template: {
              key: 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE',
              brand: 'XIAOMI',
              scaleModel: null,
              sourceApp: 'ZEPP_LIFE',
            },
            measurementDate: null,
            metrics: {
              weightKg: 125.9,
              bmi: 43.5,
              bodyFatPercent: null,
              muscleMassKg: null,
              bodyWaterPercent: null,
              proteinPercent: null,
              boneMassKg: null,
              visceralFatLevel: null,
              basalMetabolismKcal: null,
              bodyAgeYears: null,
            },
            warnings: [],
            fieldsNeedingReview: [],
            sourceText: ocrRaw,
          },
          fieldsNeedingReview: [],
          warnings: [],
          ocrConfidence: null,
          failureCode: null,
          failureMessage: null,
        }),
    );

    const preview = await facade.process('user1', 'job1');
    expect(storage.get).not.toHaveBeenCalled();
    expect(ocr.read).not.toHaveBeenCalled();
    expect(preview.metrics?.weightKg).toBe(125.9);
    expect(importJobs.markParsedSuccess).toHaveBeenCalled();
  });

  it('reject atómico OK', async () => {
    importJobs.findByIdForUser
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.PARSED,
      })
      .mockResolvedValueOnce({
        ...baseJob,
        status: ImportJobStatus.REJECTED,
      });
    importJobs.tryReject.mockResolvedValue(true);
    const preview = await facade.reject('user1', 'job1');
    expect(preview.status).toBe('REJECTED');
  });

  it('reject conflicto si no rechazable', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      ...baseJob,
      status: ImportJobStatus.CONFIRMED,
    });
    importJobs.tryReject.mockResolvedValue(false);
    await expect(facade.reject('user1', 'job1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('GET preview', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      ...baseJob,
      status: ImportJobStatus.NEEDS_REVIEW,
      parsedPayload: {
        template: {
          key: 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE',
          brand: 'XIAOMI',
          scaleModel: null,
          sourceApp: 'ZEPP_LIFE',
        },
        measurementDate: null,
        metrics: {
          weightKg: 108.3,
          bmi: null,
          bodyFatPercent: null,
          muscleMassKg: null,
          bodyWaterPercent: null,
          proteinPercent: null,
          boneMassKg: null,
          visceralFatLevel: null,
          basalMetabolismKcal: null,
          bodyAgeYears: null,
        },
        warnings: [],
        fieldsNeedingReview: [],
        sourceText: 'Zepp',
      },
    });
    const preview = await facade.getPreview('user1', 'job1');
    expect(preview.template?.sourceApp).toBe('ZEPP_LIFE');
    expect(preview.metrics?.weightKg).toBe(108.3);
  });
});

describe('MeasurementImportFacade.confirm', () => {
  const importJobs = {
    findByIdForUser: jest.fn(),
    tryClaimForProcessing: jest.fn(),
    markParsedSuccess: jest.fn(),
    tryMarkFailedIfProcessing: jest.fn(),
    tryReject: jest.fn(),
    findLatestWithOcrByUploadedImage: jest.fn(),
    findConfirmedMeasurementForUser: jest.fn(),
    confirmMeasurementInTransaction: jest.fn(),
  };

  const storage = {
    kind: 'LOCAL' as const,
    put: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
  };

  const ocr = {
    name: 'test-ocr',
    read: jest.fn(),
  };

  const energyTarget = {
    recalculateForUser: jest.fn().mockResolvedValue({
      target: null,
      reason: 'ENERGY_TARGET_NO_WEIGHT',
    }),
  };

  let facade: MeasurementImportFacade;

  const zeppPayload = {
    template: {
      key: 'XIAOMI_BODY_COMPOSITION_2_ZEPP_LIFE' as const,
      brand: 'XIAOMI' as const,
      scaleModel: null,
      sourceApp: 'ZEPP_LIFE' as const,
    },
    measurementDate: '2026-07-09',
    metrics: {
      weightKg: 125.9,
      bmi: 43.5,
      bodyFatPercent: 49.1,
      muscleMassKg: 60.4,
      bodyWaterPercent: 36.3,
      proteinPercent: 11.6,
      boneMassKg: 3.67,
      visceralFatLevel: 14,
      basalMetabolismKcal: 1834,
      bodyAgeYears: null,
    },
    warnings: ['YEAR_INFERRED:2026'],
    fieldsNeedingReview: [],
    sourceText: 'Zepp',
  };

  const confirmBody = {
    measurementDate: '2026-07-09',
    metrics: zeppPayload.metrics,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    facade = new MeasurementImportFacade(
      importJobs as never,
      storage,
      ocr,
      energyTarget as never,
    );
  });

  it('confirma PARSED/NEEDS_REVIEW con valores del body', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      id: 'job1',
      userId: 'user1',
      status: ImportJobStatus.NEEDS_REVIEW,
      detectedSource: MeasurementSource.ZEPP_LIFE,
      parsedPayload: zeppPayload,
      warnings: ['YEAR_INFERRED:2026'],
      deletedAt: null,
      uploadedImage: { id: 'img1' },
    });
    importJobs.confirmMeasurementInTransaction.mockResolvedValue({
      measurementId: 'meas1',
    });

    const result = await facade.confirm('user1', 'job1', confirmBody);
    expect(result).toEqual({
      importId: 'job1',
      status: 'CONFIRMED',
      measurementId: 'meas1',
      measurementDate: '2026-07-09',
      alreadyConfirmed: false,
      source: MeasurementSource.ZEPP_LIFE,
    });
    expect(energyTarget.recalculateForUser).toHaveBeenCalledWith('user1');
    expect(importJobs.confirmMeasurementInTransaction).toHaveBeenCalledTimes(1);
    const confirmArgs = importJobs.confirmMeasurementInTransaction.mock
      .calls[0] as [
      string,
      string,
      {
        source: MeasurementSource;
        validated: { measurementDate: string; metrics: { weightKg: number } };
      },
    ];
    expect(confirmArgs[0]).toBe('user1');
    expect(confirmArgs[1]).toBe('job1');
    expect(confirmArgs[2].source).toBe(MeasurementSource.ZEPP_LIFE);
    expect(confirmArgs[2].validated.measurementDate).toBe('2026-07-09');
    expect(confirmArgs[2].validated.metrics.weightKg).toBe(125.9);
  });

  it('idempotente si ya CONFIRMED: no reescribe ni llama create', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      id: 'job1',
      userId: 'user1',
      status: ImportJobStatus.CONFIRMED,
      detectedSource: MeasurementSource.ZEPP_LIFE,
      parsedPayload: zeppPayload,
      editedPayload: {
        measurementDate: '2026-07-09',
        metrics: zeppPayload.metrics,
      },
      deletedAt: null,
      uploadedImage: { id: 'img1' },
    });
    importJobs.findConfirmedMeasurementForUser.mockResolvedValue({
      id: 'meas1',
      userId: 'user1',
      importJobId: 'job1',
      measuredAt: new Date('2026-07-09T12:00:00.000Z'),
      source: MeasurementSource.ZEPP_LIFE,
    });

    const result = await facade.confirm('user1', 'job1', {
      measurementDate: '2020-01-01',
      metrics: { ...zeppPayload.metrics, weightKg: 1 },
    });

    expect(result.alreadyConfirmed).toBe(true);
    expect(result.measurementId).toBe('meas1');
    expect(result.measurementDate).toBe('2026-07-09');
    expect(importJobs.confirmMeasurementInTransaction).not.toHaveBeenCalled();
    expect(energyTarget.recalculateForUser).not.toHaveBeenCalled();
  });

  it('409 si FAILED', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      id: 'job1',
      userId: 'user1',
      status: ImportJobStatus.FAILED,
      detectedSource: null,
      parsedPayload: zeppPayload,
      deletedAt: null,
      uploadedImage: { id: 'img1' },
    });
    await expect(
      facade.confirm('user1', 'job1', confirmBody),
    ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
    expect(importJobs.confirmMeasurementInTransaction).not.toHaveBeenCalled();
  });

  it('422 IMPORT_SOURCE_UNKNOWN si template UNKNOWN', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      id: 'job1',
      userId: 'user1',
      status: ImportJobStatus.NEEDS_REVIEW,
      detectedSource: null,
      parsedPayload: {
        ...zeppPayload,
        template: {
          key: 'UNKNOWN',
          brand: 'UNKNOWN',
          scaleModel: null,
          sourceApp: 'UNKNOWN',
        },
      },
      deletedAt: null,
      uploadedImage: { id: 'img1' },
    });
    try {
      await facade.confirm('user1', 'job1', confirmBody);
      fail('expected HttpException');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(HttpException);
      const http = error as HttpException;
      expect(http.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
      const response = http.getResponse() as { code: string };
      expect(response.code).toBe('IMPORT_SOURCE_UNKNOWN');
    }
  });

  it('P2002 solo idempotente si medición del mismo user+import', async () => {
    importJobs.findByIdForUser
      .mockResolvedValueOnce({
        id: 'job1',
        userId: 'user1',
        status: ImportJobStatus.PARSED,
        detectedSource: MeasurementSource.ZEPP_LIFE,
        parsedPayload: zeppPayload,
        deletedAt: null,
        uploadedImage: { id: 'img1' },
      })
      .mockResolvedValueOnce({
        id: 'job1',
        userId: 'user1',
        status: ImportJobStatus.CONFIRMED,
        detectedSource: MeasurementSource.ZEPP_LIFE,
        parsedPayload: zeppPayload,
        deletedAt: null,
        uploadedImage: { id: 'img1' },
      });

    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['importJobId'] },
    });
    importJobs.confirmMeasurementInTransaction.mockRejectedValue(p2002);
    importJobs.findConfirmedMeasurementForUser.mockResolvedValue({
      id: 'meas1',
      userId: 'user1',
      importJobId: 'job1',
      measuredAt: new Date('2026-07-09T12:00:00.000Z'),
      source: MeasurementSource.ZEPP_LIFE,
    });

    const result = await facade.confirm('user1', 'job1', confirmBody);
    expect(result.alreadyConfirmed).toBe(true);
    expect(result.measurementId).toBe('meas1');
  });

  it('P2002 de otro unique no se convierte en éxito', async () => {
    importJobs.findByIdForUser.mockResolvedValue({
      id: 'job1',
      userId: 'user1',
      status: ImportJobStatus.PARSED,
      detectedSource: MeasurementSource.ZEPP_LIFE,
      parsedPayload: zeppPayload,
      deletedAt: null,
      uploadedImage: { id: 'img1' },
    });
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['other_field'] },
    });
    importJobs.confirmMeasurementInTransaction.mockRejectedValue(p2002);

    await expect(facade.confirm('user1', 'job1', confirmBody)).rejects.toBe(
      p2002,
    );
    expect(importJobs.findConfirmedMeasurementForUser).not.toHaveBeenCalled();
  });
});
