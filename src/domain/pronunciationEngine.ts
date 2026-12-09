import type {
  CEFRLevel,
  CurriculumUnit,
  MistakeRecord,
  PronunciationPracticeRecord,
} from './types';

export interface PronunciationExercise {
  id: string;
  source: 'mistake_bank' | 'unit_phonetics' | 'spanish_pattern';
  mistakeId: number | null;
  unitId: string | null;
  patternLabelEs: string;
  targetText: string;
  userPreviousSaid: string | null;
  guideEs: string;
  timesSeen: number;
  consecutiveCorrect: number;
  practiceCount: number;
  passedCount: number;
}

interface CuratedSpanishPattern {
  id: string;
  minLevels: readonly CEFRLevel[];
  patternLabelEs: string;
  targetText: string;
  guideEs: string;
}

const SPANISH_SPEAKER_PATTERNS: readonly CuratedSpanishPattern[] = [
  {
    id: 'pat_h_aspirated',
    minLevels: ['A0', 'A1', 'A2'],
    patternLabelEs: 'H aspirada suave (no suena como J fuerte)',
    targetText: 'Hi, how can I help you have a happy holiday?',
    guideEs:
      'Suelta aire suave desde la garganta como un suspiro ligero en hi, how, help, have, happy, holiday — nunca raspes como la "j" española.',
  },
  {
    id: 'pat_s_initial',
    minLevels: ['A0', 'A1', 'A2', 'B1'],
    patternLabelEs: 'S inicial sin /e/ delante (school, speak, start)',
    targetText: 'Stop and speak slowly before starting school.',
    guideEs:
      'Empieza directamente con el siseo "ssss-" antes de apoyar la lengua en la "t" o "p": sss-top, sss-peak, sss-tart, sss-chool. Evita decir "e-stop".',
  },
  {
    id: 'pat_short_long_i',
    minLevels: ['A1', 'A2', 'B1'],
    patternLabelEs: 'Vocal corta /ɪ/ vs larga /iː/ (live/leave, ship/sheep)',
    targetText: 'This cheap ticket leaves from the big green ship.',
    guideEs:
      'En cheap, leaves, green, sheep alarga la sonrisa e "ii"; en this, ticket, big, ship relaja los labios y acorta el golpe a mitad de camino entre /i/ y /e/.',
  },
  {
    id: 'pat_th_voiced_voiceless',
    minLevels: ['A1', 'A2', 'B1', 'B2'],
    patternLabelEs: 'Sonido TH: /θ/ (think) y /ð/ (this/that)',
    targetText: 'I think this Thursday is the best day for them.',
    guideEs:
      'Saca apenas la punta de la lengua entre los dientes superiores e inferiores: sopla suave sin voz en "think / Thursday" (como z castellana suave) y haz vibrar la garganta en "this / the / them".',
  },
  {
    id: 'pat_ed_endings',
    minLevels: ['A2', 'B1', 'B2', 'C1'],
    patternLabelEs: 'Terminaciones -ed sin añadir sílaba extra (-t / -d / -id)',
    targetText: 'I worked late, called a friend, and waited outside.',
    guideEs:
      'En "worked" di /workt/ (sin -ed separada); en "called" di /kold/; añade sílaba extra /id/ SOLO tras t o d, como en "waited" (/wei-tid/).',
  },
  {
    id: 'pat_v_vs_b',
    minLevels: ['A1', 'A2', 'B1', 'B2'],
    patternLabelEs: 'V labial-dental (/v/) distinta de B (/b/)',
    targetText: 'We visited very busy villages every November.',
    guideEs:
      'Para la V de "visited, very, villages, every, November", apoya suavemente los dientes superiores sobre el labio inferior dejando vibrar aire; no cierres ambos labios como en B.',
  },
  {
    id: 'pat_word_stress',
    minLevels: ['B1', 'B2', 'C1', 'C2'],
    patternLabelEs: 'Reducción vocálica y acento tónico natural',
    targetText: 'This comfortable chair actually feels remarkably natural.',
    guideEs:
      'Acentúa el primer golpe en COMF-ter-bul (3 golpes, no 4) y AK-chu-li; reduce las vocales débiles en vez de pronunciar cada letra escrita.',
  },
  {
    id: 'pat_connected_linking',
    minLevels: ['B1', 'B2', 'C1', 'C2'],
    patternLabelEs: 'Connected speech y enlaces entre palabras',
    targetText: 'Could you check out what kind of deal we got?',
    guideEs:
      'Enlaza "Could_you" (/kudyu/), "check_out", "kind_of" (/kaindov/) en un flujo continuo sin pausas secas entre palabras.',
  },
];

function countLogsForTarget(
  logs: readonly PronunciationPracticeRecord[],
  targetText: string,
  mistakeId: number | null
): { practiceCount: number; passedCount: number } {
  const norm = targetText.trim().toLowerCase();
  let practiceCount = 0;
  let passedCount = 0;
  for (const log of logs) {
    const sameMistake = mistakeId !== null && log.mistake_id === mistakeId;
    const sameText = log.target_text.trim().toLowerCase() === norm;
    if (sameMistake || sameText) {
      practiceCount += 1;
      if (log.passed) passedCount += 1;
    }
  }
  return { practiceCount, passedCount };
}

/**
 * Builds a prioritized pronunciation routine using:
 * 1) Active recurrent `mistake_bank` entries with category === 'pronunciation'
 * 2) Active unit's `phonetics_focus`
 * 3) Curated Spanish-speaker phonetic patterns tailored to the user's CEFR level
 */
export function buildPronunciationExercises(params: {
  cefrLevel: CEFRLevel;
  currentUnit: CurriculumUnit | null;
  mistakes: readonly MistakeRecord[];
  recentLogs?: readonly PronunciationPracticeRecord[];
}): PronunciationExercise[] {
  const logs = params.recentLogs ?? [];
  const exercises: PronunciationExercise[] = [];
  const seenTargets = new Set<string>();

  const pronMistakes = params.mistakes
    .filter((m) => !m.resolved && m.category === 'pronunciation')
    .slice()
    .sort((a, b) => {
      if (b.times_seen !== a.times_seen) return b.times_seen - a.times_seen;
      if (a.consecutive_correct !== b.consecutive_correct) {
        return a.consecutive_correct - b.consecutive_correct;
      }
      return a.next_review_date.localeCompare(b.next_review_date);
    });

  for (const m of pronMistakes.slice(0, 6)) {
    const target = (m.natural_native_version || m.corrected).trim();
    if (!target) continue;
    const norm = target.toLowerCase();
    seenTargets.add(norm);
    const counts = countLogsForTarget(logs, target, m.id);
    exercises.push({
      id: `pron-mistake-${m.id}`,
      source: 'mistake_bank',
      mistakeId: m.id,
      unitId: m.unit_id,
      patternLabelEs:
        m.times_seen > 1
          ? `Patrón recurrente (${m.times_seen}x detectado)`
          : 'Error de pronunciación guardado',
      targetText: target,
      userPreviousSaid: m.user_said,
      guideEs: m.explanation_es,
      timesSeen: m.times_seen,
      consecutiveCorrect: m.consecutive_correct,
      practiceCount: counts.practiceCount,
      passedCount: counts.passedCount,
    });
  }

  if (params.currentUnit) {
    const u = params.currentUnit;
    const samplePhrases = u.vocabulary_target.slice(0, 3).join(', ');
    const unitTarget = (u.vocabulary_target[0] ?? u.title).replace(/\s+/g, ' ').trim();
    if (unitTarget && !seenTargets.has(unitTarget.toLowerCase())) {
      seenTargets.add(unitTarget.toLowerCase());
      const counts = countLogsForTarget(logs, unitTarget, null);
      exercises.push({
        id: `pron-unit-${u.id}`,
        source: 'unit_phonetics',
        mistakeId: null,
        unitId: u.id,
        patternLabelEs: `Fonética de tu unidad (${u.id})`,
        targetText: unitTarget,
        userPreviousSaid: null,
        guideEs: `${u.phonetics_focus}${samplePhrases ? ` · Practica con: ${samplePhrases}.` : ''}`,
        timesSeen: 0,
        consecutiveCorrect: 0,
        practiceCount: counts.practiceCount,
        passedCount: counts.passedCount,
      });
    }
  }

  const levelMatches = SPANISH_SPEAKER_PATTERNS.filter((p) =>
    p.minLevels.includes(params.cefrLevel)
  );
  const pool =
    levelMatches.length >= 3 ? levelMatches : SPANISH_SPEAKER_PATTERNS;

  for (const pat of pool) {
    if (exercises.length >= 6) break;
    if (seenTargets.has(pat.targetText.toLowerCase())) continue;
    seenTargets.add(pat.targetText.toLowerCase());
    const counts = countLogsForTarget(logs, pat.targetText, null);
    exercises.push({
      id: `pron-${pat.id}`,
      source: 'spanish_pattern',
      mistakeId: null,
      unitId: params.currentUnit?.id ?? null,
      patternLabelEs: pat.patternLabelEs,
      targetText: pat.targetText,
      userPreviousSaid: null,
      guideEs: pat.guideEs,
      timesSeen: 0,
      consecutiveCorrect: 0,
      practiceCount: counts.practiceCount,
      passedCount: counts.passedCount,
    });
  }

  return exercises;
}
