import { Sparkles, Volume2, X } from 'lucide-react';
import type { ExplainAnswerResponse } from '../../../src/domain/tutorSchemas';

interface ExplainAnswerPanelProps {
  explanation: ExplainAnswerResponse;
  onSpeakNatural?: (text: string) => void;
  onClose?: () => void;
}

function verdictBadge(verdict: ExplainAnswerResponse['verdict_badge']) {
  switch (verdict) {
    case 'natural':
      return { cls: 'badge badge-ok', label: 'Suena natural' };
    case 'almost':
      return { cls: 'badge badge-warn', label: 'Casi perfecto' };
    default:
      return { cls: 'badge badge-warn', label: 'Conviene corregir' };
  }
}

export function ExplainAnswerPanel({
  explanation,
  onSpeakNatural,
  onClose,
}: ExplainAnswerPanelProps) {
  const badge = verdictBadge(explanation.verdict_badge);

  return (
    <div className="explain-panel">
      <div className="row-between">
        <div className="row gap-xs">
          <Sparkles size={14} color="var(--accent-text)" />
          <strong className="small">Explicación de tu respuesta</strong>
          <span className={badge.cls}>{badge.label}</span>
        </div>
        {onClose ? (
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={14} />
          </button>
        ) : null}
      </div>

      <div className="small" style={{ color: 'var(--text-neutral)' }}>
        {explanation.summary_es}
      </div>

      <div className="explain-native-box">
        <div className="tiny muted">Versión natural recomendada:</div>
        <div className="row-between gap-sm">
          <strong className="small" style={{ color: 'var(--success)' }}>
            “{explanation.natural_version_en}”
          </strong>
          {onSpeakNatural ? (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => onSpeakNatural(explanation.natural_version_en)}
            >
              <Volume2 size={13} /> Escuchar
            </button>
          ) : null}
        </div>
      </div>

      {explanation.breakdown.length > 0 ? (
        <div className="stack-xs">
          {explanation.breakdown.map((item, idx) => (
            <div key={idx} className="explain-breakdown-row">
              <div className="tiny">
                <span style={{ color: 'var(--warning)' }}>{item.phrase}</span>
                {' → '}
                <strong style={{ color: 'var(--success)' }}>
                  {item.better_way}
                </strong>
              </div>
              <div className="tiny muted">{item.reason_es}</div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="tiny" style={{ color: 'var(--accent-text)' }}>
        💡 {explanation.tip_es}
      </div>
    </div>
  );
}
