import type { ConfigService } from '@nestjs/config';
import {
  ExpoPushTransport,
  PermanentPushTransportError,
  RetryablePushTransportError,
} from './expo-push.transport';

describe('ExpoPushTransport', () => {
  const originalFetch = global.fetch;

  const configMock = {
    get: jest.fn((_key: string, fallback = '') => fallback),
  };

  let transport: ExpoPushTransport;

  beforeEach(() => {
    jest.clearAllMocks();
    configMock.get.mockImplementation((key: string, fallback = '') => {
      if (key === 'EXPO_PUSH_ACCESS_TOKEN') return 'expo-test-token';
      return fallback;
    });
    transport = new ExpoPushTransport(configMock as unknown as ConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('submits batched messages and validates Expo ticket responses', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ status: 'ok', id: 'ticket-1' }],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const tickets = await transport.sendBatch([
      { to: 'ExponentPushToken[1]', title: 'Hi', body: 'Time for habit' },
    ]);

    expect(tickets).toEqual([{ status: 'ok', id: 'ticket-1' }]);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer expo-test-token',
        }),
      }),
    );
  });

  it('throws RetryablePushTransportError on malformed responses, 429/5xx, network errors, and timeouts', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'not-an-array' }),
    }) as unknown as typeof fetch;

    await expect(
      transport.sendBatch([
        { to: 'ExponentPushToken[1]', title: 'Hi', body: 'Body' },
      ]),
    ).rejects.toThrow(RetryablePushTransportError);

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
    }) as unknown as typeof fetch;

    await expect(
      transport.sendBatch([
        { to: 'ExponentPushToken[1]', title: 'Hi', body: 'Body' },
      ]),
    ).rejects.toThrow(RetryablePushTransportError);

    const timeoutErr = new Error('Timeout');
    timeoutErr.name = 'TimeoutError';
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(timeoutErr) as unknown as typeof fetch;

    await expect(
      transport.sendBatch([
        { to: 'ExponentPushToken[1]', title: 'Hi', body: 'Body' },
      ]),
    ).rejects.toThrow(RetryablePushTransportError);
  });

  it('throws PermanentPushTransportError on HTTP 400', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
    }) as unknown as typeof fetch;

    await expect(
      transport.sendBatch([
        { to: 'ExponentPushToken[1]', title: 'Hi', body: 'Body' },
      ]),
    ).rejects.toThrow(PermanentPushTransportError);
  });

  it('retrieves and validates Expo push receipts', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          'ticket-1': { status: 'ok' },
          'ticket-2': {
            status: 'error',
            details: { error: 'DeviceNotRegistered' },
          },
        },
      }),
    }) as unknown as typeof fetch;

    const receipts = await transport.getReceipts(['ticket-1', 'ticket-2']);
    expect(receipts['ticket-1'].status).toBe('ok');
    expect(receipts['ticket-2'].details?.error).toBe('DeviceNotRegistered');
  });
});
