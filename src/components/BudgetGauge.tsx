import { StyleSheet, Text, View } from 'react-native';
import type { MonthlyUsageSummary } from '../db/repositories/usageRepo';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

interface BudgetGaugeProps {
  monthlyUsage: MonthlyUsageSummary | null;
  budgetEur: number;
}

export function BudgetGauge({ monthlyUsage, budgetEur }: BudgetGaugeProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const safeBudget = Math.max(0.01, budgetEur);
  const spentEur = monthlyUsage?.estimatedCostEur ?? 0;
  const ratio = spentEur / safeBudget;
  const pct = Math.min(100, Math.round(ratio * 100));

  const barColor =
    ratio >= 0.8
      ? colors.danger
      : ratio >= 0.6
        ? colors.warning
        : colors.success;

  const alertText =
    ratio >= 0.95
      ? '⚠️ Límite mensual >= 95 % alcanzado. Usa la clave Free o voz local Offline.'
      : ratio >= 0.8
        ? '⚠️ Has consumido >= 80 % del presupuesto mensual de pago.'
        : null;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Presupuesto mensual (Solo Paid)</Text>
        <Text style={[styles.pctText, { color: barColor }]}>{pct}%</Text>
      </View>

      <Text style={[styles.amountText, { color: barColor }]}>
        €{spentEur.toFixed(4)} / €{safeBudget.toFixed(2)}
      </Text>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.max(spentEur > 0 ? 3 : 0, pct)}%`,
              backgroundColor: barColor,
            },
          ]}
        />
      </View>

      {alertText ? <Text style={styles.alertText}>{alertText}</Text> : null}

      <View style={styles.splitRow}>
        <View style={styles.statPill}>
          <Text style={styles.statValueFree}>
            {monthlyUsage?.freeCallsCount ?? 0}
          </Text>
          <Text style={styles.statLabel}>Llamadas Free (€0)</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={styles.statValuePaid}>
            {monthlyUsage?.paidCallsCount ?? 0}
          </Text>
          <Text style={styles.statLabel}>Llamadas Paid</Text>
        </View>
      </View>

      <View style={styles.breakdownBox}>
        <Text style={styles.breakdownText}>
          Tutor / Chat: {monthlyUsage?.chatCallsCount ?? 0} llamadas · Voz IA
          (TTS): {monthlyUsage?.ttsCallsCount ?? 0} ({monthlyUsage?.ttsFreeCallsCount ?? 0} Free /{' '}
          {monthlyUsage?.ttsPaidCallsCount ?? 0} Paid · €
          {(monthlyUsage?.ttsPaidCostEur ?? 0).toFixed(4)})
        </Text>
        <Text style={styles.tokensText}>
          Tokens mes: {monthlyUsage?.inputTokens ?? 0} in ·{' '}
          {monthlyUsage?.outputTokens ?? 0} out ·{' '}
          {monthlyUsage?.thoughtTokens ?? 0} think
        </Text>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      gap: 10,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    title: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    pctText: {
      fontSize: 14,
      fontWeight: '800',
      fontFamily: 'monospace',
    },
    amountText: {
      fontSize: 20,
      fontWeight: '800',
      fontFamily: 'monospace',
    },
    track: {
      height: 10,
      borderRadius: 999,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: 999,
    },
    alertText: {
      color: colors.danger,
      fontSize: 12,
      fontWeight: '700',
    },
    splitRow: {
      flexDirection: 'row',
      gap: 8,
    },
    statPill: {
      flex: 1,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
      alignItems: 'center',
    },
    statValueFree: {
      color: colors.success,
      fontSize: 18,
      fontWeight: '800',
    },
    statValuePaid: {
      color: colors.warning,
      fontSize: 18,
      fontWeight: '800',
    },
    statLabel: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: '600',
    },
    breakdownBox: {
      backgroundColor: colors.bg,
      borderRadius: 10,
      padding: 10,
      gap: 4,
    },
    breakdownText: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    tokensText: {
      color: colors.textMuted,
      fontSize: 11,
      fontFamily: 'monospace',
    },
  });
