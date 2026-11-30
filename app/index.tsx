import { Redirect } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getEnvStatus } from '../src/config/env';
import { useDb } from '../src/db/DbProvider';
import { COLORS } from '../src/theme/colors';

export default function IndexGate() {
  const { ready, error, profile, refresh } = useDb();

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.title}>Inicializando Tutor de Inglés...</Text>
        <Text style={styles.subtitle}>
          Cargando SQLite local y temario A0–C2 (70 unidades)
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Error al abrir SQLite</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => void refresh()}>
            <Text style={styles.retryLabel}>Reintentar</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const envStatus = getEnvStatus();
  if (!envStatus.configured) {
    return <Redirect href="/env-setup" />;
  }

  if (profile && !profile.placement_completed) {
    return <Redirect href="/placement" />;
  }

  return <Redirect href="/(tabs)/tutor" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 16,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  errorCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.danger,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 380,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 16,
    fontWeight: '700',
  },
  errorBody: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 8,
  },
  retryButton: {
    marginTop: 16,
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  retryLabel: {
    color: COLORS.bg,
    fontWeight: '700',
    fontSize: 14,
  },
});
