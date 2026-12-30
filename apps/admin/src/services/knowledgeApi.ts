import api from './api';
import {
  buildKnowledgeQueryParams,
  type CreateKnowledgeInput,
  type IngestKnowledgeResult,
  type KnowledgeDocumentDetail,
  type KnowledgeDocumentSummary,
  type KnowledgeOverviewStats,
  type KnowledgeStatus,
  type ListKnowledgeParams,
  type ListKnowledgeResponse,
  type UpdateKnowledgeInput,
} from './knowledgeHelpers';

export interface KnowledgeHttpClient {
  get<T>(url: string, config?: { params?: Record<string, unknown> }): Promise<{ data: T }>;
  post<T>(url: string, data?: unknown): Promise<{ data: T }>;
  patch<T>(url: string, data?: unknown): Promise<{ data: T }>;
  delete<T>(url: string): Promise<{ data: T }>;
}

export function createKnowledgeApi(client: KnowledgeHttpClient = api) {
  return {
    async listDocuments(
      params: ListKnowledgeParams = {},
    ): Promise<ListKnowledgeResponse> {
      const response = await client.get<ListKnowledgeResponse>(
        '/admin/knowledge',
        { params: buildKnowledgeQueryParams(params) },
      );
      return response.data;
    },

    async getOverview(): Promise<KnowledgeOverviewStats> {
      const [allPage, activeRes, draftRes, archivedRes] = await Promise.all([
        client.get<ListKnowledgeResponse>('/admin/knowledge', {
          params: { page: 1, limit: 50 },
        }),
        client.get<ListKnowledgeResponse>('/admin/knowledge', {
          params: { page: 1, limit: 1, status: 'ACTIVE' },
        }),
        client.get<ListKnowledgeResponse>('/admin/knowledge', {
          params: { page: 1, limit: 1, status: 'DRAFT' },
        }),
        client.get<ListKnowledgeResponse>('/admin/knowledge', {
          params: { page: 1, limit: 1, status: 'ARCHIVED' },
        }),
      ]);

      const totalDocuments = allPage.data.pagination.total;
      const chunksExact = totalDocuments <= allPage.data.items.length;
      const totalIndexedChunks = chunksExact
        ? allPage.data.items.reduce((sum, item) => sum + item.chunkCount, 0)
        : null;

      return {
        totalDocuments,
        activeDocuments: activeRes.data.pagination.total,
        draftDocuments: draftRes.data.pagination.total,
        archivedDocuments: archivedRes.data.pagination.total,
        totalIndexedChunks,
        chunksExact,
      };
    },

    async getDocument(id: string): Promise<KnowledgeDocumentDetail> {
      const response = await client.get<KnowledgeDocumentDetail>(
        `/admin/knowledge/${id}`,
      );
      return response.data;
    },

    async createDocument(
      input: CreateKnowledgeInput,
    ): Promise<KnowledgeDocumentSummary> {
      const response = await client.post<KnowledgeDocumentSummary>(
        '/admin/knowledge',
        input,
      );
      return response.data;
    },

    async updateDocument(
      id: string,
      input: UpdateKnowledgeInput,
    ): Promise<KnowledgeDocumentSummary> {
      const response = await client.patch<KnowledgeDocumentSummary>(
        `/admin/knowledge/${id}`,
        input,
      );
      return response.data;
    },

    async updateStatus(
      id: string,
      status: KnowledgeStatus,
      isActive?: boolean,
    ): Promise<KnowledgeDocumentSummary> {
      const response = await client.patch<KnowledgeDocumentSummary>(
        `/admin/knowledge/${id}/status`,
        isActive === undefined ? { status } : { status, isActive },
      );
      return response.data;
    },

    async deleteDocument(id: string): Promise<{ deleted: boolean; id: string }> {
      const response = await client.delete<{ deleted: boolean; id: string }>(
        `/admin/knowledge/${id}`,
      );
      return response.data;
    },

    async ingestDocument(
      id: string,
      forceReindex = false,
    ): Promise<IngestKnowledgeResult> {
      const response = await client.post<IngestKnowledgeResult>(
        `/admin/knowledge/${id}/ingest`,
        { forceReindex },
      );
      return response.data;
    },

    async reindexDocument(id: string): Promise<IngestKnowledgeResult> {
      const response = await client.post<IngestKnowledgeResult>(
        `/admin/knowledge/${id}/reindex`,
        {},
      );
      return response.data;
    },
  };
}

export const knowledgeApi = createKnowledgeApi(api);
