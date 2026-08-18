import { ImportJobStatus } from '@prisma/client';
import type {
  MeasurementMetricKey,
  ParsedMeasurement,
} from './parsing/measurement-parser.types';

export type MeasurementImportPreviewStatus =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'PARSED'
  | 'NEEDS_REVIEW'
  | 'FAILED'
  | 'REJECTED'
  | 'CONFIRMED';

export type MeasurementImportPreview = {
  id: string;
  status: MeasurementImportPreviewStatus;
  template: ParsedMeasurement['template'] | null;
  measurementDate: string | null;
  metrics: Record<MeasurementMetricKey, number | null> | null;
  warnings: string[];
  fieldsNeedingReview: MeasurementMetricKey[];
  ocrConfidence: number | null;
  errorCode: string | null;
  errorMessage: string | null;
};

export function resolvePostParseStatus(
  parsed: ParsedMeasurement,
): ImportJobStatus {
  const needsReview =
    parsed.template.key === 'UNKNOWN' ||
    parsed.warnings.length > 0 ||
    parsed.fieldsNeedingReview.length > 0;

  return needsReview ? ImportJobStatus.NEEDS_REVIEW : ImportJobStatus.PARSED;
}

export const PROCESSABLE_STATUSES: ImportJobStatus[] = [
  ImportJobStatus.UPLOADED,
  ImportJobStatus.FAILED,
  // Reproceso explícito (p.ej. tras subir de nuevo la misma imagen o corregir parser)
  ImportJobStatus.PARSED,
  ImportJobStatus.NEEDS_REVIEW,
];

export const REJECTABLE_STATUSES: ImportJobStatus[] = [
  ImportJobStatus.UPLOADED,
  ImportJobStatus.PARSED,
  ImportJobStatus.NEEDS_REVIEW,
  ImportJobStatus.FAILED,
];

export const CONFIRMABLE_STATUSES: ImportJobStatus[] = [
  ImportJobStatus.PARSED,
  ImportJobStatus.NEEDS_REVIEW,
];
