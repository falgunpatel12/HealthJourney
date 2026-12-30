import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildKnowledgeQueryParams,
  extractKnowledgeApiError,
  getPermittedLifecycleActions,
  isEligibleForIngestion,
  MAX_KNOWLEDGE_CONTENT_LENGTH,
  toSlug,
  validateKnowledgeForm,
  willInvalidateChunks,
} from '../src/services/knowledgeHelpers.ts';

describe('Admin Knowledge Management helpers', () => {
  it('builds search, filter, and pagination query parameters accurately', () => {
    const query = buildKnowledgeQueryParams({
      page: 2,
      limit: 10,
      search: ' sleep ',
      status: 'ACTIVE',
      sourceType: 'MARKDOWN',
      topic: ' Sleep ',
      isActive: 'true',
    });

    assert.deepEqual(query, {
      page: 2,
      limit: 10,
      search: 'sleep',
      status: 'ACTIVE',
      sourceType: 'MARKDOWN',
      topic: 'sleep',
      isActive: true,
    });
  });

  it('validates required fields, slug format, content length, and JSON metadata', () => {
    const invalid = validateKnowledgeForm({
      title: '',
      slug: 'BAD SLUG!',
      source: '',
      sourceType: 'MARKDOWN',
      topic: '',
      content: 'x'.repeat(MAX_KNOWLEDGE_CONTENT_LENGTH + 1),
      metadataText: '[1, 2, 3]',
    });

    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.title);
    assert.ok(invalid.errors.slug);
    assert.ok(invalid.errors.source);
    assert.ok(invalid.errors.topic);
    assert.ok(invalid.errors.content);
    assert.ok(invalid.errors.metadataText);

    const valid = validateKnowledgeForm({
      title: 'Sleep Hygiene Guide',
      slug: toSlug('Sleep Hygiene Guide!'),
      source: 'sleep-hygiene.md',
      sourceType: 'MARKDOWN',
      topic: 'sleep',
      content: '# Sleep\nAim for 7 to 8 hours.',
      metadataText: '{"audience":"general"}',
    });

    assert.equal(valid.valid, true);
    assert.deepEqual(valid.parsedMetadata, { audience: 'general' });
  });

  it('detects when title or content edits invalidate existing chunks', () => {
    const original = { title: 'Sleep Guide', content: 'Original text.' };

    assert.equal(
      willInvalidateChunks(original, {
        title: 'Sleep Guide',
        content: 'Original text.',
      }),
      false,
    );
    assert.equal(
      willInvalidateChunks(original, {
        title: 'Sleep Guide',
        content: 'Updated text.',
      }),
      true,
    );
    assert.equal(
      willInvalidateChunks(original, {
        title: 'Updated Title',
        content: 'Original text.',
      }),
      true,
    );
  });

  it('enforces permitted lifecycle actions and ingestion eligibility', () => {
    assert.deepEqual(
      getPermittedLifecycleActions('DRAFT').map((a) => a.targetStatus),
      ['ACTIVE', 'ARCHIVED'],
    );
    assert.deepEqual(
      getPermittedLifecycleActions('ACTIVE').map((a) => a.targetStatus),
      ['DRAFT', 'ARCHIVED'],
    );
    assert.deepEqual(
      getPermittedLifecycleActions('ARCHIVED').map((a) => a.targetStatus),
      ['DRAFT'],
    );

    assert.equal(
      isEligibleForIngestion({ status: 'ACTIVE', isActive: true }),
      true,
    );
    assert.equal(
      isEligibleForIngestion({ status: 'DRAFT', isActive: false }),
      false,
    );
    assert.equal(
      isEligibleForIngestion({ status: 'ARCHIVED', isActive: false }),
      false,
    );
  });

  it('normalizes 401, 403, validation arrays, and generic errors cleanly', () => {
    const unauth = extractKnowledgeApiError(
      { response: { status: 401 } },
      'Fallback',
    );
    assert.equal(unauth.statusCode, 401);
    assert.match(unauth.message, /session expired/i);

    const forbidden = extractKnowledgeApiError(
      { response: { status: 403 } },
      'Fallback',
    );
    assert.equal(forbidden.statusCode, 403);
    assert.match(forbidden.message, /administrator/i);

    const badReq = extractKnowledgeApiError(
      { response: { status: 400, data: { message: ['slug invalid', 'title required'] } } },
      'Fallback',
    );
    assert.equal(badReq.message, 'slug invalid, title required');
  });
});
