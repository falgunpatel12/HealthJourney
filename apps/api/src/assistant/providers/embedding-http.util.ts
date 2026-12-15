import {
  NonRetryableProviderError,
  RetryableProviderError,
  isRetryableStatus,
  withTimeoutAndRetry,
} from './retry.util';

interface EmbeddingApiResponse {
  data?: { embedding: number[]; index: number }[];
}

export interface EmbeddingHttpRequest {
  providerName: string;
  url: string;
  apiKey: string;
  payload: Record<string, unknown>;
  expectedCount: number;
  expectedDimensions: number;
  timeoutMs: number;
  maxRetries: number;
}

/**
 * Shared HTTP helper for embedding APIs with timeout, bounded retry, ordering, and dimension checks.
 */
export async function postEmbeddingRequest(
  req: EmbeddingHttpRequest,
): Promise<number[][]> {
  return withTimeoutAndRetry(
    async (signal) => {
      const response = await fetch(req.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.apiKey}`,
        },
        body: JSON.stringify(req.payload),
        signal,
      });

      if (!response.ok) {
        const msg = `${req.providerName} embeddings failed with HTTP ${response.status}`;
        if (isRetryableStatus(response.status)) {
          throw new RetryableProviderError(msg, response.status);
        }
        throw new NonRetryableProviderError(msg, response.status);
      }

      const json = (await response.json()) as EmbeddingApiResponse;
      if (!json.data || json.data.length !== req.expectedCount) {
        throw new RetryableProviderError(
          `Invalid embedding payload returned by ${req.providerName}`,
        );
      }

      const sorted = [...json.data].sort((a, b) => a.index - b.index);

const indexes = sorted.map((item) => item.index);

if (
  indexes.some(
    (index, position) =>
      !Number.isInteger(index) || index !== position,
  )
) {
  throw new NonRetryableProviderError(
    'Embedding response contains invalid indexes',
  );
}

const vectors = sorted.map((item) => item.embedding);

for (const vector of vectors) {
  if (
    !Array.isArray(vector) ||
    vector.length !== req.expectedDimensions ||
    !vector.every(
      (value) => typeof value === 'number' && Number.isFinite(value),
    )
  ) {
    throw new NonRetryableProviderError(
      `Invalid embedding vector. Expected ${req.expectedDimensions} finite numeric values.`,
    );
  }
}

return vectors;
    },
    {
      timeoutMs: req.timeoutMs,
      maxRetries: req.maxRetries,
    },
  );
}
