import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UpsertWaterIntakeEstimateDto } from './dto/upsert-water-intake-estimate.dto';
import { WaterIntakeEstimateService } from './water-intake-estimate.service';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class WaterIntakeEstimateController {
  constructor(
    private readonly waterIntakeEstimateService: WaterIntakeEstimateService,
  ) {}

  @Get('water-intake-estimate')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getEstimate(@CurrentUser('userId') userId: string) {
    const data = await this.waterIntakeEstimateService.getForUser(userId);
    return { data };
  }

  @Put('water-intake-estimate')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async upsertEstimate(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpsertWaterIntakeEstimateDto,
  ) {
    const data = await this.waterIntakeEstimateService.upsertForUser(
      userId,
      dto,
    );
    return { data };
  }
}
