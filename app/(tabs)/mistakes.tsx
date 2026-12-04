import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDb } from '../../src/db/DbProvider';
import { getAllMistakes } from '../../src/db/repositories/mistakeRepo';
import { SRS_RESOLVE_CONSECUTIVE_TARGET } from '../../src/services/srsService';
import type { MistakeCategory, MistakeRecord } from '../../src/domain/types';
import { useAppTheme, useThemedStyles, type ThemeColors } from '../../src/theme/colors';

type StatusFilter = 'due' | 'active' | 'resolved' | 'all';
type CategoryFilter = 'all' | MistakeCategory;

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'due', label: 'Pendientes hoy' },
  { value: 'active', label: 'Activos' },
  { value: 'resolved', label: 'Resueltos' },
  { value: 'all', label: 'Todos' },
];

const CATEGORY_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'pronunciation', label: 'Pronunciación' },
  { value: 'grammar', label: 'Gramática' },
  { value: 'vocabulary', label: 'Vocabulario' },
];

function formatCategoryEs(category: MistakeCategory): string {
  switch (category) {
    case 'pronunciation':
      return 'PRONUNCIACIÓN';
    case 'grammar':
      return 'GRAMÁTICA';
    case 'vocabulary':
      return 'VOCABULARIO';
  }
}

export default function MistakesScreen() {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { db, mistakeCounts } = useDb();
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const loadMistakes = useCallback(async () => {
    if (!db) return;
    const rows = await getAllMistakes(db);
    setMistakes(rows);
  }, [db]);

  useEffect(() => {
    void loadMistakes();
  }, [loadMistakes, mistakeCounts]);

  const nowIso = new Date().toISOString();

  const filteredMistakes = useMemo(() => {
    return mistakes.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'due') {
        return !item.resolved && item.next_review_date <= nowIso;
      }
      if (statusFilter === 'active') {
        return !item.resolved;
      }
      if (statusFilter === 'resolved') {
        return item.resolved;
      }
      return true;
    });
  }, [categoryFilter, mistakes, nowIso, statusFilter]);

  const handlePracticeMistake = (mistakeId: number) => {
    router.push({
      pathname: '/(tabs)/tutor',
      params: {
        drillMistakeId: String(mistakeId),
        drillNonce: String(Date.now()),
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Banco de Errores (SRS)</Text>
        <Text style={styles.subtitle}>
          {mistakeCounts.active} activos · {mistakeCounts.due} para repasar hoy ·{' '}
          {mistakeCounts.resolved} resueltos
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <Pressable
                key={opt.value}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setStatusFilter(opt.value)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.value;
            return (
              <Pressable
                key={opt.value}
                style={[
                  styles.categoryPill,
                  active && styles.categoryPillActive,
                ]}
                onPress={() => setCategoryFilter(opt.value)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.categoryTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {filteredMistakes.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="checkmark-done-circle-outline"
              size={44}
              color={colors.success}
            />
            <Text style={styles.emptyTitle}>
              {mistakes.length === 0
                ? 'Sin errores registrados aún'
                : 'No hay errores en este filtro'}
            </Text>
            <Text style={styles.emptyBody}>
              {mistakes.length === 0
                ? 'A medida que converses con el tutor, tus fallos reales de pronunciación, gramática o vocabulario aparecerán aquí con repaso espaciado y drill oral estilo Pimsleur.'
                : 'Prueba cambiando el filtro superior a "Activos" o "Todos" para revisar el historial completo.'}
            </Text>
          </View>
        ) : (
          filteredMistakes.map((item) => {
            const isDue = !item.resolved && item.next_review_date <= nowIso;
            const nextDateLabel = item.resolved
              ? 'Superado'
              : isDue
                ? 'Hoy (pendiente)'
                : item.next_review_date.slice(0, 10);

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTopRow}>
                  <Text style={styles.category}>
                    {formatCategoryEs(item.category)}
                  </Text>
                  <View style={styles.badgesRight}>
                    <Text style={styles.seenBadge}>Visto {item.times_seen}x</Text>
                    <View
                      style={[
                        styles.stateBadge,
                        item.resolved
                          ? styles.stateResolved
                          : isDue
                            ? styles.stateDue
                            : styles.stateActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stateBadgeText,
                          {
                            color: item.resolved
                              ? colors.success
                              : isDue
                                ? colors.warning
                                : colors.accentText,
                          },
                        ]}
                      >
                        {item.resolved
                          ? 'Resuelto'
                          : isDue
                            ? 'Repaso hoy'
                            : `Intervalo ${item.srs_interval_days}d`}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text style={styles.wrong}>Dijiste: {item.user_said}</Text>
                <Text style={styles.right}>Correcto: {item.corrected}</Text>
                <Text style={styles.native}>
                  Nativo: {item.natural_native_version}
                </Text>
                <Text style={styles.expl}>{item.explanation_es}</Text>

                <View style={styles.srsMetaRow}>
                  <Text style={styles.srsMetaText}>
                    Aciertos SRS: {item.consecutive_correct}/
                    {SRS_RESOLVE_CONSECUTIVE_TARGET} · Próximo repaso:{' '}
                    {nextDateLabel}
                  </Text>
                </View>

                <Pressable
                  style={styles.drillBtn}
                  onPress={() => handlePracticeMistake(item.id)}
                >
                  <Ionicons name="mic-outline" size={16} color={colors.onAccent} />
                  <Text style={styles.drillBtnText}>
                    Practicar este error ahora (Recuerdo oral)
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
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
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: colors.card,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    gap: 8,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  filterRow: {
    gap: 6,
    paddingVertical: 1,
  },
  filterPill: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  filterPillActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  categoryPill: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  categoryPillActive: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: {
    color: colors.accent,
  },
  categoryTextActive: {
    color: colors.warning,
  },
  container: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyBody: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  category: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '800',
  },
  badgesRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  seenBadge: {
    color: colors.textSecondary,
    backgroundColor: colors.bg,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stateResolved: {
    backgroundColor: colors.successSoft,
  },
  stateDue: {
    backgroundColor: colors.warningSoft,
  },
  stateActive: {
    backgroundColor: colors.accentSoft,
  },
  stateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  wrong: {
    color: colors.danger,
    fontSize: 14,
  },
  right: {
    color: colors.success,
    fontSize: 14,
    fontWeight: '700',
  },
  native: {
    color: colors.textPrimary,
    fontSize: 13,
  },
  expl: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  srsMetaRow: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 2,
  },
  srsMetaText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  drillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 4,
  },
  drillBtnText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
});
