import { MeasurementImportJob, Prisma } from '@prisma/client';
import type {
  MeasurementMetricKey,
  ParsedMeasurement,
} from './parsing/measurement-parser.types';
import { MEASUREMENT_METRIC_KEYS } from './parsing/measurement-parser.types';
import type { MeasurementImportPreview } from './process-status.policy';

function isMetricKey(value: string): value is MeasurementMetricKey {
  return (MEASUREMENT_METRIC_KEYS as readonly string[]).includes(value);
}

export function asParsedMeasurement(value: unknown): ParsedMeasurement | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.template !== 'object' || record.template === null) {
    return null;
  }
  if (typeof record.metrics !== 'object' || record.metrics === null) {
    return null;
  }
  return value as ParsedMeasurement;
}

function decimalToNumber(
  value: Prisma.Decimal | number | null | undefined,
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

/**
 * Mapea job → preview público. Nunca incluye providerPayload ni storageKey.
 */
export function mapJobToPreview(
  job: MeasurementImportJob,
): MeasurementImportPreview {
  const edited = asEditedConfirmPayload(job.editedPayload);
  const parsed = asParsedMeasurement(job.parsedPayload);

  const fieldsNeedingReview: MeasurementMetricKey[] = [];
  for (const field of job.fieldsNeedingReview) {
    if (isMetricKey(field)) {
      fieldsNeedingReview.push(field);
    }
  }

  return {
    id: job.id,
    status: job.status,
    template: parsed?.template ?? null,
    measurementDate: edited?.measurementDate ?? parsed?.measurementDate ?? null,
    metrics: edited?.metrics ?? parsed?.metrics ?? null,
    warnings: [...job.warnings],
    fieldsNeedingReview,
    ocrConfidence: decimalToNumber(job.ocrConfidence),
    errorCode: job.failureCode,
    errorMessage: job.failureMessage,
  };
}

function asEditedConfirmPayload(value: unknown): {
  measurementDate: string;
  metrics: Record<MeasurementMetricKey, number | null>;
} | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.measurementDate !== 'string') {
    return null;
  }
  if (typeof record.metrics !== 'object' || record.metrics === null) {
    return null;
  }
  return {
    measurementDate: record.measurementDate,
    metrics: record.metrics as Record<MeasurementMetricKey, number | null>,
  };
}

export function parsedPayloadForDb(
  parsed: ParsedMeasurement,
): Prisma.InputJsonValue {
  return {
    template: parsed.template,
    measurementDate: parsed.measurementDate,
    metrics: parsed.metrics,
    warnings: parsed.warnings,
    fieldsNeedingReview: parsed.fieldsNeedingReview,
    sourceText: parsed.sourceText,
  };
}

export function sanitizeFailureMessage(message: string, maxLen = 280): string {
  const trimmed = message.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= maxLen) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxLen)}…`;
}
