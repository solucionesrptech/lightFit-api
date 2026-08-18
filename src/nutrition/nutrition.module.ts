import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { NutritionController } from './nutrition.controller';
import { NutritionRepository } from './nutrition.repository';
import { NutritionService } from './nutrition.service';
import { OpenFoodFactsClient } from './open-food-facts.client';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [NutritionController],
  providers: [NutritionRepository, NutritionService, OpenFoodFactsClient],
})
export class NutritionModule {}
