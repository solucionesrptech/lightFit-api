import {
  aggregateTrendRows,
  resolveTrendRange,
  startOfUtcWeekMonday,
  subtractUtcCalendarDays,
  subtractUtcCalendarMonthsStart,
} from './body-measurement-trend.aggregation';

describe('body-measurement-trend.aggregation', () => {
  describe('resolveTrendRange', () => {
    const now = new Date('2026-08-12T18:30:00.000Z'); // miércoles

    it('week = lunes–domingo UTC de la semana actual', () => {
      const range = resolveTrendRange('week', now);
      expect(range.fromDate).toBe('2026-08-10');
      expect(range.toDate).toBe('2026-08-16');
    });

    it('week con domingo ancla el lunes de esa misma semana', () => {
      const sunday = new Date('2026-08-16T10:00:00.000Z');
      const range = resolveTrendRange('week', sunday);
      expect(range.fromDate).toBe('2026-08-10');
      expect(range.toDate).toBe('2026-08-16');
    });

    it('month = 30 días calendario UTC inclusive (hoy − 29)', () => {
      const range = resolveTrendRange('month', now);
      expect(range.fromDate).toBe('2026-07-14');
      expect(range.toDate).toBe('2026-08-12');
    });

    it('year = desde día 1 del mes hace 11 meses', () => {
      const range = resolveTrendRange('year', now);
      expect(range.fromDate).toBe('2025-09-01');
      expect(range.toDate).toBe('2026-08-12');
    });
  });

  describe('subtract helpers', () => {
    it('subtractUtcCalendarDays cruza meses', () => {
      expect(subtractUtcCalendarDays('2026-08-01', 1)).toBe('2026-07-31');
    });

    it('subtractUtcCalendarMonthsStart', () => {
      expect(subtractUtcCalendarMonthsStart('2026-08-12', 11)).toBe(
        '2025-09-01',
      );
    });

    it('startOfUtcWeekMonday', () => {
      expect(startOfUtcWeekMonday('2026-08-12')).toBe('2026-08-10');
      expect(startOfUtcWeekMonday('2026-08-10')).toBe('2026-08-10');
      expect(startOfUtcWeekMonday('2026-08-16')).toBe('2026-08-10');
    });
  });

  describe('aggregateTrendRows', () => {
    const base = new Date('2026-08-10T12:00:00.000Z');

    it('week/month: última del día gana', () => {
      const morning = new Date('2026-08-10T12:00:00.000Z');
      const evening = new Date('2026-08-10T12:00:00.000Z');
      const points = aggregateTrendRows(
        [
          {
            id: 'a',
            measuredAt: morning,
            createdAt: new Date('2026-08-10T08:00:00.000Z'),
            value: 90,
          },
          {
            id: 'b',
            measuredAt: evening,
            createdAt: new Date('2026-08-10T20:00:00.000Z'),
            value: 91,
          },
          {
            id: 'c',
            measuredAt: new Date('2026-08-11T12:00:00.000Z'),
            createdAt: new Date('2026-08-11T12:00:00.000Z'),
            value: 89.5,
          },
        ],
        'month',
      );
      expect(points).toEqual([
        {
          measurementId: 'b',
          measurementDate: '2026-08-10',
          value: 91,
        },
        {
          measurementId: 'c',
          measurementDate: '2026-08-11',
          value: 89.5,
        },
      ]);
      void base;
    });

    it('year: última del mes gana; no promedia', () => {
      const points = aggregateTrendRows(
        [
          {
            id: 'jan-1',
            measuredAt: new Date('2026-01-05T12:00:00.000Z'),
            createdAt: new Date('2026-01-05T12:00:00.000Z'),
            value: 100,
          },
          {
            id: 'jan-2',
            measuredAt: new Date('2026-01-20T12:00:00.000Z'),
            createdAt: new Date('2026-01-20T12:00:00.000Z'),
            value: 98,
          },
          {
            id: 'feb',
            measuredAt: new Date('2026-02-10T12:00:00.000Z'),
            createdAt: new Date('2026-02-10T12:00:00.000Z'),
            value: 97,
          },
        ],
        'year',
      );
      expect(points).toEqual([
        {
          measurementId: 'jan-2',
          measurementDate: '2026-01-20',
          value: 98,
        },
        {
          measurementId: 'feb',
          measurementDate: '2026-02-10',
          value: 97,
        },
      ]);
    });
  });
});
