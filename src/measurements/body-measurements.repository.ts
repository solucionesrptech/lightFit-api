import { Injectable } from '@nestjs/common';
import { BodyMeasurement, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const LIST_SELECT = {
  id: true,
  measuredAt: true,
  source: true,
  weightKg: true,
  bmi: true,
  bodyFatPercent: true,
  muscleMassKg: true,
  createdAt: true,
} satisfies Prisma.BodyMeasurementSelect;

const DETAIL_SELECT = {
  id: true,
  measuredAt: true,
  source: true,
  weightKg: true,
  bmi: true,
  bodyFatPercent: true,
  muscleMassKg: true,
  bodyWaterPercent: true,
  proteinPercent: true,
  boneMassKg: true,
  visceralFatLevel: true,
  basalMetabolismKcal: true,
  bodyAgeYears: true,
} satisfies Prisma.BodyMeasurementSelect;

const SUMMARY_SELECT = {
  id: true,
  measuredAt: true,
  weightKg: true,
  bodyFatPercent: true,
  muscleMassKg: true,
} satisfies Prisma.BodyMeasurementSelect;

const WEIGHT_TREND_SELECT = {
  id: true,
  measuredAt: true,
  createdAt: true,
  weightKg: true,
} satisfies Prisma.BodyMeasurementSelect;

const METRIC_TREND_SELECT = {
  id: true,
  measuredAt: true,
  createdAt: true,
  weightKg: true,
  bodyFatPercent: true,
  muscleMassKg: true,
  bodyWaterPercent: true,
  visceralFatLevel: true,
} satisfies Prisma.BodyMeasurementSelect;

export type BodyMeasurementListRow = Pick<
  BodyMeasurement,
  keyof typeof LIST_SELECT
>;

export type BodyMeasurementDetailRow = Pick<
  BodyMeasurement,
  keyof typeof DETAIL_SELECT
>;

export type BodyMeasurementSummaryRow = Pick<
  BodyMeasurement,
  keyof typeof SUMMARY_SELECT
>;

export type BodyMeasurementWeightTrendRow = Pick<
  BodyMeasurement,
  keyof typeof WEIGHT_TREND_SELECT
>;

export type BodyMeasurementMetricTrendRow = Pick<
  BodyMeasurement,
  keyof typeof METRIC_TREND_SELECT
>;

export type MetricTrendField =
  | 'weightKg'
  | 'bodyFatPercent'
  | 'muscleMassKg'
  | 'bodyWaterPercent'
  | 'visceralFatLevel';

@Injectable()
export class BodyMeasurementsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lista mediciones del usuario. userId debe venir del JWT vía servicio;
   * nunca de query params del cliente.
   */
  async findPageForUser(
    userId: string,
    input: { limit: number; offset: number },
  ): Promise<{ rows: BodyMeasurementListRow[]; total: number }> {
    const where: Prisma.BodyMeasurementWhereInput = {
      userId,
      deletedAt: null,
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.bodyMeasurement.findMany({
        where,
        select: LIST_SELECT,
        orderBy: [
          { measuredAt: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: input.limit,
        skip: input.offset,
      }),
      this.prisma.bodyMeasurement.count({ where }),
    ]);

    return { rows, total };
  }

  /**
   * Las dos mediciones globalmente más recientes del usuario (orden del historial).
   * Independiente de limit/offset del listado.
   */
  findLatestTwoForUser(userId: string): Promise<BodyMeasurementSummaryRow[]> {
    return this.prisma.bodyMeasurement.findMany({
      where: {
        userId,
        deletedAt: null,
      },
      select: SUMMARY_SELECT,
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: 2,
    });
  }

  findByIdForUser(
    userId: string,
    id: string,
  ): Promise<BodyMeasurementDetailRow | null> {
    return this.prisma.bodyMeasurement.findFirst({
      where: {
        id,
        userId,
        deletedAt: null,
      },
      select: DETAIL_SELECT,
    });
  }

  /**
   * Últimas `limit` mediciones con peso (orden historial DESC).
   * El service invierte a ASC para el gráfico. userId solo desde JWT.
   */
  findLatestWeightPointsForUser(
    userId: string,
    limit: number,
  ): Promise<BodyMeasurementWeightTrendRow[]> {
    return this.prisma.bodyMeasurement.findMany({
      where: {
        userId,
        deletedAt: null,
      },
      select: WEIGHT_TREND_SELECT,
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  /**
   * Mediciones del usuario en [from, toExclusive) con la métrica no nula.
   * Orden ASC para agregación. userId solo desde JWT.
   */
  findMetricPointsInRangeForUser(
    userId: string,
    input: {
      metric: MetricTrendField;
      fromMeasuredAt: Date;
      toMeasuredAtExclusive: Date;
    },
  ): Promise<BodyMeasurementMetricTrendRow[]> {
    const where: Prisma.BodyMeasurementWhereInput = {
      userId,
      deletedAt: null,
      measuredAt: {
        gte: input.fromMeasuredAt,
        lt: input.toMeasuredAtExclusive,
      },
    };

    // weightKg es NOT NULL en el schema; { not: null } en campos requeridos
    // hace fallar Prisma. Solo filtramos nulos en métricas opcionales.
    if (input.metric !== 'weightKg') {
      where[input.metric] = { not: null };
    }

    return this.prisma.bodyMeasurement.findMany({
      where,
      select: METRIC_TREND_SELECT,
      orderBy: [{ measuredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}
