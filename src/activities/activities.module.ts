import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { ActivitiesController } from './activities.controller';
import { WorkoutSessionsRepository } from './workout-sessions.repository';
import { WorkoutSessionsService } from './workout-sessions.service';
import {
  ActivityPlanner,
  DeterministicActivityPlanner,
} from './activity-planner';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [ActivitiesController],
  providers: [
    WorkoutSessionsRepository,
    WorkoutSessionsService,
    {
      provide: ActivityPlanner,
      useClass: DeterministicActivityPlanner,
    },
  ],
})
export class ActivitiesModule {}
