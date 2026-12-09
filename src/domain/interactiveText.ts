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

export type PlainSpeakablePart =
  | {
      kind: 'separator';
      text: string;
    }
  | {
      kind: 'chunk';
      text: string;
      speakText: string;
      isMultiWord: boolean;
    };

const NATURAL_THREE_WORD_PHRASES = new Set([
  'by the way',
  'in front of',
  'as soon as',
  'out of nowhere',
  'at the moment',
  'a lot of',
  'first of all',
  'on my way',
  'on the way',
  'at the end',
  'in the end',
  'in a hurry',
  'for a while',
  'a couple of',
  'a bit of',
  'on your own',
]);

const NATURAL_TWO_WORD_PHRASES = new Set([
  // Phrasal verbs (base + common inflections)
  'pick up', 'picks up', 'picked up', 'picking up',
  'wake up', 'wakes up', 'woke up', 'waking up',
  'give up', 'gives up', 'gave up', 'giving up',
  'look for', 'looks for', 'looked for', 'looking for',
  'look at', 'looks at', 'looked at', 'looking at',
  'look after', 'looks after', 'looked after', 'looking after',
  'look out', 'looks out', 'looked out', 'looking out',
  'find out', 'finds out', 'found out', 'finding out',
  'figure out', 'figures out', 'figured out', 'figuring out',
  'turn on', 'turns on', 'turned on', 'turning on',
  'turn off', 'turns off', 'turned off', 'turning off',
  'turn up', 'turns up', 'turned up', 'turning up',
  'turn down', 'turns down', 'turned down', 'turning down',
  'turn around', 'turns around', 'turned around', 'turning around',
  'hang out', 'hangs out', 'hung out', 'hanging out',
  'check in', 'checks in', 'checked in', 'checking in',
  'check out', 'checks out', 'checked out', 'checking out',
  'get up', 'gets up', 'got up', 'getting up',
  'get on', 'gets on', 'got on', 'getting on',
  'get off', 'gets off', 'got off', 'getting off',
  'get out', 'gets out', 'got out', 'getting out',
  'get back', 'gets back', 'got back', 'getting back',
  'get in', 'gets in', 'got in', 'getting in',
  'get over', 'gets over', 'got over', 'getting over',
  'get ready', 'gets ready', 'got ready', 'getting ready',
  'go out', 'goes out', 'went out', 'going out',
  'go back', 'goes back', 'went back', 'going back',
  'go on', 'goes on', 'went on', 'going on',
  'go through', 'goes through', 'went through', 'going through',
  'go ahead', 'goes ahead', 'went ahead', 'going ahead',
  'come back', 'comes back', 'came back', 'coming back',
  'come in', 'comes in', 'came in', 'coming in',
  'come over', 'comes over', 'came over', 'coming over',
  'come on', 'comes on', 'came on', 'coming on',
  'come up', 'comes up', 'came up', 'coming up',
  'sit down', 'sits down', 'sat down', 'sitting down',
  'stand up', 'stands up', 'stood up', 'standing up',
  'calm down', 'calms down', 'calmed down',
  'slow down', 'slows down', 'slowed down',
  'hold on', 'holds on', 'held on',
  'carry on', 'carries on', 'carried on',
  'put on', 'puts on', 'putting on',
  'put off', 'puts off', 'putting off',
  'put away', 'puts away', 'putting away',
  'put down', 'puts down', 'putting down',
  'take off', 'takes off', 'took off', 'taking off',
  'take out', 'takes out', 'took out', 'taking out',
  'take care', 'takes care', 'took care', 'taking care',
  'take over', 'takes over', 'took over', 'taking over',
  'run out', 'runs out', 'ran out', 'running out',
  'run into', 'runs into', 'ran into', 'running into',
  'run away', 'runs away', 'ran away', 'running away',
  'work out', 'works out', 'worked out', 'working out',
  'make sure', 'makes sure', 'made sure', 'making sure',
  'make up', 'makes up', 'made up', 'making up',
  'make sense', 'makes sense', 'made sense',
  'break down', 'breaks down', 'broke down', 'breaking down',
  'show up', 'shows up', 'showed up', 'showing up',
  'end up', 'ends up', 'ended up', 'ending up',
  'catch up', 'catches up', 'caught up', 'catching up',
  'set up', 'sets up', 'set up', 'setting up',
  'hurry up', 'hurries up', 'hurried up',
  'sign up', 'signs up', 'signed up', 'signing up',
  'sign in', 'signs in', 'signed in', 'signing in',
  'log in', 'logs in', 'logged in', 'logging in',
  'log out', 'logs out', 'logged out', 'logging out',
  'pay for', 'pays for', 'paid for', 'paying for',
  'wait for', 'waits for', 'waited for', 'waiting for',
  'belong to', 'belongs to', 'belonged to',
  'burst out', 'bursts out', 'bursting out',
  // Common everyday collocations & idioms
  'want to', 'going to', 'have to', 'has to', 'had to',
  'need to', 'used to', 'able to', 'supposed to', 'trying to', 'about to',
  'of course', 'at least', 'right now', 'kind of', 'sort of', 'a lot',
  'no worries', 'for sure', 'in fact', 'on time', 'in time', 'at all',
  'each other', 'so far', 'by mistake', 'at first', 'no way',
  'excuse me', 'thank you', 'sounds good', 'good luck', 'too much',
  'too many', 'how about', 'what about', 'over there', 'right here',
  'not yet', 'just now', 'as well',
]);

function normalizeSpeakToken(raw: string): string {
  return raw.toLowerCase().replace(/’/g, "'");
}

/**
 * Splits a plain English segment into clickable words and natural 2-3 word phrases/phrasal verbs
 * while preserving exact whitespace and punctuation for lossless rendering.
 */
export function splitPlainIntoSpeakableParts(
  plainText: string
): PlainSpeakablePart[] {
  if (!plainText) return [];

  const rawTokens: Array<
    | { isWord: true; text: string; norm: string; hasLetters: boolean }
    | { isWord: false; text: string; isSpace: boolean }
  > = [];

  const regex = /[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(plainText)) !== null) {
    if (match.index > cursor) {
      const sep = plainText.slice(cursor, match.index);
      rawTokens.push({ isWord: false, text: sep, isSpace: /^[ \t]+$/.test(sep) });
    }
    const word = match[0];
    rawTokens.push({
      isWord: true,
      text: word,
      norm: normalizeSpeakToken(word),
      hasLetters: /[A-Za-z]/.test(word),
    });
    cursor = match.index + word.length;
  }
  if (cursor < plainText.length) {
    const tail = plainText.slice(cursor);
    rawTokens.push({ isWord: false, text: tail, isSpace: /^[ \t]+$/.test(tail) });
  }

  const result: PlainSpeakablePart[] = [];
  let i = 0;
  while (i < rawTokens.length) {
    const cur = rawTokens[i];
    if (!cur.isWord || !cur.hasLetters) {
      result.push({ kind: 'separator', text: cur.text });
      i += 1;
      continue;
    }

    // Try natural 3-word phrase: word + space + word + space + word
    const sp1 = rawTokens[i + 1];
    const w2 = rawTokens[i + 2];
    const sp2 = rawTokens[i + 3];
    const w3 = rawTokens[i + 4];
    if (
      sp1 && !sp1.isWord && sp1.isSpace &&
      w2 && w2.isWord && w2.hasLetters &&
      sp2 && !sp2.isWord && sp2.isSpace &&
      w3 && w3.isWord && w3.hasLetters
    ) {
      const tri = `${cur.norm} ${w2.norm} ${w3.norm}`;
      if (NATURAL_THREE_WORD_PHRASES.has(tri)) {
        const text = `${cur.text}${sp1.text}${w2.text}${sp2.text}${w3.text}`;
        result.push({
          kind: 'chunk',
          text,
          speakText: `${cur.text} ${w2.text} ${w3.text}`,
          isMultiWord: true,
        });
        i += 5;
        continue;
      }
    }

    // Try natural 2-word phrase: word + space + word
    if (sp1 && !sp1.isWord && sp1.isSpace && w2 && w2.isWord && w2.hasLetters) {
      const bi = `${cur.norm} ${w2.norm}`;
      if (NATURAL_TWO_WORD_PHRASES.has(bi)) {
        const text = `${cur.text}${sp1.text}${w2.text}`;
        result.push({
          kind: 'chunk',
          text,
          speakText: `${cur.text} ${w2.text}`,
          isMultiWord: true,
        });
        i += 3;
        continue;
      }
    }

    result.push({
      kind: 'chunk',
      text: cur.text,
      speakText: cur.text,
      isMultiWord: false,
    });
    i += 1;
  }

  return result;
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
