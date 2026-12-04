import { Redirect } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useDb } from '../src/db/DbProvider';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../src/theme/colors';

export default function IndexGate() {
  const { ready, error, profile, envStatus, refresh } = useDb();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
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

  if (!envStatus.configured) {
    return <Redirect href="/env-setup" />;
  }

  if (profile && !profile.placement_completed) {
    return <Redirect href="/placement" />;
  }

  return <Redirect href="/(tabs)/tutor" />;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    center: {
      flex: 1,
      backgroundColor: colors.bg,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 18,
      fontWeight: '700',
      marginTop: 16,
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 14,
      textAlign: 'center',
      marginTop: 8,
    },
    errorCard: {
      backgroundColor: colors.card,
      borderColor: colors.danger,
      borderWidth: 1,
      borderRadius: 16,
      padding: 20,
      width: '100%',
      maxWidth: 380,
    },
    errorTitle: {
      color: colors.danger,
      fontSize: 16,
      fontWeight: '700',
    },
    errorBody: {
      color: colors.textSecondary,
      fontSize: 14,
      marginTop: 8,
    },
    retryButton: {
      marginTop: 16,
      backgroundColor: colors.accent,
      paddingVertical: 12,
      borderRadius: 10,
      alignItems: 'center',
    },
    retryLabel: {
      color: colors.onAccent,
      fontWeight: '700',
      fontSize: 14,
    },
  });
