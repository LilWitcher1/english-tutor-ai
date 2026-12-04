import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ExternalLink,
  HelpCircle,
  KeyRound,
  PlusCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { EnvSource, EnvStatus } from '../../../src/config/envCore';
import {
  API_KEY_GUIDE_FAQ,
  API_KEY_GUIDE_STEPS,
  API_KEY_GUIDE_SUMMARY,
  GOOGLE_AI_STUDIO_APIKEY_URL,
} from '../../../src/content/apiKeyGuide';

interface ApiKeyManagerCardProps {
  envStatus: EnvStatus;
  compact?: boolean;
  onUpdated?: () => void;
}

function sourceLabel(source: EnvSource): string {
  switch (source) {
    case 'secure_store':
      return 'Cifrada en Windows (DPAPI)';
    case 'process_env':
      return 'Archivo .env local';
    case 'expo_extra':
      return 'Integrada';
    default:
      return 'Sin configurar';
  }
}

export function ApiKeyManagerCard({
  envStatus,
  compact = false,
  onUpdated,
}: ApiKeyManagerCardProps) {
  const [freeDraft, setFreeDraft] = useState('');
  const [paidDraft, setPaidDraft] = useState('');
  const [showFree, setShowFree] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [guideExpanded, setGuideExpanded] = useState(!compact);
  const [faqOpen, setFaqOpen] = useState(false);
  const [showPaidField, setShowPaidField] = useState(envStatus.paid.configured);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const hasDeviceKeys =
    envStatus.free.source === 'secure_store' ||
    envStatus.paid.source === 'secure_store';

  const handleSave = async () => {
    if (busy) return;
    const f = freeDraft.trim();
    const p = paidDraft.trim();
    if (!f && !p) {
      setFeedback({
        kind: 'err',
        text: 'Pega al menos tu clave gratuita o de pago antes de guardar.',
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await window.tutorApi.saveApiKeys({
        freeKey: f ? f : undefined,
        paidKey: p ? p : undefined,
      });
      setFreeDraft('');
      setPaidDraft('');
      setFeedback({
        kind: 'ok',
        text: '✅ Clave guardada cifrada en Windows (DPAPI).',
      });
      onUpdated?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearSlot = async (slot: 'free' | 'paid') => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await window.tutorApi.saveApiKeys(
        slot === 'free' ? { freeKey: null } : { paidKey: null }
      );
      setFeedback({
        kind: 'ok',
        text:
          slot === 'free'
            ? 'Clave Free eliminada del almacenamiento cifrado.'
            : 'Clave Paid eliminada del almacenamiento cifrado.',
      });
      onUpdated?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo borrar.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await window.tutorApi.clearApiKeys();
      setFreeDraft('');
      setPaidDraft('');
      setFeedback({
        kind: 'ok',
        text: 'Claves borradas de este PC.',
      });
      onUpdated?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo limpiar.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack-sm">
      <div className="row gap-sm">
        <KeyRound size={18} color="var(--accent-text)" />
        <h3>Clave de Gemini (Tu cuenta Google)</h3>
      </div>

      <div className="key-status-box">
        <div className="row-between gap-sm">
          <div>
            <div className="small">
              <strong>
                Clave gratuita (recomendada){' '}
                {envStatus.paid.configured ? '· Opcional' : ''}
              </strong>
            </div>
            <div className="mono tiny muted">
              {envStatus.free.maskedKey ?? 'No configurada'} ·{' '}
              {sourceLabel(envStatus.free.source)}
            </div>
          </div>
          <span
            className={`badge ${
              envStatus.free.configured ? 'badge-ok' : 'badge-warn'
            }`}
          >
            {envStatus.free.configured ? 'Activa' : 'Pendiente'}
          </span>
        </div>

        <hr className="divider" />

        <div className="row-between gap-sm">
          <div>
            <div className="small">
              <strong>Clave de pago (opcional)</strong>
            </div>
            <div className="mono tiny muted">
              {envStatus.paid.maskedKey ?? 'No configurada'} ·{' '}
              {sourceLabel(envStatus.paid.source)}
            </div>
          </div>
          <span
            className={`badge ${
              envStatus.paid.configured ? 'badge-ok' : 'badge-info'
            }`}
          >
            {envStatus.paid.configured ? 'Activa' : 'Opcional'}
          </span>
        </div>
      </div>

      {!guideExpanded ? (
        <button
          type="button"
          className="guide-toggle-btn"
          onClick={() => setGuideExpanded(true)}
        >
          <span className="row gap-sm">
            <HelpCircle size={16} />
            <span>¿Primera vez? Ver guía paso a paso (gratis)</span>
          </span>
          <ChevronDown size={16} />
        </button>
      ) : (
        <div className="guide-box stack-sm">
          <div className="guide-header">
            <strong className="small">{API_KEY_GUIDE_SUMMARY.title}</strong>
            <span className="badge badge-ok">{API_KEY_GUIDE_SUMMARY.badge}</span>
          </div>

          <div className="muted tiny">{API_KEY_GUIDE_SUMMARY.intro}</div>

          <div className="guide-step-list">
            {API_KEY_GUIDE_STEPS.map((item) => (
              <div key={item.step} className="guide-step">
                <span className="guide-step-num">{item.step}</span>
                <div className="guide-step-body">
                  <div className="small">
                    <strong>{item.title}</strong>
                  </div>
                  <div className="muted tiny">{item.body}</div>
                  {item.tip ? (
                    <div className="muted tiny">💡 {item.tip}</div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                void window.tutorApi.openExternalUrl(GOOGLE_AI_STUDIO_APIKEY_URL)
              }
            >
              <ExternalLink size={14} /> Abrir Google AI Studio
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() =>
                void window.tutorApi.openExternalUrl(GOOGLE_AI_STUDIO_APIKEY_URL)
              }
            >
              aistudio.google.com/apikey
            </button>
          </div>

          <hr className="divider" />

          <button
            type="button"
            className="guide-faq-toggle"
            onClick={() => setFaqOpen((prev) => !prev)}
          >
            <span>Dudas frecuentes y ayuda</span>
            {faqOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {faqOpen ? (
            <div className="guide-faq-list">
              {API_KEY_GUIDE_FAQ.map((faq) => (
                <div key={faq.question} className="guide-faq-item">
                  <div className="small">
                    <strong>{faq.question}</strong>
                  </div>
                  <div className="muted tiny">{faq.answer}</div>
                </div>
              ))}
            </div>
          ) : null}

          {compact ? (
            <button
              type="button"
              className="btn-link"
              style={{ alignSelf: 'center', color: 'var(--muted)' }}
              onClick={() => setGuideExpanded(false)}
            >
              Ocultar guía
            </button>
          ) : null}
        </div>
      )}

      <div className="field-group">
        <div className="row-between">
          <label className="small muted">
            {envStatus.free.configured
              ? 'Cambiar clave gratuita (recomendada)'
              : 'Pega aquí tu clave gratuita (recomendada)'}
          </label>
          {envStatus.free.source === 'secure_store' ? (
            <button
              type="button"
              className="btn-link-warn"
              disabled={busy}
              onClick={() => void handleClearSlot('free')}
            >
              Quitar Free
            </button>
          ) : null}
        </div>
        <div className="input-wrap">
          <input
            type={showFree ? 'text' : 'password'}
            className="input mono"
            value={freeDraft}
            onChange={(e) => setFreeDraft(e.target.value)}
            placeholder="AIzaSy... o AQ...."
          />
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowFree((v) => !v)}
          >
            {showFree ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      {showPaidField || envStatus.paid.configured ? (
        <div className="field-group">
          <div className="row-between">
            <label className="small muted">
              Clave de pago (opcional · respaldo 429)
            </label>
            {envStatus.paid.source === 'secure_store' ? (
              <button
                type="button"
                className="btn-link-warn"
                disabled={busy}
                onClick={() => void handleClearSlot('paid')}
              >
                Quitar Paid
              </button>
            ) : null}
          </div>
          <div className="input-wrap">
            <input
              type={showPaid ? 'text' : 'password'}
              className="input mono"
              value={paidDraft}
              onChange={(e) => setPaidDraft(e.target.value)}
              placeholder="Opcional: AIzaSy... o AQ...."
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowPaid((v) => !v)}
            >
              {showPaid ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn-link"
          onClick={() => setShowPaidField(true)}
        >
          <PlusCircle size={14} /> ¿Tienes una clave de pago opcional? (Avanzado)
        </button>
      )}

      <div className="row gap-sm">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void handleSave()}
        >
          <ShieldCheck size={16} />
          {busy ? 'Guardando...' : 'Guardar en este PC'}
        </button>

        {hasDeviceKeys ? (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void handleClearAll()}
          >
            <Trash2 size={15} /> Borrar guardadas
          </button>
        ) : null}
      </div>

      {feedback ? (
        <div
          className="small"
          style={{
            color:
              feedback.kind === 'ok' ? 'var(--success)' : 'var(--danger)',
          }}
        >
          {feedback.text}
        </div>
      ) : null}
    </div>
  );
}
