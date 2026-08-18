import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { WaterIntakeEstimateController } from './water-intake-estimate.controller';
import { WaterIntakeEstimateRepository } from './water-intake-estimate.repository';
import { WaterIntakeEstimateService } from './water-intake-estimate.service';
import { EnergyTargetController } from './energy-target.controller';
import { EnergyTargetRepository } from './energy-target.repository';
import { EnergyTargetService } from './energy-target.service';

@Module({
  // JwtModule + JwtAuthGuard locales: evita ciclo AuthModule ↔ UsersModule.
  imports: [JwtModule.register({})],
  controllers: [
    UsersController,
    WaterIntakeEstimateController,
    EnergyTargetController,
  ],
  providers: [
    UsersRepository,
    UsersService,
    WaterIntakeEstimateRepository,
    WaterIntakeEstimateService,
    EnergyTargetRepository,
    EnergyTargetService,
    JwtAuthGuard,
  ],
  exports: [UsersRepository, UsersService, EnergyTargetService],
})
export class UsersModule {}
