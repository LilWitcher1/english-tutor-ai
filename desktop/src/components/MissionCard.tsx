import { Target } from 'lucide-react';
import type { RoleplayMission } from '../../../src/domain/tutorSchemas';

interface MissionCardProps {
  mission: RoleplayMission;
  currentTurn: number;
  maxTurns: number;
}

export function MissionCard({
  mission,
  currentTurn,
  maxTurns,
}: MissionCardProps) {
  const pct = Math.min(100, Math.round((currentTurn / maxTurns) * 100));

  return (
    <div className="mission-card">
      <div className="row-between gap-xs">
        <div className="row gap-xs">
          <Target size={15} color="var(--warning)" />
          <strong className="small" style={{ color: 'var(--warning)' }}>
            Tu misión · {Math.min(currentTurn, maxTurns)}/{maxTurns}
          </strong>
        </div>
        <span className="badge badge-warn">Meta: 80/100</span>
      </div>

      <div className="progress-track" style={{ height: 5 }}>
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, backgroundColor: 'var(--warning)' }}
        />
      </div>

      <div className="small">
        <span className="muted">Personaje:</span> {mission.tutor_persona}
      </div>
      <div className="small" style={{ fontWeight: 600 }}>
        {mission.user_mission_es}
      </div>
      <div className="muted tiny">Objetivo: {mission.success_criteria_es}</div>
    </div>
  );
}
