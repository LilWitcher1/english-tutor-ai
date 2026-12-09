import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  buildBotTextSegments,
  buildUserTextSegments,
  splitPlainIntoSpeakableParts,
  type VocabHighlightItem,
  type WordCorrectionItem,
} from '../../../src/domain/interactiveText';
import type { TutorCorrection } from '../../../src/domain/tutorSchemas';

/** Dismisses an open tooltip on outside pointerdown or Escape, clearing focus so CSS does not keep it stuck open. */
function useDismissTooltipOnOutsidePointer(
  isOpen: boolean,
  containerRef: RefObject<HTMLSpanElement | null>,
  onDismiss: () => void,
) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!isOpen) return;

    const blurIfInside = () => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        containerRef.current?.contains(active)
      ) {
        active.blur();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        blurIfInside();
        onDismissRef.current();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        blurIfInside();
        onDismissRef.current();
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, containerRef]);
}

interface InteractiveBotTextProps {
  text: string;
  vocabHighlights?: readonly VocabHighlightItem[] | null;
  extraGlossary?: readonly { phrase: string; translationEs: string; noteEs?: string }[] | null;
  onSpeakPhrase?: (phrase: string) => void;
}

export function InteractiveBotText({
  text,
  vocabHighlights,
  extraGlossary,
  onSpeakPhrase,
}: InteractiveBotTextProps) {
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openWrapRef = useRef<HTMLSpanElement | null>(null);
  const segments = buildBotTextSegments(text, vocabHighlights, extraGlossary);

  useDismissTooltipOnOutsidePointer(pinnedIdx !== null, openWrapRef, () => {
    setPinnedIdx(null);
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const triggerSpeak = (key: string, phrase: string) => {
    if (!onSpeakPhrase) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setSpeakingKey(key);
    timerRef.current = setTimeout(() => {
      setSpeakingKey((prev) => (prev === key ? null : prev));
    }, 900);
    onSpeakPhrase(phrase);
  };

  return (
    <div className="bubble-text">
      {segments.map((seg, idx) => {
        if (seg.kind === 'plain') {
          if (!onSpeakPhrase) {
            return <span key={idx}>{seg.text}</span>;
          }
          const parts = splitPlainIntoSpeakableParts(seg.text);
          return (
            <span key={idx}>
              {parts.map((part, pIdx) => {
                if (part.kind === 'separator') {
                  return <span key={pIdx}>{part.text}</span>;
                }
                const key = `p-${idx}-${pIdx}`;
                const isSpeaking = speakingKey === key;
                return (
                  <button
                    key={pIdx}
                    type="button"
                    className={`speak-word ${part.isMultiWord ? 'is-phrase' : ''} ${
                      isSpeaking ? 'is-speaking' : ''
                    }`}
                    title={`Escuchar "${part.speakText}"`}
                    aria-label={`Escuchar pronunciación de ${part.speakText}`}
                    onClick={() => {
                      setPinnedIdx(null);
                      triggerSpeak(key, part.speakText);
                    }}
                  >
                    {part.text}
                  </button>
                );
              })}
            </span>
          );
        }
        const isPinned = pinnedIdx === idx;
        const vocabKey = `v-${idx}`;
        const isSpeaking = speakingKey === vocabKey;
        return (
          <span
            key={idx}
            ref={isPinned ? openWrapRef : null}
            className={`interactive-token-wrap ${isPinned ? 'is-open' : ''}`}
          >
            <button
              type="button"
              className={`vocab-word ${isSpeaking ? 'is-speaking' : ''}`}
              onClick={(e) => {
                if (isPinned) {
                  setPinnedIdx(null);
                  e.currentTarget.blur();
                } else {
                  setPinnedIdx(idx);
                  triggerSpeak(vocabKey, seg.text);
                }
              }}
              aria-label={`Traducción de ${seg.text}: ${seg.translationEs}`}
            >
              {seg.text}
            </button>
            <span className="word-tooltip" role="tooltip">
              <span
                className="word-tooltip-title"
                style={onSpeakPhrase ? { cursor: 'pointer' } : undefined}
                onClick={
                  onSpeakPhrase
                    ? () => triggerSpeak(vocabKey, seg.text)
                    : undefined
                }
              >
                {onSpeakPhrase ? <Volume2 size={12} style={{ marginRight: 4, verticalAlign: '-2px' }} /> : null}
                {seg.translationEs}
              </span>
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
  const openWrapRef = useRef<HTMLSpanElement | null>(null);
  const segments = buildUserTextSegments(text, wordCorrections, corrections);

  useDismissTooltipOnOutsidePointer(pinnedIdx !== null, openWrapRef, () => {
    setPinnedIdx(null);
  });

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
            ref={isPinned ? openWrapRef : null}
            className={`interactive-token-wrap ${isPinned ? 'is-open' : ''}`}
          >
            <button
              type="button"
              className="wrong-word"
              onClick={(e) => {
                if (isPinned) {
                  setPinnedIdx(null);
                  e.currentTarget.blur();
                } else {
                  setPinnedIdx(idx);
                }
              }}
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
