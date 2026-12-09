import type { AppThemeId } from '../domain/types';

export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  bg: string;
  surface1: string;
  surface2: string;
  surfaceHigh: string;
  surfaceVariant: string;
  card: string;
  cardElevated: string;
  userBubbleBg: string;
  userBubbleBorder: string;
  border: string;
  borderButton: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
  onAccent: string;
  heroContainer: string;
  onHeroContainer: string;
  heroCtaBg: string;
  heroCtaText: string;
  success: string;
  successSoft: string;
  successText: string;
  warning: string;
  warningSoft: string;
  warningText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  textPrimary: string;
  textButtonNeutral: string;
  textSecondary: string;
  textMuted: string;
  tooltipBg: string;
  tooltipText: string;
  tooltipSub: string;
}

export interface AppThemeDefinition {
  id: AppThemeId;
  label: string;
  subtitleEs: string;
  mode: ThemeMode;
  swatches: readonly [string, string, string, string];
  colors: ThemeColors;
}

export const DEFAULT_APP_THEME: AppThemeId = 'oscuro';

export const APP_THEME_CATALOG: Record<AppThemeId, AppThemeDefinition> = {
  oscuro: {
    id: 'oscuro',
    label: 'Oscuro',
    subtitleEs: 'Pizarra suave · Lavanda y menta',
    mode: 'dark',
    swatches: ['#101415', '#1D2022', '#DDB8FF', '#4EDEA3'],
    colors: {
      bg: '#101415',
      surface1: '#191C1E',
      surface2: '#1D2022',
      surfaceHigh: '#272A2C',
      surfaceVariant: '#4C4354',
      card: '#1D2022',
      cardElevated: '#272A2C',
      userBubbleBg: '#322940',
      userBubbleBorder: 'rgba(221, 184, 255, 0.34)',
      border: '#323537',
      borderButton: '#4C4354',
      accent: '#DDB8FF',
      accentHover: '#E4C5FF',
      accentSoft: '#4C4354',
      accentText: '#DDB8FF',
      onAccent: '#490080',
      heroContainer: '#7E22CE',
      onHeroContainer: '#FFFFFF',
      heroCtaBg: '#DDB8FF',
      heroCtaText: '#490080',
      success: '#4EDEA3',
      successSoft: '#00A572',
      successText: '#002114',
      warning: '#FFB877',
      warningSoft: '#864A00',
      warningText: '#FFC593',
      danger: '#FFB4AB',
      dangerSoft: '#93000A',
      dangerText: '#FFDAD6',
      textPrimary: '#E0E3E5',
      textButtonNeutral: '#E0E3E5',
      textSecondary: '#CFC2D6',
      textMuted: '#988D9F',
      tooltipBg: '#272A2C',
      tooltipText: '#E0E3E5',
      tooltipSub: '#CFC2D6',
    },
  },
  claro: {
    id: 'claro',
    label: 'Claro',
    subtitleEs: 'Alabastro limpio · Ciruela y menta',
    mode: 'light',
    swatches: ['#F7F9FB', '#FFFFFF', '#7E22CE', '#6CF8BB'],
    colors: {
      bg: '#F7F9FB',
      surface1: '#FFFFFF',
      surface2: '#F2F4F6',
      surfaceHigh: '#ECEEF0',
      surfaceVariant: '#ECDEF3',
      card: '#FFFFFF',
      cardElevated: '#F2F4F6',
      userBubbleBg: '#ECDEF3',
      userBubbleBorder: 'rgba(98, 0, 169, 0.24)',
      border: '#E0E3E5',
      borderButton: '#CFC2D6',
      accent: '#6200A9',
      accentHover: '#7E22CE',
      accentSoft: '#ECDEF3',
      accentText: '#6200A9',
      onAccent: '#FFFFFF',
      heroContainer: '#7E22CE',
      onHeroContainer: '#FFFFFF',
      heroCtaBg: '#FFFFFF',
      heroCtaText: '#6200A9',
      success: '#006C49',
      successSoft: '#6CF8BB',
      successText: '#003824',
      warning: '#643600',
      warningSoft: '#FFDCC1',
      warningText: '#2E1500',
      danger: '#BA1A1A',
      dangerSoft: '#FFDAD6',
      dangerText: '#93000A',
      textPrimary: '#191C1E',
      textButtonNeutral: '#191C1E',
      textSecondary: '#4C4354',
      textMuted: '#7E7385',
      tooltipBg: '#2D3133',
      tooltipText: '#EFF1F3',
      tooltipSub: '#DDB8FF',
    },
  },
};

export const APP_THEME_LIST: readonly AppThemeDefinition[] = [
  APP_THEME_CATALOG.oscuro,
  APP_THEME_CATALOG.claro,
] as const;

export function normalizeAppThemeId(raw?: string | null): AppThemeId {
  if (raw === 'claro' || raw === 'claro_calido') {
    return 'claro';
  }
  return DEFAULT_APP_THEME;
}
