import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  formatConversationUpdatedTime,
  MAX_CONVERSATION_TITLE_LENGTH,
  validateConversationTitle,
} from '../services/care-coach-helpers';
import type { ConversationSummary, PaginationMeta } from '../types/api';

interface ConversationHistoryViewProps {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  meta: PaginationMeta | null;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string;
  mutatingId: string | null;
  onRefresh: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onSelectConversation: (conversation: ConversationSummary) => void;
  onCreateNew: () => void;
  onBackToChat: () => void;
  onRename: (conversationId: string, title: string) => Promise<void>;
  onDelete: (conversationId: string) => Promise<void>;
}

export function ConversationHistoryView({
  conversations,
  activeConversationId,
  meta,
  loading,
  refreshing,
  loadingMore,
  error,
  mutatingId,
  onRefresh,
  onLoadMore,
  onRetry,
  onSelectConversation,
  onCreateNew,
  onBackToChat,
  onRename,
  onDelete,
}: ConversationHistoryViewProps) {
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(
    null,
  );
  const [renameText, setRenameText] = useState('');
  const [renameError, setRenameError] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(
    null,
  );

  const hasMore = meta ? meta.page < meta.totalPages : false;

  const openRename = (conversation: ConversationSummary) => {
    setRenameTarget(conversation);
    setRenameText(conversation.title);
    setRenameError('');
  };

  const confirmRename = async () => {
    if (!renameTarget || savingRename) return;
    const validationErr = validateConversationTitle(renameText);
    if (validationErr) {
      setRenameError(validationErr);
      return;
    }

    setRenameError('');
    setSavingRename(true);
    try {
      await onRename(renameTarget.id, renameText.trim());
      setRenameTarget(null);
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Unable to rename conversation.',
      );
    } finally {
      setSavingRename(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    await onDelete(targetId);
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <Pressable
          style={styles.toolbarLink}
          onPress={onBackToChat}
          accessibilityRole="button"
          accessibilityLabel="Back to active chat"
        >
          <Text style={styles.toolbarLinkText}>‹ Chat</Text>
        </Pressable>
        <Text style={styles.toolbarTitle}>Conversations</Text>
        <Pressable
          style={styles.newButton}
          onPress={onCreateNew}
          accessibilityRole="button"
          accessibilityLabel="Start a new conversation"
        >
          <Text style={styles.newButtonText}>+ New</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryButton}
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading conversations"
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {loading && conversations.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#0f766e" />
          <Text style={styles.mutedText}>Loading conversations...</Text>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={
            conversations.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptySubtitle}>
                Start a conversation with AI Care Coach to ask about your
                assessment, care plan, or daily routine. Your history is saved
                securely to your account.
              </Text>
              <Pressable
                style={styles.emptyButton}
                onPress={onCreateNew}
                accessibilityRole="button"
                accessibilityLabel="Start your first conversation"
              >
                <Text style={styles.emptyButtonText}>Start Conversation</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => {
            const isActive = item.id === activeConversationId;
            const isBusy = mutatingId === item.id;
            const updatedLabel = formatConversationUpdatedTime(item.updatedAt);

            return (
              <View
                style={[styles.card, isActive && styles.cardActive]}
              >
                <Pressable
                  onPress={() => onSelectConversation(item)}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel={`Open conversation ${item.title}`}
                >
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.cardTime}>{updatedLabel}</Text>
                  </View>

                  <Text style={styles.previewText} numberOfLines={2}>
                    {item.lastMessage
                      ? item.lastMessage.preview
                      : 'No messages yet'}
                  </Text>
                </Pressable>

                <View style={styles.cardFooter}>
                  <Text style={styles.countText}>
                    {item.messageCount}{' '}
                    {item.messageCount === 1 ? 'message' : 'messages'}
                  </Text>

                  <View style={styles.actionRow}>
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => openRename(item)}
                      disabled={isBusy}
                      accessibilityRole="button"
                      accessibilityLabel={`Rename conversation ${item.title}`}
                    >
                      <Text style={styles.actionText}>Rename</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, styles.deleteBtn]}
                      onPress={() => setDeleteTarget(item)}
                      disabled={isBusy}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete conversation ${item.title}`}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#be123c" />
                      ) : (
                        <Text style={styles.deleteText}>Delete</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            hasMore ? (
              <Pressable
                style={[styles.loadMoreBtn, loadingMore && styles.disabled]}
                onPress={onLoadMore}
                disabled={loadingMore}
                accessibilityRole="button"
                accessibilityLabel="Load more conversations"
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color="#0f766e" />
                ) : (
                  <Text style={styles.loadMoreText}>Load more</Text>
                )}
              </Pressable>
            ) : undefined
          }
        />
      )}

      {/* Rename Modal (cross-platform including React Native Web) */}
      <Modal
        visible={renameTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename Conversation</Text>
            <TextInput
              style={styles.modalInput}
              value={renameText}
              onChangeText={setRenameText}
              maxLength={MAX_CONVERSATION_TITLE_LENGTH}
              placeholder="Conversation title"
              autoFocus
              accessibilityLabel="New conversation title"
            />
            {renameError ? (
              <Text style={styles.modalError}>{renameError}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalCancelBtn, savingRename && styles.disabled]}
                onPress={() => setRenameTarget(null)}
                disabled={savingRename}
                accessibilityRole="button"
                accessibilityLabel="Cancel rename"
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalConfirmBtn, savingRename && styles.disabled]}
                onPress={() => void confirmRename()}
                disabled={savingRename}
                accessibilityRole="button"
                accessibilityLabel="Save new conversation title"
              >
                {savingRename ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.modalConfirmText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete Confirmation Modal (cross-platform including React Native Web) */}
      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Conversation?</Text>
            <Text style={styles.modalBody}>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo; and
              all messages inside it.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setDeleteTarget(null)}
                accessibilityRole="button"
                accessibilityLabel="Cancel delete"
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalDeleteBtn}
                onPress={() => void confirmDelete()}
                accessibilityRole="button"
                accessibilityLabel="Confirm delete conversation"
              >
                <Text style={styles.modalConfirmText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8e5',
  },
  toolbarLink: { paddingVertical: 6, paddingHorizontal: 4, minWidth: 64 },
  toolbarLinkText: { color: '#0f766e', fontWeight: '700', fontSize: 14 },
  toolbarTitle: { color: '#102a27', fontWeight: '800', fontSize: 15 },
  newButton: {
    backgroundColor: '#0f766e',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  newButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  errorBanner: {
    backgroundColor: '#fff1f2',
    borderBottomWidth: 1,
    borderBottomColor: '#fecdd3',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorText: { color: '#be123c', fontSize: 12, flex: 1 },
  retryButton: {
    backgroundColor: '#be123c',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  retryText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  mutedText: { color: '#5b706c', fontSize: 13 },
  listContent: { padding: 14, paddingBottom: 28 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    padding: 20,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#102a27',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#5b706c',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  emptyButton: {
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    padding: 14,
    marginBottom: 10,
  },
  cardActive: {
    backgroundColor: '#ecfdf5',
    borderColor: '#0f766e',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#102a27', flex: 1 },
  cardTime: { fontSize: 11, color: '#839692' },
  previewText: { fontSize: 13, color: '#5b706c', lineHeight: 18 },
  cardFooter: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8e5',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  countText: { fontSize: 11, color: '#839692', fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#f4f7f6',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  actionText: { fontSize: 11, fontWeight: '600', color: '#102a27' },
  deleteBtn: { backgroundColor: '#fff1f2', borderColor: '#fecdd3' },
  deleteText: { fontSize: 11, fontWeight: '600', color: '#be123c' },
  loadMoreBtn: {
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#0f766e',
    backgroundColor: '#ffffff',
    marginTop: 6,
  },
  loadMoreText: { color: '#0f766e', fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 42, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8e5',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#102a27',
    marginBottom: 10,
  },
  modalBody: {
    fontSize: 13,
    color: '#5b706c',
    lineHeight: 19,
    marginBottom: 16,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#f8faf9',
    color: '#102a27',
    fontSize: 14,
  },
  modalError: { color: '#be123c', fontSize: 12, marginTop: 8 },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  modalCancelText: { color: '#5b706c', fontWeight: '600', fontSize: 13 },
  modalConfirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: '#0f766e',
  },
  modalDeleteBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: '#be123c',
  },
  modalConfirmText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
});
