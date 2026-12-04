import type { TutorCorrection } from './tutorSchemas';

export interface VocabHighlightItem {
  phrase: string;
  translation_es: string;
  note_es?: string | null;
}

export interface WordCorrectionItem {
  wrong: string;
  right: string;
  explanation_es: string;
}

export type BotTextSegment =
  | {
      kind: 'plain';
      text: string;
    }
  | {
      kind: 'vocab';
      text: string;
      translationEs: string;
      noteEs?: string;
    };

export type UserTextSegment =
  | {
      kind: 'plain';
      text: string;
    }
  | {
      kind: 'wrong';
      text: string;
      rightText: string;
      explanationEs: string;
    };

interface TextMatchSpan<T> {
  start: number;
  end: number;
  data: T;
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(term: string): RegExp {
  const escaped = escapeRegExp(term.trim());
  const startsWord = /^[A-Za-z0-9_]/.test(term.trim());
  const endsWord = /[A-Za-z0-9_]$/.test(term.trim());
  const prefix = startsWord ? '(?<![A-Za-z0-9_])' : '';
  const suffix = endsWord ? '(?![A-Za-z0-9_])' : '';
  return new RegExp(`${prefix}${escaped}${suffix}`, 'gi');
}

function findNonOverlappingMatches<T extends { term: string }>(
  text: string,
  entries: readonly T[]
): Array<TextMatchSpan<T>> {
  if (!text || entries.length === 0) return [];

  const deduped = new Map<string, T>();
  for (const item of entries) {
    const clean = item.term.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!deduped.has(key)) {
      deduped.set(key, { ...item, term: clean });
    }
  }

  const sorted = [...deduped.values()].sort(
    (a, b) => b.term.length - a.term.length
  );

  const chosen: Array<TextMatchSpan<T>> = [];
  const overlaps = (start: number, end: number) =>
    chosen.some((s) => start < s.end && end > s.start);

  for (const entry of sorted) {
    const regex = buildBoundaryRegex(entry.term);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (end <= start) break;
      if (!overlaps(start, end)) {
        chosen.push({ start, end, data: entry });
      }
    }
  }

  chosen.sort((a, b) => a.start - b.start);
  return chosen;
}

/**
 * Splits a bot reply into plain text and bold interactive vocabulary spans
 * matching module/scenario keywords and LLM-provided vocab highlights.
 */
export function buildBotTextSegments(
  text: string,
  vocabHighlights?: readonly VocabHighlightItem[] | null,
  extraGlossary?: readonly { phrase: string; translationEs: string; noteEs?: string }[] | null
): BotTextSegment[] {
  if (!text) return [];

  const merged: Array<{
    term: string;
    translationEs: string;
    noteEs?: string;
  }> = [];

  for (const item of vocabHighlights ?? []) {
    if (!item?.phrase || !item?.translation_es) continue;
    merged.push({
      term: item.phrase.trim(),
      translationEs: item.translation_es.trim(),
      ...(item.note_es ? { noteEs: item.note_es.trim() } : {}),
    });
  }

  for (const item of extraGlossary ?? []) {
    if (!item?.phrase || !item?.translationEs) continue;
    merged.push({
      term: item.phrase.trim(),
      translationEs: item.translationEs.trim(),
      ...(item.noteEs ? { noteEs: item.noteEs.trim() } : {}),
    });
  }

  const spans = findNonOverlappingMatches(text, merged);
  if (spans.length === 0) {
    return [{ kind: 'plain', text }];
  }

  const segments: BotTextSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ kind: 'plain', text: text.slice(cursor, span.start) });
    }
    segments.push({
      kind: 'vocab',
      text: text.slice(span.start, span.end),
      translationEs: span.data.translationEs,
      ...(span.data.noteEs ? { noteEs: span.data.noteEs } : {}),
    });
    cursor = span.end;
  }
  if (cursor < text.length) {
    segments.push({ kind: 'plain', text: text.slice(cursor) });
  }
  return segments;
}

function tokenizeWords(input: string): string[] {
  return input
    .trim()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

function normalizeToken(word: string): string {
  return word.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}

/**
 * Extracts small changed word spans when a correction covers a long sentence,
 * so the UI highlights only the specific erroneous words rather than the whole message.
 */
function deriveWordDiffSpansFromCorrection(
  c: TutorCorrection
): WordCorrectionItem[] {
  const origWords = tokenizeWords(c.original);
  const corrWords = tokenizeWords(c.corrected);

  if (origWords.length === 0) return [];
  if (origWords.length <= 4) {
    if (c.original.trim().toLowerCase() === c.corrected.trim().toLowerCase()) {
      return [];
    }
    return [
      {
        wrong: c.original.trim(),
        right: c.corrected.trim(),
        explanation_es: c.explanation_es,
      },
    ];
  }

  // LCS matrix to align original vs corrected words cleanly
  const n = origWords.length;
  const m = corrWords.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array<number>(m + 1).fill(0)
  );
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (normalizeToken(origWords[i]) === normalizeToken(corrWords[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diffChunks: WordCorrectionItem[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (
      i < n &&
      j < m &&
      normalizeToken(origWords[i]) === normalizeToken(corrWords[j])
    ) {
      i += 1;
      j += 1;
      continue;
    }

    const wrongBuf: string[] = [];
    const rightBuf: string[] = [];
    while (
      i < n &&
      (j >= m ||
        (normalizeToken(origWords[i]) !== normalizeToken(corrWords[j]) &&
          dp[i + 1][j] >= dp[i][j + 1]))
    ) {
      wrongBuf.push(origWords[i]);
      i += 1;
    }
    while (
      j < m &&
      (i >= n ||
        (normalizeToken(origWords[i]) !== normalizeToken(corrWords[j]) &&
          dp[i][j + 1] > dp[i + 1][j]))
    ) {
      rightBuf.push(corrWords[j]);
      j += 1;
    }

    if (wrongBuf.length > 0 && rightBuf.length > 0) {
      diffChunks.push({
        wrong: wrongBuf.join(' '),
        right: rightBuf.join(' '),
        explanation_es: c.explanation_es,
      });
    } else if (wrongBuf.length > 0) {
      diffChunks.push({
        wrong: wrongBuf.join(' '),
        right: `(sobra: "${wrongBuf.join(' ')}") → ${c.corrected}`,
        explanation_es: c.explanation_es,
      });
    }
  }

  return diffChunks.length > 0
    ? diffChunks
    : [
        {
          wrong: c.original.trim(),
          right: c.corrected.trim(),
          explanation_es: c.explanation_es,
        },
      ];
}

/**
 * Splits a user message into plain segments and highlighted erroneous segments
 * with inline "how it should be said" fixes.
 */
export function buildUserTextSegments(
  userText: string,
  wordCorrections?: readonly WordCorrectionItem[] | null,
  corrections?: readonly TutorCorrection[] | null
): UserTextSegment[] {
  if (!userText) return [];

  const candidates: Array<{
    term: string;
    rightText: string;
    explanationEs: string;
  }> = [];

  for (const wc of wordCorrections ?? []) {
    if (!wc?.wrong || !wc?.right) continue;
    const wrong = wc.wrong.trim();
    const right = wc.right.trim();
    if (!wrong || wrong.toLowerCase() === right.toLowerCase()) continue;
    candidates.push({
      term: wrong,
      rightText: right,
      explanationEs: (wc.explanation_es ?? '').trim(),
    });
  }

  if (candidates.length === 0 && corrections && corrections.length > 0) {
    for (const c of corrections) {
      const derived = deriveWordDiffSpansFromCorrection(c);
      for (const d of derived) {
        candidates.push({
          term: d.wrong,
          rightText: d.right,
          explanationEs: d.explanation_es,
        });
      }
    }
  }

  const spans = findNonOverlappingMatches(userText, candidates);
  if (spans.length === 0) {
    return [{ kind: 'plain', text: userText }];
  }

  const segments: UserTextSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ kind: 'plain', text: userText.slice(cursor, span.start) });
    }
    segments.push({
      kind: 'wrong',
      text: userText.slice(span.start, span.end),
      rightText: span.data.rightText,
      explanationEs: span.data.explanationEs,
    });
    cursor = span.end;
  }
  if (cursor < userText.length) {
    segments.push({ kind: 'plain', text: userText.slice(cursor) });
  }
  return segments;
}
