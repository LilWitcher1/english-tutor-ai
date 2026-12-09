import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../theme/colors';

interface TurnSubtitlesBarProps {
  enabled: boolean;
  speakerLabel: string;
  tutorLabel?: string;
  lastUserText: string | null;
  lastBotText: string | null;
  lastBotTranslationEs?: string | null;
  isRecording: boolean;
  isTranscribing: boolean;
  isBotSpeaking: boolean;
  onToggleEnabled: () => void;
}

/**
 * Turn-based legible subtitles panel distinguishing user vs tutor/character utterances.
 */
export function TurnSubtitlesBar({
  enabled,
  speakerLabel,
  tutorLabel = 'Tutor',
  lastUserText,
  lastBotText,
  lastBotTranslationEs,
  isRecording,
  isTranscribing,
  isBotSpeaking,
  onToggleEnabled,
}: TurnSubtitlesBarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  if (!enabled) {
    return null;
  }

  const statusText = isRecording
    ? 'Grabando tu intervención (solo al pulsar el micro)'
    : isTranscribing
      ? 'Transcribiendo al finalizar tu turno...'
      : isBotSpeaking
        ? `${speakerLabel} hablando ahora`
        : 'Subtítulos del último turno';

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <View style={styles.statusWrap}>
          <Ionicons
            name="chatbox-ellipses-outline"
            size={13}
            color={colors.accentText}
          />
          <Text style={styles.label}>Subtítulos por turno</Text>
          <Text style={styles.status} numberOfLines={1}>
            · {statusText}
          </Text>
        </View>
        <Pressable onPress={onToggleEnabled} hitSlop={8}>
          <Text style={styles.hideLink}>Ocultar</Text>
        </Pressable>
      </View>

      {lastUserText ? (
        <View style={[styles.line, styles.userLine]}>
          <Text style={styles.speaker}>Tú: </Text>
          <Text style={styles.lineText} numberOfLines={2}>
            {lastUserText}
          </Text>
        </View>
      ) : null}

      {lastBotText ? (
        <View style={[styles.line, styles.botLine]}>
          <Text style={styles.speaker}>{tutorLabel}: </Text>
          <View style={styles.botTextCol}>
            <Text style={styles.lineText} numberOfLines={3}>
              {lastBotText}
            </Text>
            {lastBotTranslationEs ? (
              <Text style={styles.esText} numberOfLines={2}>
                {lastBotTranslationEs}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      backgroundColor: colors.surface1,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 5,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    statusWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    label: {
      color: colors.accentText,
      fontSize: 11,
      fontWeight: '800',
    },
    status: {
      flex: 1,
      color: colors.textMuted,
      fontSize: 11,
    },
    hideLink: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: '700',
    },
    line: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderWidth: 1,
    },
    userLine: {
      backgroundColor: colors.userBubbleBg,
      borderColor: colors.userBubbleBorder,
    },
    botLine: {
      backgroundColor: colors.surface2,
      borderColor: colors.border,
    },
    speaker: {
      color: colors.accentText,
      fontSize: 11.5,
      fontWeight: '800',
    },
    botTextCol: {
      flex: 1,
      gap: 2,
    },
    lineText: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 12,
      lineHeight: 17,
    },
    esText: {
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 15,
    },
  });
