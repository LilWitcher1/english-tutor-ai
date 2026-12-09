import {
  AlertCircle,
  BookOpen,
  Calendar,
  Home,
  Languages,
  Loader2,
  Map as MapIcon,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DailyPlanStep } from '../../src/domain/dailyPlanEngine';
import { APP_THEME_CATALOG } from '../../src/theme/themes';
import type { DesktopBootstrapState } from './types/ipc';
import { ApiKeySetupView } from './views/ApiKeySetupView';
import { HistoryView } from './views/HistoryView';
import { HomeView } from './views/HomeView';
import { MistakesView } from './views/MistakesView';
import { PlacementView } from './views/PlacementView';
import { RoadmapView } from './views/RoadmapView';
import { RoleplaysView } from './views/RoleplaysView';
import { SettingsView } from './views/SettingsView';
import { StoriesView } from './views/StoriesView';
import { TutorView } from './views/TutorView';

type TabKey =
  | 'home'
  | 'tutor'
  | 'roleplays'
  | 'stories'
  | 'roadmap'
  | 'mistakes'
  | 'history'
  | 'settings';
type AppScreen = 'setup' | 'placement' | 'main';

export function App() {
  const [bootstrap, setBootstrap] = useState<DesktopBootstrapState | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [screen, setScreen] = useState<AppScreen | null>(null);
  const [tab, setTab] = useState<TabKey>('home');
  const [pendingDrillMistakeId, setPendingDrillMistakeId] = useState<
    number | null
  >(null);
  const [pendingReviewUnitId, setPendingReviewUnitId] = useState<string | null>(
    null
  );
  const [pendingRoleplayId, setPendingRoleplayId] = useState<string | null>(
    null
  );
  const [pendingStoryId, setPendingStoryId] = useState<string | null>(null);
  const [pendingMistakesMode, setPendingMistakesMode] = useState<
    'pronunciation' | 'srs' | null
  >(null);

  useEffect(() => {
    void window.tutorApi
      .getBootstrap()
      .then((state) => {
        setBootstrap(state);
        if (!state.envStatus.configured) {
          setScreen('setup');
        } else if (!state.profile.placement_completed) {
          setScreen('placement');
        } else {
          setScreen('main');
        }
      })
      .catch((err) => {
        setBootError(
          err instanceof Error
            ? err.message
            : 'No se pudo inicializar English Tutor AI en Windows.'
        );
      });
  }, []);

  const activeThemeId = bootstrap?.profile.app_theme ?? 'oscuro';
  useEffect(() => {
    const themeDef = APP_THEME_CATALOG[activeThemeId] ?? APP_THEME_CATALOG.oscuro;
    document.documentElement.dataset.theme = themeDef.id;
    document.documentElement.style.colorScheme = themeDef.mode;
  }, [activeThemeId]);

  if (bootError) {
    return (
      <div className="setup-shell">
        <div className="card">
          <h2 style={{ color: 'var(--danger)' }}>Error de inicio</h2>
          <p className="muted">{bootError}</p>
        </div>
      </div>
    );
  }

  if (!bootstrap || !screen) {
    return (
      <div className="setup-shell">
        <div className="row gap-sm">
          <Loader2 className="spin" size={22} color="var(--accent)" />
          <span>Cargando SQLite local y temario A0–C2...</span>
        </div>
      </div>
    );
  }

  if (screen === 'setup') {
    return (
      <ApiKeySetupView
        bootstrap={bootstrap}
        onBootstrapChange={setBootstrap}
        onContinue={() => {
          if (!bootstrap.envStatus.configured) {
            setTab('roadmap');
            setScreen('main');
          } else if (!bootstrap.profile.placement_completed) {
            setScreen('placement');
          } else {
            setTab('home');
            setScreen('main');
          }
        }}
      />
    );
  }

  if (screen === 'placement') {
    return (
      <PlacementView
        bootstrap={bootstrap}
        onFinished={(next) => {
          setBootstrap(next);
          setTab('home');
          setScreen('main');
        }}
        onSkipToRoadmap={() => {
          setTab('roadmap');
          setScreen('main');
        }}
      />
    );
  }

  const navItems: Array<{
    id: TabKey;
    label: string;
    icon: typeof MessageSquare;
  }> = [
    { id: 'home', label: 'Inicio', icon: Home },
    { id: 'tutor', label: 'Practicar', icon: MessageSquare },
    { id: 'roleplays', label: 'Roleplays', icon: Users },
    { id: 'stories', label: 'Historias', icon: BookOpen },
    { id: 'roadmap', label: 'Mapa A0–C2', icon: MapIcon },
    {
      id: 'mistakes',
      label: `Pronunc. (${bootstrap.mistakeCounts.active})`,
      icon: AlertCircle,
    },
    { id: 'history', label: 'Historial días', icon: Calendar },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  const handleStartDailyStepFromHome = (step: DailyPlanStep) => {
    switch (step.type) {
      case 'pronunciation':
        setPendingMistakesMode('pronunciation');
        setTab('mistakes');
        return;
      case 'mistake_drill':
        if (step.targetParams.mistakeId) {
          setPendingDrillMistakeId(step.targetParams.mistakeId);
          setTab('tutor');
        } else {
          setPendingMistakesMode('srs');
          setTab('mistakes');
        }
        return;
      case 'roleplay':
        setPendingRoleplayId(step.targetParams.scenarioId ?? null);
        setTab('roleplays');
        return;
      case 'story':
        setPendingStoryId(step.targetParams.storyId ?? null);
        setTab('stories');
        return;
      case 'unit_review':
        setPendingReviewUnitId(step.targetParams.unitId ?? null);
        setTab('tutor');
        return;
      case 'shadowing':
      case 'tutor_conversation':
      default:
        setTab('tutor');
    }
  };

  const dailyPct =
    bootstrap.dailyPlan.totalCount > 0
      ? Math.round(
          (bootstrap.dailyPlan.completedCount / bootstrap.dailyPlan.totalCount) *
            100
        )
      : 0;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-box">
          <div className="row-between gap-xs">
            <div className="brand-row">
              <div className="brand-mark">
                <Languages size={20} />
              </div>
              <div>
                <div className="brand-title">English Tutor AI</div>
                <div className="tiny muted">Tu coach diario</div>
              </div>
            </div>
            <button
              type="button"
              className="sidebar-theme-toggle"
              title="Cambiar entre tema Claro y Oscuro"
              onClick={() =>
                void window.tutorApi
                  .updateProfile({
                    app_theme:
                      bootstrap.profile.app_theme === 'claro'
                        ? 'oscuro'
                        : 'claro',
                  })
                  .then(setBootstrap)
              }
            >
              {bootstrap.profile.app_theme === 'claro' ? (
                <Moon size={15} />
              ) : (
                <Sun size={15} />
              )}
            </button>
          </div>
          <div className="row gap-xs" style={{ marginTop: 10 }}>
            <span className="badge badge-info">
              {bootstrap.profile.cefr_level}
            </span>
            <span className="badge badge-warn">{bootstrap.profile.xp} XP</span>
            <span className="badge badge-ok">
              🔥 {bootstrap.profile.streak_days}d
            </span>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-goal-card">
          <div className="row-between gap-xs">
            <strong className="small">Meta diaria</strong>
            <span className="badge badge-ok">
              {bootstrap.dailyPlan.allCompleted
                ? '¡Hecha!'
                : `${bootstrap.dailyPlan.remainingMinutes} min`}
            </span>
          </div>
          <div className="sidebar-goal-track">
            <div
              className="sidebar-goal-fill"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <div className="tiny muted">
            {bootstrap.dailyPlan.completedCount}/{bootstrap.dailyPlan.totalCount}{' '}
            pasos · Unidad <strong>{bootstrap.currentUnit?.id ?? '—'}</strong> (
            {bootstrap.stats.mastered}/{bootstrap.stats.total})
          </div>
        </div>
      </aside>

      <main className="main-pane">
        {tab === 'home' ? (
          <HomeView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onStartDailyStep={handleStartDailyStepFromHome}
            onOpenTutor={() => setTab('tutor')}
            onOpenRoleplay={(scenarioId) => {
              setPendingRoleplayId(scenarioId ?? null);
              setTab('roleplays');
            }}
            onOpenStories={() => setTab('stories')}
            onOpenPronunciation={() => {
              setPendingMistakesMode('pronunciation');
              setTab('mistakes');
            }}
            onOpenRoadmap={() => setTab('roadmap')}
            onOpenHistory={() => setTab('history')}
            onOpenSettings={() => setTab('settings')}
          />
        ) : null}

        {tab === 'tutor' ? (
          <TutorView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            pendingDrillMistakeId={pendingDrillMistakeId}
            pendingReviewUnitId={pendingReviewUnitId}
            onClearPendingLaunch={() => {
              setPendingDrillMistakeId(null);
              setPendingReviewUnitId(null);
            }}
            onOpenRoleplay={(scenarioId) => {
              setPendingRoleplayId(scenarioId ?? null);
              setTab('roleplays');
            }}
            onOpenStory={(storyId) => {
              setPendingStoryId(storyId ?? null);
              setTab('stories');
            }}
            onOpenPronunciation={() => {
              setPendingMistakesMode('pronunciation');
              setTab('mistakes');
            }}
            onOpenSetup={() => setScreen('setup')}
            onOpenPlacement={() => setScreen('placement')}
          />
        ) : null}

        {tab === 'roleplays' ? (
          <RoleplaysView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onOpenSetup={() => setScreen('setup')}
            initialScenarioId={pendingRoleplayId}
            onClearInitialScenario={() => setPendingRoleplayId(null)}
          />
        ) : null}

        {tab === 'stories' ? (
          <StoriesView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onOpenSetup={() => setScreen('setup')}
            initialStoryId={pendingStoryId}
            onClearInitialStory={() => setPendingStoryId(null)}
          />
        ) : null}

        {tab === 'roadmap' ? (
          <RoadmapView
            bootstrap={bootstrap}
            onPracticeUnit={(unitId) => {
              setPendingReviewUnitId(unitId);
              setTab('tutor');
            }}
          />
        ) : null}

        {tab === 'mistakes' ? (
          <MistakesView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            initialMode={pendingMistakesMode}
            onClearInitialMode={() => setPendingMistakesMode(null)}
            onStartDrill={(mistakeId) => {
              setPendingDrillMistakeId(mistakeId);
              setTab('tutor');
            }}
          />
        ) : null}

        {tab === 'history' ? <HistoryView bootstrap={bootstrap} /> : null}

        {tab === 'settings' ? (
          <SettingsView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onRedoPlacement={() => setScreen('placement')}
          />
        ) : null}
      </main>
    </div>
  );
}
