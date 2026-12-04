import type { AppThemeId } from '../domain/types';

export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  bg: string;
  surface1: string;
  surface2: string;
  surfaceHigh: string;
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
    subtitleEs: 'Midnight Studio · Índigo y esmeralda',
    mode: 'dark',
    swatches: ['#0B0C10', '#111319', '#818CF8', '#34D399'],
    colors: {
      bg: '#0B0C10',
      surface1: '#111319',
      surface2: '#181A22',
      surfaceHigh: '#222530',
      card: '#111319',
      cardElevated: '#181A22',
      userBubbleBg: '#20233D',
      userBubbleBorder: 'rgba(129, 140, 248, 0.35)',
      border: '#2D313F',
      borderButton: 'rgba(156, 163, 175, 0.22)',
      accent: '#818CF8',
      accentHover: '#6366F1',
      accentSoft: '#20233D',
      accentText: '#C7D2FE',
      onAccent: '#0B0C10',
      success: '#34D399',
      successSoft: '#0F2920',
      successText: '#A7F3D0',
      warning: '#F59E0B',
      warningSoft: '#2A1F0D',
      warningText: '#FDE68A',
      danger: '#F87171',
      dangerSoft: '#2E1418',
      dangerText: '#FECACA',
      textPrimary: '#F4F4F6',
      textButtonNeutral: '#E4E4E9',
      textSecondary: '#9CA3AF',
      textMuted: '#6B7280',
      tooltipBg: '#181A22',
      tooltipText: '#F4F4F6',
      tooltipSub: '#9CA3AF',
    },
  },
  claro: {
    id: 'claro',
    label: 'Claro',
    subtitleEs: 'Luz limpia · Carmesí y blanco puro',
    mode: 'light',
    swatches: ['#FCFCFD', '#FFFFFF', '#BE123C', '#059669'],
    colors: {
      bg: '#FCFCFD',
      surface1: '#FFFFFF',
      surface2: '#F3F4F6',
      surfaceHigh: '#E5E7EB',
      card: '#FFFFFF',
      cardElevated: '#F3F4F6',
      userBubbleBg: '#FFF1F2',
      userBubbleBorder: 'rgba(190, 18, 60, 0.28)',
      border: '#E5E7EB',
      borderButton: '#D1D5DB',
      accent: '#BE123C',
      accentHover: '#9F1239',
      accentSoft: '#FFF1F2',
      accentText: '#881337',
      onAccent: '#FFFFFF',
      success: '#059669',
      successSoft: '#ECFDF5',
      successText: '#065F46',
      warning: '#D97706',
      warningSoft: '#FFFBEB',
      warningText: '#92400E',
      danger: '#DC2626',
      dangerSoft: '#FEF2F2',
      dangerText: '#991B1B',
      textPrimary: '#111827',
      textButtonNeutral: '#1F2937',
      textSecondary: '#4B5563',
      textMuted: '#6B7280',
      tooltipBg: '#111827',
      tooltipText: '#F9FAFB',
      tooltipSub: '#D1D5DB',
    },
  },
  claro_calido: {
    id: 'claro_calido',
    label: 'Claro Cálido',
    subtitleEs: 'Editorial cálido · Alabastro y terracota',
    mode: 'light',
    swatches: ['#FAF7F2', '#FFFFFF', '#B84025', '#3B684A'],
    colors: {
      bg: '#FAF7F2',
      surface1: '#FFFFFF',
      surface2: '#F3EFE8',
      surfaceHigh: '#E9E3D9',
      card: '#FFFFFF',
      cardElevated: '#F3EFE8',
      userBubbleBg: '#FCECE8',
      userBubbleBorder: 'rgba(184, 64, 37, 0.28)',
      border: '#E6E0D6',
      borderButton: '#D6CEC2',
      accent: '#B84025',
      accentHover: '#9A331C',
      accentSoft: '#FCECE8',
      accentText: '#6E1D0C',
      onAccent: '#FFFFFF',
      success: '#3B684A',
      successSoft: '#EBF3ED',
      successText: '#193824',
      warning: '#B4690E',
      warningSoft: '#FDF4E3',
      warningText: '#6B3C05',
      danger: '#B91C1C',
      dangerSoft: '#FDECEC',
      dangerText: '#7F1D1D',
      textPrimary: '#1F1B17',
      textButtonNeutral: '#2C2723',
      textSecondary: '#5C544D',
      textMuted: '#8C8278',
      tooltipBg: '#1F1B17',
      tooltipText: '#FAF7F2',
      tooltipSub: '#D6CEC2',
    },
  },
  azul: {
    id: 'azul',
    label: 'Azul',
    subtitleEs: 'Neo-Audio · Azul medianoche y cian',
    mode: 'dark',
    swatches: ['#0B0F19', '#121826', '#22D3EE', '#34D399'],
    colors: {
      bg: '#0B0F19',
      surface1: '#121826',
      surface2: '#1A2234',
      surfaceHigh: '#242E45',
      card: '#121826',
      cardElevated: '#1A2234',
      userBubbleBg: '#083344',
      userBubbleBorder: 'rgba(34, 211, 238, 0.34)',
      border: '#27324A',
      borderButton: 'rgba(100, 116, 139, 0.35)',
      accent: '#22D3EE',
      accentHover: '#06B6D4',
      accentSoft: '#083344',
      accentText: '#A5F3FC',
      onAccent: '#042F3B',
      success: '#34D399',
      successSoft: '#064E3B',
      successText: '#A7F3D0',
      warning: '#FBBF24',
      warningSoft: 'rgba(120, 53, 15, 0.45)',
      warningText: '#FEF3C7',
      danger: '#FB7185',
      dangerSoft: '#881337',
      dangerText: '#FFE4E6',
      textPrimary: '#F1F5F9',
      textButtonNeutral: '#E2E8F0',
      textSecondary: '#94A3B8',
      textMuted: '#64748B',
      tooltipBg: '#1A2234',
      tooltipText: '#F1F5F9',
      tooltipSub: '#94A3B8',
    },
  },
  classic_old: {
    id: 'classic_old',
    label: 'Classic Old',
    subtitleEs: 'Tema oscuro original de la app',
    mode: 'dark',
    swatches: ['#0E0F13', '#171921', '#4F46E5', '#10B981'],
    colors: {
      bg: '#0E0F13',
      surface1: '#171921',
      surface2: '#1F222D',
      surfaceHigh: '#262A38',
      card: '#171921',
      cardElevated: '#1F222D',
      userBubbleBg: 'rgba(79, 70, 229, 0.18)',
      userBubbleBorder: 'rgba(79, 70, 229, 0.35)',
      border: 'rgba(255, 255, 255, 0.07)',
      borderButton: 'rgba(255, 255, 255, 0.08)',
      accent: '#4F46E5',
      accentHover: '#4338CA',
      accentSoft: 'rgba(79, 70, 229, 0.16)',
      accentText: '#A5B4FC',
      onAccent: '#FFFFFF',
      success: '#10B981',
      successSoft: 'rgba(16, 185, 129, 0.14)',
      successText: '#6EE7B7',
      warning: '#F59E0B',
      warningSoft: 'rgba(245, 158, 11, 0.14)',
      warningText: '#FDE68A',
      danger: '#EF4444',
      dangerSoft: 'rgba(239, 68, 68, 0.14)',
      dangerText: '#FECACA',
      textPrimary: '#F8FAFC',
      textButtonNeutral: '#CBD5E1',
      textSecondary: '#94A3B8',
      textMuted: '#64748B',
      tooltipBg: '#11131A',
      tooltipText: '#F8FAFC',
      tooltipSub: '#94A3B8',
    },
  },
};

export const APP_THEME_LIST: readonly AppThemeDefinition[] = [
  APP_THEME_CATALOG.oscuro,
  APP_THEME_CATALOG.claro,
  APP_THEME_CATALOG.claro_calido,
  APP_THEME_CATALOG.azul,
  APP_THEME_CATALOG.classic_old,
] as const;

export function normalizeAppThemeId(raw?: string | null): AppThemeId {
  if (
    raw === 'oscuro' ||
    raw === 'claro' ||
    raw === 'claro_calido' ||
    raw === 'azul' ||
    raw === 'classic_old'
  ) {
    return raw;
  }
  return DEFAULT_APP_THEME;
}
