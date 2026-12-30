import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type {
  EmbeddingInputType,
  EmbeddingProvider,
} from './embedding-provider.interface';
import { postEmbeddingRequest } from './embedding-http.util';

export interface VoyageEmbeddingConfig {
  apiKey: string;
  model: string;
  dimensions: number;
  timeoutMs: number;
  maxRetries: number;
}

@Injectable()
export class VoyageEmbeddingProvider implements EmbeddingProvider {
  private readonly logger = new Logger(VoyageEmbeddingProvider.name);
  readonly dimensions: number;
  readonly modelName: string;
  private readonly config: VoyageEmbeddingConfig;

  constructor(config: VoyageEmbeddingConfig) {
    this.config = config;
    this.dimensions = config.dimensions;
    this.modelName = config.model;
  }

  async embedText(
    text: string,
    inputType: EmbeddingInputType = 'query',
  ): Promise<number[]> {
    const [vector] = await this.embedBatch([text], inputType);
    return vector;
  }

  async embedBatch(
    texts: string[],
    inputType: EmbeddingInputType = 'document',
  ): Promise<number[][]> {
    if (texts.length === 0) return [];

    const payload: Record<string, unknown> = {
      model: this.config.model,
      input: texts,
      input_type: inputType,
    };

    // voyage-3-lite uses a fixed 512-dim output; other Voyage 3+ models accept output_dimension.
    if (this.config.model !== 'voyage-3-lite') {
      payload.output_dimension = this.dimensions;
    }

    try {
      return await postEmbeddingRequest({
        providerName: 'Voyage',
        url: 'https://api.voyageai.com/v1/embeddings',
        apiKey: this.config.apiKey,
        payload,
        expectedCount: texts.length,
        expectedDimensions: this.dimensions,
        timeoutMs: this.config.timeoutMs,
        maxRetries: this.config.maxRetries,
      });
    } catch (error) {
      this.logger.warn(
        `Voyage embedding call failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'Embedding service is temporarily unavailable.',
      );
    }
  }
}
