
import { Module } from '@nestjs/common';
import { AssistantModule } from '../assistant/assistant.module';
import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';
import { CarePlansController } from './care-plans.controller';
import { CarePlansService } from './care-plans.service';

@Module({
  imports: [AssistantModule],
  controllers: [CarePlansController],
  providers: [CarePlansService, AiCarePlanGeneratorService],
})
export class CarePlansModule {}
