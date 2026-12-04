import {
  APP_THEME_CATALOG,
  APP_THEME_LIST,
  DEFAULT_APP_THEME,
  type AppThemeDefinition,
  type ThemeColors,
  type ThemeMode,
} from './themes';

/**
 * Centralized Design Tokens — Shared across Android (React Native) and Windows Desktop (Electron + Vite).
 * Defaults to Stitch Midnight Studio ("oscuro"), with live switching across all 5 app themes.
 */
export const DESIGN_TOKENS = {
  colors: APP_THEME_CATALOG[DEFAULT_APP_THEME].colors,
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    pill: 999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
  },
} as const;

export {
  APP_THEME_CATALOG,
  APP_THEME_LIST,
  DEFAULT_APP_THEME,
  type AppThemeDefinition,
  type ThemeColors,
  type ThemeMode,
};
