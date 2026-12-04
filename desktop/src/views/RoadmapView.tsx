import { CheckCircle2, Lock, Play, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CEFR_LEVELS, type CEFRLevel, type CurriculumUnit } from '../../../src/domain/types';
import type { DesktopBootstrapState } from '../types/ipc';

interface RoadmapViewProps {
  bootstrap: DesktopBootstrapState;
  onPracticeUnit: (unitId: string) => void;
}

export function RoadmapView({ bootstrap, onPracticeUnit }: RoadmapViewProps) {
  const [units, setUnits] = useState<CurriculumUnit[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<CEFRLevel | 'ALL'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(
    bootstrap.currentUnit?.id ?? null
  );

  useEffect(() => {
    void window.tutorApi.listUnits().then(setUnits);
  }, [bootstrap.currentUnit?.id, bootstrap.stats.mastered]);

  const filtered =
    selectedLevel === 'ALL'
      ? units
      : units.filter((u) => u.cefr_level === selectedLevel);

  return (
    <div className="view-scroll stack-md">
      <div className="row-between">
        <div>
          <h2>Mapa de Progreso A0 → C2</h2>
          <div className="muted small">
            {bootstrap.stats.mastered}/{bootstrap.stats.total} unidades dominadas · Nivel actual:{' '}
            <strong>{bootstrap.profile.cefr_level}</strong>
          </div>
        </div>
      </div>

      <div className="chips-row">
        <button
          type="button"
          className={`filter-pill ${selectedLevel === 'ALL' ? 'active' : ''}`}
          onClick={() => setSelectedLevel('ALL')}
        >
          Todas (70)
        </button>
        {CEFR_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            className={`filter-pill ${selectedLevel === lvl ? 'active' : ''}`}
            onClick={() => setSelectedLevel(lvl)}
          >
            {lvl} ({bootstrap.stats.byLevel[lvl].mastered}/
            {bootstrap.stats.byLevel[lvl].total})
          </button>
        ))}
      </div>

      <div className="stack-sm">
        {filtered.map((unit) => {
          const isOpen = expandedId === unit.id;
          const isMastered = unit.status === 'mastered';
          const isInProgress = unit.status === 'in_progress';
          const isLocked = unit.status === 'locked';

          return (
            <div
              key={unit.id}
              className={`unit-card ${isInProgress ? 'unit-active' : ''} ${
                isMastered ? 'unit-done' : ''
              }`}
            >
              <button
                type="button"
                className="unit-header"
                onClick={() => setExpandedId(isOpen ? null : unit.id)}
              >
                <div className="row gap-sm">
                  {isMastered ? (
                    <CheckCircle2 size={18} color="var(--success)" />
                  ) : isInProgress ? (
                    <Sparkles size={18} color="var(--accent)" />
                  ) : (
                    <Lock size={17} color="var(--muted)" />
                  )}
                  <div style={{ textAlign: 'left' }}>
                    <div className="small">
                      <strong>
                        {unit.id} · {unit.title}
                      </strong>
                    </div>
                    <div className="muted tiny">{unit.speaking_scenario}</div>
                  </div>
                </div>
                <span className="badge badge-info">{unit.mastery_score}/100</span>
              </button>

              {isOpen ? (
                <div className="unit-details stack-xs">
                  <div className="small">
                    <strong>Gramática:</strong> {unit.grammar_focus}
                  </div>
                  <div className="small">
                    <strong>Fonética:</strong> {unit.phonetics_focus}
                  </div>
                  <div className="small">
                    <strong>Vocabulario:</strong> {unit.vocabulary_target.join(', ')}
                  </div>
                  <div className="small">
                    <strong>Misión final:</strong> {unit.mini_challenge_prompt}
                  </div>
                  {!isLocked ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onPracticeUnit(unit.id)}
                    >
                      <Play size={14} />{' '}
                      {isMastered ? 'Repasar esta unidad' : 'Practicar ahora'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
