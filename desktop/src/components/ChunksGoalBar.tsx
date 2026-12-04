import { CheckCircle2, ChevronDown, ChevronUp, Layers, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { CHUNK_GOAL_TARGET } from '../../../src/domain/acquisitionHelpers';
import type { SessionChunkItem } from '../../../src/domain/tutorSchemas';

interface ChunksGoalBarProps {
  chunks: readonly SessionChunkItem[];
  usedChunks: readonly string[];
  onPlayExample?: (text: string) => void;
}

export function ChunksGoalBar({
  chunks,
  usedChunks,
  onPlayExample,
}: ChunksGoalBarProps) {
  const [expanded, setExpanded] = useState(true);
  const [inspectedIdx, setInspectedIdx] = useState<number | null>(null);

  if (chunks.length === 0) return null;

  const usedCount = chunks.filter((c) => usedChunks.includes(c.chunk)).length;
  const goalMet = usedCount >= CHUNK_GOAL_TARGET;

  return (
    <div className="chunks-bar">
      <button
        type="button"
        className="chunks-header"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="row gap-sm">
          {goalMet ? (
            <CheckCircle2 size={15} color="var(--success)" />
          ) : (
            <Layers size={15} color="var(--accent-text)" />
          )}
          <strong className="small">
            Chunks reales ({usedCount}/{chunks.length})
          </strong>
        </div>
        <div className="row gap-xs">
          {goalMet ? (
            <span className="badge badge-ok">¡Meta!</span>
          ) : (
            <span className="muted tiny">Meta: ≥ {CHUNK_GOAL_TARGET}</span>
          )}
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </div>
      </button>

      {expanded ? (
        <div className="chunks-body">
          <div className="chips-row">
            {chunks.map((item, idx) => {
              const used = usedChunks.includes(item.chunk);
              const active = inspectedIdx === idx;
              return (
                <button
                  key={`${item.chunk}-${idx}`}
                  type="button"
                  className={`chunk-chip ${used ? 'chunk-chip-used' : ''} ${
                    active ? 'chunk-chip-active' : ''
                  }`}
                  onClick={() =>
                    setInspectedIdx((prev) => (prev === idx ? null : idx))
                  }
                >
                  {used ? '✓ ' : ''}
                  {item.chunk}
                </button>
              );
            })}
          </div>

          {inspectedIdx !== null && chunks[inspectedIdx] ? (
            <div className="chunk-detail">
              <div className="small">
                <strong>ES:</strong> {chunks[inspectedIdx].meaning_es}
              </div>
              <div className="row-between gap-sm">
                <span className="muted small">
                  “{chunks[inspectedIdx].example_en}”
                </span>
                {onPlayExample ? (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() =>
                      onPlayExample(chunks[inspectedIdx].example_en)
                    }
                  >
                    <Volume2 size={14} /> Escuchar
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="muted tiny">
              Haz clic en un bloque para ver su significado y ejemplo nativo.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
