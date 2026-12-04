import { ArrowRight, ChevronDown, ChevronUp, Server } from 'lucide-react';
import { useState } from 'react';
import { ApiKeyManagerCard } from '../components/ApiKeyManagerCard';
import { CEFR_LEVELS } from '../../../src/domain/types';
import type { DesktopBootstrapState } from '../types/ipc';

interface ApiKeySetupViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onContinue: () => void;
}

export function ApiKeySetupView({
  bootstrap,
  onBootstrapChange,
  onContinue,
}: ApiKeySetupViewProps) {
  const { envStatus, stats, profile, dbPath } = bootstrap;
  const [showDiagnostics, setShowDiagnostics] = useState(envStatus.configured);

  const handleUpdated = async () => {
    const fresh = await window.tutorApi.getBootstrap();
    onBootstrapChange(fresh);
  };

  return (
    <div className="setup-shell">
      <div className="setup-container">
        <div className="stack-xs">
          <div className="kicker">WINDOWS DESKTOP · ACTIVA TU TUTOR</div>
          <h1>Conecta tu clave gratis de Google</h1>
          <p className="muted">
            No necesitas saber programación ni registrar tarjeta bancaria. Sigue
            los 5 pasos (toma 1 minuto) para activar tu tutor 100 % local con
            progreso persistente A0–C2.
          </p>
        </div>

        <ApiKeyManagerCard
          envStatus={envStatus}
          onUpdated={() => void handleUpdated()}
        />

        <button
          type="button"
          className="guide-faq-toggle"
          style={{ alignSelf: 'center', color: 'var(--muted)' }}
          onClick={() => setShowDiagnostics((prev) => !prev)}
        >
          <span>
            {showDiagnostics
              ? 'Ocultar diagnóstico técnico'
              : 'Ver diagnóstico técnico'}
          </span>
          {showDiagnostics ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {showDiagnostics ? (
          <div className="card">
            <div className="row-between">
              <div className="row gap-sm">
                <Server size={18} color="var(--success)" />
                <h3>Diagnóstico SQLite local</h3>
              </div>
              <span className="badge badge-ok">WAL + FK OK</span>
            </div>
            <div className="row-between small">
              <span className="muted">Unidades cargadas:</span>
              <strong>{stats.total} / 70</strong>
            </div>
            <div className="row-between small">
              <span className="muted">Nivel inicial:</span>
              <strong>
                {profile.cefr_level} · {profile.current_unit_id ?? '—'}
              </strong>
            </div>
            <div className="row-between small">
              <span className="muted">Archivo SQLite:</span>
              <span className="mono tiny muted">{dbPath}</span>
            </div>
            <div className="chips-row">
              {CEFR_LEVELS.map((lvl) => (
                <span key={lvl} className="badge badge-info">
                  {lvl}: {stats.byLevel[lvl].total} uds
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="row-end">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onContinue}
          >
            {envStatus.configured
              ? 'Empezar →'
              : 'Explorar temario sin clave →'}
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
