import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getBrands, submitAssessment } from '../services/api';
import type { AssessmentResult, BrandItem } from '../types/api';

interface AssessmentScreenProps {
  token: string;
}

const STRESS_OPTIONS: ('low' | 'moderate' | 'high')[] = [
  'low',
  'moderate',
  'high',
];
const STAGE_OPTIONS: ('mild' | 'moderate' | 'severe')[] = [
  'mild',
  'moderate',
  'severe',
];
const DIET_OPTIONS: ('balanced' | 'irregular' | 'poor')[] = [
  'balanced',
  'irregular',
  'poor',
];
const SCALP_OPTIONS: ('normal' | 'dry' | 'oily' | 'dandruff')[] = [
  'normal',
  'dry',
  'oily',
  'dandruff',
];

export function AssessmentScreen({ token }: AssessmentScreenProps) {
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [brandId, setBrandId] = useState('');
  const [sleepHours, setSleepHours] = useState('7');
  const [stressLevel, setStressLevel] = useState<'low' | 'moderate' | 'high'>(
    'moderate',
  );
  const [hairFallStage, setHairFallStage] = useState<
    'mild' | 'moderate' | 'severe'
  >('mild');
  const [dietQuality, setDietQuality] = useState<
    'balanced' | 'irregular' | 'poor'
  >('balanced');
  const [scalpCondition, setScalpCondition] = useState<
    'normal' | 'dry' | 'oily' | 'dandruff'
  >('normal');
  const [notes, setNotes] = useState('');

  const [loadingBrands, setLoadingBrands] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AssessmentResult | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await getBrands();
        if (active) {
          setBrands(list);
          setBrandId(list[0]?.id ?? '');
        }
      } catch {
        if (active) setError('Unable to load available brands.');
      } finally {
        if (active) setLoadingBrands(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async () => {
    const parsedSleep = Number(sleepHours);
    if (!brandId) {
      setError('Please select a brand first.');
      return;
    }
    if (Number.isNaN(parsedSleep) || parsedSleep < 0 || parsedSleep > 24) {
      setError('Sleep hours must be between 0 and 24.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const res = await submitAssessment(
        {
          brandId,
          answers: {
            sleepHours: parsedSleep,
            stressLevel,
            hairFallStage,
            dietQuality,
            scalpCondition,
            notes: notes.trim() || undefined,
          },
        },
        token,
      );
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit assessment.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingBrands) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <Text style={styles.muted}>Loading assessment form...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>LIFESTYLE ASSESSMENT</Text>
        <Text style={styles.title}>Check Your Care Profile</Text>
        <Text style={styles.muted}>
          Share a few wellness details to get a deterministic risk score and a
          recommended care-plan template. Not medical advice.
        </Text>

        <Text style={styles.label}>Care Brand</Text>
        <View style={styles.chipRow}>
          {brands.map((brand) => (
            <Pressable
              key={brand.id}
              style={[
                styles.chip,
                brandId === brand.id && styles.chipActive,
              ]}
              onPress={() => setBrandId(brand.id)}
            >
              <Text
                style={[
                  styles.chipText,
                  brandId === brand.id && styles.chipTextActive,
                ]}
              >
                {brand.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Average Sleep (hours / night)</Text>
        <TextInput
          style={styles.input}
          value={sleepHours}
          onChangeText={setSleepHours}
          keyboardType="decimal-pad"
          placeholder="7"
        />

        <Text style={styles.label}>Stress Level</Text>
        <View style={styles.chipRow}>
          {STRESS_OPTIONS.map((opt) => (
            <Pressable
              key={opt}
              style={[styles.chip, stressLevel === opt && styles.chipActive]}
              onPress={() => setStressLevel(opt)}
            >
              <Text
                style={[
                  styles.chipText,
                  stressLevel === opt && styles.chipTextActive,
                ]}
              >
                {opt}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Hair Fall Stage</Text>
        <View style={styles.chipRow}>
          {STAGE_OPTIONS.map((opt) => (
            <Pressable
              key={opt}
              style={[styles.chip, hairFallStage === opt && styles.chipActive]}
              onPress={() => setHairFallStage(opt)}
            >
              <Text
                style={[
                  styles.chipText,
                  hairFallStage === opt && styles.chipTextActive,
                ]}
              >
                {opt}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Diet Quality</Text>
        <View style={styles.chipRow}>
          {DIET_OPTIONS.map((opt) => (
            <Pressable
              key={opt}
              style={[styles.chip, dietQuality === opt && styles.chipActive]}
              onPress={() => setDietQuality(opt)}
            >
              <Text
                style={[
                  styles.chipText,
                  dietQuality === opt && styles.chipTextActive,
                ]}
              >
                {opt}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Scalp Condition</Text>
        <View style={styles.chipRow}>
          {SCALP_OPTIONS.map((opt) => (
            <Pressable
              key={opt}
              style={[
                styles.chip,
                scalpCondition === opt && styles.chipActive,
              ]}
              onPress={() => setScalpCondition(opt)}
            >
              <Text
                style={[
                  styles.chipText,
                  scalpCondition === opt && styles.chipTextActive,
                ]}
              >
                {opt}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Notes (optional)</Text>
        <TextInput
          style={styles.input}
          value={notes}
          onChangeText={setNotes}
          placeholder="Anything else about your routine..."
          maxLength={500}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable
          style={[styles.submitBtn, submitting && styles.disabled]}
          onPress={() => void handleSubmit()}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.submitText}>Submit Assessment</Text>
          )}
        </Pressable>
      </View>

      {result && (
        <View style={styles.resultCard}>
          <Text style={styles.eyebrow}>ASSESSMENT RESULT</Text>
          <Text style={styles.resultScore}>
            {result.score}/100 · {result.severity}
          </Text>
          {result.explanation ? (
            <Text style={styles.explanation}>{result.explanation}</Text>
          ) : null}
          {result.rootCauses && result.rootCauses.length > 0 ? (
            <Text style={styles.metaText}>
              Focus areas: {result.rootCauses.join(', ')}
            </Text>
          ) : null}
          {result.recommendedPlan ? (
            <View style={styles.planBox}>
              <Text style={styles.planTitle}>
                {result.recommendedPlan.title} (
                {result.recommendedPlan.durationDays} days)
              </Text>
              <Text style={styles.muted}>
                {result.recommendedPlan.rationale}
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f4f7f6' },
  content: { padding: 16, paddingBottom: 32 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f4f7f6',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8e5',
  },
  resultCard: {
    backgroundColor: '#ecfdf5',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#99f6e4',
    marginTop: 14,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f766e',
    letterSpacing: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#102a27',
    marginTop: 4,
    marginBottom: 6,
  },
  muted: { fontSize: 13, color: '#5b706c', lineHeight: 19 },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 14,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#f8faf9',
    color: '#102a27',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8faf9',
  },
  chipActive: {
    backgroundColor: '#0f766e',
    borderColor: '#0f766e',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    textTransform: 'capitalize',
  },
  chipTextActive: { color: '#ffffff' },
  errorText: { color: '#be123c', fontSize: 13, marginTop: 12 },
  submitBtn: {
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 16,
  },
  disabled: { opacity: 0.7 },
  submitText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  resultScore: {
    fontSize: 22,
    fontWeight: '800',
    color: '#102a27',
    marginTop: 6,
  },
  explanation: {
    fontSize: 14,
    color: '#102a27',
    lineHeight: 21,
    marginTop: 8,
  },
  metaText: {
    fontSize: 12,
    color: '#0f766e',
    fontWeight: '600',
    marginTop: 8,
  },
  planBox: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#ccfbf1',
  },
  planTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#102a27',
    marginBottom: 4,
  },
});
