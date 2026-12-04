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
import { ApiKeyManagerCard } from '../src/components/ApiKeyManagerCard';
import { useDb } from '../src/db/DbProvider';
import { CEFR_LEVELS } from '../src/domain/types';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../src/theme/colors';

export default function EnvSetupScreen() {
  const router = useRouter();
  const { ready, profile, stats, envStatus, refresh } = useDb();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [reloading, setReloading] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(envStatus.configured);

  const handleReload = async () => {
    setReloading(true);
    try {
      await refresh();
    } finally {
      setReloading(false);
    }
  };

  const nextAuthedRoute =
    profile && !profile.placement_completed ? '/placement' : '/(tabs)/tutor';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.kicker}>BIENVENIDO · ACTIVA TU TUTOR</Text>
          <Text style={styles.title}>Conecta tu clave gratis de Google</Text>
          <Text style={styles.subtitle}>
            No necesitas saber programación ni registrar tarjeta bancaria. Sigue
            los 5 pasos (toma 1 minuto) para activar tu tutor personal de inglés.
          </Text>
        </View>

        <ApiKeyManagerCard envStatus={envStatus} />

        <Pressable
          style={styles.diagToggleBtn}
          onPress={() => setShowDiagnostics((prev) => !prev)}
        >
          <Ionicons
            name="construct-outline"
            size={15}
            color={colors.textSecondary}
          />
          <Text style={styles.diagToggleText}>
            {showDiagnostics
              ? 'Ocultar diagnóstico técnico'
              : 'Ver diagnóstico técnico'}
          </Text>
          <Ionicons
            name={showDiagnostics ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={colors.textSecondary}
          />
        </Pressable>

        {showDiagnostics ? (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.rowTitle}>
                <Ionicons name="server-outline" size={20} color={colors.success} />
                <Text style={styles.cardTitle}>Diagnóstico SQLite y Temario</Text>
              </View>
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: ready
                      ? colors.successSoft
                      : colors.warningSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: ready ? colors.success : colors.warning },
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
              <Text style={styles.kvLabel}>Modelo por defecto:</Text>
              <Text style={styles.kvValueMono}>{envStatus.activeModel}</Text>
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
        ) : null}

        <View style={styles.actions}>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => void handleReload()}
            disabled={reloading}
          >
            <Ionicons name="refresh-outline" size={18} color={colors.textPrimary} />
            <Text style={styles.secondaryButtonText}>
              {reloading ? 'Comprobando...' : 'Recargar estado'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.primaryButton}
            onPress={() =>
              router.replace(
                envStatus.configured ? nextAuthedRoute : '/(tabs)/roadmap'
              )
            }
          >
            <Text style={styles.primaryButtonText}>
              {envStatus.configured
                ? 'Empezar →'
                : 'Explorar temario sin clave →'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.bg,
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
      color: colors.accentText,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 24,
      fontWeight: '800',
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
    card: {
      backgroundColor: colors.card,
      borderColor: colors.border,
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
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '700',
      flexShrink: 1,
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
      color: colors.textSecondary,
      fontSize: 13,
    },
    kvValue: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '600',
    },
    kvValueMono: {
      color: colors.accentText,
      fontSize: 13,
      fontWeight: '600',
      fontFamily: 'monospace',
    },
    chipGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 6,
    },
    chip: {
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    chipLevel: {
      color: colors.accentText,
      fontWeight: '800',
      fontSize: 12,
    },
    chipCount: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    actions: {
      gap: 10,
      marginTop: 4,
      marginBottom: 24,
    },
    diagToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 6,
    },
    diagToggleText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    secondaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 14,
    },
    secondaryButtonText: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },
    primaryButton: {
      backgroundColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 15,
      alignItems: 'center',
      paddingHorizontal: 16,
    },
    primaryButtonText: {
      color: colors.onAccent,
      fontSize: 15,
      fontWeight: '800',
      textAlign: 'center',
    },
  });
