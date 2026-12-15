import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmProvider,
} from './llm-provider.interface';

export interface AnthropicLlmConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
}

@Injectable()
export class AnthropicLlmProvider implements LlmProvider {
  private readonly logger = new Logger(AnthropicLlmProvider.name);
  private readonly client: Anthropic;
  private readonly model: string;

  constructor(config: AnthropicLlmConfig) {
    this.model = config.model;
    this.client = new Anthropic({
      apiKey: config.apiKey,
      timeout: config.timeoutMs,
      maxRetries: config.maxRetries,
    });
  }

  async generateText(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: input.maxTokens ?? 400,
        system: input.systemPrompt,
        messages: [
          {
            role: 'user',
            content: input.userPrompt,
          },
        ],
      });

      const text = response.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
        .trim();

      if (!text) {
        throw new Error('Empty response from Anthropic');
      }

      return {
        text,
        model: response.model ?? this.model,
      };
    } catch (error) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status: unknown }).status)
          : undefined;

      this.logger.warn(
        `Anthropic request failed (status=${status ?? 'unknown'})`,
      );
      throw new ServiceUnavailableException(
        'AI assistant is temporarily unavailable. Please try again later.',
      );
    }
  }
}
