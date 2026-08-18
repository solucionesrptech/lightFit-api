import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  DEFAULT_WEIGHT_TREND_LIMIT,
  WeightTrendQueryDto,
} from './dto/weight-trend.query';
import { BodyMeasurementsService } from './body-measurements.service';

/**
 * Ruta estática bajo measurements/trends/weight — no colisiona con GET /measurements/:id.
 * La evolución multi-métrica vive en GET /measurements/trends (BodyMeasurementsController).
 */
@Controller('measurements/trends')
@UseGuards(JwtAuthGuard)
export class BodyMeasurementWeightTrendController {
  constructor(private readonly service: BodyMeasurementsService) {}

  /** Compatibilidad: últimas N mediciones de peso (sin filtro de periodo). */
  @Get('weight')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async weightTrend(
    @CurrentUser('userId') userId: string,
    @Query() query: WeightTrendQueryDto,
  ) {
    const data = await this.service.getWeightTrendForUser(
      userId,
      query.limit ?? DEFAULT_WEIGHT_TREND_LIMIT,
    );
    return { data };
  }
}
