import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EnergyTargetService } from './energy-target.service';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class EnergyTargetController {
  constructor(private readonly energyTargetService: EnergyTargetService) {}

  @Get('energy-target')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getTarget(@CurrentUser('userId') userId: string) {
    const data = await this.energyTargetService.getForUser(userId);
    return { data };
  }

  @Post('energy-target/recalculate')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async recalculate(@CurrentUser('userId') userId: string) {
    const data = await this.energyTargetService.recalculateForUser(userId);
    return { data };
  }
}
