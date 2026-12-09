import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Play,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type {
  DailyPlan,
  DailyPlanStep,
} from '../../../src/domain/dailyPlanEngine';

interface DailyPlanCardProps {
  plan: DailyPlan;
  onStartStep: (step: DailyPlanStep) => void;
  onToggleStep: (stepId: string) => void;
}

const STEP_TYPE_LABEL: Record<DailyPlanStep['type'], string> = {
  pronunciation: 'Pronunciación',
  mistake_drill: 'Repaso SRS',
  tutor_conversation: 'Conversación',
  shadowing: 'Shadowing',
  roleplay: 'Roleplay',
  story: 'Mini-historia',
  unit_review: 'Repaso unidad',
};

export function DailyPlanCard({
  plan,
  onStartStep,
  onToggleStep,
}: DailyPlanCardProps) {
  const [expanded, setExpanded] = useState(false);

  const progressPct =
    plan.totalCount > 0
      ? Math.round((plan.completedCount / plan.totalCount) * 100)
      : 0;

  return (
    <section
      className="daily-plan-card"
      aria-label="Plan diario personalizado de 10 minutos"
    >
      <div className="daily-plan-header">
        <div className="daily-plan-title-wrap">
          <div className="row gap-xs" style={{ flexWrap: 'wrap' }}>
            <span className="badge badge-info">
              <Sparkles size={11} style={{ marginRight: 4 }} />
              Plan de hoy · ~{plan.totalEstimatedMinutes} min
            </span>
            <span className="badge badge-warn">
              <Clock size={11} style={{ marginRight: 4 }} />
              {plan.allCompleted
                ? 'Completado hoy'
                : `Faltan ${plan.remainingMinutes} min`}
            </span>
            <span className="muted tiny">
              {plan.completedCount}/{plan.totalCount} pasos
            </span>
          </div>
          <div className="muted tiny" style={{ marginTop: 4 }}>
            {plan.summaryReasonEs}
          </div>
        </div>

        <div className="row gap-xs">
          {plan.nextStep ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => onStartStep(plan.nextStep!)}
            >
              <Play size={13} /> Siguiente: {STEP_TYPE_LABEL[plan.nextStep.type]}
            </button>
          ) : null}
          <button
            type="button"
            className="btn-ghost-sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {expanded ? 'Ocultar secuencia' : 'Ver pasos'}
          </button>
        </div>
      </div>

      <div className="progress-track" style={{ marginTop: 8 }}>
        <div
          className="progress-fill"
          style={{
            width: `${progressPct}%`,
            backgroundColor: plan.allCompleted ? 'var(--success)' : 'var(--accent)',
          }}
        />
      </div>

      {!expanded && plan.nextStep ? (
        <div className="daily-plan-next-strip">
          <div style={{ minWidth: 0 }}>
            <strong className="small">
              Paso {plan.nextStep.order}: {plan.nextStep.titleEs}
            </strong>
            <div className="muted tiny">{plan.nextStep.subtitleEs}</div>
          </div>
          <span className="muted tiny" style={{ whiteSpace: 'nowrap' }}>
            ~{plan.nextStep.estimatedMinutes} min
          </span>
        </div>
      ) : null}

      {expanded ? (
        <div className="daily-plan-steps">
          {plan.steps.map((step) => {
            const isNext = plan.nextStep?.id === step.id;
            return (
              <div
                key={step.id}
                className={`daily-step-row ${step.completed ? 'is-done' : ''} ${
                  isNext ? 'is-next' : ''
                }`}
              >
                <button
                  type="button"
                  className="daily-step-check"
                  title={
                    step.completed
                      ? 'Desmarcar este paso'
                      : 'Marcar paso como hecho'
                  }
                  aria-label={`Marcar paso ${step.order} como completado`}
                  onClick={() => onToggleStep(step.id)}
                >
                  {step.completed ? (
                    <CheckCircle2 size={18} color="var(--success)" />
                  ) : (
                    <Circle size={18} color="var(--text-muted)" />
                  )}
                </button>

                <div className="daily-step-body">
                  <div className="row gap-xs" style={{ flexWrap: 'wrap' }}>
                    <span className="badge badge-info">
                      {STEP_TYPE_LABEL[step.type]} · {step.estimatedMinutes} min
                    </span>
                    <strong className="small">{step.titleEs}</strong>
                    {step.autoDetected && step.completed ? (
                      <span className="tiny" style={{ color: 'var(--success)' }}>
                        (Detectado hoy)
                      </span>
                    ) : null}
                  </div>
                  <div className="muted tiny">{step.subtitleEs}</div>
                </div>

                <button
                  type="button"
                  className={isNext ? 'btn btn-primary' : 'btn-ghost-sm'}
                  style={isNext ? { padding: '5px 11px', fontSize: 12 } : undefined}
                  onClick={() => onStartStep(step)}
                >
                  <Play size={12} /> {step.completed ? 'Repetir' : 'Empezar'}
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
