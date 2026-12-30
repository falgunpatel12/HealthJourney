import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type {
  EmbeddingInputType,
  EmbeddingProvider,
} from './embedding-provider.interface';
import { postEmbeddingRequest } from './embedding-http.util';

export interface OpenAiEmbeddingConfig {
  apiKey: string;
  model: string;
  dimensions: number;
  timeoutMs: number;
  maxRetries: number;
}

@Injectable()
export class OpenAiEmbeddingProvider implements EmbeddingProvider {
  private readonly logger = new Logger(OpenAiEmbeddingProvider.name);
  readonly dimensions: number;
  readonly modelName: string;
  private readonly config: OpenAiEmbeddingConfig;

  constructor(config: OpenAiEmbeddingConfig) {
    this.config = config;
    this.dimensions = config.dimensions;
    this.modelName = config.model;
  }

  async embedText(
    text: string,
    _inputType?: EmbeddingInputType,
  ): Promise<number[]> {
    const [vector] = await this.embedBatch([text]);
    return vector;
  }

  async embedBatch(
    texts: string[],
    _inputType?: EmbeddingInputType,
  ): Promise<number[][]> {
    if (texts.length === 0) return [];

    const payload: Record<string, unknown> = {
      model: this.config.model,
      input: texts,
    };

    if (this.config.model.startsWith('text-embedding-3-')) {
      payload.dimensions = this.dimensions;
    }

    try {
      return await postEmbeddingRequest({
        providerName: 'OpenAI',
        url: 'https://api.openai.com/v1/embeddings',
        apiKey: this.config.apiKey,
        payload,
        expectedCount: texts.length,
        expectedDimensions: this.dimensions,
        timeoutMs: this.config.timeoutMs,
        maxRetries: this.config.maxRetries,
      });
    } catch (error) {
      this.logger.warn(
        `OpenAI embedding call failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'Embedding service is temporarily unavailable.',
      );
    }
  }
}
