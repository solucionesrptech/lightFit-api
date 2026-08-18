import { measuredAtToCalendarDate } from './body-measurement.mapper';
import type { TrendPeriod } from './dto/body-measurement-trend.query';

export type TrendRange = {
  /** Inicio inclusivo (UTC noon del día from). */
  fromDate: string;
  /** Fin inclusivo (UTC noon del día to). */
  toDate: string;
  fromMeasuredAt: Date;
  toMeasuredAtExclusive: Date;
};

export type AggregatableTrendRow = {
  id: string;
  measuredAt: Date;
  createdAt: Date;
  value: number;
};

export type AggregatedTrendPoint = {
  measurementId: string;
  measurementDate: string;
  value: number;
};

/** Hoy calendario UTC como YYYY-MM-DD. */
export function utcTodayCalendarDate(now: Date = new Date()): string {
  return measuredAtToCalendarDate(now);
}

function parseCalendarDate(iso: string): {
  y: number;
  m: number;
  d: number;
} {
  const [ys, ms, ds] = iso.split('-');
  return {
    y: Number(ys),
    m: Number(ms),
    d: Number(ds),
  };
}

function calendarDateFromUtcParts(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Resta `days` al día calendario UTC (solo fecha, sin TZ local). */
export function subtractUtcCalendarDays(isoDate: string, days: number): string {
  const { y, m, d } = parseCalendarDate(isoDate);
  const utc = Date.UTC(y, m - 1, d - days, 12, 0, 0, 0);
  return measuredAtToCalendarDate(new Date(utc));
}

/** Primer día del mes calendario, restando `monthsBack` meses desde `isoDate`. */
export function subtractUtcCalendarMonthsStart(
  isoDate: string,
  monthsBack: number,
): string {
  const { y, m } = parseCalendarDate(isoDate);
  const total = y * 12 + (m - 1) - monthsBack;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return calendarDateFromUtcParts(ny, nm, 1);
}

export function calendarDateToUtcNoon(isoDate: string): Date {
  const { y, m, d } = parseCalendarDate(isoDate);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
}

/**
 * Lunes de la semana calendario UTC que contiene `isoDate`
 * (semana lunes → domingo).
 */
export function startOfUtcWeekMonday(isoDate: string): string {
  const noon = calendarDateToUtcNoon(isoDate);
  const dayOfWeek = noon.getUTCDay(); // 0=domingo … 6=sábado
  const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  return subtractUtcCalendarDays(isoDate, daysFromMonday);
}

/**
 * week → semana calendario UTC lunes–domingo que contiene hoy.
 * month → últimos 30 días calendario UTC.
 * year → desde el día 1 del mes de hace 11 meses hasta hoy (12 meses calendario).
 */
export function resolveTrendRange(
  period: TrendPeriod,
  now: Date = new Date(),
): TrendRange {
  const today = utcTodayCalendarDate(now);
  let fromDate: string;
  let toDate: string;
  if (period === 'week') {
    fromDate = startOfUtcWeekMonday(today);
    toDate = subtractUtcCalendarDays(fromDate, -6);
  } else if (period === 'month') {
    toDate = today;
    fromDate = subtractUtcCalendarDays(toDate, 29);
  } else {
    toDate = today;
    fromDate = subtractUtcCalendarMonthsStart(toDate, 11);
  }

  const nextDay = subtractUtcCalendarDays(toDate, -1);
  return {
    fromDate,
    toDate,
    fromMeasuredAt: calendarDateToUtcNoon(fromDate),
    /** Exclusive upper bound: noon del día siguiente a `toDate`. */
    toMeasuredAtExclusive: calendarDateToUtcNoon(nextDay),
  };
}

function dayKey(measuredAt: Date): string {
  return measuredAtToCalendarDate(measuredAt);
}

function monthKey(measuredAt: Date): string {
  const y = measuredAt.getUTCFullYear();
  const m = String(measuredAt.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Filas ASC → agrega.
 * week/month: última medición válida del día (UTC).
 * year: última medición válida del mes (UTC). No promedia.
 */
export function aggregateTrendRows(
  rowsAsc: AggregatableTrendRow[],
  period: TrendPeriod,
): AggregatedTrendPoint[] {
  const bucket = new Map<string, AggregatableTrendRow>();
  for (const row of rowsAsc) {
    const key =
      period === 'year' ? monthKey(row.measuredAt) : dayKey(row.measuredAt);
    bucket.set(key, row);
  }

  const points: AggregatedTrendPoint[] = [];
  for (const row of bucket.values()) {
    points.push({
      measurementId: row.id,
      measurementDate: measuredAtToCalendarDate(row.measuredAt),
      value: row.value,
    });
  }

  points.sort((a, b) => {
    if (a.measurementDate < b.measurementDate) return -1;
    if (a.measurementDate > b.measurementDate) return 1;
    return 0;
  });
  return points;
}
