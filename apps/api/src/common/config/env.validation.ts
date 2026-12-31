
function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function requireNonEmpty(
  config: Record<string, unknown>,
  key: string,
): string {
  const val = readString(config[key]);

  if (val.length === 0) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return val;
}

function parsePositiveInt(
  value: unknown,
  fallback: number,
  key: string,
): number {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `Environment variable ${key} must be a positive integer`,
    );
  }

  return parsed;
}

export function validateEnv(config: Record<string, unknown>) {
  requireNonEmpty(config, 'DATABASE_URL');

  const jwtSecret = requireNonEmpty(config, 'JWT_SECRET');

  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters.');
  }

  const isProduction =
    readString(config.NODE_ENV).toLowerCase() === 'production';

  if (isProduction) {
    const corsOrigin = requireNonEmpty(config, 'CORS_ORIGIN');
    const origins = corsOrigin.split(',').map((origin) => origin.trim());

    for (const origin of origins) {
      try {
        const parsed = new URL(origin);

        if (parsed.protocol !== 'https:') {
          throw new Error();
        }
      } catch {
        throw new Error(
          'Every production CORS_ORIGIN must be a valid HTTPS origin.',
        );
      }
    }
  }

  const assistantEnabled =
    readString(config.ASSISTANT_ENABLED, 'false').toLowerCase() === 'true';

  parsePositiveInt(
    config.ASSISTANT_TIMEOUT_MS,
    10_000,
    'ASSISTANT_TIMEOUT_MS',
  );

  const maxRetries =
    config.ASSISTANT_MAX_RETRIES === undefined ||
    config.ASSISTANT_MAX_RETRIES === ''
      ? 2
      : Number(config.ASSISTANT_MAX_RETRIES);

  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 5) {
    throw new Error(
      'Environment variable ASSISTANT_MAX_RETRIES must be an integer between 0 and 5',
    );
  }

  const embeddingDim = parsePositiveInt(
    config.ASSISTANT_EMBEDDING_DIM,
    512,
    'ASSISTANT_EMBEDDING_DIM',
  );

  if (embeddingDim !== 512) {
    throw new Error(
      `ASSISTANT_EMBEDDING_DIM must be 512 to match the KnowledgeChunk.embedding vector(512) column (received ${embeddingDim})`,
    );
  }

  if (assistantEnabled) {
    requireNonEmpty(config, 'ANTHROPIC_API_KEY');
    requireNonEmpty(config, 'ASSISTANT_LLM_MODEL');
    requireNonEmpty(config, 'ASSISTANT_EMBEDDING_MODEL');

    const provider = readString(
      config.ASSISTANT_EMBEDDING_PROVIDER,
      'voyage',
    ).toLowerCase();

    if (provider === 'voyage') {
      requireNonEmpty(config, 'VOYAGE_API_KEY');
    } else if (provider === 'openai') {
      requireNonEmpty(config, 'OPENAI_API_KEY');
    } else {
      throw new Error(
        `Unsupported ASSISTANT_EMBEDDING_PROVIDER: ${provider}`,
      );
    }
  }

  const notificationsBatchSize = parsePositiveInt(
    config.NOTIFICATIONS_BATCH_SIZE,
    50,
    'NOTIFICATIONS_BATCH_SIZE',
  );

  if (notificationsBatchSize > 500) {
    throw new Error(
      'Environment variable NOTIFICATIONS_BATCH_SIZE must not exceed 500',
    );
  }

  return config;
}
