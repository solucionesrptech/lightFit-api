import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateWorkoutSessionDto } from './dto/create-workout-session.dto';
import { WorkoutSessionsService } from './workout-sessions.service';

@Controller('activity')
@UseGuards(JwtAuthGuard)
export class ActivitiesController {
  constructor(private readonly sessions: WorkoutSessionsService) {}

  @Get('hub')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getHub(
    @CurrentUser('userId') userId: string,
    @Query('adapt') adapt?: string,
  ) {
    const data = await this.sessions.getHub(userId, new Date(), adapt);
    return { data };
  }

  @Post('sessions')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async createSession(
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateWorkoutSessionDto,
  ) {
    const data = await this.sessions.createSession(userId, dto);
    return { data };
  }
}
