import {
  AlertCircle,
  BookOpen,
  Calendar,
  Loader2,
  Map as MapIcon,
  MessageSquare,
  Settings,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { APP_THEME_CATALOG } from '../../src/theme/themes';
import type { DesktopBootstrapState } from './types/ipc';
import { ApiKeySetupView } from './views/ApiKeySetupView';
import { HistoryView } from './views/HistoryView';
import { MistakesView } from './views/MistakesView';
import { PlacementView } from './views/PlacementView';
import { RoadmapView } from './views/RoadmapView';
import { RoleplaysView } from './views/RoleplaysView';
import { SettingsView } from './views/SettingsView';
import { StoriesView } from './views/StoriesView';
import { TutorView } from './views/TutorView';

type TabKey =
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
  const [tab, setTab] = useState<TabKey>('tutor');
  const [pendingDrillMistakeId, setPendingDrillMistakeId] = useState<
    number | null
  >(null);
  const [pendingReviewUnitId, setPendingReviewUnitId] = useState<string | null>(
    null
  );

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
            setTab('tutor');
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
          setTab('tutor');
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
    { id: 'tutor', label: 'Tutor', icon: MessageSquare },
    { id: 'roleplays', label: 'Roleplays', icon: Users },
    { id: 'stories', label: 'Historias', icon: BookOpen },
    { id: 'roadmap', label: 'Mapa A0–C2', icon: MapIcon },
    {
      id: 'mistakes',
      label: `Errores (${bootstrap.mistakeCounts.active})`,
      icon: AlertCircle,
    },
    { id: 'history', label: 'Historial días', icon: Calendar },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-box">
          <div className="kicker">WINDOWS DESKTOP</div>
          <div className="brand-title">English Tutor AI</div>
          <div className="row gap-xs" style={{ marginTop: 8 }}>
            <span className="badge badge-info">
              {bootstrap.profile.cefr_level}
            </span>
            <span className="badge badge-warn">{bootstrap.profile.xp} XP</span>
            <span className="badge badge-warn">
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

        <div className="sidebar-foot muted tiny">
          <div>
            Unidad activa: <strong>{bootstrap.currentUnit?.id ?? '—'}</strong>
          </div>
          <div>
            Progreso: {bootstrap.stats.mastered}/{bootstrap.stats.total} uds
          </div>
        </div>
      </aside>

      <main className="main-pane">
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
            onOpenSetup={() => setScreen('setup')}
            onOpenPlacement={() => setScreen('placement')}
          />
        ) : null}

        {tab === 'roleplays' ? (
          <RoleplaysView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onOpenSetup={() => setScreen('setup')}
          />
        ) : null}

        {tab === 'stories' ? (
          <StoriesView
            bootstrap={bootstrap}
            onBootstrapChange={setBootstrap}
            onOpenSetup={() => setScreen('setup')}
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
