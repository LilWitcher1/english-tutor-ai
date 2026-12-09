import {
  ArrowRight,
  BookOpen,
  Calendar,
  Compass,
  Flame,
  Map as MapIcon,
  MessageCircle,
  Mic,
  Moon,
  Play,
  Sliders,
  Sparkles,
  Sun,
  Users,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { SavedRoleplaySession } from '../../../src/db/repositories/roleplaySessionRepo';
import { getAvatarStyleMeta } from '../../../src/domain/avatarConfig';
import type { DailyPlanStep } from '../../../src/domain/dailyPlanEngine';
import {
  getLearningGoalMeta,
  LEARNING_GOAL_OPTIONS,
  rankRoleplayScenariosForGoal,
} from '../../../src/domain/learningGoals';
import {
  ROLEPLAY_SCENARIOS,
  type RoleplayScenario,
} from '../../../src/domain/roleplayScenarios';
import type { LearningGoal } from '../../../src/domain/types';
import { DailyPlanCard } from '../components/DailyPlanCard';
import { DesktopAvatar } from '../components/DesktopAvatar';
import { RoleplayCharacterIcon } from '../components/RoleplayCharacterIcon';
import type { DesktopBootstrapState } from '../types/ipc';

interface HomeViewProps {
  bootstrap: DesktopBootstrapState;
  onBootstrapChange: (next: DesktopBootstrapState) => void;
  onStartDailyStep: (step: DailyPlanStep) => void;
  onOpenTutor: () => void;
  onOpenRoleplay: (scenarioId?: string) => void;
  onOpenStories: () => void;
  onOpenPronunciation: () => void;
  onOpenRoadmap: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
}

export function HomeView({
  bootstrap,
  onBootstrapChange,
  onStartDailyStep,
  onOpenTutor,
  onOpenRoleplay,
  onOpenStories,
  onOpenPronunciation,
  onOpenRoadmap,
  onOpenHistory,
  onOpenSettings,
}: HomeViewProps) {
  const { profile, currentUnit, stats, mistakeCounts, dailyPlan } = bootstrap;
  const avatarMeta = getAvatarStyleMeta(profile.avatar_style);
  const goalMeta = getLearningGoalMeta(profile.learning_goal);

  const [customScenarios, setCustomScenarios] = useState<RoleplayScenario[]>(
    []
  );
  const [savedRoleplays, setSavedRoleplays] = useState<SavedRoleplaySession[]>(
    []
  );
  const [updatingGoal, setUpdatingGoal] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      window.tutorApi.listCustomRoleplays(),
      window.tutorApi.listRoleplaySessions(),
    ])
      .then(([customs, sessions]) => {
        if (!active) return;
        setCustomScenarios(customs);
        setSavedRoleplays(sessions);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [profile.updated_at]);

  const rankedScenarios = useMemo(
    () =>
      rankRoleplayScenariosForGoal(
        [...customScenarios, ...ROLEPLAY_SCENARIOS],
        profile.learning_goal,
        profile.cefr_level
      ),
    [customScenarios, profile.learning_goal, profile.cefr_level]
  );

  const resumeSession = useMemo(() => {
    const inProgress = savedRoleplays
      .filter((s) => !s.completed && s.messages.length > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (!inProgress) return null;
    const scenario = rankedScenarios.find(
      (r) => r.scenario.id === inProgress.scenarioId
    )?.scenario;
    return scenario ? { scenario, saved: inProgress } : null;
  }, [rankedScenarios, savedRoleplays]);

  const topScenarios = rankedScenarios.slice(0, 3);
  const heroSecondaryLabel = resumeSession
    ? `Retomar: ${resumeSession.scenario.titleEs}`
    : dailyPlan.nextStep
      ? `Plan de hoy: ${dailyPlan.nextStep.titleEs}`
      : 'Explorar roleplays';

  const handleGoalSelect = async (goalId: LearningGoal) => {
    if (updatingGoal || goalId === profile.learning_goal) return;
    setUpdatingGoal(true);
    try {
      const next = await window.tutorApi.updateProfile({
        learning_goal: goalId,
      });
      onBootstrapChange(next);
    } finally {
      setUpdatingGoal(false);
    }
  };

  const handleToggleTheme = async () => {
    const nextTheme = profile.app_theme === 'claro' ? 'oscuro' : 'claro';
    const next = await window.tutorApi.updateProfile({ app_theme: nextTheme });
    onBootstrapChange(next);
  };

  const handleToggleDailyStep = async (stepId: string) => {
    const next = await window.tutorApi.toggleDailyPlanStep({
      dayKey: dailyPlan.dayKey,
      stepId,
    });
    onBootstrapChange(next);
  };

  return (
    <div className="view-scroll">
      <div className="home-stage">
        {/* Top Greeting & Real Status Bar */}
        <header className="home-topbar">
          <div>
            <h1 className="home-greeting">¡Hola! ¿Listo para hablar inglés?</h1>
            <p className="home-subtitle">
              Nivel {profile.cefr_level} · Objetivo: {goalMeta.labelEs} · Unidad{' '}
              {currentUnit?.id ?? 'inicial'}
            </p>
          </div>

          <div className="home-status-pills">
            <span
              className="stitch-streak-pill"
              title="Racha real guardada en SQLite"
            >
              <Flame size={16} />
              <span className="mono">{profile.streak_days} días de racha</span>
            </span>

            <button
              type="button"
              className="stitch-chip"
              onClick={onOpenRoadmap}
              title="Ver progreso del temario A0–C2"
            >
              <Sparkles size={15} color="var(--accent)" />
              <span className="mono">{profile.xp} XP</span>
            </button>

            <button
              type="button"
              className="stitch-chip"
              onClick={() => void handleToggleTheme()}
              title="Cambiar entre estilo Claro y Oscuro"
            >
              {profile.app_theme === 'claro' ? (
                <Moon size={15} />
              ) : (
                <Sun size={15} />
              )}
              <span>{profile.app_theme === 'claro' ? 'Oscuro' : 'Claro'}</span>
            </button>
          </div>
        </header>

        {/* Level & Personal Goal Selector Chips */}
        <section
          aria-label="Nivel y objetivo de aprendizaje"
          className="home-chips-row"
        >
          <button
            type="button"
            className="stitch-chip active"
            onClick={onOpenRoadmap}
          >
            <Compass size={15} />
            <span>Nivel {profile.cefr_level}</span>
          </button>

          {LEARNING_GOAL_OPTIONS.map((goal) => {
            const active = profile.learning_goal === goal.id;
            return (
              <button
                key={goal.id}
                type="button"
                disabled={updatingGoal}
                className={`stitch-chip ${active ? 'active' : ''}`}
                onClick={() => void handleGoalSelect(goal.id)}
              >
                <span>{goal.shortLabelEs}</span>
              </button>
            );
          })}
        </section>

        {/* Hero AI Tutor Card */}
        <section aria-label="Hablar con el tutor IA">
          <article className="home-hero-card">
            <div className="stack-sm">
              <span className="home-hero-eyebrow">
                <Mic size={13} />
                Tutor IA en vivo · {profile.cefr_level} ({profile.base_accent})
              </span>
              <h2 className="home-hero-title">
                Habla con {avatarMeta.name}, tu tutor de inglés
              </h2>
              <p className="home-hero-desc">
                {currentUnit
                  ? `Unidad en curso: ${currentUnit.title}. Practica por voz pulsando para hablar o texto con subtítulos por turno y correcciones reales.`
                  : 'Conversa por voz o texto y recibe guía clara de pronunciación y expresiones naturales al instante.'}
              </p>

              <div className="home-hero-actions">
                <button
                  type="button"
                  className="btn-hero-primary"
                  onClick={onOpenTutor}
                >
                  <Mic size={18} />
                  <span>Hablar con {avatarMeta.name} ahora</span>
                </button>

                <button
                  type="button"
                  className="btn-hero-secondary"
                  onClick={() => {
                    if (resumeSession) {
                      onOpenRoleplay(resumeSession.scenario.id);
                    } else if (dailyPlan.nextStep) {
                      onStartDailyStep(dailyPlan.nextStep);
                    } else {
                      onOpenRoleplay();
                    }
                  }}
                >
                  <Play size={16} />
                  <span>{heroSecondaryLabel}</span>
                </button>
              </div>
            </div>

            <DesktopAvatar
              style={profile.avatar_style}
              state="idle"
              emotion="happy"
              size="hero"
              showMeta={false}
            />
          </article>
        </section>

        {/* Daily Personalized ~10 min Plan */}
        <DailyPlanCard
          plan={dailyPlan}
          onStartStep={onStartDailyStep}
          onToggleStep={(stepId) => void handleToggleDailyStep(stepId)}
        />

        {/* 4 Large Comfortable Mode Buttons */}
        <section aria-label="Elige cómo quieres practicar" className="stack-sm">
          <div className="row-between gap-sm">
            <h3>Elige cómo practicar</h3>
            <span className="muted small mono">
              {dailyPlan.completedCount}/{dailyPlan.totalCount} pasos hoy ·{' '}
              {mistakeCounts.active} pendientes SRS
            </span>
          </div>

          <div className="home-modes-grid">
            <button
              type="button"
              className="home-mode-card"
              onClick={onOpenTutor}
            >
              <div className="home-mode-icon is-primary">
                <MessageCircle size={25} />
              </div>
              <div>
                <div className="home-mode-title">Charla con {avatarMeta.name}</div>
                <div className="home-mode-sub">
                  {currentUnit
                    ? `${currentUnit.id} · ${currentUnit.mastery_score}/100`
                    : 'Conversación guiada y shadowing'}
                </div>
              </div>
            </button>

            <button
              type="button"
              className="home-mode-card"
              onClick={() => onOpenRoleplay()}
            >
              <div className="home-mode-icon is-secondary">
                <Users size={25} />
              </div>
              <div>
                <div className="home-mode-title">Situaciones reales</div>
                <div className="home-mode-sub">
                  {ROLEPLAY_SCENARIOS.length + customScenarios.length} escenas +
                  creador IA
                </div>
              </div>
            </button>

            <button
              type="button"
              className="home-mode-card"
              onClick={onOpenPronunciation}
            >
              <div className="home-mode-icon is-tertiary">
                <Volume2 size={25} />
              </div>
              <div>
                <div className="home-mode-title">Pronunciación y SRS</div>
                <div className="home-mode-sub">
                  {mistakeCounts.active > 0
                    ? `${mistakeCounts.active} errores por reforzar`
                    : 'Rutina guiada de voz y modelo'}
                </div>
              </div>
            </button>

            <button
              type="button"
              className="home-mode-card"
              onClick={onOpenStories}
            >
              <div className="home-mode-icon is-neutral">
                <BookOpen size={25} />
              </div>
              <div>
                <div className="home-mode-title">Mini-historias</div>
                <div className="home-mode-sub">
                  14 historias con audio, quiz y giro
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Recommended Roleplays for Today's Goal */}
        <section
          aria-label="Escenarios recomendados para tu objetivo"
          className="stack-sm"
        >
          <div className="row-between gap-sm">
            <h3>Escenarios recomendados para {goalMeta.shortLabelEs}</h3>
            <button
              type="button"
              className="btn-link"
              onClick={() => onOpenRoleplay()}
            >
              Ver todos los roleplays <ArrowRight size={14} />
            </button>
          </div>

          <div className="home-scenarios-grid">
            {topScenarios.map(({ scenario, recommendedForGoal, matchReasonEs }) => (
              <button
                key={scenario.id}
                type="button"
                className="home-scenario-card"
                onClick={() => onOpenRoleplay(scenario.id)}
              >
                <div className="row-between gap-sm" style={{ width: '100%' }}>
                  <RoleplayCharacterIcon
                    character={scenario.character}
                    size={46}
                  />
                  <div className="row gap-xs">
                    {recommendedForGoal ? (
                      <span className="badge badge-ok">Recomendado</span>
                    ) : null}
                    <ArrowRight size={16} color="var(--muted)" />
                  </div>
                </div>
                <div>
                  <div className="home-mode-title">{scenario.titleEs}</div>
                  <div className="home-mode-sub">
                    {scenario.cefrHint} · {scenario.character.name} ·{' '}
                    {matchReasonEs ?? scenario.category}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Quick Access Strip for CEFR Roadmap, History & Settings */}
        <section className="home-scenarios-grid">
          <button
            type="button"
            className="home-scenario-card"
            onClick={onOpenRoadmap}
          >
            <div className="row-between gap-sm" style={{ width: '100%' }}>
              <div className="row gap-sm">
                <MapIcon size={18} color="var(--accent)" />
                <span className="home-mode-title">Ruta CEFR A0–C2</span>
              </div>
              <span className="badge badge-info">
                {stats.mastered}/{stats.total} uds
              </span>
            </div>
            <div className="home-mode-sub">
              Explora o repasa cualquiera de las {stats.total} unidades del
              currículo.
            </div>
          </button>

          <button
            type="button"
            className="home-scenario-card"
            onClick={onOpenHistory}
          >
            <div className="row-between gap-sm" style={{ width: '100%' }}>
              <div className="row gap-sm">
                <Calendar size={18} color="var(--accent)" />
                <span className="home-mode-title">Historial por días</span>
              </div>
              <ArrowRight size={16} color="var(--muted)" />
            </div>
            <div className="home-mode-sub">
              Consulta conversaciones pasadas, correcciones y traducciones.
            </div>
          </button>

          <button
            type="button"
            className="home-scenario-card"
            onClick={onOpenSettings}
          >
            <div className="row-between gap-sm" style={{ width: '100%' }}>
              <div className="row gap-sm">
                <Sliders size={18} color="var(--accent)" />
                <span className="home-mode-title">Voz Kokoro, claves y tema</span>
              </div>
              <ArrowRight size={16} color="var(--muted)" />
            </div>
            <div className="home-mode-sub">
              Ajusta avatar, subtítulos por turno, copias de seguridad y BYOK.
            </div>
          </button>
        </section>
      </div>
    </div>
  );
}
