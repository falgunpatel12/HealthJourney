import { Injectable } from '@nestjs/common';
import type {
  EmbeddingInputType,
  EmbeddingProvider,
} from './embedding-provider.interface';

/**
 * Deterministic token-hashed embedding provider for offline tests and local CI.
 * Related texts sharing keywords produce higher cosine similarity without network calls.
 */
@Injectable()
export class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions: number;

  constructor(dimensions = 512) {
    this.dimensions = dimensions;
  }

  async embedText(
    text: string,
    _inputType?: EmbeddingInputType,
  ): Promise<number[]> {
    return this.hashToUnitVector(text);
  }

  async embedBatch(
    texts: string[],
    _inputType?: EmbeddingInputType,
  ): Promise<number[][]> {
    return texts.map((text) => this.hashToUnitVector(text));
  }

  private hashToUnitVector(text: string): number[] {
    const vector = Array.from({ length: this.dimensions }, () => 0);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 1);

    if (tokens.length === 0) {
      vector[0] = 1;
      return vector;
    }

    for (const token of tokens) {
      let hash = 2166136261;
      for (let i = 0; i < token.length; i += 1) {
        hash ^= token.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const index = Math.abs(hash) % this.dimensions;
      vector[index] += 1;
    }

    const norm = Math.sqrt(
      vector.reduce((sum, value) => sum + value * value, 0),
    );
    return norm === 0 ? vector : vector.map((value) => value / norm);
  }
}
