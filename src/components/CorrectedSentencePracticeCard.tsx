import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface CorrectedSentencePracticeCardProps {
  sentence: string;
  isSpeaking?: boolean;
  isLoadingTts?: boolean;
  disabled?: boolean;
  onListen: () => void;
  onPracticeVoice: () => void;
}

/**
 * Compact card displayed directly beneath a user bubble when their phrase
 * needs an adjustment or pronunciation polish, so they can hear the full
 * corrected sentence and immediately repeat it aloud.
 */
export function CorrectedSentencePracticeCard({
  sentence,
  isSpeaking = false,
  isLoadingTts = false,
  disabled = false,
  onListen,
  onPracticeVoice,
}: CorrectedSentencePracticeCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons
          name="sparkles-outline"
          size={13}
          color={colors.accentText}
        />
        <Text style={styles.label}>
          Cómo se debería decir · practícala ahora
        </Text>
      </View>

      <Text selectable style={styles.sentenceText}>
        {sentence}
      </Text>

      <View style={styles.actionsRow}>
        <Pressable
          style={[styles.listenBtn, disabled && styles.disabledBtn]}
          disabled={disabled}
          onPress={onListen}
        >
          {isLoadingTts ? (
            <ActivityIndicator size="small" color={colors.accentText} />
          ) : (
            <Ionicons
              name={isSpeaking ? 'stop-circle-outline' : 'volume-medium-outline'}
              size={14}
              color={colors.accentText}
            />
          )}
          <Text style={styles.listenText}>
            {isLoadingTts ? 'Cargando...' : isSpeaking ? 'Detener' : 'Escuchar'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.practiceBtn, disabled && styles.disabledBtn]}
          disabled={disabled}
          onPress={onPracticeVoice}
        >
          <Ionicons name="mic" size={14} color={colors.onAccent} />
          <Text style={styles.practiceText}>Repetir con voz</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      alignSelf: 'flex-end',
      maxWidth: '90%',
      marginTop: 6,
      backgroundColor: colors.surface1,
      borderColor: colors.accent,
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 10,
      gap: 6,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    label: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.accentText,
    },
    sentenceText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
      lineHeight: 20,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 2,
    },
    listenBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.borderButton,
    },
    listenText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.accentText,
    },
    practiceBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.accent,
    },
    practiceText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onAccent,
    },
    disabledBtn: {
      opacity: 0.45,
    },
  });
