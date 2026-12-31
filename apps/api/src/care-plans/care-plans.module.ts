
import { Module } from '@nestjs/common';
import { AssistantModule } from '../assistant/assistant.module';
import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';
import { CarePlanProgressService } from './care-plan-progress.service';
import { CarePlanRecommendationsService } from './care-plan-recommendations.service';
import { CarePlanScheduleService } from './care-plan-schedule.service';
import { CarePlansController } from './care-plans.controller';
import { CarePlansService } from './care-plans.service';

@Module({
  imports: [AssistantModule],
  controllers: [CarePlansController],
  providers: [
    CarePlansService,
    AiCarePlanGeneratorService,
    CarePlanRecommendationsService,
    CarePlanScheduleService,
    CarePlanProgressService,
  ],
})
export class CarePlansModule {}
