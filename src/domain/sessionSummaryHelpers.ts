import type {
  ActionableSessionSummary,
  ActiveSessionTurn,
  CurriculumUnit,
  SessionReviewItem,
  SessionSummary,
} from './types';

export interface SessionTurnFactStats {
  duration_seconds: number;
  turns_count: number;
  user_turns_count: number;
  mistakes_logged_count: number;
  logged_review_items: SessionReviewItem[];
}

interface ParsedTurnCorrection {
  original?: string;
  corrected?: string;
  explanation_es?: string;
}

/**
 * Extracts purely factual session stats and recorded corrections from SQLite turns.
 * Never fabricates numeric accuracy/pronunciation/fluency scores.
 */
export function extractSessionFacts(
  turns: readonly ActiveSessionTurn[],
  durationSeconds: number
): SessionTurnFactStats {
  const userTurns = turns.filter((t) => t.role === 'user');
  const loggedItems: SessionReviewItem[] = [];
  const seenKeys = new Set<string>();
  let totalMistakes = 0;

  for (const turn of turns) {
    if (!turn.corrections_json) continue;
    try {
      const parsed = JSON.parse(turn.corrections_json);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed as ParsedTurnCorrection[]) {
        const corrected = String(item?.corrected ?? '').trim();
        const original = String(item?.original ?? '').trim();
        const explanation = String(item?.explanation_es ?? '').trim();
        if (!corrected && !original) continue;
        totalMistakes += 1;
        const label =
          original && corrected
            ? `${original} → ${corrected}`
            : corrected || original;
        const key = label.toLowerCase();
        if (!seenKeys.has(key) && loggedItems.length < 4) {
          seenKeys.add(key);
          loggedItems.push({
            item: label,
            reason_es: explanation || 'Detectado durante la práctica.',
          });
        }
      }
    } catch {
      // Ignore malformed JSON in legacy rows
    }
  }

  return {
    duration_seconds: Math.max(1, Math.round(durationSeconds)),
    turns_count: turns.length,
    user_turns_count: userTurns.length,
    mistakes_logged_count: totalMistakes,
    logged_review_items: loggedItems,
  };
}

/**
 * Builds an honest local summary when Gemini is unavailable or offline.
 */
export function buildLocalFallbackActionableSummary(params: {
  unit: CurriculumUnit | null;
  turns: readonly ActiveSessionTurn[];
  durationSeconds: number;
}): ActionableSessionSummary {
  const facts = extractSessionFacts(params.turns, params.durationSeconds);
  const unitLabel = params.unit
    ? `${params.unit.id} (${params.unit.title})`
    : 'práctica general';
  const mins = Math.max(1, Math.round(facts.duration_seconds / 60));

  const strengths: string[] = [
    `Completaste ${facts.user_turns_count} intervenciones activas durante ${mins} min en ${unitLabel}.`,
  ];
  if (facts.mistakes_logged_count === 0) {
    strengths.push('No se registraron errores críticos en los turnos guardados.');
  }

  const improvements: string[] =
    facts.logged_review_items.length > 0
      ? [
          `Repasa en voz alta las ${facts.logged_review_items.length} expresiones corregidas de esta ronda.`,
        ]
      : [
          `Consolida el vocabulario de ${unitLabel} usando frases completas al hablar.`,
        ];

  const recommendation =
    facts.logged_review_items.length > 0
      ? 'Empieza la próxima sesión repasando tus errores pendientes y haciendo 2 minutos de shadowing.'
      : params.unit
        ? `Continúa practicando "${params.unit.speaking_scenario}" para afianzar soltura.`
        : 'Dedica 5 minutos a un roleplay o mini-historia en tu próxima sesión.';

  return {
    summary_text: `Resumen local de ${unitLabel}: ${facts.turns_count} turnos totales (${facts.user_turns_count} tuyos) en ~${mins} min.`,
    strengths_es: strengths,
    improvements_es: improvements,
    review_items: facts.logged_review_items,
    next_session_recommendation_es: recommendation,
    source: 'local',
    factual_stats: {
      duration_seconds: facts.duration_seconds,
      turns_count: facts.turns_count,
      user_turns_count: facts.user_turns_count,
      mistakes_logged_count: facts.mistakes_logged_count,
    },
  };
}

/** Parses `actionable_json` or projects legacy SessionSummary columns safely. */
export function parseActionableSummary(
  summary: SessionSummary
): ActionableSessionSummary {
  if (summary.actionable_json) {
    try {
      const parsed = JSON.parse(summary.actionable_json) as Partial<ActionableSessionSummary>;
      if (parsed && typeof parsed.summary_text === 'string') {
        return {
          summary_text: parsed.summary_text || summary.summary_text,
          strengths_es: Array.isArray(parsed.strengths_es)
            ? parsed.strengths_es.filter((x): x is string => typeof x === 'string')
            : [],
          improvements_es: Array.isArray(parsed.improvements_es)
            ? parsed.improvements_es.filter((x): x is string => typeof x === 'string')
            : [],
          review_items: Array.isArray(parsed.review_items)
            ? parsed.review_items.filter(
                (r): r is SessionReviewItem =>
                  Boolean(r) &&
                  typeof r.item === 'string' &&
                  typeof r.reason_es === 'string'
              )
            : [],
          next_session_recommendation_es:
            typeof parsed.next_session_recommendation_es === 'string' &&
            parsed.next_session_recommendation_es.trim().length > 0
              ? parsed.next_session_recommendation_es
              : summary.pending_topics ?? 'Continúa con tu unidad activa.',
          source: parsed.source === 'local' ? 'local' : 'gemini',
          factual_stats: {
            duration_seconds:
              parsed.factual_stats?.duration_seconds ?? summary.duration_seconds,
            turns_count:
              parsed.factual_stats?.turns_count ?? summary.turns_count,
            user_turns_count:
              parsed.factual_stats?.user_turns_count ??
              Math.floor(summary.turns_count / 2),
            mistakes_logged_count:
              parsed.factual_stats?.mistakes_logged_count ?? 0,
          },
        };
      }
    } catch {
      // Fall back to legacy summary projection below
    }
  }

  return {
    summary_text: summary.summary_text,
    strengths_es: summary.understood_well ? [summary.understood_well] : [],
    improvements_es: summary.pending_topics ? [summary.pending_topics] : [],
    review_items: [],
    next_session_recommendation_es:
      summary.pending_topics ??
      'Repasa tus errores pendientes y sigue avanzando en tu unidad actual.',
    source: 'gemini',
    factual_stats: {
      duration_seconds: summary.duration_seconds,
      turns_count: summary.turns_count,
      user_turns_count: Math.floor(summary.turns_count / 2),
      mistakes_logged_count: 0,
    },
  };
}
