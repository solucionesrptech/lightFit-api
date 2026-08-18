import {
  MEASUREMENT_METRIC_KEYS,
  type MeasurementMetricKey,
} from './parsing/measurement-parser.types';
import { validateMetricRange } from './parsing/metric-ranges';
import { calendarDateToMeasuredAtUtcNoon } from './calendar-date-to-measured-at';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type ConfirmImportMetrics = Record<MeasurementMetricKey, number | null>;

export type ConfirmImportInput = {
  measurementDate: string;
  metrics: ConfirmImportMetrics;
};

export type ConfirmImportValidated = {
  measurementDate: string;
  measuredAt: Date;
  metrics: ConfirmImportMetrics;
  editedPayload: {
    measurementDate: string;
    metrics: ConfirmImportMetrics;
  };
};

export type ConfirmValidationFailure = {
  code: 'IMPORT_CONFIRM_INVALID';
  message: string;
  details: string[];
};

function isValidIsoDate(iso: string): boolean {
  const d = new Date(`${iso}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    return false;
  }
  return d.toISOString().slice(0, 10) === iso;
}

function parseOptionalNumber(
  value: unknown,
  key: MeasurementMetricKey,
  details: string[],
): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      details.push(`${key}: número inválido`);
      return null;
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return null;
    }
    const normalized = trimmed.replace(',', '.');
    const n = Number(normalized);
    if (!Number.isFinite(n)) {
      details.push(`${key}: número inválido`);
      return null;
    }
    return n;
  }
  details.push(`${key}: tipo inválido`);
  return null;
}

/**
 * Valida el body de confirmación. No usa parsedPayload del OCR.
 * Strings vacíos → null (nunca 0 por omisión).
 */
export function validateConfirmImportBody(
  body: unknown,
):
  | { ok: true; value: ConfirmImportValidated }
  | { ok: false; failure: ConfirmValidationFailure } {
  const details: string[] = [];

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return {
      ok: false,
      failure: {
        code: 'IMPORT_CONFIRM_INVALID',
        message: 'Datos de confirmación inválidos',
        details: ['body debe ser un objeto'],
      },
    };
  }

  const record = body as Record<string, unknown>;
  const measurementDateRaw = record.measurementDate;
  if (typeof measurementDateRaw !== 'string' || !measurementDateRaw.trim()) {
    details.push('measurementDate es obligatoria');
  } else if (!ISO_DATE_RE.test(measurementDateRaw.trim())) {
    details.push('measurementDate debe ser YYYY-MM-DD');
  } else if (!isValidIsoDate(measurementDateRaw.trim())) {
    details.push('measurementDate no es una fecha válida');
  }

  const metricsRaw = record.metrics;
  if (
    typeof metricsRaw !== 'object' ||
    metricsRaw === null ||
    Array.isArray(metricsRaw)
  ) {
    details.push('metrics debe ser un objeto');
    return {
      ok: false,
      failure: {
        code: 'IMPORT_CONFIRM_INVALID',
        message: 'Datos de confirmación inválidos',
        details,
      },
    };
  }

  const metricsObj = metricsRaw as Record<string, unknown>;
  for (const key of Object.keys(metricsObj)) {
    if (!(MEASUREMENT_METRIC_KEYS as readonly string[]).includes(key)) {
      details.push(`métrica no permitida: ${key}`);
    }
  }

  const metrics = {} as ConfirmImportMetrics;
  for (const key of MEASUREMENT_METRIC_KEYS) {
    const parsed = parseOptionalNumber(metricsObj[key], key, details);
    if (parsed !== null) {
      if (key === 'bodyAgeYears') {
        if (!Number.isInteger(parsed)) {
          details.push('bodyAgeYears debe ser un entero');
          metrics[key] = null;
          continue;
        }
      }
      const range = validateMetricRange(key, parsed);
      if (!range.inRange) {
        details.push(
          `${key}: fuera de rango (${String(range.min)}–${String(range.max)})`,
        );
      }
    }
    metrics[key] = parsed;
  }

  if (metrics.weightKg === null) {
    details.push('weightKg es obligatorio');
  }

  if (details.length > 0 || typeof measurementDateRaw !== 'string') {
    return {
      ok: false,
      failure: {
        code: 'IMPORT_CONFIRM_INVALID',
        message: 'Datos de confirmación inválidos',
        details,
      },
    };
  }

  const measurementDate = measurementDateRaw.trim();
  const measuredAt = calendarDateToMeasuredAtUtcNoon(measurementDate);

  return {
    ok: true,
    value: {
      measurementDate,
      measuredAt,
      metrics,
      editedPayload: {
        measurementDate,
        metrics,
      },
    },
  };
}
