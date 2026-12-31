import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmProvider,
} from './llm-provider.interface';
import {
  DeadlineExceededError,
  isRetryableStatus,
  NonRetryableProviderError,
  withTimeoutAndRetry,
} from './retry.util';

export const DEFAULT_ANTHROPIC_WALL_CLOCK_DEADLINE_MS = 20_000;

export interface AnthropicLlmConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  totalDeadlineMs?: number;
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

function extractStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return undefined;
  }
  const parsed = Number((error as { status?: unknown }).status);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function classifyProviderError(error: unknown): {
  status?: number;
  code: ProviderErrorCode;
} {
  if (error instanceof LlmProviderException) {
    return { code: error.errorCode };
  }

  if (error instanceof DeadlineExceededError) {
    return { code: 'timeout' };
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

  const status = extractStatus(error);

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

function isNonRetryableAnthropicError(error: unknown): boolean {
  if (error instanceof NonRetryableProviderError) {
    return true;
  }
  if (error instanceof Error) {
    if (
      error.message === 'Empty response from Anthropic' ||
      error.message === 'Malformed response from Anthropic'
    ) {
      return true;
    }
  }
  const status = extractStatus(error);
  if (status !== undefined) {
    return !isRetryableStatus(status) && status !== 408;
  }
  return false;
}

@Injectable()
export class AnthropicLlmProvider implements LlmProvider {
  private readonly logger = new Logger(AnthropicLlmProvider.name);
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly totalDeadlineMs: number;

  constructor(config: AnthropicLlmConfig) {
    this.model = config.model;
    this.timeoutMs = Math.max(100, config.timeoutMs);
    this.maxRetries = Math.min(Math.max(0, config.maxRetries), 5);
    this.totalDeadlineMs =
      config.totalDeadlineMs ??
      Math.min(Math.max(this.timeoutMs * 2, this.timeoutMs), DEFAULT_ANTHROPIC_WALL_CLOCK_DEADLINE_MS);

    // Disable SDK-internal retries so withTimeoutAndRetry strictly enforces the overall wall-clock budget.
    this.client = new Anthropic({
      apiKey: config.apiKey,
      timeout: this.timeoutMs,
      maxRetries: 0,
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

    const totalDeadlineMs = input.deadlineMs ?? this.totalDeadlineMs;

    try {
      const response = await withTimeoutAndRetry(
        async (signal) => {
          try {
            const raw = await this.client.messages.create(
              {
                model: this.model,
                max_tokens: input.maxTokens ?? 400,
                system: input.systemPrompt,
                messages,
                ...(input.temperature !== undefined
                  ? { temperature: input.temperature }
                  : {}),
              },
              { signal },
            );

            if (!raw || !Array.isArray(raw.content)) {
              throw new NonRetryableProviderError(
                'Malformed response from Anthropic',
              );
            }

            return raw;
          } catch (attemptError) {
            if (isNonRetryableAnthropicError(attemptError)) {
              if (attemptError instanceof NonRetryableProviderError) {
                throw attemptError;
              }
              const msg =
                attemptError instanceof Error
                  ? attemptError.message
                  : 'Non-retryable provider error';
              throw new NonRetryableProviderError(
                msg,
                extractStatus(attemptError),
              );
            }
            throw attemptError;
          }
        },
        {
          timeoutMs: this.timeoutMs,
          maxRetries: this.maxRetries,
          totalDeadlineMs,
        },
      );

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
