import { Module } from '@nestjs/common';
import { AssistantModule } from '../assistant/assistant.module';
import { KnowledgeManagementController } from './knowledge-management.controller';
import { KnowledgeManagementService } from './knowledge-management.service';

@Module({
  imports: [AssistantModule],
  controllers: [KnowledgeManagementController],
  providers: [KnowledgeManagementService],
})
export class KnowledgeManagementModule {}
