export type EmbeddingInputType = 'document' | 'query';

export interface EmbeddingProvider {
  readonly dimensions: number;
  embedText(text: string, inputType?: EmbeddingInputType): Promise<number[]>;
  embedBatch(
    texts: string[],
    inputType?: EmbeddingInputType,
  ): Promise<number[][]>;
}
