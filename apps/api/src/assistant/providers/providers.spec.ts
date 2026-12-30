import { postEmbeddingRequest } from './embedding-http.util';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { FakeLlmProvider } from './fake-llm.provider';
import {
  NonRetryableProviderError,
  RetryableProviderError,
  withTimeoutAndRetry,
} from './retry.util';

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

describe('Assistant Providers & Retry Utility', () => {
  it('FakeLlmProvider returns deterministic text without network calls and identifies provider metadata', async () => {
    const fake = new FakeLlmProvider((input) => `Echo: ${input.userPrompt}`);
    const result = await fake.generateText({
      systemPrompt: 'sys',
      userPrompt: 'hello',
    });

    expect(result).toEqual({
      text: 'Echo: hello',
      model: 'fake-llm-v1',
      provider: 'fake',
    });
    expect(result.inputTokens).toBeUndefined();
    expect(result.outputTokens).toBeUndefined();
  });

  it('FakeEmbeddingProvider produces fixed-dimension unit vectors with semantic overlap', async () => {
    const embedder = new FakeEmbeddingProvider(512);
    const [sleepDoc, nutritionDoc, query] = await embedder.embedBatch([
      'Consistent sleep schedule supports scalp recovery and rest.',
      'Balanced iron and protein nutrition strengthens hair roots.',
      'How does sleep schedule affect recovery?',
    ]);

    expect(sleepDoc).toHaveLength(512);
    expect(cosineSimilarity(query, sleepDoc)).toBeGreaterThan(
      cosineSimilarity(query, nutritionDoc),
    );
  });

  it('withTimeoutAndRetry retries transient errors up to maxRetries', async () => {
    let attempts = 0;

    const result = await withTimeoutAndRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new RetryableProviderError('Rate limited', 429);
        }
        return 'ok';
      },
      { timeoutMs: 500, maxRetries: 2, baseDelayMs: 5 },
    );

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });

  it('withTimeoutAndRetry stops immediately on NonRetryableProviderError', async () => {
    let attempts = 0;

    await expect(
      withTimeoutAndRetry(
        async () => {
          attempts += 1;
          throw new NonRetryableProviderError('Bad API key', 401);
        },
        { timeoutMs: 500, maxRetries: 2, baseDelayMs: 5 },
      ),
    ).rejects.toThrow(NonRetryableProviderError);

    expect(attempts).toBe(1);
  });

  it('withTimeoutAndRetry aborts slow operations on timeout', async () => {
    await expect(
      withTimeoutAndRetry(
        (signal) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
        { timeoutMs: 25, maxRetries: 0, baseDelayMs: 5 },
      ),
    ).rejects.toThrow('Aborted');
  });
});
  describe('postEmbeddingRequest validation', () => {
    const request = {
      providerName: 'Test',
      url: 'https://example.com/embeddings',
      apiKey: 'test-key',
      payload: {},
      expectedCount: 2,
      expectedDimensions: 3,
      timeoutMs: 500,
      maxRetries: 0,
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('accepts valid embedding vectors', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              { index: 1, embedding: [4, 5, 6] },
              { index: 0, embedding: [1, 2, 3] },
            ],
          }),
          { status: 200 },
        ),
      );

      const result = await postEmbeddingRequest(request);

      expect(result).toEqual([
        [1, 2, 3],
        [4, 5, 6],
      ]);
    });

    it('rejects duplicate indexes', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              { index: 0, embedding: [1, 2, 3] },
              { index: 0, embedding: [4, 5, 6] },
            ],
          }),
          { status: 200 },
        ),
      );

      await expect(postEmbeddingRequest(request)).rejects.toThrow(
        'invalid indexes',
      );
    });

    it('rejects incorrect vector dimensions', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              { index: 0, embedding: [1, 2] },
              { index: 1, embedding: [4, 5, 6] },
            ],
          }),
          { status: 200 },
        ),
      );

      await expect(postEmbeddingRequest(request)).rejects.toThrow(
        'Invalid embedding vector',
      );
    });

    it('rejects invalid numerical values', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              { index: 0, embedding: [1, null, 3] },
              { index: 1, embedding: [4, 5, 6] },
            ],
          }),
          { status: 200 },
        ),
      );

      await expect(postEmbeddingRequest(request)).rejects.toThrow(
        'Invalid embedding vector',
      );
    });
  });

describe('AnthropicLlmProvider reliability & error mapping', () => {
  const {
    AnthropicLlmProvider,
    LlmProviderException,
  } = require('./anthropic-llm.provider') as typeof import('./anthropic-llm.provider');

  function createProviderWithMock(createMock: jest.Mock) {
    const provider = new AnthropicLlmProvider({
      apiKey: 'sk-ant-super-secret-test-key',
      model: 'test-model',
      timeoutMs: 5000,
      maxRetries: 99, // verifies clamping without infinite retries
    });
    (provider as unknown as { client: { messages: { create: jest.Mock } } }).client = {
      messages: { create: createMock },
    };
    return provider;
  }

  it('forwards multi-turn messages and returns real SDK token usage metadata', async () => {
    const createMock = jest.fn().mockResolvedValue({
      model: 'test-model-resolved',
      content: [{ type: 'text', text: 'Helpful wellness guidance.' }],
      usage: { input_tokens: 42, output_tokens: 18 },
    });
    const provider = createProviderWithMock(createMock);

    const out = await provider.generateText({
      systemPrompt: 'sys',
      userPrompt: 'fallback',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: 'How is sleep related?' },
      ],
      maxTokens: 250,
    });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: 'sys',
        max_tokens: 250,
        messages: [
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Hello' },
          { role: 'user', content: 'How is sleep related?' },
        ],
      }),
    );
    expect(out).toEqual({
      text: 'Helpful wellness guidance.',
      model: 'test-model-resolved',
      provider: 'anthropic',
      inputTokens: 42,
      outputTokens: 18,
    });
  });

  it.each([
    [
      'malformed_response',
      { content: 'not-an-array' },
    ],
    [
      'empty_response',
      { content: [{ type: 'text', text: '   ' }] },
    ],
  ])('throws LlmProviderException(%s) without leaking internals', async (expectedCode, payload) => {
    const provider = createProviderWithMock(jest.fn().mockResolvedValue(payload));

    await expect(
      provider.generateText({ systemPrompt: 's', userPrompt: 'u' }),
    ).rejects.toMatchObject({
      errorCode: expectedCode,
      message: 'AI assistant is temporarily unavailable. Please try again later.',
    });
  });

  it.each([
    [
      'timeout',
      Object.assign(new Error('timeout sk-ant-super-secret-test-key'), {
        name: 'APIConnectionTimeoutError',
      }),
    ],
    [
      'rate_limit',
      Object.assign(new Error('rate limited'), { status: 429 }),
    ],
    [
      'auth_error',
      Object.assign(new Error('bad key sk-ant-super-secret-test-key'), { status: 401 }),
    ],
    [
      'provider_error',
      Object.assign(new Error('server error'), { status: 500 }),
    ],
  ])('classifies %s as sanitized LlmProviderException without leaking secrets', async (expectedCode, error) => {
    const provider = createProviderWithMock(jest.fn().mockRejectedValue(error));

    try {
      await provider.generateText({ systemPrompt: 's', userPrompt: 'u' });
      fail('Expected LlmProviderException to be thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LlmProviderException);
      expect((err as InstanceType<typeof LlmProviderException>).errorCode).toBe(expectedCode);
      expect((err as Error).message).not.toContain('sk-ant-super-secret-test-key');
    }
  });
});
