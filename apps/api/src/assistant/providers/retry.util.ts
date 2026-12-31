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

export class DeadlineExceededError extends Error {
  constructor(message = 'Operation exceeded overall wall-clock deadline') {
    super(message);
    this.name = 'DeadlineExceededError';
  }
}

export function isRetryableStatus(status: number): boolean {
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 529
  );
}

export interface TimeoutRetryOptions {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs?: number;
  totalDeadlineMs?: number;
  jitterRatio?: number;
}

function sleepWithAbort(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer === 'object' && typeof timer.unref === 'function') {
      timer.unref();
    }
  });
}

/**
 * Execute an async operation with per-attempt AbortController timeouts,
 * bounded exponential backoff, and an optional overall wall-clock deadline.
 */
export async function withTimeoutAndRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: TimeoutRetryOptions,
): Promise<T> {
  const {
    timeoutMs,
    maxRetries,
    baseDelayMs = 200,
    totalDeadlineMs,
    jitterRatio = 0.2,
  } = options;
  const clampedRetries = Math.max(0, maxRetries);
  const deadlineAt =
    typeof totalDeadlineMs === 'number' && totalDeadlineMs > 0
      ? Date.now() + totalDeadlineMs
      : undefined;

  let lastError: unknown;

  for (let attempt = 0; attempt <= clampedRetries; attempt += 1) {
    const remainingBudgetMs =
      deadlineAt !== undefined ? deadlineAt - Date.now() : timeoutMs;

    if (deadlineAt !== undefined && remainingBudgetMs <= 0) {
      throw lastError ?? new DeadlineExceededError();
    }

    const attemptTimeoutMs =
      deadlineAt !== undefined
        ? Math.max(1, Math.min(timeoutMs, remainingBudgetMs))
        : timeoutMs;

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, attemptTimeoutMs);

    try {
      return await operation(controller.signal);
    } catch (error) {
      lastError =
        timedOut && deadlineAt !== undefined && Date.now() >= deadlineAt
          ? new DeadlineExceededError()
          : error;

      if (error instanceof NonRetryableProviderError) {
        throw error;
      }

      const isLastAttempt = attempt >= clampedRetries;
      if (isLastAttempt) {
        throw lastError;
      }

      const rawDelay = baseDelayMs * Math.pow(2, attempt);
      const jitter =
        jitterRatio > 0 ? Math.floor(rawDelay * jitterRatio * Math.random()) : 0;
      const delayMs = rawDelay + jitter;

      if (deadlineAt !== undefined) {
        const remainingAfterAttempt = deadlineAt - Date.now();
        // Stop retrying if remaining budget cannot cover the backoff plus a minimal attempt window.
        if (remainingAfterAttempt <= delayMs + 10) {
          throw lastError;
        }
      }

      await sleepWithAbort(delayMs);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new DeadlineExceededError();
}
