import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ConversationHistoryView } from '../components/ConversationHistoryView';
import { MessageBubble } from '../components/MessageBubble';
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
  sendConversationMessage,
} from '../services/api';
import {
  applySendMessageResponse,
  classifyCoachError,
  type ClassifiedCoachErrorKind,
  getErrorBannerTitle,
  MAX_MESSAGE_LENGTH,
  mergeMessagesChronologically,
  type PendingSubmission,
  preparePendingSubmission,
  SUGGESTED_PROMPTS,
  upsertConversationSummary,
} from '../services/care-coach-helpers';
import type {
  ConversationBase,
  ConversationMessage,
  ConversationSummary,
  PaginationMeta,
} from '../types/api';

interface CareCoachScreenProps {
  token: string;
  onLogout: () => void;
}

const CONVERSATIONS_PAGE_SIZE = 20;
const MESSAGES_PAGE_SIZE = 50;

export function CareCoachScreen({ token, onLogout }: CareCoachScreenProps) {
  const [view, setView] = useState<'chat' | 'history'>('chat');

  // Conversation list state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listMeta, setListMeta] = useState<PaginationMeta | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [refreshingList, setRefreshingList] = useState(false);
  const [loadingMoreList, setLoadingMoreList] = useState(false);
  const [listError, setListError] = useState('');
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  // Active conversation & messages state
  const [activeConversation, setActiveConversation] =
    useState<ConversationBase | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [messagesMeta, setMessagesMeta] = useState<PaginationMeta | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [conversationUnavailable, setConversationUnavailable] = useState(false);

  // Composer / send state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatErrorKind, setChatErrorKind] =
    useState<ClassifiedCoachErrorKind | null>(null);
  const [failedRetry, setFailedRetry] = useState<PendingSubmission | null>(null);

  const sendingRef = useRef(false);
  const pendingRef = useRef<PendingSubmission | null>(null);
  const activeRequestIdRef = useRef(0);
  const activeConvIdRef = useRef<string | null>(null);
  const messagesRef = useRef<ConversationMessage[]>([]);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const flatListRef = useRef<FlatList<ConversationMessage>>(null);
  const skipNextAutoScrollRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    activeConvIdRef.current = activeConversation?.id ?? null;
  }, [activeConversation]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleError = useCallback(
    (err: unknown) => {
      const classified = classifyCoachError(err);
      if (classified.shouldLogout) {
        onLogout();
      }
      return classified;
    },
    [onLogout],
  );

  const openConversation = useCallback(
    async (conv: ConversationBase) => {
      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;
      activeConvIdRef.current = conv.id;

      setActiveConversation(conv);
      setConversationUnavailable(false);
      setChatError('');
      setFailedRetry(null);
      pendingRef.current = null;
      setView('chat');
      setLoadingMessages(true);

      try {
        // Fetch page 1 first; if multiple pages exist, jump to latest page so newest messages show immediately.
        const firstPage = await getConversation(
          token,
          conv.id,
          1,
          MESSAGES_PAGE_SIZE,
        );
        if (!mountedRef.current || requestId !== activeRequestIdRef.current) {
          return;
        }

        let target = firstPage;
        if (firstPage.messages.meta.totalPages > 1) {
          target = await getConversation(
            token,
            conv.id,
            firstPage.messages.meta.totalPages,
            MESSAGES_PAGE_SIZE,
          );
          if (!mountedRef.current || requestId !== activeRequestIdRef.current) {
            return;
          }
        }

        const merged = mergeMessagesChronologically([], target.messages.data);
        setActiveConversation({
          id: target.id,
          title: target.title,
          createdAt: target.createdAt,
          updatedAt: target.updatedAt,
        });
        messagesRef.current = merged;
        setMessages(merged);
        setMessagesMeta(target.messages.meta);
      } catch (err) {
        if (!mountedRef.current || requestId !== activeRequestIdRef.current) {
          return;
        }
        const classified = handleError(err);
        if (classified.shouldLogout) return;
        if (classified.kind === 'not_found') {
          setConversationUnavailable(true);
          messagesRef.current = [];
          setMessages([]);
          setMessagesMeta(null);
          setConversations((prev) => prev.filter((c) => c.id !== conv.id));
        }
        setChatError(classified.message);
      } finally {
        if (mountedRef.current && requestId === activeRequestIdRef.current) {
          setLoadingMessages(false);
        }
      }
    },
    [token, handleError],
  );

  const loadConversations = useCallback(
    async (
      options: {
        page?: number;
        append?: boolean;
        refresh?: boolean;
        autoOpenLatest?: boolean;
      } = {},
    ) => {
      const {
        page = 1,
        append = false,
        refresh = false,
        autoOpenLatest = false,
      } = options;

      if (append) {
        setLoadingMoreList(true);
      } else if (refresh) {
        setRefreshingList(true);
      } else {
        setLoadingList(true);
      }

      try {
        const res = await listConversations(
          token,
          page,
          CONVERSATIONS_PAGE_SIZE,
        );
        if (!mountedRef.current) return;

        setListError('');
        setListMeta(res.meta);
        setConversations((prev) => {
          if (!append) return res.data;
          const byId = new Map(prev.map((c) => [c.id, c]));
          for (const item of res.data) {
            byId.set(item.id, item);
          }
          return [...byId.values()].sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() -
              new Date(a.updatedAt).getTime(),
          );
        });

        if (autoOpenLatest && res.data.length > 0) {
          await openConversation(res.data[0]);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const classified = handleError(err);
        if (classified.shouldLogout) return;
        setListError(classified.message);
      } finally {
        if (mountedRef.current) {
          setLoadingList(false);
          setRefreshingList(false);
          setLoadingMoreList(false);
        }
      }
    },
    [token, handleError, openConversation],
  );

  useEffect(() => {
    void loadConversations({ page: 1, autoOpenLatest: true });
  }, [loadConversations]);

  const loadEarlierMessages = useCallback(async () => {
    if (
      !activeConversation ||
      !messagesMeta ||
      messagesMeta.page <= 1 ||
      loadingEarlier
    ) {
      return;
    }

    const targetConvId = activeConversation.id;
    setLoadingEarlier(true);
    try {
      const prevPage = await getConversation(
        token,
        targetConvId,
        messagesMeta.page - 1,
        MESSAGES_PAGE_SIZE,
      );
      if (!mountedRef.current || activeConvIdRef.current !== targetConvId) {
        return;
      }

      skipNextAutoScrollRef.current = true;
      setMessages((prev) => {
        const merged = mergeMessagesChronologically(
          prevPage.messages.data,
          prev,
        );
        messagesRef.current = merged;
        return merged;
      });
      setMessagesMeta(prevPage.messages.meta);
    } catch (err) {
      if (!mountedRef.current || activeConvIdRef.current !== targetConvId) {
        return;
      }
      const classified = handleError(err);
      if (!classified.shouldLogout) {
        setChatError(classified.message);
      }
    } finally {
      if (mountedRef.current) {
        setLoadingEarlier(false);
      }
    }
  }, [activeConversation, messagesMeta, loadingEarlier, token, handleError]);

  const startNewConversation = useCallback(() => {
    activeRequestIdRef.current += 1;
    activeConvIdRef.current = null;
    messagesRef.current = [];
    setActiveConversation(null);
    setMessages([]);
    setMessagesMeta(null);
    setConversationUnavailable(false);
    setChatError('');
    setFailedRetry(null);
    setDraft('');
    pendingRef.current = null;
    setView('chat');
  }, []);

  const handleRenameConversation = useCallback(
    async (conversationId: string, title: string) => {
      setMutatingId(conversationId);
      try {
        const updated = await renameConversation(token, conversationId, title);
        if (!mountedRef.current) return;

        setConversations((prev) => upsertConversationSummary(prev, updated));
        setActiveConversation((prev) =>
          prev && prev.id === conversationId ? updated : prev,
        );
        setListError('');
      } catch (err) {
        if (!mountedRef.current) throw err;
        const classified = handleError(err);
        if (classified.shouldLogout) return;
        if (classified.kind === 'not_found') {
          setConversations((prev) =>
            prev.filter((c) => c.id !== conversationId),
          );
          if (activeConversation?.id === conversationId) {
            setConversationUnavailable(true);
          }
        }
        throw new Error(classified.message);
      } finally {
        if (mountedRef.current) {
          setMutatingId(null);
        }
      }
    },
    [token, handleError, activeConversation],
  );

  const handleDeleteConversation = useCallback(
    async (conversationId: string) => {
      setMutatingId(conversationId);
      try {
        await deleteConversation(token, conversationId);
        if (!mountedRef.current) return;

        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversation?.id === conversationId) {
          activeRequestIdRef.current += 1;
          activeConvIdRef.current = null;
          messagesRef.current = [];
          setActiveConversation(null);
          setMessages([]);
          setMessagesMeta(null);
          setConversationUnavailable(false);
          setChatError('');
          setFailedRetry(null);
          pendingRef.current = null;
        }
        setListError('');
      } catch (err) {
        if (!mountedRef.current) return;
        const classified = handleError(err);
        if (classified.shouldLogout) return;
        if (classified.kind === 'not_found') {
          setConversations((prev) =>
            prev.filter((c) => c.id !== conversationId),
          );
        } else {
          setListError(classified.message);
        }
      } finally {
        if (mountedRef.current) {
          setMutatingId(null);
        }
      }
    },
    [token, handleError, activeConversation],
  );

  const sendMessage = useCallback(
    async (rawText: string, explicitPending?: PendingSubmission) => {
      if (sendingRef.current) {
        return;
      }

      const trimmed = rawText.trim();
      if (!trimmed) {
        setChatErrorKind('validation');
        setChatError('Please enter a message before sending.');
        return;
      }

      if (trimmed.length > MAX_MESSAGE_LENGTH) {
        setChatErrorKind('validation');
        setChatError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
        return;
      }

      const submission =
        explicitPending ?? preparePendingSubmission(pendingRef.current, trimmed);
      pendingRef.current = submission;

      sendingRef.current = true;
      setSending(true);
      setChatError('');
      setChatErrorKind(null);
      setFailedRetry(null);
      setConversationUnavailable(false);

      try {
        let conv = activeConversation;
        if (!conv) {
          const created = await createConversation(token);
          if (!mountedRef.current) return;
          conv = created;
          activeConvIdRef.current = created.id;
          setActiveConversation(created);
          setConversations((prev) => {
            const next = upsertConversationSummary(prev, created);
            conversationsRef.current = next;
            return next;
          });
        }

        const response = await sendConversationMessage(token, conv.id, {
          content: submission.content,
          clientMessageId: submission.clientMessageId,
        });
        if (!mountedRef.current) return;

        const stillActive = activeConvIdRef.current === conv.id;
        const nextState = applySendMessageResponse(
          stillActive ? messagesRef.current : [],
          conversationsRef.current,
          response,
        );
        conversationsRef.current = nextState.conversations;
        setConversations(nextState.conversations);

        if (stillActive) {
          messagesRef.current = nextState.messages;
          setActiveConversation(response.conversation);
          setMessages(nextState.messages);
          setMessagesMeta((prev) => {
            const limit = prev?.limit ?? MESSAGES_PAGE_SIZE;
            const total = (prev?.total ?? 0) + (response.replayed ? 0 : 2);
            return {
              total,
              page: prev?.page ?? 1,
              limit,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            };
          });
          setDraft('');
          pendingRef.current = null;
          setFailedRetry(null);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const classified = handleError(err);
        if (classified.shouldLogout) return;

        setChatErrorKind(classified.kind);
        setChatError(classified.message);

        if (classified.kind === 'not_found') {
          setConversationUnavailable(true);
          if (activeConversation) {
            setConversations((prev) =>
              prev.filter((c) => c.id !== activeConversation.id),
            );
          }
          pendingRef.current = null;
          setFailedRetry(null);
          return;
        }

        if (classified.retryable) {
          const retryPayload: PendingSubmission =
            classified.rotateClientMessageId
              ? preparePendingSubmission(null, submission.content)
              : submission;
          pendingRef.current = retryPayload;
          setFailedRetry(retryPayload);
        } else {
          pendingRef.current = null;
          setFailedRetry(null);
        }
      } finally {
        sendingRef.current = false;
        if (mountedRef.current) {
          setSending(false);
        }
      }
    },
    [activeConversation, token, handleError],
  );

  const handleContentSizeChange = useCallback(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    if (messages.length > 0 || sending) {
      flatListRef.current?.scrollToEnd({ animated: true });
    }
  }, [messages.length, sending]);

  if (view === 'history') {
    return (
      <ConversationHistoryView
        conversations={conversations}
        activeConversationId={activeConversation?.id ?? null}
        meta={listMeta}
        loading={loadingList}
        refreshing={refreshingList}
        loadingMore={loadingMoreList}
        error={listError}
        mutatingId={mutatingId}
        onRefresh={() => void loadConversations({ page: 1, refresh: true })}
        onLoadMore={() => {
          if (listMeta && listMeta.page < listMeta.totalPages) {
            void loadConversations({
              page: listMeta.page + 1,
              append: true,
            });
          }
        }}
        onRetry={() => void loadConversations({ page: 1 })}
        onSelectConversation={(conv) => void openConversation(conv)}
        onCreateNew={startNewConversation}
        onBackToChat={() => setView('chat')}
        onRename={handleRenameConversation}
        onDelete={handleDeleteConversation}
      />
    );
  }

  const canLoadEarlier = messagesMeta ? messagesMeta.page > 1 : false;

  const content = (
    <View style={styles.container}>
      {/* Chat Sub-Header */}
      <View style={styles.subHeader}>
        <Pressable
          style={styles.historyBtn}
          onPress={() => {
            setView('history');
            void loadConversations({ page: 1, refresh: true });
          }}
          accessibilityRole="button"
          accessibilityLabel="Open conversation history"
        >
          <Text style={styles.historyBtnText}>
            History{conversations.length > 0 ? ` (${conversations.length})` : ''}
          </Text>
        </Pressable>

        <Text style={styles.convTitle} numberOfLines={1}>
          {activeConversation?.title ?? 'New conversation'}
        </Text>

        <Pressable
          style={styles.newChatBtn}
          onPress={startNewConversation}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel="Start a new chat"
        >
          <Text style={styles.newChatBtnText}>+ New</Text>
        </Pressable>
      </View>

      {/* Wellness Disclaimer Strip */}
      <View style={styles.disclaimerStrip}>
        <Text style={styles.disclaimerText}>
          General wellness only — not medical advice, diagnosis, or prescription
          guidance. For emergencies in India, call 112.
        </Text>
      </View>

      {/* Messages Area */}
      {loadingMessages ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#0f766e" />
          <Text style={styles.mutedText}>Loading conversation...</Text>
        </View>
      ) : conversationUnavailable ? (
        <View style={styles.centered}>
          <View style={styles.unavailableCard}>
            <Text style={styles.unavailableTitle}>Conversation Unavailable</Text>
            <Text style={styles.unavailableBody}>
              This conversation may have been deleted or is no longer
              accessible.
            </Text>
            <Pressable
              style={styles.primaryBtn}
              onPress={startNewConversation}
              accessibilityRole="button"
              accessibilityLabel="Start a new conversation"
            >
              <Text style={styles.primaryBtnText}>Start New Conversation</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <MessageBubble message={item} />}
          contentContainerStyle={
            messages.length === 0 ? styles.emptyChatContent : styles.chatContent
          }
          onContentSizeChange={handleContentSizeChange}
          ListHeaderComponent={
            canLoadEarlier ? (
              <Pressable
                style={styles.earlierBtn}
                onPress={() => void loadEarlierMessages()}
                disabled={loadingEarlier}
                accessibilityRole="button"
                accessibilityLabel="Load earlier messages"
              >
                {loadingEarlier ? (
                  <ActivityIndicator size="small" color="#0f766e" />
                ) : (
                  <Text style={styles.earlierBtnText}>
                    Load earlier messages
                  </Text>
                )}
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>AI Care Coach</Text>
              <Text style={styles.emptySubtitle}>
                Ask about your assessment, care plan, today&apos;s routine, or
                general wellness habits.
              </Text>
              <View style={styles.promptsGrid}>
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    style={[styles.promptChip, sending && styles.disabled]}
                    onPress={() => void sendMessage(prompt)}
                    disabled={sending}
                    accessibilityRole="button"
                    accessibilityLabel={`Suggested question: ${prompt}`}
                  >
                    <Text style={styles.promptChipText}>{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
          ListFooterComponent={
            sending ? (
              <View
                style={styles.typingRow}
                accessibilityLiveRegion="polite"
                accessibilityLabel="AI Care Coach is responding"
              >
                <ActivityIndicator size="small" color="#0f766e" />
                <Text style={styles.typingText}>Care Coach is thinking...</Text>
              </View>
            ) : undefined
          }
        />
      )}

      {/* Technical Error & Retry Banner */}
      {chatError && !conversationUnavailable ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <View style={styles.errorTextCol}>
            <Text style={styles.errorTitle}>
              {getErrorBannerTitle(chatErrorKind ?? 'unknown')}
            </Text>
            <Text style={styles.errorText}>{chatError}</Text>
          </View>
          <View style={styles.errorActions}>
            {failedRetry ? (
              <Pressable
                style={[styles.retryBtn, sending && styles.disabled]}
                onPress={() =>
                  void sendMessage(failedRetry.content, failedRetry)
                }
                disabled={sending}
                accessibilityRole="button"
                accessibilityLabel="Retry sending message"
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.dismissBtn}
              onPress={() => {
                setChatError('');
                setChatErrorKind(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Dismiss error message"
            >
              <Text style={styles.dismissBtnText}>Dismiss</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Composer */}
      {!conversationUnavailable ? (
        <View style={styles.composerBar}>
          <TextInput
            style={styles.composerInput}
            placeholder="Message AI Care Coach..."
            placeholderTextColor="#839692"
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_MESSAGE_LENGTH}
            multiline
            editable={!sending}
            accessibilityLabel="Message input"
          />
          <Pressable
            style={[
              styles.sendBtn,
              (sending || !draft.trim()) && styles.sendBtnDisabled,
            ]}
            onPress={() => void sendMessage(draft)}
            disabled={sending || !draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            {sending ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.sendBtnText}>Send</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  if (Platform.OS === 'web') {
    return content;
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8e5',
  },
  historyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#99f6e4',
  },
  historyBtnText: { fontSize: 12, fontWeight: '700', color: '#0f766e' },
  convTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    color: '#102a27',
  },
  newChatBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#0f766e',
  },
  newChatBtnText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  disclaimerStrip: {
    backgroundColor: '#fef3c7',
    borderBottomWidth: 1,
    borderBottomColor: '#fde68a',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  disclaimerText: {
    fontSize: 11,
    color: '#92400e',
    lineHeight: 15,
    textAlign: 'center',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 8,
  },
  mutedText: { color: '#5b706c', fontSize: 13 },
  chatContent: { padding: 14, paddingBottom: 18 },
  emptyChatContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 18,
  },
  emptyState: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    padding: 20,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#102a27',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#5b706c',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  promptsGrid: {
    width: '100%',
    gap: 8,
  },
  promptChip: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#99f6e4',
  },
  promptChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0f766e',
  },
  earlierBtn: {
    alignSelf: 'center',
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  earlierBtnText: { fontSize: 12, fontWeight: '600', color: '#0f766e' },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8e5',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 4,
  },
  typingText: { fontSize: 12, color: '#5b706c', fontWeight: '600' },
  errorBanner: {
    backgroundColor: '#f8fafc',
    borderTopWidth: 1,
    borderTopColor: '#cbd5e1',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorTextCol: {
    flex: 1,
    gap: 2,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1e293b',
  },
  errorText: { fontSize: 12, color: '#334155', lineHeight: 17 },
  errorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    minWidth: 64,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  dismissBtn: {
    backgroundColor: '#e2e8f0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissBtnText: { color: '#334155', fontSize: 12, fontWeight: '600' },
  unavailableCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    padding: 20,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
  },
  unavailableTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#102a27',
    marginBottom: 8,
  },
  unavailableBody: {
    fontSize: 13,
    color: '#5b706c',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  primaryBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8e5',
  },
  composerInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 42,
    maxHeight: 110,
    fontSize: 14,
    color: '#102a27',
    backgroundColor: '#f8faf9',
    textAlignVertical: 'top',
  },
  sendBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 64,
    minHeight: 42,
  },
  sendBtnDisabled: { opacity: 0.45 },
  sendBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.55 },
});
