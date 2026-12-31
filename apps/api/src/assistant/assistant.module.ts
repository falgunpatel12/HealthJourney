import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnalyticsModule } from '../analytics/analytics.module';
import { RoutinesModule } from '../routines/routines.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { CareContextBuilder } from './context/care-context.builder';
import { ConversationChatService } from './conversation-chat.service';
import { ConversationsService } from './conversations.service';
import { ChunkingService } from './knowledge/chunking.service';
import { KnowledgeIngestionService } from './knowledge/knowledge-ingestion.service';
import { KnowledgeRetrievalService } from './knowledge/knowledge-retrieval.service';
import { AnthropicLlmProvider } from './providers/anthropic-llm.provider';
import { EMBEDDING_PROVIDER, LLM_PROVIDER } from './providers/assistant.tokens';
import { FakeEmbeddingProvider } from './providers/fake-embedding.provider';
import { FakeLlmProvider } from './providers/fake-llm.provider';
import { OpenAiEmbeddingProvider } from './providers/openai-embedding.provider';
import { VoyageEmbeddingProvider } from './providers/voyage-embedding.provider';

@Module({
  imports: [RoutinesModule, AnalyticsModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    ConversationsService,
    ConversationChatService,
    CareContextBuilder,
    ChunkingService,
    KnowledgeIngestionService,
    KnowledgeRetrievalService,
    {
      provide: LLM_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const enabled =
          String(
            config.get<string>('ASSISTANT_ENABLED') ?? 'false',
          ).toLowerCase() === 'true';

        if (!enabled) {
          return new FakeLlmProvider();
        }

        return new AnthropicLlmProvider({
          apiKey: config.getOrThrow<string>('ANTHROPIC_API_KEY'),
          model: config.getOrThrow<string>('ASSISTANT_LLM_MODEL'),
          timeoutMs: Number(config.get<string>('ASSISTANT_TIMEOUT_MS') ?? 10_000),
          maxRetries: Number(config.get<string>('ASSISTANT_MAX_RETRIES') ?? 2),
        });
      },
    },
    {
      provide: EMBEDDING_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dimensions = Number(
          config.get<string>('ASSISTANT_EMBEDDING_DIM') ?? 512,
        );
        const enabled =
          String(
            config.get<string>('ASSISTANT_ENABLED') ?? 'false',
          ).toLowerCase() === 'true';

        if (!enabled) {
          return new FakeEmbeddingProvider(dimensions);
        }

        const provider = String(
          config.get<string>('ASSISTANT_EMBEDDING_PROVIDER') ?? 'voyage',
        ).toLowerCase();
        const model = config.getOrThrow<string>('ASSISTANT_EMBEDDING_MODEL');
        const timeoutMs = Number(
          config.get<string>('ASSISTANT_TIMEOUT_MS') ?? 10_000,
        );
        const maxRetries = Number(
          config.get<string>('ASSISTANT_MAX_RETRIES') ?? 2,
        );

        if (provider === 'openai') {
          return new OpenAiEmbeddingProvider({
            apiKey: config.getOrThrow<string>('OPENAI_API_KEY'),
            model,
            dimensions,
            timeoutMs,
            maxRetries,
          });
        }

        return new VoyageEmbeddingProvider({
          apiKey: config.getOrThrow<string>('VOYAGE_API_KEY'),
          model,
          dimensions,
          timeoutMs,
          maxRetries,
        });
      },
    },
  ],
  exports: [
    LLM_PROVIDER,
    EMBEDDING_PROVIDER,
    AssistantService,
    CareContextBuilder,
    ChunkingService,
    KnowledgeIngestionService,
    KnowledgeRetrievalService,
  ],
})
export class AssistantModule {}
