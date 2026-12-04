import { Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MistakeCategory, MistakeRecord } from '../../../src/domain/types';
import type { DesktopBootstrapState } from '../types/ipc';

interface MistakesViewProps {
  bootstrap: DesktopBootstrapState;
  onStartDrill: (mistakeId: number) => void;
}

export function MistakesView({ bootstrap, onStartDrill }: MistakesViewProps) {
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [catFilter, setCatFilter] = useState<'all' | MistakeCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'due' | 'active' | 'resolved' | 'all'>('active');

  useEffect(() => {
    void window.tutorApi.listMistakes().then(setMistakes);
  }, [bootstrap.mistakeCounts.total, bootstrap.mistakeCounts.active]);

  const nowIso = new Date().toISOString();
  const filtered = mistakes.filter((m) => {
    if (catFilter !== 'all' && m.category !== catFilter) return false;
    if (statusFilter === 'active') return !m.resolved;
    if (statusFilter === 'resolved') return m.resolved;
    if (statusFilter === 'due') return !m.resolved && m.next_review_date <= nowIso;
    return true;
  });

  return (
    <div className="view-scroll stack-md">
      <div>
        <h2>Banco de Errores SRS</h2>
        <div className="muted small">
          Activos: {bootstrap.mistakeCounts.active} · Pendientes hoy:{' '}
          {bootstrap.mistakeCounts.due} · Superados: {bootstrap.mistakeCounts.resolved}
        </div>
      </div>

      <div className="chips-row">
        {(
          [
            ['due', 'Pendientes hoy'],
            ['active', 'Activos'],
            ['resolved', 'Resueltos'],
            ['all', 'Todos'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={`filter-pill ${statusFilter === val ? 'active' : ''}`}
            onClick={() => setStatusFilter(val)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="chips-row">
        {(
          [
            ['all', 'Todas categorías'],
            ['grammar', 'Gramática'],
            ['pronunciation', 'Pronunciación'],
            ['vocabulary', 'Vocabulario'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={`filter-pill ${catFilter === val ? 'active' : ''}`}
            onClick={() => setCatFilter(val)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card muted small">
          No hay errores en este filtro. ¡Sigue practicando con el tutor!
        </div>
      ) : (
        <div className="stack-sm">
          {filtered.map((m) => (
            <div key={m.id} className="card stack-xs">
              <div className="row-between">
                <span className="badge badge-info">
                  {m.category.toUpperCase()} · Visto {m.times_seen}x · SRS{' '}
                  {m.srs_interval_days}d
                </span>
                <span
                  className={`badge ${m.resolved ? 'badge-ok' : 'badge-warn'}`}
                >
                  {m.resolved
                    ? 'Superado (3/3)'
                    : `Racha ${m.consecutive_correct}/3`}
                </span>
              </div>
              <div className="corr-old">Dijiste: “{m.user_said}”</div>
              <div className="corr-new">Correcto: “{m.corrected}”</div>
              <div className="corr-native">
                Nativo: “{m.natural_native_version}”
              </div>
              <div className="muted small">{m.explanation_es}</div>
              <div className="row-between">
                <span className="muted tiny">
                  Próximo repaso: {m.next_review_date.slice(0, 10)}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onStartDrill(m.id)}
                >
                  <Zap size={14} /> Practicar este error ahora
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
