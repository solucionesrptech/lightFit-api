import { Prisma } from '@prisma/client';
import {
  decimalToNumber,
  measuredAtToCalendarDate,
  requireDecimalNumber,
  round1,
  toDetailDto,
  toListItemDto,
  toSummaryDto,
  toWeightTrendDto,
} from './body-measurement.mapper';

describe('body-measurement.mapper', () => {
  it('measuredAt UTC noon → día calendario sin timezone local', () => {
    expect(measuredAtToCalendarDate(new Date('2026-07-12T12:00:00.000Z'))).toBe(
      '2026-07-12',
    );
    expect(measuredAtToCalendarDate(new Date('2026-01-01T12:00:00.000Z'))).toBe(
      '2026-01-01',
    );
  });

  it('no desplaza el día al usar solo UTC', () => {
    const d = new Date(Date.UTC(2026, 6, 9, 12, 0, 0));
    expect(measuredAtToCalendarDate(d)).toBe('2026-07-09');
  });

  it('decimalToNumber conserva 0 y null', () => {
    expect(decimalToNumber(new Prisma.Decimal(0))).toBe(0);
    expect(decimalToNumber(null)).toBeNull();
    expect(decimalToNumber(undefined)).toBeNull();
  });

  it('round1 evita artefactos flotantes', () => {
    expect(round1(0.1 + 0.2)).toBe(0.3);
    expect(round1(111.25)).toBe(111.3);
    expect(round1(-1.14)).toBe(-1.1);
  });

  it('toListItemDto no expone userId ni Decimal', () => {
    const item = toListItemDto({
      id: 'm1',
      measuredAt: new Date('2026-07-12T12:00:00.000Z'),
      source: 'XIAOMI_S400',
      weightKg: new Prisma.Decimal('111.200'),
      bmi: new Prisma.Decimal('36.30'),
      bodyFatPercent: null,
      muscleMassKg: new Prisma.Decimal(0),
    });
    expect(item).toEqual({
      id: 'm1',
      measurementDate: '2026-07-12',
      source: 'XIAOMI_S400',
      weightKg: 111.2,
      bmi: 36.3,
      bodyFatPercent: null,
      muscleMassKg: 0,
    });
    expect(item).not.toHaveProperty('userId');
    expect(item).not.toHaveProperty('importJobId');
  });

  it('toDetailDto incluye métricas de confirm y omite extendidas', () => {
    const detail = toDetailDto({
      id: 'm2',
      measuredAt: new Date('2026-07-09T12:00:00.000Z'),
      source: 'ZEPP_LIFE',
      weightKg: new Prisma.Decimal(125.9),
      bmi: new Prisma.Decimal(43.5),
      bodyFatPercent: new Prisma.Decimal(49.1),
      muscleMassKg: new Prisma.Decimal(60.4),
      bodyWaterPercent: new Prisma.Decimal(36.3),
      proteinPercent: new Prisma.Decimal(11.6),
      boneMassKg: new Prisma.Decimal(3.67),
      visceralFatLevel: new Prisma.Decimal(14),
      basalMetabolismKcal: new Prisma.Decimal(1834),
      bodyAgeYears: null,
    });
    expect(detail.measurementDate).toBe('2026-07-09');
    expect(detail.bodyAgeYears).toBeNull();
    expect(detail).not.toHaveProperty('musclePercent');
    expect(detail).not.toHaveProperty('heartRateBpm');
    expect(requireDecimalNumber(new Prisma.Decimal(1))).toBe(1);
  });

  describe('toSummaryDto', () => {
    it('0 filas → null', () => {
      expect(toSummaryDto([])).toBeNull();
    });

    it('1 fila → current; previous y deltas null', () => {
      expect(
        toSummaryDto([
          {
            id: 'a',
            measuredAt: new Date('2026-07-12T12:00:00.000Z'),
            weightKg: new Prisma.Decimal(100),
            bodyFatPercent: new Prisma.Decimal(30),
            muscleMassKg: new Prisma.Decimal(60),
          },
        ]),
      ).toEqual({
        current: {
          id: 'a',
          measurementDate: '2026-07-12',
          weightKg: 100,
          bodyFatPercent: 30,
          muscleMassKg: 60,
        },
        previous: null,
        deltas: null,
      });
    });

    it('2 filas → deltas current − previous', () => {
      const summary = toSummaryDto([
        {
          id: 'new',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(111.2),
          bodyFatPercent: new Prisma.Decimal(34.1),
          muscleMassKg: new Prisma.Decimal(69.5),
        },
        {
          id: 'old',
          measuredAt: new Date('2026-07-09T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(112.3),
          bodyFatPercent: new Prisma.Decimal(34.5),
          muscleMassKg: new Prisma.Decimal(69.5),
        },
      ]);
      expect(summary?.previous?.id).toBe('old');
      expect(summary?.deltas).toEqual({
        weightKg: -1.1,
        bodyFatPercentagePoints: -0.4,
        muscleMassKg: 0,
      });
    });

    it('más de 2 filas → solo usa las dos primeras', () => {
      const summary = toSummaryDto([
        {
          id: '1',
          measuredAt: new Date('2026-07-15T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(110),
          bodyFatPercent: new Prisma.Decimal(33),
          muscleMassKg: new Prisma.Decimal(70),
        },
        {
          id: '2',
          measuredAt: new Date('2026-07-14T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(111),
          bodyFatPercent: new Prisma.Decimal(34),
          muscleMassKg: new Prisma.Decimal(69),
        },
        {
          id: '3',
          measuredAt: new Date('2026-07-01T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(120),
          bodyFatPercent: new Prisma.Decimal(40),
          muscleMassKg: new Prisma.Decimal(65),
        },
      ]);
      expect(summary?.current.id).toBe('1');
      expect(summary?.previous?.id).toBe('2');
      expect(summary?.deltas?.weightKg).toBe(-1);
    });

    it('métrica null → delta null; peso igual → delta 0', () => {
      const summary = toSummaryDto([
        {
          id: '1',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(100),
          bodyFatPercent: null,
          muscleMassKg: new Prisma.Decimal(60),
        },
        {
          id: '2',
          measuredAt: new Date('2026-07-09T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(100),
          bodyFatPercent: new Prisma.Decimal(34),
          muscleMassKg: null,
        },
      ]);
      expect(summary?.deltas).toEqual({
        weightKg: 0,
        bodyFatPercentagePoints: null,
        muscleMassKg: null,
      });
    });

    it('redondea deltas a 1 decimal', () => {
      const summary = toSummaryDto([
        {
          id: '1',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          weightKg: new Prisma.Decimal('100.15'),
          bodyFatPercent: new Prisma.Decimal('30.14'),
          muscleMassKg: new Prisma.Decimal('60.16'),
        },
        {
          id: '2',
          measuredAt: new Date('2026-07-09T12:00:00.000Z'),
          weightKg: new Prisma.Decimal('100.00'),
          bodyFatPercent: new Prisma.Decimal('30.00'),
          muscleMassKg: new Prisma.Decimal('60.00'),
        },
      ]);
      expect(summary?.deltas).toEqual({
        weightKg: 0.2,
        bodyFatPercentagePoints: 0.1,
        muscleMassKg: 0.2,
      });
    });
  });

  describe('toWeightTrendDto', () => {
    it('0 filas → points []', () => {
      expect(toWeightTrendDto([])).toEqual({
        metric: 'weightKg',
        points: [],
      });
    });

    it('1 fila → un punto ASC', () => {
      expect(
        toWeightTrendDto([
          {
            id: 'only',
            measuredAt: new Date('2026-07-12T12:00:00.000Z'),
            createdAt: new Date('2026-07-12T13:00:00.000Z'),
            weightKg: new Prisma.Decimal('111.200'),
          },
        ]),
      ).toEqual({
        metric: 'weightKg',
        points: [
          {
            measurementId: 'only',
            measurementDate: '2026-07-12',
            weightKg: 111.2,
          },
        ],
      });
    });

    it('invierte DESC → ASC y conserva estabilidad del mismo día', () => {
      const trend = toWeightTrendDto([
        {
          id: 'c',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          createdAt: new Date('2026-07-12T15:00:00.000Z'),
          weightKg: new Prisma.Decimal(112),
        },
        {
          id: 'b',
          measuredAt: new Date('2026-07-12T12:00:00.000Z'),
          createdAt: new Date('2026-07-12T14:00:00.000Z'),
          weightKg: new Prisma.Decimal(111),
        },
        {
          id: 'a',
          measuredAt: new Date('2026-07-10T12:00:00.000Z'),
          createdAt: new Date('2026-07-10T12:00:00.000Z'),
          weightKg: new Prisma.Decimal(110),
        },
      ]);
      expect(trend.points.map((p) => p.measurementId)).toEqual(['a', 'b', 'c']);
      expect(trend.points.map((p) => p.weightKg)).toEqual([110, 111, 112]);
      expect(trend.points[0].measurementDate).toBe('2026-07-10');
      expect(Object.keys(trend.points[0]).sort()).toEqual([
        'measurementDate',
        'measurementId',
        'weightKg',
      ]);
    });
  });
});
