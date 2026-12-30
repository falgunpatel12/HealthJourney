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

export type ProviderErrorCode =
  | 'timeout'
  | 'rate_limit'
  | 'auth_error'
  | 'empty_response'
  | 'malformed_response'
  | 'provider_error';

/**
 * ServiceUnavailableException carrying a sanitized internal errorCode for persistence/logging
 * without exposing internal details in the HTTP response body.
 */
export class LlmProviderException extends ServiceUnavailableException {
  readonly errorCode: ProviderErrorCode;

  constructor(errorCode: ProviderErrorCode) {
    super('AI assistant is temporarily unavailable. Please try again later.');
    this.errorCode = errorCode;
  }
}

function classifyProviderError(error: unknown): {
  status?: number;
  code: ProviderErrorCode;
} {
  if (error instanceof LlmProviderException) {
    return { code: error.errorCode };
  }

  if (error instanceof Error) {
    if (error.message === 'Empty response from Anthropic') {
      return { code: 'empty_response' };
    }
    if (error.message === 'Malformed response from Anthropic') {
      return { code: 'malformed_response' };
    }
    if (
      error.name === 'APIConnectionTimeoutError' ||
      error.name === 'AbortError'
    ) {
      return { code: 'timeout' };
    }
  }

  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  if (status === 429) {
    return { status, code: 'rate_limit' };
  }
  if (status === 401 || status === 403) {
    return { status, code: 'auth_error' };
  }
  if (status === 408 || status === 504) {
    return { status, code: 'timeout' };
  }

  return { status, code: 'provider_error' };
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
      maxRetries: Math.min(Math.max(0, config.maxRetries), 5),
    });
  }

  async generateText(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    const messages =
      input.messages && input.messages.length > 0
        ? input.messages.map((message) => ({
            role: message.role,
            content: message.content,
          }))
        : [
            {
              role: 'user' as const,
              content: input.userPrompt,
            },
          ];

    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: input.maxTokens ?? 400,
        system: input.systemPrompt,
        messages,
        ...(input.temperature !== undefined
          ? { temperature: input.temperature }
          : {}),
      });

      if (!response || !Array.isArray(response.content)) {
        throw new Error('Malformed response from Anthropic');
      }

      const text = response.content
        .filter(
          (block): block is Anthropic.TextBlock =>
            block.type === 'text' && typeof block.text === 'string',
        )
        .map((block) => block.text)
        .join('\n')
        .trim();

      if (!text) {
        throw new Error('Empty response from Anthropic');
      }

      const usage = response.usage;
      const inputTokens =
        typeof usage?.input_tokens === 'number'
          ? usage.input_tokens
          : undefined;
      const outputTokens =
        typeof usage?.output_tokens === 'number'
          ? usage.output_tokens
          : undefined;

      return {
        text,
        model: response.model ?? this.model,
        provider: 'anthropic',
        ...(inputTokens !== undefined ? { inputTokens } : {}),
        ...(outputTokens !== undefined ? { outputTokens } : {}),
      };
    } catch (error) {
      const { status, code } = classifyProviderError(error);

      this.logger.warn(
        `Anthropic request failed (code=${code}, status=${status ?? 'unknown'})`,
      );
      throw new LlmProviderException(code);
    }
  }
}
