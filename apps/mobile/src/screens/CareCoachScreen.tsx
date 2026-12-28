import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError, askAssistant } from '../services/api';
import type { AssistantAskResponse } from '../types/api';

interface CareCoachScreenProps {
  token: string;
}

interface ChatEntry {
  id: string;
  question: string;
  response: AssistantAskResponse;
}

const SAMPLE_QUESTIONS = [
  'How does sleep affect my hair routine?',
  'Tips for mild scalp buildup?',
  'Why does daily consistency matter?',
];

export function CareCoachScreen({ token }: CareCoachScreenProps) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ChatEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sendQuestion = async (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length < 3) {
      setError('Please enter at least 3 characters.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const response = await askAssistant(trimmed, token);
      setHistory((prev) => [
        { id: String(Date.now()), question: trimmed, response },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError(
          'You have reached the question limit for this minute. Please wait briefly and try again.',
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Care Coach right now.',
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.disclaimerBox}>
        <Text style={styles.disclaimerTitle}>General Wellness Only</Text>
        <Text style={styles.disclaimerText}>
          Answers use approved HealthJourney articles and your active plan
          context. Not medical advice, diagnosis, or medication guidance.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Ask the Care Coach</Text>
        <TextInput
          style={styles.input}
          placeholder="Ask about sleep, stress, nutrition, or scalp care..."
          value={question}
          onChangeText={setQuestion}
          maxLength={500}
          multiline
        />

        <View style={styles.sampleRow}>
          {SAMPLE_QUESTIONS.map((sample) => (
            <Pressable
              key={sample}
              style={styles.sampleChip}
              onPress={() => void sendQuestion(sample)}
              disabled={loading}
            >
              <Text style={styles.sampleChipText}>{sample}</Text>
            </Pressable>
          ))}
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable
          style={[styles.sendBtn, loading && styles.disabled]}
          onPress={() => void sendQuestion(question)}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.sendText}>Ask Care Coach</Text>
          )}
        </Pressable>
      </View>

      {history.map((entry) => (
        <View key={entry.id} style={styles.entryCard}>
          <Text style={styles.userQuestion}>{entry.question}</Text>
          <Text style={styles.answerText}>{entry.response.answer}</Text>

          {entry.response.sources.length > 0 && (
            <View style={styles.sourcesBox}>
              <Text style={styles.sourcesLabel}>Sources:</Text>
              {entry.response.sources.map((src) => (
                <Text key={src.source} style={styles.sourceItem}>
                  • {src.title} ({src.source})
                </Text>
              ))}
            </View>
          )}

          <Text style={styles.entryDisclaimer}>
            {entry.response.disclaimer}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f4f7f6' },
  content: { padding: 16, paddingBottom: 32 },
  disclaimerBox: {
    backgroundColor: '#fef3c7',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  disclaimerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400e',
    marginBottom: 2,
  },
  disclaimerText: { fontSize: 12, color: '#92400e', lineHeight: 17 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#102a27',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 72,
    textAlignVertical: 'top',
    backgroundColor: '#f8faf9',
    color: '#102a27',
  },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  sampleChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#99f6e4',
  },
  sampleChipText: { fontSize: 11, fontWeight: '600', color: '#0f766e' },
  errorText: { color: '#be123c', fontSize: 13, marginTop: 10 },
  sendBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  disabled: { opacity: 0.7 },
  sendText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  entryCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    marginBottom: 12,
  },
  userQuestion: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f766e',
    marginBottom: 8,
  },
  answerText: { fontSize: 14, color: '#102a27', lineHeight: 20 },
  sourcesBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e2e8e5',
  },
  sourcesLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5b706c',
    marginBottom: 4,
  },
  sourceItem: { fontSize: 11, color: '#5b706c', marginBottom: 2 },
  entryDisclaimer: {
    fontSize: 10,
    color: '#839692',
    marginTop: 8,
    fontStyle: 'italic',
  },
});
