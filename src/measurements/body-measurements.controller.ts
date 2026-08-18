import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  DEFAULT_MEASUREMENTS_LIMIT,
  DEFAULT_MEASUREMENTS_OFFSET,
  ListMeasurementsQueryDto,
} from './dto/list-measurements.query';
import { BodyMeasurementTrendQueryDto } from './dto/body-measurement-trend.query';
import { BodyMeasurementsService } from './body-measurements.service';

@Controller('measurements')
@UseGuards(JwtAuthGuard)
export class BodyMeasurementsController {
  constructor(private readonly service: BodyMeasurementsService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async list(
    @CurrentUser('userId') userId: string,
    @Query() query: ListMeasurementsQueryDto,
  ) {
    const data = await this.service.listForUser(userId, {
      limit: query.limit ?? DEFAULT_MEASUREMENTS_LIMIT,
      offset: query.offset ?? DEFAULT_MEASUREMENTS_OFFSET,
    });
    return { data };
  }

  /**
   * Ruta estática antes de :id — evita que "trends" se interprete como id.
   * GET /measurements/trends?period=month&metric=weightKg
   */
  @Get('trends')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async metricTrend(
    @CurrentUser('userId') userId: string,
    @Query() query: BodyMeasurementTrendQueryDto,
  ) {
    const data = await this.service.getMetricTrendForUser(userId, {
      period: query.period,
      metric: query.metric,
    });
    return { data };
  }

  @Get(':id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getOne(@CurrentUser('userId') userId: string, @Param('id') id: string) {
    const data = await this.service.getByIdForUser(userId, id);
    return { data };
  }
}
