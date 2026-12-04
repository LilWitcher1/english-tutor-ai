import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AppThemeId } from '../domain/types';
import {
  APP_THEME_CATALOG,
  DEFAULT_APP_THEME,
  normalizeAppThemeId,
  type AppThemeDefinition,
  type ThemeColors,
} from './themes';

export const COLORS: ThemeColors = {
  ...APP_THEME_CATALOG[DEFAULT_APP_THEME].colors,
};

export function applyActiveAppTheme(themeId?: string | null): AppThemeDefinition {
  const normalized = normalizeAppThemeId(themeId);
  const def = APP_THEME_CATALOG[normalized];
  Object.assign(COLORS, def.colors);
  return def;
}

interface AppThemeContextValue {
  themeId: AppThemeId;
  theme: AppThemeDefinition;
  colors: ThemeColors;
}

const AppThemeContext = createContext<AppThemeContextValue>({
  themeId: DEFAULT_APP_THEME,
  theme: APP_THEME_CATALOG[DEFAULT_APP_THEME],
  colors: APP_THEME_CATALOG[DEFAULT_APP_THEME].colors,
});

export function ThemeProvider({
  themeId,
  children,
}: {
  themeId?: string | null;
  children: ReactNode;
}) {
  const normalized = normalizeAppThemeId(themeId);
  // Keep global mutable COLORS synced for any imperative reads during render
  applyActiveAppTheme(normalized);

  const value = useMemo<AppThemeContextValue>(() => {
    const def = APP_THEME_CATALOG[normalized];
    return {
      themeId: normalized,
      theme: def,
      colors: def.colors,
    };
  }, [normalized]);

  return (
    <AppThemeContext.Provider value={value}>
      {children}
    </AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeContextValue {
  return useContext(AppThemeContext);
}

export function useThemedStyles<T>(factory: (colors: ThemeColors) => T): T {
  const { colors } = useAppTheme();
  return useMemo(() => factory(colors), [factory, colors]);
}
