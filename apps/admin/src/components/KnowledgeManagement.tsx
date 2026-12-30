import { useCallback, useEffect, useState } from 'react';
import { knowledgeApi } from '../services/knowledgeApi';
import {
  extractKnowledgeApiError,
  formatAdminDate,
  getPermittedLifecycleActions,
  isEligibleForIngestion,
  type IngestKnowledgeResult,
  type KnowledgeDocumentDetail,
  type KnowledgeDocumentSummary,
  type KnowledgeFormValues,
  type KnowledgeOverviewStats,
  type KnowledgePaginationMeta,
  type KnowledgeSourceType,
  type KnowledgeStatus,
} from '../services/knowledgeHelpers';
import {
  ConfirmDialog,
  DocumentDetailModal,
  DocumentFormModal,
} from './KnowledgeModals';
import { SearchIcon } from './Icons';

interface ToastMessage {
  kind: 'success' | 'error' | 'warn';
  text: string;
}

type ConfirmState =
  | { kind: 'delete'; doc: KnowledgeDocumentSummary }
  | { kind: 'archive'; doc: KnowledgeDocumentSummary }
  | null;

function KnowledgeManagement() {
  const [overview, setOverview] = useState<KnowledgeOverviewStats | null>(null);
  const [items, setItems] = useState<KnowledgeDocumentSummary[]>([]);
  const [pagination, setPagination] = useState<KnowledgePaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<KnowledgeStatus | ''>('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState<
    KnowledgeSourceType | ''
  >('');
  const [topicFilter, setTopicFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('');
  const [page, setPage] = useState(1);

  // Modals & busy states
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDocumentDetail | null>(
    null,
  );
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailDoc, setDetailDoc] = useState<KnowledgeDocumentDetail | null>(
    null,
  );
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [lastIngestion, setLastIngestion] =
    useState<IngestKnowledgeResult | null>(null);

  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [listRes, overviewRes] = await Promise.all([
        knowledgeApi.listDocuments({
          page,
          limit: 10,
          search: searchQuery,
          status: statusFilter,
          sourceType: sourceTypeFilter,
          topic: topicFilter,
          isActive: activeFilter,
        }),
        knowledgeApi.getOverview(),
      ]);
      setItems(listRes.items);
      setPagination(listRes.pagination);
      setOverview(overviewRes);
    } catch (err: unknown) {
      const parsed = extractKnowledgeApiError(
        err,
        'Unable to load knowledge documents.',
      );
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    searchQuery,
    statusFilter,
    sourceTypeFilter,
    topicFilter,
    activeFilter,
  ]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const [listRes, overviewRes] = await Promise.all([
          knowledgeApi.listDocuments({
            page,
            limit: 10,
            search: searchQuery,
            status: statusFilter,
            sourceType: sourceTypeFilter,
            topic: topicFilter,
            isActive: activeFilter,
          }),
          knowledgeApi.getOverview(),
        ]);
        if (active) {
          setItems(listRes.items);
          setPagination(listRes.pagination);
          setOverview(overviewRes);
          setError('');
        }
      } catch (err: unknown) {
        if (active) {
          const parsed = extractKnowledgeApiError(
            err,
            'Unable to load knowledge documents.',
          );
          setError(parsed.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [
    page,
    searchQuery,
    statusFilter,
    sourceTypeFilter,
    topicFilter,
    activeFilter,
  ]);

  const openDetails = useCallback(async (id: string) => {
    setDetailOpen(true);
    setDetailId(id);
    setDetailLoading(true);
    setDetailError('');
    setLastIngestion(null);
    try {
      const detail = await knowledgeApi.getDocument(id);
      setDetailDoc(detail);
    } catch (err: unknown) {
      setDetailDoc(null);
      setDetailError(
        extractKnowledgeApiError(err, 'Failed to load document details.')
          .message,
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openEditFromSummary = async (summary: KnowledgeDocumentSummary) => {
    setBusyDocId(summary.id);
    setFormError('');
    try {
      const detail = await knowledgeApi.getDocument(summary.id);
      setEditingDoc(detail);
      setFormMode('edit');
    } catch (err: unknown) {
      setToast({
        kind: 'error',
        text: extractKnowledgeApiError(err, 'Unable to load document for editing.')
          .message,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleFormSubmit = async (
    values: KnowledgeFormValues,
    parsedMetadata?: Record<string, unknown>,
  ) => {
    setFormSubmitting(true);
    setFormError('');
    try {
      if (formMode === 'create') {
        const created = await knowledgeApi.createDocument({
          title: values.title.trim(),
          slug: values.slug.trim().toLowerCase(),
          source: values.source.trim(),
          sourceType: values.sourceType,
          topic: values.topic.trim().toLowerCase(),
          content: values.content.trim(),
          ...(parsedMetadata ? { metadata: parsedMetadata } : {}),
        });
        setToast({
          kind: 'success',
          text: `Created draft "${created.title}" (${created.slug}).`,
        });
      } else if (formMode === 'edit' && editingDoc) {
        const updated = await knowledgeApi.updateDocument(editingDoc.id, {
          title: values.title.trim(),
          slug: values.slug.trim().toLowerCase(),
          source: values.source.trim(),
          sourceType: values.sourceType,
          topic: values.topic.trim().toLowerCase(),
          content: values.content.trim(),
          ...(parsedMetadata ? { metadata: parsedMetadata } : {}),
        });
        setToast({
          kind: updated.chunksInvalidated ? 'warn' : 'success',
          text: updated.chunksInvalidated
            ? `Updated "${updated.title}". Existing chunks were invalidated—run Ingest to rebuild embeddings.`
            : `Updated "${updated.title}".`,
        });
      }
      setFormMode(null);
      setEditingDoc(null);
      await loadData();
    } catch (err: unknown) {
      setFormError(
        extractKnowledgeApiError(err, 'Failed to save knowledge document.')
          .message,
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleStatusChange = async (
    doc: KnowledgeDocumentSummary,
    targetStatus: KnowledgeStatus,
  ) => {
    setBusyDocId(doc.id);
    try {
      const updated = await knowledgeApi.updateStatus(doc.id, targetStatus);
      setToast({
        kind: 'success',
        text: `"${updated.title}" moved to ${updated.status} (${updated.isActive ? 'Active' : 'Inactive'}).`,
      });
      await loadData();
      if (detailOpen && detailId === doc.id) {
        void openDetails(doc.id);
      }
    } catch (err: unknown) {
      setToast({
        kind: 'error',
        text: extractKnowledgeApiError(err, 'Failed to update document status.')
          .message,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleIngest = async (
    doc: Pick<KnowledgeDocumentSummary, 'id' | 'title' | 'status' | 'isActive'>,
    forceReindex: boolean,
  ) => {
    if (!isEligibleForIngestion(doc)) {
      setToast({
        kind: 'warn',
        text: 'Activate this document before running ingestion.',
      });
      return;
    }

    setBusyDocId(doc.id);
    try {
      const result = forceReindex
        ? await knowledgeApi.reindexDocument(doc.id)
        : await knowledgeApi.ingestDocument(doc.id, false);
      setLastIngestion(result);
      setToast({
        kind: 'success',
        text: `${forceReindex ? 'Re-indexed' : 'Ingested'} "${doc.title}": ${result.embeddedChunks} embedded, ${result.reusedChunks} reused (${result.status}).`,
      });
      await loadData();
      if (detailOpen && detailId === doc.id) {
        const refreshed = await knowledgeApi.getDocument(doc.id);
        setDetailDoc(refreshed);
      }
    } catch (err: unknown) {
      setToast({
        kind: 'error',
        text: extractKnowledgeApiError(
          err,
          'Ingestion failed. Previous valid chunks were preserved.',
        ).message,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      if (confirmState.kind === 'delete') {
        await knowledgeApi.deleteDocument(confirmState.doc.id);
        setToast({
          kind: 'success',
          text: `Deleted "${confirmState.doc.title}" and its indexed chunks.`,
        });
        if (detailOpen && detailId === confirmState.doc.id) {
          setDetailOpen(false);
          setDetailDoc(null);
        }
      } else {
        await knowledgeApi.updateStatus(confirmState.doc.id, 'ARCHIVED');
        setToast({
          kind: 'success',
          text: `Archived "${confirmState.doc.title}". It is now excluded from retrieval.`,
        });
      }
      setConfirmState(null);
      await loadData();
    } catch (err: unknown) {
      setToast({
        kind: 'error',
        text: extractKnowledgeApiError(err, 'Action failed.').message,
      });
    } finally {
      setConfirmBusy(false);
    }
  };

  const applySearch = () => {
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setStatusFilter('');
    setSourceTypeFilter('');
    setTopicFilter('');
    setActiveFilter('');
    setPage(1);
  };

  return (
    <section className="km-page">
      <div className="hj-section-header km-header-row">
        <div>
          <h2>Knowledge Base Management</h2>
          <p>
            Manage curated wellness documents, lifecycle status, and 512-dim
            pgvector embeddings used by AI Care Coach.
          </p>
        </div>
        <div className="km-header-actions">
          <button
            type="button"
            className="hj-btn-secondary"
            onClick={() => void loadData()}
            disabled={loading}
          >
            Refresh
          </button>
          <button
            type="button"
            className="hj-btn-primary"
            onClick={() => {
              setEditingDoc(null);
              setFormError('');
              setFormMode('create');
            }}
          >
            + New Document
          </button>
        </div>
      </div>

      {toast ? (
        <div
          className={`hj-alert ${
            toast.kind === 'error'
              ? 'hj-alert-danger'
              : toast.kind === 'warn'
                ? 'hj-alert-warn'
                : 'hj-alert-success'
          }`}
          role="status"
        >
          <span>{toast.text}</span>
          <button
            type="button"
            className="hj-btn-ghost"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      ) : null}

      <div className="km-overview-grid">
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Total Documents</p>
          </div>
          <h2>{overview ? overview.totalDocuments : '—'}</h2>
          <span className="stat-description">All knowledge entries</span>
        </article>
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Active</p>
          </div>
          <h2>{overview ? overview.activeDocuments : '—'}</h2>
          <span className="stat-description">Eligible for Care Coach</span>
        </article>
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Draft</p>
          </div>
          <h2>{overview ? overview.draftDocuments : '—'}</h2>
          <span className="stat-description">Pending review/activation</span>
        </article>
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Archived</p>
          </div>
          <h2>{overview ? overview.archivedDocuments : '—'}</h2>
          <span className="stat-description">Excluded from retrieval</span>
        </article>
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Indexed Chunks</p>
          </div>
          <h2>
            {overview
              ? overview.totalIndexedChunks !== null
                ? overview.totalIndexedChunks
                : 'Unavailable'
              : '—'}
          </h2>
          <span className="stat-description">
            {overview && !overview.chunksExact
              ? 'Exceeds single-page summary (>50 docs)'
              : '512-dim pgvector chunks'}
          </span>
        </article>
      </div>

      <div className="hj-card km-toolbar">
        <div className="km-search-group">
          <div className="km-search-input-wrap">
            <SearchIcon />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applySearch();
              }}
              placeholder="Search by title or slug..."
              aria-label="Search knowledge documents"
            />
          </div>
          <button
            type="button"
            className="hj-btn-secondary"
            onClick={applySearch}
          >
            Search
          </button>
        </div>

        <div className="km-filters-row">
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as KnowledgeStatus | '');
            }}
            aria-label="Filter by status"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="DRAFT">DRAFT</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>

          <select
            value={sourceTypeFilter}
            onChange={(e) => {
              setPage(1);
              setSourceTypeFilter(e.target.value as KnowledgeSourceType | '');
            }}
            aria-label="Filter by source type"
          >
            <option value="">All Types</option>
            <option value="MARKDOWN">MARKDOWN</option>
            <option value="TEXT">TEXT</option>
            <option value="GUIDE">GUIDE</option>
          </select>

          <select
            value={activeFilter}
            onChange={(e) => {
              setPage(1);
              setActiveFilter(e.target.value as '' | 'true' | 'false');
            }}
            aria-label="Filter by active state"
          >
            <option value="">All Active States</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>

          <input
            type="text"
            value={topicFilter}
            onChange={(e) => {
              setPage(1);
              setTopicFilter(e.target.value);
            }}
            placeholder="Filter topic..."
            aria-label="Filter by topic"
            className="km-topic-input"
          />

          <button
            type="button"
            className="hj-btn-ghost"
            onClick={clearFilters}
          >
            Reset
          </button>
        </div>
      </div>

      {error ? (
        <div className="hj-alert hj-alert-danger" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="hj-btn-secondary"
            onClick={() => void loadData()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="hj-card km-table-card">
        {loading ? (
          <div className="hj-empty-state">Loading knowledge documents...</div>
        ) : items.length === 0 ? (
          <div className="hj-empty-state">
            <p>No knowledge documents match the current filters.</p>
            <button
              type="button"
              className="hj-btn-secondary"
              onClick={clearFilters}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="km-table-wrap">
            <table className="km-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Topic</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Chunks</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((doc) => {
                  const isBusy = busyDocId === doc.id;
                  const eligible = isEligibleForIngestion(doc);
                  const lifecycleActions = getPermittedLifecycleActions(
                    doc.status,
                  );

                  return (
                    <tr key={doc.id}>
                      <td>
                        <div className="km-doc-title">{doc.title}</div>
                        <div className="km-doc-slug">
                          <code>{doc.slug}</code> · {doc.source}
                        </div>
                      </td>
                      <td>
                        <span className="km-topic-pill">{doc.topic}</span>
                      </td>
                      <td>{doc.sourceType}</td>
                      <td>
                        <span
                          className={`hj-badge ${
                            doc.status === 'ACTIVE'
                              ? 'hj-badge-success'
                              : doc.status === 'DRAFT'
                                ? 'hj-badge-warn'
                                : 'hj-badge-muted'
                          }`}
                        >
                          {doc.status}
                        </span>
                        <div className="km-active-sub">
                          {doc.isActive ? 'Active' : 'Inactive'}
                        </div>
                      </td>
                      <td>{doc.chunkCount}</td>
                      <td>{formatAdminDate(doc.updatedAt)}</td>
                      <td>
                        <div className="km-row-actions">
                          <button
                            type="button"
                            className="hj-btn-xs"
                            onClick={() => void openDetails(doc.id)}
                            disabled={isBusy}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="hj-btn-xs"
                            onClick={() => void openEditFromSummary(doc)}
                            disabled={isBusy}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="hj-btn-xs hj-btn-xs-primary"
                            onClick={() => void handleIngest(doc, false)}
                            disabled={isBusy || !eligible}
                            title={
                              eligible
                                ? 'Ingest chunks & embeddings'
                                : 'Activate document first'
                            }
                          >
                            Ingest
                          </button>
                          <button
                            type="button"
                            className="hj-btn-xs"
                            onClick={() => void handleIngest(doc, true)}
                            disabled={isBusy || !eligible}
                            title={
                              eligible
                                ? 'Force re-index all chunks'
                                : 'Activate document first'
                            }
                          >
                            Re-index
                          </button>
                          {lifecycleActions.map((action) => (
                            <button
                              key={action.targetStatus}
                              type="button"
                              className="hj-btn-xs"
                              disabled={isBusy}
                              onClick={() => {
                                if (action.requiresConfirmation) {
                                  setConfirmState({ kind: 'archive', doc });
                                } else {
                                  void handleStatusChange(
                                    doc,
                                    action.targetStatus,
                                  );
                                }
                              }}
                            >
                              {action.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            className="hj-btn-xs hj-btn-xs-danger"
                            onClick={() => setConfirmState({ kind: 'delete', doc })}
                            disabled={isBusy}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="km-pagination">
          <span>
            Page {pagination.page} of {Math.max(1, pagination.totalPages)} (
            {pagination.total} total)
          </span>
          <div className="km-pagination-buttons">
            <button
              type="button"
              className="hj-btn-secondary"
              disabled={loading || pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="hj-btn-secondary"
              disabled={
                loading ||
                pagination.totalPages === 0 ||
                pagination.page >= pagination.totalPages
              }
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {formMode ? (
        <DocumentFormModal
          mode={formMode}
          initialDoc={editingDoc}
          submitting={formSubmitting}
          serverError={formError}
          onClose={() => {
            setFormMode(null);
            setEditingDoc(null);
          }}
          onSubmit={(vals, meta) => void handleFormSubmit(vals, meta)}
        />
      ) : null}

      {detailOpen ? (
        <DocumentDetailModal
          doc={detailDoc}
          loading={detailLoading}
          error={detailError}
          ingesting={busyDocId === detailId}
          lastIngestion={lastIngestion}
          onClose={() => {
            setDetailOpen(false);
            setDetailDoc(null);
          }}
          onRetry={() => {
            if (detailId) void openDetails(detailId);
          }}
          onEdit={(doc) => {
            setDetailOpen(false);
            setEditingDoc(doc);
            setFormError('');
            setFormMode('edit');
          }}
          onIngest={(doc, force) => void handleIngest(doc, force)}
        />
      ) : null}

      {confirmState ? (
        <ConfirmDialog
          title={
            confirmState.kind === 'delete'
              ? 'Delete Knowledge Document'
              : 'Archive Knowledge Document'
          }
          message={
            confirmState.kind === 'delete'
              ? `Permanently delete "${confirmState.doc.title}" and all ${confirmState.doc.chunkCount} indexed chunk(s)? This cannot be undone.`
              : `Archive "${confirmState.doc.title}"? It will be marked inactive and immediately excluded from Care Coach retrieval.`
          }
          confirmLabel={
            confirmState.kind === 'delete' ? 'Delete Permanently' : 'Archive'
          }
          danger={confirmState.kind === 'delete'}
          busy={confirmBusy}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => void handleConfirmAction()}
        />
      ) : null}
    </section>
  );
}

export default KnowledgeManagement;
