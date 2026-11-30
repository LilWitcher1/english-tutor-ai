import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getEnvStatus,
  type EnvStatus,
  type KeySlotStatus,
} from '../src/config/env';
import { useDb } from '../src/db/DbProvider';
import { CEFR_LEVELS } from '../src/domain/types';
import { COLORS } from '../src/theme/colors';

function describeSlotTone(slot: KeySlotStatus, optional = false) {
  if (slot.configured) {
    return {
      bg: COLORS.successSoft,
      color: COLORS.success,
      label: 'Configurada',
    };
  }
  if (slot.isPlaceholder) {
    return {
      bg: COLORS.warningSoft,
      color: COLORS.warning,
      label: 'Clave de ejemplo',
    };
  }
  if (slot.invalidFormat) {
    return {
      bg: COLORS.dangerSoft,
      color: COLORS.danger,
      label: 'Prefijo inválido (AQ./AIza)',
    };
  }
  if (optional) {
    return {
      bg: COLORS.bg,
      color: COLORS.textSecondary,
      label: 'Opcional (no definida)',
    };
  }
  return {
    bg: COLORS.dangerSoft,
    color: COLORS.danger,
    label: 'Pendiente (.env)',
  };
}

export default function EnvSetupScreen() {
  const router = useRouter();
  const { ready, profile, stats, refresh } = useDb();
  const [envStatus, setEnvStatus] = useState<EnvStatus>(() => getEnvStatus());
  const [reloading, setReloading] = useState(false);

  const handleReload = async () => {
    setReloading(true);
    try {
      await refresh();
      setEnvStatus(getEnvStatus());
    } finally {
      setReloading(false);
    }
  };

  const freeTone = describeSlotTone(envStatus.free, false);
  const paidTone = describeSlotTone(envStatus.paid, true);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.kicker}>FASE 2 · ANDROID + GEMINI DUAL KEY</Text>
          <Text style={styles.title}>Configuración de Entorno y SQLite</Text>
          <Text style={styles.subtitle}>
            Siempre se usa primero GEMINI_API_KEY_FREE; solo ante cuota agotada (HTTP 429)
            se reintenta con GEMINI_API_KEY_PAID.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <Ionicons name="key-outline" size={20} color={COLORS.accent} />
              <Text style={styles.cardTitle}>GEMINI_API_KEY_FREE (Obligatoria)</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: freeTone.bg }]}>
              <Text style={[styles.badgeText, { color: freeTone.color }]}>
                {freeTone.label}
              </Text>
            </View>
          </View>

          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Clave detectada:</Text>
            <Text style={styles.kvValueMono}>
              {envStatus.free.maskedKey ?? 'No configurada'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Origen:</Text>
            <Text style={styles.kvValue}>{envStatus.free.source}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.warning} />
              <Text style={styles.cardTitle}>GEMINI_API_KEY_PAID (Fallback 429)</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: paidTone.bg }]}>
              <Text style={[styles.badgeText, { color: paidTone.color }]}>
                {paidTone.label}
              </Text>
            </View>
          </View>

          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Clave de respaldo:</Text>
            <Text style={styles.kvValueMono}>
              {envStatus.paid.maskedKey ?? 'No configurada'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Modelo por defecto:</Text>
            <Text style={styles.kvValueMono}>{envStatus.activeModel}</Text>
          </View>

          <View style={styles.stepsBox}>
            <Text style={styles.stepsTitle}>Pasos para activar la API (.env):</Text>
            <Text style={styles.stepItem}>
              1. Copia <Text style={styles.mono}>.env.example</Text> como{' '}
              <Text style={styles.mono}>.env</Text> en la raíz del proyecto.
            </Text>
            <Text style={styles.stepItem}>
              2. Configura <Text style={styles.mono}>GEMINI_API_KEY_FREE</Text> (obligatoria)
              y opcionalmente <Text style={styles.mono}>GEMINI_API_KEY_PAID</Text> con prefijo{' '}
              <Text style={styles.mono}>AQ.</Text> o <Text style={styles.mono}>AIza</Text>.
            </Text>
            <Text style={styles.stepItem}>
              3. Reinicia Expo con{' '}
              <Text style={styles.mono}>npx expo start -c</Text> para recargar{' '}
              <Text style={styles.mono}>app.config.ts</Text>.
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <Ionicons name="server-outline" size={20} color={COLORS.success} />
              <Text style={styles.cardTitle}>Diagnóstico SQLite y Temario</Text>
            </View>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: ready
                    ? COLORS.successSoft
                    : COLORS.warningSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: ready ? COLORS.success : COLORS.warning },
                ]}
              >
                {ready ? 'WAL + FK OK' : 'Cargando...'}
              </Text>
            </View>
          </View>

          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Unidades cargadas:</Text>
            <Text style={styles.kvValue}>
              {stats ? `${stats.total} / 70` : '—'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={styles.kvLabel}>Perfil inicial:</Text>
            <Text style={styles.kvValue}>
              {profile
                ? `${profile.cefr_level} · Unidad ${profile.current_unit_id ?? '—'} · Voz ${profile.speech_rate.toFixed(2)}x`
                : '—'}
            </Text>
          </View>

          {stats ? (
            <View style={styles.chipGrid}>
              {CEFR_LEVELS.map((level) => (
                <View key={level} style={styles.chip}>
                  <Text style={styles.chipLevel}>{level}</Text>
                  <Text style={styles.chipCount}>
                    {stats.byLevel[level].total} uds
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => void handleReload()}
            disabled={reloading}
          >
            <Ionicons name="refresh-outline" size={18} color={COLORS.textPrimary} />
            <Text style={styles.secondaryButtonText}>
              {reloading ? 'Comprobando...' : 'Recargar estado'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.primaryButton}
            onPress={() =>
              router.replace(
                envStatus.configured ? '/(tabs)/tutor' : '/(tabs)/roadmap'
              )
            }
          >
            <Text style={styles.primaryButtonText}>
              {envStatus.configured
                ? 'Entrar al Tutor →'
                : 'Explorar vista previa (Temario SQLite) →'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  container: {
    padding: 20,
    gap: 16,
  },
  header: {
    gap: 6,
    marginBottom: 4,
  },
  kicker: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 4,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  kvLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  kvValue: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  kvValueMono: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  stepsBox: {
    marginTop: 6,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  stepsTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  stepItem: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  mono: {
    color: COLORS.accent,
    fontFamily: 'monospace',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  chip: {
    backgroundColor: COLORS.bg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipLevel: {
    color: COLORS.accent,
    fontWeight: '800',
    fontSize: 12,
  },
  chipCount: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  actions: {
    gap: 10,
    marginTop: 4,
    marginBottom: 24,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  primaryButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: COLORS.bg,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
});
