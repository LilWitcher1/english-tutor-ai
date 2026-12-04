import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DbProvider, useDb } from '../src/db/DbProvider';
import { ThemeProvider, useAppTheme } from '../src/theme/colors';

function ThemedStack() {
  const { theme, colors } = useAppTheme();
  return (
    <>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </>
  );
}

function AppWithTheme() {
  const { profile } = useDb();
  return (
    <ThemeProvider themeId={profile?.app_theme}>
      <ThemedStack />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DbProvider>
        <AppWithTheme />
      </DbProvider>
    </SafeAreaProvider>
  );
}
