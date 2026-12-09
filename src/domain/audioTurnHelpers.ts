import type { WordCorrectionItem } from './interactiveText';
import type { TutorCorrection } from './tutorSchemas';

export const NO_AUDIO_LABEL_ES = '🔇 No hay audio detectado';

const UNINTELLIGIBLE_MARKER_REGEX =
  /^\[?\s*(sin audio(?: detectado)?|no hay audio|no audio|silence|silent|inaudible|unintelligible|audio ininteligible|no speech|empty audio|blank audio)\s*\]?\.?$/i;

function normalizeComparable(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isUnintelligibleAudioResponse(params: {
  sentAudio: boolean;
  audioUnintelligible?: boolean | null;
  transcriptionUser?: string | null;
}): boolean {
  if (!params.sentAudio) return false;
  if (params.audioUnintelligible === true) return true;
  const trimmed = params.transcriptionUser?.trim() ?? '';
  if (!trimmed) return true;
  return UNINTELLIGIBLE_MARKER_REGEX.test(trimmed);
}

export function resolveCorrectedFullSentence(params: {
  sentAudio: boolean;
  isUnintelligible: boolean;
  userText: string;
  correctedFullSentenceEn?: string | null;
  hasErrors?: boolean;
  corrections?: readonly TutorCorrection[];
  wordCorrections?: readonly WordCorrectionItem[];
  pronunciationTip?: string | null;
  pronunciationFeedback?: string | null;
}): string | null {
  if (params.isUnintelligible) return null;

  const corrections = params.corrections ?? [];
  const wordCorrections = params.wordCorrections ?? [];
  const hasPronunciationIssue =
    Boolean(params.pronunciationTip?.trim()) ||
    corrections.some((c) => c.category === 'pronunciation');

  const hasAnyIssue =
    Boolean(params.hasErrors) ||
    corrections.length > 0 ||
    wordCorrections.length > 0 ||
    hasPronunciationIssue;

  const normUser = normalizeComparable(params.userText);
  const direct = params.correctedFullSentenceEn?.trim() ?? '';

  if (direct) {
    if (
      normalizeComparable(direct) !== normUser ||
      (params.sentAudio && hasPronunciationIssue)
    ) {
      return direct;
    }
  }

  if (!hasAnyIssue) {
    return null;
  }

  if (wordCorrections.length > 0 && params.userText.trim()) {
    let candidate = params.userText.trim();
    for (const wc of wordCorrections) {
      const wrong = wc.wrong.trim();
      const right = wc.right.trim();
      if (!wrong || !right) continue;
      const re = new RegExp(escapeRegExp(wrong), 'i');
      candidate = candidate.replace(re, right);
    }
    if (normalizeComparable(candidate) !== normUser) {
      return candidate;
    }
  }

  if (corrections.length > 0) {
    const first = corrections[0];
    const replacement = (first.native_way || first.corrected).trim();
    if (replacement) {
      const orig = first.original.trim();
      if (
        orig &&
        params.userText.trim() &&
        orig.length < params.userText.trim().length &&
        params.userText.toLowerCase().includes(orig.toLowerCase())
      ) {
        const spliced = params.userText
          .trim()
          .replace(new RegExp(escapeRegExp(orig), 'i'), replacement);
        if (normalizeComparable(spliced) !== normUser) {
          return spliced;
        }
      }
      if (normalizeComparable(replacement) !== normUser || params.sentAudio) {
        return replacement;
      }
    }
  }

  if (params.sentAudio && hasPronunciationIssue && params.userText.trim()) {
    return params.userText.trim();
  }

  return null;
}
