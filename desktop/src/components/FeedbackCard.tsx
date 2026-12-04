import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type { TutorCorrection } from '../../../src/domain/tutorSchemas';

interface FeedbackCardProps {
  corrections: readonly TutorCorrection[];
  pronunciationTip: string | null;
  ukDifference: string | null;
  connectedSpeechTip: string | null;
  turn8MiniSummary: string | null;
}

export function FeedbackCard({
  corrections,
  pronunciationTip,
  ukDifference,
  connectedSpeechTip,
  turn8MiniSummary,
}: FeedbackCardProps) {
  const [expanded, setExpanded] = useState(true);
  const hasAnything =
    corrections.length > 0 ||
    Boolean(pronunciationTip) ||
    Boolean(ukDifference) ||
    Boolean(connectedSpeechTip) ||
    Boolean(turn8MiniSummary);

  if (!hasAnything) return null;

  return (
    <div className="feedback-card">
      <button
        type="button"
        className="feedback-header"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="badge-row">
          {corrections.length > 0 ? (
            <span className="badge badge-warn">
              {corrections.length}{' '}
              {corrections.length === 1 ? 'corrección' : 'correcciones'}
            </span>
          ) : null}
          {pronunciationTip ? (
            <span className="badge badge-info">Fonética</span>
          ) : null}
          {connectedSpeechTip ? (
            <span className="badge badge-ok">Connected Speech</span>
          ) : null}
          {ukDifference ? <span className="badge badge-info">US vs UK</span> : null}
          {turn8MiniSummary ? (
            <span className="badge badge-info">Resumen Turno 8</span>
          ) : null}
        </div>
        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {expanded ? (
        <div className="feedback-body">
          {corrections.map((corr, idx) => (
            <div key={`${corr.original}-${idx}`} className="feedback-section">
              <div className="feedback-cat">{corr.category.toUpperCase()}</div>
              <div className="corr-old">Dijiste: “{corr.original}”</div>
              <div className="corr-new">Correcto: “{corr.corrected}”</div>
              {corr.native_way && corr.native_way !== corr.corrected ? (
                <div className="corr-native">Nativo: “{corr.native_way}”</div>
              ) : null}
              <div className="muted small">{corr.explanation_es}</div>
            </div>
          ))}

          {pronunciationTip ? (
            <div className="feedback-section">
              <div className="feedback-cat">PRONUNCIACIÓN Y ENTONACIÓN</div>
              <div className="small">{pronunciationTip}</div>
            </div>
          ) : null}

          {connectedSpeechTip ? (
            <div className="feedback-section">
              <div className="feedback-cat">CONNECTED SPEECH (INGLÉS REAL)</div>
              <div className="small">{connectedSpeechTip}</div>
            </div>
          ) : null}

          {ukDifference ? (
            <div className="feedback-section">
              <div className="feedback-cat">DIFERENCIA US VS UK</div>
              <div className="small">{ukDifference}</div>
            </div>
          ) : null}

          {turn8MiniSummary ? (
            <div className="feedback-section">
              <div className="feedback-cat">MINI-RESUMEN DE RONDA</div>
              <div className="small">{turn8MiniSummary}</div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
