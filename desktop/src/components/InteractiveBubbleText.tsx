import { useState } from 'react';
import {
  buildBotTextSegments,
  buildUserTextSegments,
  type VocabHighlightItem,
  type WordCorrectionItem,
} from '../../../src/domain/interactiveText';
import type { TutorCorrection } from '../../../src/domain/tutorSchemas';

interface InteractiveBotTextProps {
  text: string;
  vocabHighlights?: readonly VocabHighlightItem[] | null;
  extraGlossary?: readonly { phrase: string; translationEs: string; noteEs?: string }[] | null;
}

export function InteractiveBotText({
  text,
  vocabHighlights,
  extraGlossary,
}: InteractiveBotTextProps) {
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const segments = buildBotTextSegments(text, vocabHighlights, extraGlossary);

  return (
    <div className="bubble-text">
      {segments.map((seg, idx) => {
        if (seg.kind === 'plain') {
          return <span key={idx}>{seg.text}</span>;
        }
        const isPinned = pinnedIdx === idx;
        return (
          <span
            key={idx}
            className={`interactive-token-wrap ${isPinned ? 'is-open' : ''}`}
          >
            <button
              type="button"
              className="vocab-word"
              onClick={() => setPinnedIdx(isPinned ? null : idx)}
              aria-label={`Traducción de ${seg.text}: ${seg.translationEs}`}
            >
              {seg.text}
            </button>
            <span className="word-tooltip" role="tooltip">
              <span className="word-tooltip-title">{seg.translationEs}</span>
              {seg.noteEs ? (
                <span className="word-tooltip-sub">{seg.noteEs}</span>
              ) : null}
            </span>
          </span>
        );
      })}
    </div>
  );
}

interface InteractiveUserTextProps {
  text: string;
  wordCorrections?: readonly WordCorrectionItem[] | null;
  corrections?: readonly TutorCorrection[] | null;
}

export function InteractiveUserText({
  text,
  wordCorrections,
  corrections,
}: InteractiveUserTextProps) {
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const segments = buildUserTextSegments(text, wordCorrections, corrections);

  return (
    <div className="bubble-text">
      {segments.map((seg, idx) => {
        if (seg.kind === 'plain') {
          return <span key={idx}>{seg.text}</span>;
        }
        const isPinned = pinnedIdx === idx;
        return (
          <span
            key={idx}
            className={`interactive-token-wrap ${isPinned ? 'is-open' : ''}`}
          >
            <button
              type="button"
              className="wrong-word"
              onClick={() => setPinnedIdx(isPinned ? null : idx)}
              aria-label={`Corrección: ${seg.rightText}`}
            >
              {seg.text}
            </button>
            <span className="word-tooltip word-tooltip-fix" role="tooltip">
              <span className="word-tooltip-kicker">Cómo debería decirse</span>
              <span className="word-tooltip-right">→ {seg.rightText}</span>
              {seg.explanationEs ? (
                <span className="word-tooltip-sub">{seg.explanationEs}</span>
              ) : null}
            </span>
          </span>
        );
      })}
    </div>
  );
}
