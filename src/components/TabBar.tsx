import { cx, fmtClock } from '../lib/format';
import { useNow } from '../lib/hooks';
import { navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { Icon, type IconName } from './Icon';

export type TabKey = 'seance' | 'historique' | 'exercices' | 'poids' | 'journal' | 'analyse';

const TABS: { key: TabKey; label: string; icon: IconName; path: string }[] = [
  { key: 'seance', label: 'Séance', icon: 'dumbbell', path: '/' },
  { key: 'historique', label: 'Historique', icon: 'history', path: '/historique' },
  { key: 'exercices', label: 'Exercices', icon: 'list', path: '/exercices' },
  { key: 'poids', label: 'Poids', icon: 'scale', path: '/poids' },
  { key: 'journal', label: 'Journal', icon: 'calendar', path: '/journal' },
  { key: 'analyse', label: 'Analyse', icon: 'chart', path: '/analyse' },
];

/** Pendant une séance, l'onglet « Séance » affiche le chrono en direct. */
function LiveLabel({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <>{fmtClock((now - startedAt) / 1000)}</>;
}

export function TabBar({ current }: { current: TabKey }) {
  const startedAt = useStore((s) => s.active?.startedAt ?? null);
  return (
    <nav className="tabbar" aria-label="Navigation principale">
      {TABS.map((tab) => {
        const live = tab.key === 'seance' && startedAt !== null;
        return (
          <button
            key={tab.key}
            className={cx('tab', tab.key === current && 'is-on', live && 'is-live')}
            aria-current={tab.key === current ? 'page' : undefined}
            aria-label={live ? 'Séance en cours' : tab.label}
            onClick={() => navigate(tab.path, { replace: true })}
          >
            <Icon name={tab.icon} />
            <span>{live ? <LiveLabel startedAt={startedAt} /> : tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
