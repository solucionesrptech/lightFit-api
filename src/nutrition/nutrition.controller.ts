import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateMealLogDto,
  NutritionDayQueryDto,
} from './dto/create-meal-log.dto';
import { NutritionService } from './nutrition.service';

@Controller('nutrition')
@UseGuards(JwtAuthGuard)
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

  @Get('week')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getWeek(@CurrentUser('userId') userId: string) {
    const data = await this.nutrition.getWeek(userId);
    return { data };
  }

  @Post('week/regenerate')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async regenerateWeek(@CurrentUser('userId') userId: string) {
    const data = await this.nutrition.regenerateWeek(userId);
    return { data };
  }

  @Get('day')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getDay(
    @CurrentUser('userId') userId: string,
    @Query() query: NutritionDayQueryDto,
  ) {
    const data = await this.nutrition.getDay(userId, query.date);
    return { data };
  }

  @Get('templates')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  listTemplates() {
    return { data: this.nutrition.listTemplates() };
  }

  @Get('barcode/:code')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async lookupBarcode(
    @CurrentUser('userId') userId: string,
    @Param('code') code: string,
  ) {
    const data = await this.nutrition.lookupBarcode(userId, code);
    return { data };
  }

  @Post('logs')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  async createLog(
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateMealLogDto,
  ) {
    const data = await this.nutrition.createLog(userId, dto);
    return { data };
  }

  @Delete('logs/:id')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  async deleteLog(
    @CurrentUser('userId') userId: string,
    @Param('id') logId: string,
  ) {
    await this.nutrition.deleteLog(userId, logId);
    return { data: { deleted: true } };
  }
}
