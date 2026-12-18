import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RestBar } from './components/RestBar';
import { TabBar, type TabKey } from './components/TabBar';
import { Toasts } from './components/ui';
import { shareBackup } from './lib/backup';
import { fmtDate, plural } from './lib/format';
import { useRestAlarm, useWakeLock } from './lib/hooks';
import { mirrorWeight } from './lib/mirror';
import { useRoute } from './lib/router';
import {
  continueWithoutSaving,
  dismissRecovery,
  restoreRecovery,
  retryLoad,
  retrySave,
  useStore,
} from './lib/store';
import type { ThemeSetting } from './lib/types';
import { AnalysisScreen } from './screens/AnalysisScreen';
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

/** Ce qu'une copie de secours contient, en une phrase. */
function describeRecovery(found: NonNullable<ReturnType<typeof useRecovery>>): string {
  const { backup, active } = found;
  const parts = [
    backup.workouts.length ? plural(backup.workouts.length, 'séance') : '',
    active ? 'une séance en cours' : '',
    backup.bodyweights.length ? plural(backup.bodyweights.length, 'pesée') : '',
    backup.days.length ? `${plural(backup.days.length, 'jour', 'jours')} de journal` : '',
    backup.templates.length ? plural(backup.templates.length, 'séance type', 'séances types') : '',
  ].filter(Boolean);
  return `${parts.join(', ')} (copie du ${fmtDate(backup.exportedAt)})`;
}

const useRecovery = () => useStore((s) => s.recovery);

/** La lecture des données a échoué : on le dit, au lieu d'afficher une appli vide. */
function LoadError() {
  const found = useRecovery();
  return (
    <div className="app">
      <div className="alert-screen" role="alert">
        <h1>Données illisibles</h1>
        <p>
          L'appli n'a pas réussi à lire les données enregistrées sur ce téléphone. Elle n'a rien effacé. Ferme-la
          complètement puis rouvre-la, ou réessaie.
        </p>
        <button className="btn btn-primary btn-xl" onClick={() => void retryLoad()}>
          Réessayer
        </button>
        {found && mirrorWeight(found) > 0 && (
          <>
            <p>Une copie de secours existe : {describeRecovery(found)}. Tu peux la mettre à l'abri dans un fichier.</p>
            <button className="btn btn-xl" onClick={() => void shareBackup(found.backup)}>
              Exporter la copie de secours
            </button>
          </>
        )}
        <button className="link" onClick={continueWithoutSaving}>
          Continuer sans rien enregistrer
        </button>
      </div>
    </div>
  );
}

/** La base est vide alors qu'une copie de secours contient des données. */
function RecoveryPrompt() {
  const found = useRecovery();
  const persistent = useStore((s) => s.persistent);
  if (!found || !persistent) return null;
  return (
    <div className="alert-overlay">
      <div className="card alert-card" role="alertdialog" aria-label="Données retrouvées">
        <h2>Données retrouvées</h2>
        <p>
          Les données de l'appli ont disparu de ce téléphone, mais une copie de secours a été retrouvée :{' '}
          {describeRecovery(found)}.
        </p>
        <button className="btn btn-primary btn-xl" onClick={restoreRecovery}>
          Restaurer mes données
        </button>
        <button className="link" onClick={dismissRecovery}>
          Ne pas restaurer
        </button>
      </div>
    </div>
  );
}

/** Des enregistrements ont échoué : l'alerte reste affichée tant que la base n'a pas rattrapé son retard. */
function SaveAlert() {
  const failing = useStore((s) => s.saveError);
  if (!failing) return null;
  return (
    <div className="update is-alert" role="alert">
      <span>Enregistrement en panne : tes dernières saisies ne sont pas encore sauvegardées.</span>
      <button className="btn btn-primary btn-sm" onClick={() => void retrySave()}>
        Réessayer
      </button>
    </div>
  );
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const loadError = useStore((s) => s.loadError);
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
  if (loadError) return <LoadError />;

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
      // Avec une date (« Modifier » depuis l'analyse), le journal s'ouvre sur ce jour-là.
      screen = <JournalScreen key={arg ?? 'jour'} initial={arg} />;
      break;
    case 'analyse':
      tab = 'analyse';
      screen = <AnalysisScreen />;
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
      <SaveAlert />
      <RecoveryPrompt />
    </div>
  );
}
