export class RetryableProviderError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'RetryableProviderError';
    this.status = status;
  }
}

export class NonRetryableProviderError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'NonRetryableProviderError';
    this.status = status;
  }
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;
}

export interface TimeoutRetryOptions {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs?: number;
}

/**
 * Execute an async operation with per-attempt AbortController timeouts and bounded retries.
 */
export async function withTimeoutAndRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: TimeoutRetryOptions,
): Promise<T> {
  const { timeoutMs, maxRetries, baseDelayMs = 200 } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await operation(controller.signal);
    } catch (error) {
      lastError = error;

      if (error instanceof NonRetryableProviderError) {
        throw error;
      }

      const isLastAttempt = attempt >= maxRetries;
      if (isLastAttempt) {
        throw error;
      }

      const delayMs = baseDelayMs * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
