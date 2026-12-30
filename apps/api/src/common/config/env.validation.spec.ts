
import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseEnv = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/healthjourney',
    JWT_SECRET: 'unit-test-secret-key-at-least-32-characters-long',
  };

  it('allows startup without AI keys when ASSISTANT_ENABLED is false', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ASSISTANT_ENABLED: 'false',
      }),
    ).not.toThrow();
  });

  it('fails when ANTHROPIC_API_KEY is missing', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ASSISTANT_ENABLED: 'true',
        ASSISTANT_LLM_MODEL: 'claude-haiku-5-5',
        ASSISTANT_EMBEDDING_PROVIDER: 'voyage',
        ASSISTANT_EMBEDDING_MODEL: 'voyage-3-lite',
        VOYAGE_API_KEY: 'voyage-key',
      }),
    ).toThrow('Missing required environment variable: ANTHROPIC_API_KEY');
  });

  it('fails when the selected embedding provider key is missing', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ASSISTANT_ENABLED: 'true',
        ANTHROPIC_API_KEY: 'anthropic-key',
        ASSISTANT_LLM_MODEL: 'claude-haiku-5-5',
        ASSISTANT_EMBEDDING_PROVIDER: 'openai',
        ASSISTANT_EMBEDDING_MODEL: 'text-embedding-3-small',
      }),
    ).toThrow('Missing required environment variable: OPENAI_API_KEY');
  });

  it('fails when ASSISTANT_EMBEDDING_DIM does not match vector(512) even if ASSISTANT_ENABLED is false', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ASSISTANT_ENABLED: 'false',
        ASSISTANT_EMBEDDING_DIM: '1536',
      }),
    ).toThrow(
      'ASSISTANT_EMBEDDING_DIM must be 512 to match the KnowledgeChunk.embedding vector(512) column',
    );
  });

  it('passes when all required AI keys are present', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        ASSISTANT_ENABLED: 'true',
        ANTHROPIC_API_KEY: 'anthropic-key',
        ASSISTANT_LLM_MODEL: 'claude-haiku-5-5',
        ASSISTANT_EMBEDDING_PROVIDER: 'voyage',
        ASSISTANT_EMBEDDING_MODEL: 'voyage-3-lite',
        ASSISTANT_EMBEDDING_DIM: '512',
        VOYAGE_API_KEY: 'voyage-key',
      }),
    ).not.toThrow();
  });
});
