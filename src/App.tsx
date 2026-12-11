import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RestBar } from './components/RestBar';
import { TabBar, type TabKey } from './components/TabBar';
import { Toasts } from './components/ui';
import { useRestAlarm, useWakeLock } from './lib/hooks';
import { useRoute } from './lib/router';
import { useStore } from './lib/store';
import type { ThemeSetting } from './lib/types';
import { ExerciseDetailScreen, ExercisesScreen } from './screens/ExercisesScreen';
import { HistoryScreen, WorkoutDetailScreen } from './screens/HistoryScreen';
import { JournalScreen } from './screens/JournalScreen';
import { SessionScreen } from './screens/SessionScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TemplateScreen } from './screens/TemplateScreen';
import { WeightScreen } from './screens/WeightScreen';

const THEME_COLORS = { dark: '#0d0e10', light: '#f3f2ee' };

function useTheme(theme: ThemeSetting, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const media = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const resolved = theme === 'auto' ? (media.matches ? 'light' : 'dark') : theme;
      document.documentElement.dataset.theme = resolved;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[resolved]);
    };
    apply();
    // Relu par index.html au prochain démarrage, avant le premier rendu.
    try {
      localStorage.setItem('forge-theme', theme);
    } catch {
      /* stockage indisponible */
    }
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme, ready]);
}

/** Bandeau proposant de charger la nouvelle version quand elle est prête. */
function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="update" role="status">
      <span>Nouvelle version disponible</span>
      <button className="btn btn-primary btn-sm" onClick={() => void updateServiceWorker(true)}>
        Mettre à jour
      </button>
      <button className="link" onClick={() => setNeedRefresh(false)}>
        Plus tard
      </button>
    </div>
  );
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const theme = useStore((s) => s.settings.theme);
  const keepAwake = useStore((s) => s.settings.keepAwake);
  const hasActive = useStore((s) => s.active !== null);
  const [root, arg, arg2] = useRoute();

  useTheme(theme, ready);
  useRestAlarm();
  useWakeLock(ready && hasActive && keepAwake);

  if (!ready) {
    return (
      <div className="app">
        <div className="boot" aria-label="Chargement" />
      </div>
    );
  }

  let tab: TabKey = 'seance';
  let screen;
  switch (root) {
    case 'historique':
      tab = 'historique';
      screen = arg ? <WorkoutDetailScreen key={arg} id={arg} /> : <HistoryScreen />;
      break;
    case 'exercices':
      tab = 'exercices';
      screen = arg ? <ExerciseDetailScreen key={arg} id={arg} /> : <ExercisesScreen />;
      break;
    case 'poids':
      tab = 'poids';
      screen = <WeightScreen />;
      break;
    case 'journal':
      tab = 'journal';
      screen = <JournalScreen />;
      break;
    case 'reglages':
      screen = <SettingsScreen />;
      break;
    case 'modele':
      screen = <TemplateScreen key={`${arg}/${arg2}`} id={arg ?? 'nouveau'} fromWorkout={arg2} />;
      break;
    default:
      screen = <SessionScreen />;
  }

  return (
    <div className="app">
      <div className="statusbar" />
      {screen}
      <RestBar showIdle={root === undefined} />
      <TabBar current={tab} />
      <Toasts />
      <UpdatePrompt />
    </div>
  );
}
