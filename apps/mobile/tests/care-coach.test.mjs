import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  ApiError,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
  sendConversationMessage,
} from '../src/services/api.ts';
import {
  applySendMessageResponse,
  classifyAssistantMessagePresentation,
  classifyCoachError,
  formatConversationUpdatedTime,
  formatMessageTimestamp,
  getErrorBannerTitle,
  mergeMessagesChronologically,
  preparePendingSubmission,
  SUGGESTED_PROMPTS,
  upsertConversationSummary,
  validateConversationTitle,
} from '../src/services/care-coach-helpers.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockJsonResponse(status, body) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('care-coach-helpers', () => {
  it('provides four non-personal suggested starter prompts', () => {
    assert.equal(SUGGESTED_PROMPTS.length, 4);
    for (const prompt of SUGGESTED_PROMPTS) {
      assert.ok(prompt.length > 5);
    }
  });

  it('reuses the same clientMessageId when retrying the same message content', () => {
    let seq = 0;
    const idFactory = () => `id-${++seq}`;

    const first = preparePendingSubmission(null, 'Explain my care plan.', idFactory);
    const retry = preparePendingSubmission(first, '  Explain my care plan.  ', idFactory);
    const changed = preparePendingSubmission(first, 'Different question', idFactory);

    assert.equal(first.clientMessageId, 'id-1');
    assert.equal(retry.clientMessageId, 'id-1');
    assert.equal(changed.clientMessageId, 'id-2');
  });

  it('classifies 401, 404, 409, 429, 503, 408, 400, and network errors accurately', () => {
    const auth = classifyCoachError(new ApiError('Unauthorized', 401));
    assert.equal(auth.kind, 'unauthorized');
    assert.equal(auth.shouldLogout, true);
    assert.equal(auth.retryable, false);

    const missing = classifyCoachError(new ApiError('Not found', 404));
    assert.equal(missing.kind, 'not_found');
    assert.equal(missing.retryable, false);

    const inFlight = classifyCoachError(
      new ApiError('A message with this clientMessageId is already being processed.', 409),
    );
    assert.equal(inFlight.kind, 'conflict');
    assert.equal(inFlight.retryable, true);
    assert.equal(inFlight.rotateClientMessageId, false);

    const prevFailed = classifyCoachError(
      new ApiError('The previous attempt with this clientMessageId failed.', 409),
    );
    assert.equal(prevFailed.kind, 'conflict');
    assert.equal(prevFailed.retryable, true);
    assert.equal(prevFailed.rotateClientMessageId, true);

    const unavailable = classifyCoachError(new ApiError('Service down', 503));
    assert.equal(unavailable.kind, 'unavailable');
    assert.equal(unavailable.retryable, true);

    const timeout = classifyCoachError(new ApiError('Timed out', 408));
    assert.equal(timeout.kind, 'timeout');
    assert.equal(timeout.retryable, true);

    const rateLimit = classifyCoachError(new ApiError('Too many', 429));
    assert.equal(rateLimit.kind, 'rate_limit');
    assert.equal(rateLimit.retryable, true);

    const badReq = classifyCoachError(new ApiError('Bad content', 400));
    assert.equal(badReq.kind, 'validation');
    assert.equal(badReq.retryable, false);

    const network = classifyCoachError(new ApiError('Offline', 0));
    assert.equal(network.kind, 'network');
    assert.equal(network.retryable, true);
  });

  it('merges messages chronologically and deduplicates by id', () => {
    const merged = mergeMessagesChronologically(
      [
        {
          id: 'm2',
          conversationId: 'c1',
          role: 'ASSISTANT',
          content: 'Second',
          status: 'COMPLETED',
          createdAt: '2026-12-30T10:01:00.000Z',
        },
      ],
      [
        {
          id: 'm1',
          conversationId: 'c1',
          role: 'USER',
          content: 'First',
          status: 'COMPLETED',
          createdAt: '2026-12-30T10:00:00.000Z',
        },
        {
          id: 'm2',
          conversationId: 'c1',
          role: 'ASSISTANT',
          content: 'Second updated',
          status: 'COMPLETED',
          createdAt: '2026-12-30T10:01:00.000Z',
        },
      ],
    );

    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'm1');
    assert.equal(merged[1].content, 'Second updated');
  });

  it('applies sendMessage response and preserves messageCount on idempotent replay', () => {
    const initialConversations = [
      {
        id: 'c1',
        title: 'New conversation',
        createdAt: '2026-12-30T10:00:00.000Z',
        updatedAt: '2026-12-30T10:00:00.000Z',
        messageCount: 0,
        lastMessage: null,
      },
    ];

    const firstRes = applySendMessageResponse([], initialConversations, {
      conversation: {
        id: 'c1',
        title: 'Explain my care plan',
        createdAt: '2026-12-30T10:00:00.000Z',
        updatedAt: '2026-12-30T10:02:00.000Z',
      },
      userMessage: {
        id: 'u1',
        conversationId: 'c1',
        role: 'USER',
        content: 'Explain my care plan',
        status: 'COMPLETED',
        createdAt: '2026-12-30T10:01:00.000Z',
      },
      assistantMessage: {
        id: 'a1',
        conversationId: 'c1',
        role: 'ASSISTANT',
        content: 'Your active care plan is 30-Day Reset.',
        status: 'COMPLETED',
        outcome: 'ANSWERED',
        createdAt: '2026-12-30T10:02:00.000Z',
      },
      replayed: false,
    });

    assert.equal(firstRes.messages.length, 2);
    assert.equal(firstRes.conversations[0].title, 'Explain my care plan');
    assert.equal(firstRes.conversations[0].messageCount, 2);
    assert.equal(
      firstRes.conversations[0].lastMessage?.preview,
      'Your active care plan is 30-Day Reset.',
    );

    const replayRes = applySendMessageResponse(
      firstRes.messages,
      firstRes.conversations,
      {
        conversation: {
          id: 'c1',
          title: 'Explain my care plan',
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:02:00.000Z',
        },
        userMessage: firstRes.messages[0],
        assistantMessage: firstRes.messages[1],
        replayed: true,
      },
    );

    assert.equal(replayRes.messages.length, 2);
    assert.equal(replayRes.conversations[0].messageCount, 2);
  });

  it('upserts and sorts conversation list descending by updatedAt', () => {
    const list = [
      {
        id: 'c1',
        title: 'Old',
        createdAt: '2026-12-30T08:00:00.000Z',
        updatedAt: '2026-12-30T08:00:00.000Z',
        messageCount: 2,
        lastMessage: null,
      },
      {
        id: 'c2',
        title: 'New',
        createdAt: '2026-12-30T09:00:00.000Z',
        updatedAt: '2026-12-30T09:00:00.000Z',
        messageCount: 1,
        lastMessage: null,
      },
    ];

    const updated = upsertConversationSummary(list, {
      id: 'c1',
      title: 'Renamed Old',
      createdAt: '2026-12-30T08:00:00.000Z',
      updatedAt: '2026-12-30T11:00:00.000Z',
    });

    assert.equal(updated.length, 2);
    assert.equal(updated[0].id, 'c1');
    assert.equal(updated[0].title, 'Renamed Old');
    assert.equal(updated[0].messageCount, 2);
  });

  it('validates conversation titles and formats timestamps', () => {
    assert.ok(validateConversationTitle('   ') !== null);
    assert.ok(validateConversationTitle('x'.repeat(121)) !== null);
    assert.equal(validateConversationTitle('Sleep Check-In'), null);

    const now = new Date('2026-12-30T12:00:00.000Z');
    assert.equal(
      formatConversationUpdatedTime('2026-12-30T11:59:45.000Z', now),
      'Just now',
    );
    assert.equal(
      formatConversationUpdatedTime('2026-12-30T11:50:00.000Z', now),
      '10m ago',
    );
    assert.ok(formatMessageTimestamp('2026-12-30T11:50:00.000Z').length > 0);
  });
});

describe('mobile conversation API client', () => {
  it('sends authenticated requests to all 6 conversation endpoints with exact payloads', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return mockJsonResponse(200, { ok: true });
    };

    await createConversation('tok-1', 'My Topic');
    await listConversations('tok-1', 2, 10);
    await getConversation('tok-1', 'conv-1', 3, 50);
    await renameConversation('tok-1', 'conv-1', 'New Name');
    await deleteConversation('tok-1', 'conv-1');
    await sendConversationMessage('tok-1', 'conv-1', {
      content: 'Hello',
      clientMessageId: 'key-123',
    });

    assert.equal(calls.length, 6);
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-1');
    assert.match(calls[0].url, /\/assistant\/conversations$/);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.body, JSON.stringify({ title: 'My Topic' }));

    assert.match(calls[1].url, /\/assistant\/conversations\?page=2&limit=10$/);
    assert.match(calls[2].url, /\/assistant\/conversations\/conv-1\?page=3&limit=50$/);
    assert.equal(calls[3].init.method, 'PATCH');
    assert.equal(calls[3].init.body, JSON.stringify({ title: 'New Name' }));
    assert.equal(calls[4].init.method, 'DELETE');
    assert.match(calls[5].url, /\/assistant\/conversations\/conv-1\/messages$/);
    assert.equal(
      calls[5].init.body,
      JSON.stringify({ content: 'Hello', clientMessageId: 'key-123' }),
    );
  });

  it('normalizes non-JSON error responses, network failures, and abort timeouts', async () => {
    globalThis.fetch = async () =>
      new Response('<html>502 Bad Gateway</html>', { status: 502 });
    await assert.rejects(
      () => listConversations('tok-1'),
      (err) => err instanceof ApiError && err.status === 502,
    );

    globalThis.fetch = async () => {
      throw new TypeError('Network request failed');
    };
    await assert.rejects(
      () => listConversations('tok-1'),
      (err) => err instanceof ApiError && err.status === 0,
    );

    globalThis.fetch = async () => {
      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    };
    await assert.rejects(
      () => sendConversationMessage('tok-1', 'c1', { content: 'Hi' }),
      (err) => err instanceof ApiError && err.status === 408,
    );
  });

  it('omits blank title on createConversation and propagates 401/404/409/429/503 statuses accurately', async () => {
    let capturedBody = '';
    globalThis.fetch = async (_url, init) => {
      capturedBody = init.body;
      return mockJsonResponse(201, {
        id: 'c-new',
        title: 'New conversation',
        createdAt: '2026-12-30T10:00:00.000Z',
        updatedAt: '2026-12-30T10:00:00.000Z',
      });
    };
    await createConversation('tok-1', '   ');
    assert.equal(capturedBody, '{}');

    for (const status of [401, 404, 409, 429, 503]) {
      globalThis.fetch = async () =>
        mockJsonResponse(status, { message: `Err ${status}` });
      await assert.rejects(
        () =>
          sendConversationMessage('tok-1', 'c-new', {
            content: 'Hi',
            clientMessageId: 'retry-key',
          }),
        (err) =>
          err instanceof ApiError &&
          err.status === status &&
          err.message === `Err ${status}`,
      );
    }
  });

  it('handles long FALLBACK/RED_FLAG previews and earlier-page chronological merges', () => {
    const longFallback = 'S'.repeat(160);
    const result = applySendMessageResponse(
      [
        {
          id: 'm-new-u',
          conversationId: 'c1',
          role: 'USER',
          content: 'Later question',
          status: 'COMPLETED',
          createdAt: '2026-12-30T10:05:00.000Z',
        },
      ],
      [],
      {
        conversation: {
          id: 'c1',
          title: 'Safety guidance',
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:06:00.000Z',
        },
        userMessage: {
          id: 'm-fb-u',
          conversationId: 'c1',
          role: 'USER',
          content: 'Question',
          status: 'COMPLETED',
          createdAt: '2026-12-30T10:05:30.000Z',
        },
        assistantMessage: {
          id: 'm-fb-a',
          conversationId: 'c1',
          role: 'ASSISTANT',
          content: longFallback,
          status: 'FALLBACK',
          outcome: 'RED_FLAG',
          createdAt: '2026-12-30T10:06:00.000Z',
        },
        replayed: false,
      },
    );

    assert.equal(result.conversations[0].lastMessage.status, 'FALLBACK');
    assert.ok(result.conversations[0].lastMessage.preview.length <= 120);
    assert.ok(result.conversations[0].lastMessage.preview.endsWith('…'));

    const prepended = mergeMessagesChronologically(
      [
        {
          id: 'm-old-u',
          conversationId: 'c1',
          role: 'USER',
          content: 'Earlier question',
          status: 'COMPLETED',
          createdAt: '2026-12-30T09:00:00.000Z',
        },
      ],
      result.messages,
    );
    assert.equal(prepended[0].id, 'm-old-u');
    assert.equal(prepended[prepended.length - 1].id, 'm-fb-a');
  });

  it('distinguishes urgent safety warnings from routine care boundaries and technical failures', () => {
    const urgentExplicit = classifyAssistantMessagePresentation({
      id: 'm-urg-1',
      conversationId: 'c1',
      role: 'ASSISTANT',
      content: 'Please call 112 immediately.',
      status: 'COMPLETED',
      outcome: 'RED_FLAG',
      triageLevel: 'urgent',
      createdAt: '2026-12-30T10:07:00.000Z',
    });
    assert.equal(urgentExplicit.tier, 'urgent');
    assert.equal(urgentExplicit.badgeLabel, 'Urgent Safety');
    assert.equal(urgentExplicit.isAlert, true);
    assert.ok(urgentExplicit.accessibilitySummary.includes('Urgent safety guidance'));

    // Backward compatibility: older message payload without triageLevel/errorCode
    const urgentLegacy = classifyAssistantMessagePresentation({
      id: 'm-urg-legacy',
      conversationId: 'c1',
      role: 'ASSISTANT',
      content: 'In India, call Tele-MANAS at 14416 right now.',
      status: 'COMPLETED',
      outcome: 'RED_FLAG',
      createdAt: '2026-12-30T10:07:00.000Z',
    });
    assert.equal(urgentLegacy.tier, 'urgent');
    assert.equal(urgentLegacy.isAlert, true);

    const boundary = classifyAssistantMessagePresentation({
      id: 'm-bnd-1',
      conversationId: 'c1',
      role: 'ASSISTANT',
      content: 'I cannot diagnose medical conditions.',
      status: 'COMPLETED',
      outcome: 'RED_FLAG',
      triageLevel: 'boundary',
      createdAt: '2026-12-30T10:08:00.000Z',
    });
    assert.equal(boundary.tier, 'boundary');
    assert.equal(boundary.badgeLabel, 'Care Boundary');
    assert.equal(boundary.isAlert, false);

    const failed = classifyAssistantMessagePresentation({
      id: 'm-fail-1',
      conversationId: 'c1',
      role: 'ASSISTANT',
      content: 'AI service is temporarily unavailable.',
      status: 'FAILED',
      outcome: 'PROVIDER_FALLBACK',
      createdAt: '2026-12-30T10:09:00.000Z',
    });
    assert.equal(failed.tier, 'failed');
    assert.equal(failed.badgeLabel, 'Service Unavailable');
    assert.equal(failed.isAlert, false);

    const offline = classifyAssistantMessagePresentation({
      id: 'm-off-1',
      conversationId: 'c1',
      role: 'ASSISTANT',
      content: 'Your active plan has 2 tasks today.',
      status: 'COMPLETED',
      outcome: 'ANSWERED',
      provider: 'fake',
      createdAt: '2026-12-30T10:10:00.000Z',
    });
    assert.equal(offline.tier, 'offline');
    assert.equal(offline.badgeLabel, 'Offline Mode');
  });

  it('provides clear, non-alarmist error banner titles for technical failures', () => {
    assert.equal(getErrorBannerTitle('network'), 'Connection issue');
    assert.equal(getErrorBannerTitle('timeout'), 'Request timed out');
    assert.equal(getErrorBannerTitle('unavailable'), 'Service temporarily unavailable');
    assert.equal(getErrorBannerTitle('conflict'), 'Duplicate or in-flight request');
    assert.equal(getErrorBannerTitle('rate_limit'), 'Too many requests');
  });
});
