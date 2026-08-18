import { MeasurementSource, Prisma } from '@prisma/client';

export type BodyMeasurementListItemDto = {
  id: string;
  measurementDate: string;
  source: MeasurementSource;
  weightKg: number;
  bmi: number | null;
  bodyFatPercent: number | null;
  muscleMassKg: number | null;
};

export type BodyMeasurementDetailDto = {
  id: string;
  measurementDate: string;
  source: MeasurementSource;
  weightKg: number;
  bmi: number | null;
  bodyFatPercent: number | null;
  muscleMassKg: number | null;
  bodyWaterPercent: number | null;
  proteinPercent: number | null;
  boneMassKg: number | null;
  visceralFatLevel: number | null;
  basalMetabolismKcal: number | null;
  bodyAgeYears: number | null;
};

export type BodyMeasurementListResultDto = {
  summary: BodyMeasurementSummaryDto | null;
  items: BodyMeasurementListItemDto[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
    hasMore: boolean;
  };
};

export type BodyMeasurementSummaryCurrentDto = {
  id: string;
  measurementDate: string;
  weightKg: number;
  bodyFatPercent: number | null;
  muscleMassKg: number | null;
};

export type BodyMeasurementSummaryPreviousDto = {
  id: string;
  measurementDate: string;
};

export type BodyMeasurementSummaryDeltasDto = {
  weightKg: number | null;
  bodyFatPercentagePoints: number | null;
  muscleMassKg: number | null;
};

export type BodyMeasurementSummaryDto = {
  current: BodyMeasurementSummaryCurrentDto;
  previous: BodyMeasurementSummaryPreviousDto | null;
  deltas: BodyMeasurementSummaryDeltasDto | null;
};

export type WeightTrendPointDto = {
  measurementId: string;
  measurementDate: string;
  weightKg: number;
};

export type WeightTrendDto = {
  metric: 'weightKg';
  points: WeightTrendPointDto[];
};

export type BodyEvolutionTrendPointDto = {
  measurementId: string;
  measurementDate: string;
  value: number;
};

export type BodyEvolutionTrendDto = {
  metric:
    | 'weightKg'
    | 'bodyFatPercent'
    | 'muscleMassKg'
    | 'bodyWaterPercent'
    | 'visceralFatLevel';
  period: 'week' | 'month' | 'year';
  from: string;
  to: string;
  points: BodyEvolutionTrendPointDto[];
};

/**
 * Convierte measuredAt (UTC noon convencional) a día calendario YYYY-MM-DD.
 * Solo usa componentes UTC; no depende del timezone del runtime.
 */
export function measuredAtToCalendarDate(measuredAt: Date): string {
  const year = measuredAt.getUTCFullYear();
  const month = String(measuredAt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(measuredAt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function decimalToNumber(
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

export function requireDecimalNumber(value: Prisma.Decimal | number): number {
  const n = decimalToNumber(value);
  if (n === null) {
    throw new Error('EXPECTED_DECIMAL_NUMBER');
  }
  return n;
}

/** Redondeo a 1 decimal evitando artefactos de coma flotante. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function metricDelta(
  current: number | null,
  previous: number | null,
): number | null {
  if (current === null || previous === null) {
    return null;
  }
  return round1(current - previous);
}

type SummaryRow = {
  id: string;
  measuredAt: Date;
  weightKg: Prisma.Decimal | number;
  bodyFatPercent: Prisma.Decimal | number | null;
  muscleMassKg: Prisma.Decimal | number | null;
};

/**
 * 0 filas → null; 1 → current sin previous/deltas; ≥2 → current, previous y deltas.
 */
export function toSummaryDto(
  rows: SummaryRow[],
): BodyMeasurementSummaryDto | null {
  if (rows.length === 0) {
    return null;
  }

  const currentRow = rows[0];
  const current: BodyMeasurementSummaryCurrentDto = {
    id: currentRow.id,
    measurementDate: measuredAtToCalendarDate(currentRow.measuredAt),
    weightKg: round1(requireDecimalNumber(currentRow.weightKg)),
    bodyFatPercent: (() => {
      const n = decimalToNumber(currentRow.bodyFatPercent);
      return n === null ? null : round1(n);
    })(),
    muscleMassKg: (() => {
      const n = decimalToNumber(currentRow.muscleMassKg);
      return n === null ? null : round1(n);
    })(),
  };

  if (rows.length === 1) {
    return {
      current,
      previous: null,
      deltas: null,
    };
  }

  const previousRow = rows[1];
  const previousWeight = round1(requireDecimalNumber(previousRow.weightKg));
  const previousFat = (() => {
    const n = decimalToNumber(previousRow.bodyFatPercent);
    return n === null ? null : round1(n);
  })();
  const previousMuscle = (() => {
    const n = decimalToNumber(previousRow.muscleMassKg);
    return n === null ? null : round1(n);
  })();

  return {
    current,
    previous: {
      id: previousRow.id,
      measurementDate: measuredAtToCalendarDate(previousRow.measuredAt),
    },
    deltas: {
      weightKg: metricDelta(current.weightKg, previousWeight),
      bodyFatPercentagePoints: metricDelta(current.bodyFatPercent, previousFat),
      muscleMassKg: metricDelta(current.muscleMassKg, previousMuscle),
    },
  };
}

type MeasurementRow = {
  id: string;
  measuredAt: Date;
  source: MeasurementSource;
  weightKg: Prisma.Decimal | number;
  bmi: Prisma.Decimal | number | null;
  bodyFatPercent: Prisma.Decimal | number | null;
  muscleMassKg: Prisma.Decimal | number | null;
  bodyWaterPercent?: Prisma.Decimal | number | null;
  proteinPercent?: Prisma.Decimal | number | null;
  boneMassKg?: Prisma.Decimal | number | null;
  visceralFatLevel?: Prisma.Decimal | number | null;
  basalMetabolismKcal?: Prisma.Decimal | number | null;
  bodyAgeYears?: number | null;
};

export function toListItemDto(row: MeasurementRow): BodyMeasurementListItemDto {
  return {
    id: row.id,
    measurementDate: measuredAtToCalendarDate(row.measuredAt),
    source: row.source,
    weightKg: requireDecimalNumber(row.weightKg),
    bmi: decimalToNumber(row.bmi),
    bodyFatPercent: decimalToNumber(row.bodyFatPercent),
    muscleMassKg: decimalToNumber(row.muscleMassKg),
  };
}

export function toDetailDto(row: MeasurementRow): BodyMeasurementDetailDto {
  return {
    id: row.id,
    measurementDate: measuredAtToCalendarDate(row.measuredAt),
    source: row.source,
    weightKg: requireDecimalNumber(row.weightKg),
    bmi: decimalToNumber(row.bmi),
    bodyFatPercent: decimalToNumber(row.bodyFatPercent),
    muscleMassKg: decimalToNumber(row.muscleMassKg),
    bodyWaterPercent: decimalToNumber(row.bodyWaterPercent ?? null),
    proteinPercent: decimalToNumber(row.proteinPercent ?? null),
    boneMassKg: decimalToNumber(row.boneMassKg ?? null),
    visceralFatLevel: decimalToNumber(row.visceralFatLevel ?? null),
    basalMetabolismKcal: decimalToNumber(row.basalMetabolismKcal ?? null),
    bodyAgeYears:
      row.bodyAgeYears === null || row.bodyAgeYears === undefined
        ? null
        : row.bodyAgeYears,
  };
}

type WeightTrendRow = {
  id: string;
  measuredAt: Date;
  createdAt: Date;
  weightKg: Prisma.Decimal | number;
};

/**
 * Filas en orden DESC (más recientes primero) → puntos ASC para el gráfico.
 * reverse() sobre orden estable DESC produce measuredAt ASC, createdAt ASC, id ASC.
 */
export function toWeightTrendDto(rowsDesc: WeightTrendRow[]): WeightTrendDto {
  const ascending = [...rowsDesc].reverse();
  return {
    metric: 'weightKg',
    points: ascending.map((row) => ({
      measurementId: row.id,
      measurementDate: measuredAtToCalendarDate(row.measuredAt),
      weightKg: requireDecimalNumber(row.weightKg),
    })),
  };
}
