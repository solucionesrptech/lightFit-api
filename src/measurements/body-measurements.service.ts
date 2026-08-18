import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  decimalToNumber,
  toDetailDto,
  toListItemDto,
  toSummaryDto,
  toWeightTrendDto,
  type BodyEvolutionTrendDto,
  type BodyMeasurementDetailDto,
  type BodyMeasurementListResultDto,
  type WeightTrendDto,
} from './body-measurement.mapper';
import { BodyMeasurementsRepository } from './body-measurements.repository';
import {
  aggregateTrendRows,
  resolveTrendRange,
} from './body-measurement-trend.aggregation';
import type {
  TrendMetric,
  TrendPeriod,
} from './dto/body-measurement-trend.query';

@Injectable()
export class BodyMeasurementsService {
  constructor(private readonly repository: BodyMeasurementsRepository) {}

  async listForUser(
    userId: string,
    query: { limit: number; offset: number },
  ): Promise<BodyMeasurementListResultDto> {
    const [page, latestTwo] = await Promise.all([
      this.repository.findPageForUser(userId, {
        limit: query.limit,
        offset: query.offset,
      }),
      this.repository.findLatestTwoForUser(userId),
    ]);

    return {
      summary: toSummaryDto(latestTwo),
      items: page.rows.map((row) => toListItemDto(row)),
      pagination: {
        limit: query.limit,
        offset: query.offset,
        total: page.total,
        hasMore: query.offset + page.rows.length < page.total,
      },
    };
  }

  async getByIdForUser(
    userId: string,
    id: string,
  ): Promise<BodyMeasurementDetailDto> {
    const row = await this.repository.findByIdForUser(userId, id);
    if (!row) {
      throw new HttpException(
        {
          code: 'MEASUREMENT_NOT_FOUND',
          message: 'Medición no encontrada',
        },
        HttpStatus.NOT_FOUND,
      );
    }
    return toDetailDto(row);
  }

  async getWeightTrendForUser(
    userId: string,
    limit: number,
  ): Promise<WeightTrendDto> {
    const rows = await this.repository.findLatestWeightPointsForUser(
      userId,
      limit,
    );
    return toWeightTrendDto(rows);
  }

  async getMetricTrendForUser(
    userId: string,
    input: { period: TrendPeriod; metric: TrendMetric },
  ): Promise<BodyEvolutionTrendDto> {
    const range = resolveTrendRange(input.period);
    const rows = await this.repository.findMetricPointsInRangeForUser(userId, {
      metric: input.metric,
      fromMeasuredAt: range.fromMeasuredAt,
      toMeasuredAtExclusive: range.toMeasuredAtExclusive,
    });

    const aggregatable = rows.flatMap((row) => {
      const value = decimalToNumber(row[input.metric]);
      if (value === null) {
        return [];
      }
      return [
        {
          id: row.id,
          measuredAt: row.measuredAt,
          createdAt: row.createdAt,
          value,
        },
      ];
    });

    return {
      metric: input.metric,
      period: input.period,
      from: range.fromDate,
      to: range.toDate,
      points: aggregateTrendRows(aggregatable, input.period),
    };
  }
}
