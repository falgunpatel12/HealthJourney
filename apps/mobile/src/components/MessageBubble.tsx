import { StyleSheet, Text, View } from 'react-native';
import {
  classifyAssistantMessagePresentation,
  formatMessageTimestamp,
} from '../services/care-coach-helpers';
import type { ConversationMessage } from '../types/api';

interface MessageBubbleProps {
  message: ConversationMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'USER';
  const isFailed = message.status === 'FAILED';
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

  const presentation = classifyAssistantMessagePresentation(message);

  return (
    <View
      style={styles.assistantRow}
      accessibilityRole={presentation.isAlert ? 'alert' : undefined}
      accessibilityLabel={presentation.accessibilitySummary}
    >
      <View
        style={[
          styles.assistantBubble,
          presentation.tier === 'urgent' && styles.assistantBubbleUrgent,
          presentation.tier === 'boundary' && styles.assistantBubbleBoundary,
          presentation.tier === 'failed' && styles.assistantBubbleFailed,
          presentation.tier === 'fallback' && styles.assistantBubbleFallback,
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.senderLabel}>AI Care Coach</Text>
          {presentation.tier === 'urgent' ? (
            <View style={styles.urgentBadge}>
              <Text style={styles.urgentBadgeText}>
                {presentation.badgeLabel}
              </Text>
            </View>
          ) : presentation.tier === 'boundary' ? (
            <View style={styles.boundaryBadge}>
              <Text style={styles.boundaryBadgeText}>
                {presentation.badgeLabel}
              </Text>
            </View>
          ) : presentation.tier === 'failed' ? (
            <View style={styles.failedBadge}>
              <Text style={styles.failedBadgeText}>
                {presentation.badgeLabel}
              </Text>
            </View>
          ) : presentation.tier === 'fallback' ? (
            <View style={styles.fallbackBadge}>
              <Text style={styles.fallbackBadgeText}>
                {presentation.badgeLabel}
              </Text>
            </View>
          ) : presentation.tier === 'offline' ? (
            <View style={styles.offlineBadge}>
              <Text style={styles.offlineBadgeText}>
                {presentation.badgeLabel}
              </Text>
            </View>
          ) : null}
        </View>

        {presentation.calloutTitle ? (
          <Text
            style={[
              styles.calloutTitle,
              presentation.tier === 'urgent' && styles.calloutTitleUrgent,
              presentation.tier === 'boundary' && styles.calloutTitleBoundary,
              presentation.tier === 'failed' && styles.calloutTitleFailed,
            ]}
          >
            {presentation.calloutTitle}
          </Text>
        ) : null}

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
  assistantBubbleUrgent: {
    backgroundColor: '#fff1f2',
    borderColor: '#fda4af',
    borderLeftWidth: 4,
    borderLeftColor: '#be123c',
  },
  assistantBubbleBoundary: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderLeftWidth: 4,
    borderLeftColor: '#b45309',
  },
  assistantBubbleFailed: {
    backgroundColor: '#f8fafc',
    borderColor: '#cbd5e1',
    borderLeftWidth: 4,
    borderLeftColor: '#475569',
  },
  assistantBubbleFallback: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
  urgentBadge: {
    backgroundColor: '#ffe4e6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  urgentBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9f1239',
  },
  boundaryBadge: {
    backgroundColor: '#fef3c7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  boundaryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400e',
  },
  failedBadge: {
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  failedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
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
  calloutTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  calloutTitleUrgent: {
    color: '#9f1239',
  },
  calloutTitleBoundary: {
    color: '#92400e',
  },
  calloutTitleFailed: {
    color: '#334155',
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
