import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Target,
  X,
} from 'lucide-react';
import type { ActionableSessionSummary } from '../../../src/domain/types';

interface SessionSummaryModalProps {
  open: boolean;
  summary: ActionableSessionSummary | null;
  errorMessage: string | null;
  busy: boolean;
  onRetryGemini: () => void;
  onSaveLocalFallback: () => void;
  onClose: () => void;
}

export function SessionSummaryModal({
  open,
  summary,
  errorMessage,
  busy,
  onRetryGemini,
  onSaveLocalFallback,
  onClose,
}: SessionSummaryModalProps) {
  if (!open) return null;

  const mins = summary
    ? Math.max(1, Math.round(summary.factual_stats.duration_seconds / 60))
    : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Resumen accionable de la sesión"
    >
      <div className="modal-card stack-md">
        <div className="row-between">
          <div>
            <div className="kicker">CIERRE DE SESIÓN</div>
            <h3 style={{ marginTop: 2 }}>Resumen accionable de tu práctica</h3>
          </div>
          <button
            type="button"
            className="btn-ghost-sm"
            aria-label="Cerrar resumen"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {busy ? (
          <div className="card row gap-sm">
            <Loader2 className="spin" size={18} color="var(--accent)" />
            <span className="small">
              Analizando tus turnos reales para preparar el resumen...
            </span>
          </div>
        ) : null}

        {errorMessage && !busy ? (
          <div className="banner-error stack-sm">
            <div className="row gap-xs">
              <AlertTriangle size={16} />
              <strong>No se pudo generar el resumen con Gemini</strong>
            </div>
            <div className="small">{errorMessage}</div>
            <div className="tiny muted">
              Tus turnos siguen intactos. Puedes reintentar con IA o guardar un
              resumen local basado en los errores y turnos registrados.
            </div>
            <div className="row gap-sm">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onRetryGemini}
              >
                <RefreshCw size={14} /> Reintentar con Gemini
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onSaveLocalFallback}
              >
                Guardar resumen local
              </button>
            </div>
          </div>
        ) : null}

        {summary && !busy ? (
          <div className="stack-sm">
            <div className="row gap-xs" style={{ flexWrap: 'wrap' }}>
              <span className="badge badge-info">
                {summary.source === 'gemini'
                  ? 'Resumen validado con Gemini'
                  : 'Resumen local sin IA'}
              </span>
              <span className="badge badge-warn">
                {summary.factual_stats.user_turns_count} intervenciones tuyas ·{' '}
                {mins} min
              </span>
              <span className="badge badge-ok">
                {summary.factual_stats.mistakes_logged_count} correcciones
                registradas
              </span>
            </div>

            <div className="card small">{summary.summary_text}</div>

            {summary.strengths_es.length > 0 ? (
              <div className="summary-section summary-ok">
                <div className="row gap-xs summary-title">
                  <CheckCircle2 size={15} color="var(--success)" />
                  <strong>Qué hiciste bien</strong>
                </div>
                <ul className="summary-list">
                  {summary.strengths_es.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {summary.improvements_es.length > 0 ? (
              <div className="summary-section summary-improve">
                <div className="row gap-xs summary-title">
                  <Target size={15} color="var(--warning)" />
                  <strong>Aspectos concretos para mejorar</strong>
                </div>
                <ul className="summary-list">
                  {summary.improvements_es.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {summary.review_items.length > 0 ? (
              <div className="summary-section summary-review">
                <div className="row gap-xs summary-title">
                  <BookMarked size={15} color="var(--accent-text)" />
                  <strong>Errores o expresiones para repasar</strong>
                </div>
                <div className="stack-xs">
                  {summary.review_items.map((rev, idx) => (
                    <div key={idx} className="summary-review-item">
                      <strong>{rev.item}</strong>
                      <div className="muted tiny">{rev.reason_es}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="summary-section summary-next">
              <div className="row gap-xs summary-title">
                <ArrowRight size={15} color="var(--accent)" />
                <strong>Recomendación para la próxima sesión</strong>
              </div>
              <div className="small">{summary.next_session_recommendation_es}</div>
            </div>
          </div>
        ) : null}

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
