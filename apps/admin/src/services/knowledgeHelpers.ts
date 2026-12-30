export type KnowledgeSourceType = 'MARKDOWN' | 'TEXT' | 'GUIDE';
export type KnowledgeStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

export const MAX_KNOWLEDGE_TITLE_LENGTH = 200;
export const MAX_KNOWLEDGE_SLUG_LENGTH = 120;
export const MAX_KNOWLEDGE_SOURCE_LENGTH = 200;
export const MAX_KNOWLEDGE_TOPIC_LENGTH = 80;
export const MAX_KNOWLEDGE_CONTENT_LENGTH = 50_000;

export interface KnowledgeDocumentSummary {
  id: string;
  slug: string;
  title: string;
  source: string;
  sourceType: KnowledgeSourceType;
  topic: string;
  contentHash: string;
  status: KnowledgeStatus;
  isActive: boolean;
  metadata: Record<string, unknown> | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  chunkCount: number;
  chunksInvalidated?: boolean;
}

export interface KnowledgeChunkSummary {
  id: string;
  chunkIndex: number;
  heading: string | null;
  content: string;
  contentHash: string;
  tokenEstimate: number;
  embeddingModel: string;
  embeddingDim: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentDetail extends KnowledgeDocumentSummary {
  content: string;
  chunks: KnowledgeChunkSummary[];
}

export interface KnowledgePaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListKnowledgeResponse {
  items: KnowledgeDocumentSummary[];
  pagination: KnowledgePaginationMeta;
}

export interface ListKnowledgeParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: KnowledgeStatus | '';
  sourceType?: KnowledgeSourceType | '';
  topic?: string;
  isActive?: '' | 'true' | 'false';
}

export interface CreateKnowledgeInput {
  title: string;
  slug: string;
  source: string;
  sourceType: KnowledgeSourceType;
  topic: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateKnowledgeInput {
  title?: string;
  slug?: string;
  source?: string;
  sourceType?: KnowledgeSourceType;
  topic?: string;
  content?: string;
  metadata?: Record<string, unknown>;
}

export interface IngestKnowledgeResult {
  documentId: string;
  slug: string;
  status: 'INDEXED' | 'UNCHANGED' | 'SKIPPED_INELIGIBLE' | 'FAILED';
  totalChunks: number;
  embeddedChunks: number;
  reusedChunks: number;
  deletedChunks: number;
  embeddingModel: string | null;
  errorMessage?: string;
}

export interface KnowledgeOverviewStats {
  totalDocuments: number;
  activeDocuments: number;
  draftDocuments: number;
  archivedDocuments: number;
  totalIndexedChunks: number | null;
  chunksExact: boolean;
}

export interface KnowledgeFormValues {
  title: string;
  slug: string;
  source: string;
  sourceType: KnowledgeSourceType;
  topic: string;
  content: string;
  metadataText: string;
}

export interface KnowledgeFormValidation {
  valid: boolean;
  errors: Partial<Record<keyof KnowledgeFormValues, string>>;
  parsedMetadata?: Record<string, unknown>;
}

export function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_KNOWLEDGE_SLUG_LENGTH);
}

export function validateKnowledgeForm(
  values: KnowledgeFormValues,
): KnowledgeFormValidation {
  const errors: Partial<Record<keyof KnowledgeFormValues, string>> = {};
  const title = values.title.trim();
  const slug = values.slug.trim().toLowerCase();
  const source = values.source.trim();
  const topic = values.topic.trim().toLowerCase();
  const content = values.content.trim();

  if (!title) {
    errors.title = 'Title is required.';
  } else if (title.length > MAX_KNOWLEDGE_TITLE_LENGTH) {
    errors.title = `Title must be at most ${MAX_KNOWLEDGE_TITLE_LENGTH} characters.`;
  }

  if (!slug || slug.length < 2) {
    errors.slug = 'Slug must be at least 2 characters.';
  } else if (slug.length > MAX_KNOWLEDGE_SLUG_LENGTH) {
    errors.slug = `Slug must be at most ${MAX_KNOWLEDGE_SLUG_LENGTH} characters.`;
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    errors.slug =
      'Slug may contain only lowercase letters, numbers, and single hyphens.';
  }

  if (!source) {
    errors.source = 'Source filename or reference is required.';
  } else if (source.length > MAX_KNOWLEDGE_SOURCE_LENGTH) {
    errors.source = `Source must be at most ${MAX_KNOWLEDGE_SOURCE_LENGTH} characters.`;
  }

  if (!topic) {
    errors.topic = 'Topic is required.';
  } else if (topic.length > MAX_KNOWLEDGE_TOPIC_LENGTH) {
    errors.topic = `Topic must be at most ${MAX_KNOWLEDGE_TOPIC_LENGTH} characters.`;
  }

  if (!content) {
    errors.content = 'Content cannot be empty.';
  } else if (content.length > MAX_KNOWLEDGE_CONTENT_LENGTH) {
    errors.content = `Content must be at most ${MAX_KNOWLEDGE_CONTENT_LENGTH.toLocaleString()} characters.`;
  }

  let parsedMetadata: Record<string, unknown> | undefined;
  const metaTrimmed = values.metadataText.trim();
  if (metaTrimmed) {
    try {
      const parsed: unknown = JSON.parse(metaTrimmed);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        errors.metadataText = 'Metadata must be a valid JSON object.';
      } else {
        parsedMetadata = parsed as Record<string, unknown>;
      }
    } catch {
      errors.metadataText = 'Metadata must be valid JSON.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    parsedMetadata,
  };
}

export function willInvalidateChunks(
  original: Pick<KnowledgeDocumentDetail, 'title' | 'content'>,
  edited: Pick<KnowledgeFormValues, 'title' | 'content'>,
): boolean {
  return (
    original.title.trim() !== edited.title.trim() ||
    original.content.trim() !== edited.content.trim()
  );
}

export interface LifecycleAction {
  targetStatus: KnowledgeStatus;
  label: string;
  requiresConfirmation: boolean;
}

export function getPermittedLifecycleActions(
  status: KnowledgeStatus,
): LifecycleAction[] {
  if (status === 'DRAFT') {
    return [
      { targetStatus: 'ACTIVE', label: 'Activate', requiresConfirmation: false },
      { targetStatus: 'ARCHIVED', label: 'Archive', requiresConfirmation: true },
    ];
  }
  if (status === 'ACTIVE') {
    return [
      { targetStatus: 'DRAFT', label: 'Deactivate', requiresConfirmation: false },
      { targetStatus: 'ARCHIVED', label: 'Archive', requiresConfirmation: true },
    ];
  }
  return [
    {
      targetStatus: 'DRAFT',
      label: 'Move to Draft',
      requiresConfirmation: false,
    },
  ];
}

export function isEligibleForIngestion(
  doc: Pick<KnowledgeDocumentSummary, 'status' | 'isActive'>,
): boolean {
  return doc.status === 'ACTIVE' && doc.isActive;
}

export function buildKnowledgeQueryParams(
  params: ListKnowledgeParams,
): Record<string, string | number | boolean> {
  const query: Record<string, string | number | boolean> = {
    page: params.page ?? 1,
    limit: params.limit ?? 10,
  };
  if (params.search?.trim()) query.search = params.search.trim();
  if (params.status) query.status = params.status;
  if (params.sourceType) query.sourceType = params.sourceType;
  if (params.topic?.trim()) query.topic = params.topic.trim().toLowerCase();
  if (params.isActive === 'true') query.isActive = true;
  if (params.isActive === 'false') query.isActive = false;
  return query;
}

export function extractKnowledgeApiError(
  error: unknown,
  fallback: string,
): { message: string; statusCode?: number } {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (
      error as {
        response?: { status?: number; data?: { message?: string | string[] } };
      }
    ).response;
    const statusCode = response?.status;
    if (statusCode === 401) {
      return {
        statusCode,
        message: 'Your session expired. Please sign in again.',
      };
    }
    if (statusCode === 403) {
      return {
        statusCode,
        message: 'Administrator permissions are required for knowledge management.',
      };
    }
    const rawMsg = response?.data?.message;
    if (Array.isArray(rawMsg) && rawMsg.length > 0) {
      return { statusCode, message: rawMsg.join(', ') };
    }
    if (typeof rawMsg === 'string' && rawMsg.trim()) {
      return { statusCode, message: rawMsg };
    }
    return { statusCode, message: fallback };
  }
  return { message: fallback };
}

export function formatAdminDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
