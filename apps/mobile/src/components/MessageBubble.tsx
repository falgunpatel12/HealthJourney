import { StyleSheet, Text, View } from 'react-native';
import { formatMessageTimestamp } from '../services/care-coach-helpers';
import type { ConversationMessage } from '../types/api';

interface MessageBubbleProps {
  message: ConversationMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'USER';
  const isRedFlag = message.outcome === 'RED_FLAG';
  const isFailed = message.status === 'FAILED';
  const isFallback = message.status === 'FALLBACK';
  const isOffline = !isUser && message.provider === 'fake';
  const timestamp = formatMessageTimestamp(message.createdAt);

  if (isUser) {
    return (
      <View
        style={styles.userRow}
        accessibilityLabel={`You said: ${message.content}`}
      >
        <View
          style={[
            styles.userBubble,
            isFailed && styles.userBubbleFailed,
          ]}
        >
          <Text style={styles.userText}>{message.content}</Text>
          <View style={styles.metaRowUser}>
            {isFailed ? (
              <Text style={styles.userFailedBadge}>Not delivered</Text>
            ) : null}
            {timestamp ? (
              <Text style={styles.userTime}>{timestamp}</Text>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View
      style={styles.assistantRow}
      accessibilityLabel={`Care Coach said: ${message.content}`}
    >
      <View
        style={[
          styles.assistantBubble,
          isRedFlag && styles.assistantBubbleSafety,
          isFailed && styles.assistantBubbleFailed,
          isFallback && !isRedFlag && styles.assistantBubbleFallback,
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.senderLabel}>AI Care Coach</Text>
          {isRedFlag ? (
            <View style={styles.safetyBadge}>
              <Text style={styles.safetyBadgeText}>Safety Guidance</Text>
            </View>
          ) : isFailed ? (
            <View style={styles.failedBadge}>
              <Text style={styles.failedBadgeText}>Unavailable</Text>
            </View>
          ) : isFallback ? (
            <View style={styles.fallbackBadge}>
              <Text style={styles.fallbackBadgeText}>Safe Fallback</Text>
            </View>
          ) : isOffline ? (
            <View style={styles.offlineBadge}>
              <Text style={styles.offlineBadgeText}>Offline Mode</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.assistantText}>{message.content}</Text>

        {message.sources && message.sources.length > 0 ? (
          <View style={styles.sourcesBox}>
            <Text style={styles.sourcesTitle}>Sources</Text>
            {message.sources.map((src) => (
              <Text
                key={src.chunkId ?? src.documentId ?? `${src.source}-${src.title}`}
                style={styles.sourceItem}
              >
                • {src.title} ({src.source})
              </Text>
            ))}
          </View>
        ) : null}

        {message.disclaimer ? (
          <Text style={styles.disclaimerText}>{message.disclaimer}</Text>
        ) : null}

        {timestamp ? (
          <Text style={styles.assistantTime}>{timestamp}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 10,
    paddingLeft: 44,
  },
  userBubble: {
    backgroundColor: '#0f766e',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  userBubbleFailed: {
    backgroundColor: '#9f1239',
  },
  userText: {
    color: '#ffffff',
    fontSize: 14,
    lineHeight: 20,
  },
  metaRowUser: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  userFailedBadge: {
    color: '#ffe4e6',
    fontSize: 10,
    fontWeight: '700',
  },
  userTime: {
    color: '#ccfbf1',
    fontSize: 10,
  },
  assistantRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 12,
    paddingRight: 28,
  },
  assistantBubble: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    paddingHorizontal: 14,
    paddingVertical: 12,
    maxWidth: '100%',
  },
  assistantBubbleSafety: {
    backgroundColor: '#fff1f2',
    borderColor: '#fecdd3',
  },
  assistantBubbleFailed: {
    backgroundColor: '#fff1f2',
    borderColor: '#fda4af',
  },
  assistantBubbleFallback: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f766e',
  },
  safetyBadge: {
    backgroundColor: '#ffe4e6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  safetyBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9f1239',
  },
  failedBadge: {
    backgroundColor: '#ffe4e6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  failedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#be123c',
  },
  fallbackBadge: {
    backgroundColor: '#fef3c7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  fallbackBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400e',
  },
  offlineBadge: {
    backgroundColor: '#ecfdf5',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  offlineBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#0f766e',
  },
  assistantText: {
    color: '#102a27',
    fontSize: 14,
    lineHeight: 20,
  },
  sourcesBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8e5',
  },
  sourcesTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5b706c',
    marginBottom: 4,
  },
  sourceItem: {
    fontSize: 11,
    color: '#5b706c',
    lineHeight: 16,
    marginBottom: 2,
  },
  disclaimerText: {
    fontSize: 10,
    color: '#839692',
    fontStyle: 'italic',
    marginTop: 8,
    lineHeight: 14,
  },
  assistantTime: {
    fontSize: 10,
    color: '#839692',
    marginTop: 4,
    textAlign: 'right',
  },
});
