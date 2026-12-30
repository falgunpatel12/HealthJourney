import { useEffect, useState, type FormEvent } from 'react';
import {
  formatAdminDate,
  isEligibleForIngestion,
  MAX_KNOWLEDGE_CONTENT_LENGTH,
  toSlug,
  validateKnowledgeForm,
  willInvalidateChunks,
  type IngestKnowledgeResult,
  type KnowledgeDocumentDetail,
  type KnowledgeFormValues,
  type KnowledgeSourceType,
} from '../services/knowledgeHelpers';

interface DocumentFormModalProps {
  mode: 'create' | 'edit';
  initialDoc?: KnowledgeDocumentDetail | null;
  submitting: boolean;
  serverError: string;
  onClose: () => void;
  onSubmit: (values: KnowledgeFormValues, parsedMetadata?: Record<string, unknown>) => void;
}

export function DocumentFormModal({
  mode,
  initialDoc,
  submitting,
  serverError,
  onClose,
  onSubmit,
}: DocumentFormModalProps) {
  const [title, setTitle] = useState(initialDoc?.title ?? '');
  const [slug, setSlug] = useState(initialDoc?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  const [source, setSource] = useState(initialDoc?.source ?? '');
  const [sourceType, setSourceType] = useState<KnowledgeSourceType>(
    initialDoc?.sourceType ?? 'MARKDOWN',
  );
  const [topic, setTopic] = useState(initialDoc?.topic ?? '');
  const [content, setContent] = useState(initialDoc?.content ?? '');
  const [metadataText, setMetadataText] = useState(
    initialDoc?.metadata ? JSON.stringify(initialDoc.metadata, null, 2) : '',
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof KnowledgeFormValues, string>>
  >({});

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handleTitleChange = (value: string) => {
    setTitle(value);
    if (mode === 'create' && !slugTouched) {
      setSlug(toSlug(value));
    }
  };

  const showInvalidationWarning =
    mode === 'edit' &&
    initialDoc !== null &&
    initialDoc !== undefined &&
    willInvalidateChunks(initialDoc, { title, content });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const values: KnowledgeFormValues = {
      title,
      slug,
      source,
      sourceType,
      topic,
      content,
      metadataText,
    };
    const validation = validateKnowledgeForm(values);
    setFieldErrors(validation.errors);
    if (!validation.valid) {
      return;
    }
    onSubmit(values, validation.parsedMetadata);
  };

  return (
    <div
      className="hj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="km-form-modal-title"
    >
      <div className="hj-modal hj-modal-lg">
        <div className="hj-modal-header">
          <div>
            <h3 id="km-form-modal-title">
              {mode === 'create'
                ? 'Create Knowledge Document'
                : 'Edit Knowledge Document'}
            </h3>
            <p className="hj-modal-subtitle">
              {mode === 'create'
                ? 'New documents default to DRAFT and remain excluded from Care Coach retrieval until activated and indexed.'
                : 'Update document fields. Content or title changes invalidate existing chunks.'}
            </p>
          </div>
          <button
            type="button"
            className="hj-btn-ghost"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="hj-modal-body" noValidate>
          {serverError ? (
            <div className="hj-alert hj-alert-danger" role="alert">
              {serverError}
            </div>
          ) : null}

          {showInvalidationWarning ? (
            <div className="hj-alert hj-alert-warn" role="status">
              <strong>Re-ingestion required:</strong> Changing title or content
              invalidates existing chunks in PostgreSQL. After saving, run{' '}
              <strong>Ingest</strong> on this document (when active) to rebuild
              embeddings.
            </div>
          ) : null}

          <div className="hj-form-grid">
            <label className="hj-field">
              <span>Title *</span>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Hydration and Hair Follicle Wellness"
                disabled={submitting}
              />
              {fieldErrors.title ? (
                <small className="hj-field-error">{fieldErrors.title}</small>
              ) : null}
            </label>

            <label className="hj-field">
              <span>Slug *</span>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="e.g. hydration-hair-wellness"
                disabled={submitting}
              />
              {fieldErrors.slug ? (
                <small className="hj-field-error">{fieldErrors.slug}</small>
              ) : null}
            </label>

            <label className="hj-field">
              <span>Source *</span>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g. hydration-basics.md"
                disabled={submitting}
              />
              {fieldErrors.source ? (
                <small className="hj-field-error">{fieldErrors.source}</small>
              ) : null}
            </label>

            <label className="hj-field">
              <span>Topic *</span>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. sleep, scalp, nutrition"
                disabled={submitting}
              />
              {fieldErrors.topic ? (
                <small className="hj-field-error">{fieldErrors.topic}</small>
              ) : null}
            </label>

            <label className="hj-field">
              <span>Source Type</span>
              <select
                value={sourceType}
                onChange={(e) =>
                  setSourceType(e.target.value as KnowledgeSourceType)
                }
                disabled={submitting}
              >
                <option value="MARKDOWN">MARKDOWN</option>
                <option value="TEXT">TEXT</option>
                <option value="GUIDE">GUIDE</option>
              </select>
            </label>
          </div>

          <label className="hj-field">
            <div className="hj-field-label-row">
              <span>Content *</span>
              <small className="hj-char-counter">
                {content.length.toLocaleString()} /{' '}
                {MAX_KNOWLEDGE_CONTENT_LENGTH.toLocaleString()} chars
              </small>
            </div>
            <textarea
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="# Section Heading&#10;Write clear, evidence-informed wellness guidance..."
              disabled={submitting}
            />
            {fieldErrors.content ? (
              <small className="hj-field-error">{fieldErrors.content}</small>
            ) : null}
          </label>

          <label className="hj-field">
            <span>Metadata (Optional JSON object)</span>
            <textarea
              rows={3}
              value={metadataText}
              onChange={(e) => setMetadataText(e.target.value)}
              placeholder='{"audience": "general", "reviewedBy": "editorial"}'
              disabled={submitting}
            />
            {fieldErrors.metadataText ? (
              <small className="hj-field-error">{fieldErrors.metadataText}</small>
            ) : null}
          </label>

          <div className="hj-modal-footer">
            <button
              type="button"
              className="hj-btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="hj-btn-primary"
              disabled={submitting}
            >
              {submitting
                ? mode === 'create'
                  ? 'Creating...'
                  : 'Saving...'
                : mode === 'create'
                  ? 'Create Draft'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DocumentDetailModalProps {
  doc: KnowledgeDocumentDetail | null;
  loading: boolean;
  error: string;
  ingesting: boolean;
  lastIngestion: IngestKnowledgeResult | null;
  onClose: () => void;
  onRetry: () => void;
  onEdit: (doc: KnowledgeDocumentDetail) => void;
  onIngest: (doc: KnowledgeDocumentDetail, forceReindex: boolean) => void;
}

export function DocumentDetailModal({
  doc,
  loading,
  error,
  ingesting,
  lastIngestion,
  onClose,
  onRetry,
  onEdit,
  onIngest,
}: DocumentDetailModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !ingesting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, ingesting]);

  const eligible = doc ? isEligibleForIngestion(doc) : false;

  return (
    <div
      className="hj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="km-detail-modal-title"
    >
      <div className="hj-modal hj-modal-lg">
        <div className="hj-modal-header">
          <div>
            <h3 id="km-detail-modal-title">
              {doc ? doc.title : 'Document Details'}
            </h3>
            {doc ? (
              <p className="hj-modal-subtitle">
                <code>{doc.slug}</code> · {doc.source} · Topic: {doc.topic}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="hj-btn-ghost"
            onClick={onClose}
            disabled={ingesting}
            aria-label="Close details modal"
          >
            ✕
          </button>
        </div>

        <div className="hj-modal-body">
          {loading ? (
            <div className="hj-empty-state">Loading document details...</div>
          ) : error ? (
            <div className="hj-alert hj-alert-danger" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="hj-btn-secondary"
                onClick={onRetry}
              >
                Retry
              </button>
            </div>
          ) : doc ? (
            <>
              <div className="hj-detail-meta-grid">
                <div>
                  <span className="hj-meta-label">Status</span>
                  <span className="hj-meta-value">
                    {doc.status} ({doc.isActive ? 'Active' : 'Inactive'})
                  </span>
                </div>
                <div>
                  <span className="hj-meta-label">Source Type</span>
                  <span className="hj-meta-value">{doc.sourceType}</span>
                </div>
                <div>
                  <span className="hj-meta-label">Chunk Count</span>
                  <span className="hj-meta-value">{doc.chunkCount}</span>
                </div>
                <div>
                  <span className="hj-meta-label">Updated</span>
                  <span className="hj-meta-value">
                    {formatAdminDate(doc.updatedAt)}
                  </span>
                </div>
                <div>
                  <span className="hj-meta-label">Created</span>
                  <span className="hj-meta-value">
                    {formatAdminDate(doc.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="hj-meta-label">Content Hash</span>
                  <span className="hj-meta-value">
                    <code>{doc.contentHash.slice(0, 12)}…</code>
                  </span>
                </div>
              </div>

              <div className="hj-detail-actions-bar">
                <button
                  type="button"
                  className="hj-btn-secondary"
                  onClick={() => onEdit(doc)}
                  disabled={ingesting}
                >
                  Edit Document
                </button>
                <button
                  type="button"
                  className="hj-btn-primary"
                  onClick={() => onIngest(doc, false)}
                  disabled={ingesting || !eligible}
                  title={
                    eligible
                      ? 'Chunk and embed new or changed content'
                      : 'Activate document before ingesting'
                  }
                >
                  {ingesting ? 'Indexing...' : 'Ingest'}
                </button>
                <button
                  type="button"
                  className="hj-btn-secondary"
                  onClick={() => onIngest(doc, true)}
                  disabled={ingesting || !eligible}
                  title={
                    eligible
                      ? 'Force re-embedding of all chunks regardless of hash'
                      : 'Activate document before re-indexing'
                  }
                >
                  Force Re-index
                </button>
              </div>

              {!eligible ? (
                <div className="hj-alert hj-alert-warn">
                  Only <strong>ACTIVE</strong> documents with active state can
                  be ingested or searched. Activate this document first.
                </div>
              ) : (
                <p className="hj-helper-note">
                  <strong>Ingest</strong> reuses unchanged chunks and embeds
                  only updates. <strong>Force Re-index</strong> re-embeds every
                  chunk with the active 512-dim provider.
                </p>
              )}

              {lastIngestion ? (
                <div className="hj-alert hj-alert-success" role="status">
                  <strong>Ingestion {lastIngestion.status}:</strong>{' '}
                  {lastIngestion.totalChunks} total chunk(s),{' '}
                  {lastIngestion.embeddedChunks} embedded,{' '}
                  {lastIngestion.reusedChunks} reused,{' '}
                  {lastIngestion.deletedChunks} removed (Model:{' '}
                  {lastIngestion.embeddingModel ?? 'N/A'}).
                </div>
              ) : null}

              <div className="hj-detail-section">
                <h4>Document Content</h4>
                <pre className="hj-content-preview">{doc.content}</pre>
              </div>

              <div className="hj-detail-section">
                <h4>Indexed Chunks ({doc.chunks.length})</h4>
                {doc.chunks.length === 0 ? (
                  <p className="hj-empty-inline">
                    No chunks indexed yet. Activate and run Ingest to generate
                    512-dimensional pgvector chunks.
                  </p>
                ) : (
                  <div className="hj-chunk-list">
                    {doc.chunks.map((chunk) => (
                      <div key={chunk.id} className="hj-chunk-card">
                        <div className="hj-chunk-header">
                          <strong>
                            Chunk #{chunk.chunkIndex}
                            {chunk.heading ? ` — ${chunk.heading}` : ''}
                          </strong>
                          <span>
                            ~{chunk.tokenEstimate} tokens · {chunk.embeddingModel}{' '}
                            ({chunk.embeddingDim}-dim)
                          </span>
                        </div>
                        <p className="hj-chunk-body">{chunk.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        <div className="hj-modal-footer">
          <button
            type="button"
            className="hj-btn-secondary"
            onClick={onClose}
            disabled={ingesting}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = true,
  busy,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <div
      className="hj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="km-confirm-title"
    >
      <div className="hj-modal hj-modal-sm">
        <div className="hj-modal-header">
          <h3 id="km-confirm-title">{title}</h3>
          <button
            type="button"
            className="hj-btn-ghost"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation"
          >
            ✕
          </button>
        </div>
        <div className="hj-modal-body">
          <p>{message}</p>
        </div>
        <div className="hj-modal-footer">
          <button
            type="button"
            className="hj-btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'hj-btn-danger' : 'hj-btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
