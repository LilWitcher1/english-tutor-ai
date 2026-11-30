import { StyleSheet, Text, View } from 'react-native';
import {
  formatRecordingDuration,
  MAX_RECORDING_DURATION_MS,
} from '../services/audioService';
import { COLORS } from '../theme/colors';

interface AudioWaveformProps {
  level: number;
  durationMs: number;
  label?: string;
}

const BAR_WEIGHTS = [0.45, 0.72, 0.95, 1.0, 0.88, 0.68, 0.42] as const;

export function AudioWaveform({
  level,
  durationMs,
  label = 'Grabando (manual)',
}: AudioWaveformProps) {
  const clampedLevel = Math.max(0.08, Math.min(1, level));

  return (
    <View style={styles.container}>
      <View style={styles.dot} />
      <Text style={styles.label}>{label}</Text>
      <View style={styles.barsRow}>
        {BAR_WEIGHTS.map((weight, idx) => {
          const height = Math.round(6 + clampedLevel * weight * 18);
          return (
            <View
              key={idx}
              style={[
                styles.bar,
                {
                  height,
                },
              ]}
            />
          );
        })}
      </View>
      <Text style={styles.timer}>
        {formatRecordingDuration(durationMs)} /{' '}
        {formatRecordingDuration(MAX_RECORDING_DURATION_MS)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerSoft,
    borderColor: COLORS.danger,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.danger,
  },
  label: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  barsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 24,
  },
  bar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: COLORS.accent,
  },
  timer: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
});
