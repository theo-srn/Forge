// Chrono de récup, affiché au-dessus de la barre d'onglets.
import { primeAudio } from '../lib/alert';
import { cx, fmtClock } from '../lib/format';
import { useNow } from '../lib/hooks';
import { adjustRest, getState, startRest, stopRest, useStore } from '../lib/store';
import { Icon } from './Icon';

export function RestBar({ showIdle }: { showIdle: boolean }) {
  const rest = useStore((s) => s.rest);
  const hasActive = useStore((s) => s.active !== null);
  const defaultRest = useStore((s) => s.settings.restSeconds);
  const now = useNow(200, rest !== null);

  if (!rest) {
    // Pendant une séance, on peut lancer la récup à la main.
    if (!showIdle || !hasActive) return null;
    return (
      <div className="restbar restbar-idle">
        <button
          onClick={() => {
            if (getState().settings.sound) primeAudio();
            startRest(defaultRest, '');
          }}
        >
          <Icon name="timer" size={20} />
          Lancer la récup · {fmtClock(defaultRest)}
        </button>
      </div>
    );
  }

  const remainingMs = rest.endsAt - now;
  const over = remainingMs <= 0;
  const seconds = over ? Math.floor(-remainingMs / 1000) : Math.ceil(remainingMs / 1000);
  const progress = over ? 1 : Math.min(1, Math.max(0, 1 - remainingMs / (rest.duration * 1000)));

  return (
    <div className={cx('restbar', over && 'is-over')} role="timer" aria-label="Chrono de récupération">
      <div className="restbar-track">
        <div className="restbar-fill" style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="restbar-main">
        <div className="restbar-label">
          {over ? 'Récup terminée' : 'Récup'}
          {rest.label && <span> · {rest.label}</span>}
        </div>
        <div className="restbar-time">
          {over && '+'}
          {fmtClock(seconds)}
        </div>
      </div>
      <div className="restbar-actions">
        {!over && (
          <>
            <button onClick={() => adjustRest(-15)} aria-label="Retirer 15 secondes">
              −15
            </button>
            <button onClick={() => adjustRest(15)} aria-label="Ajouter 15 secondes">
              +15
            </button>
          </>
        )}
        <button className="restbar-stop" onClick={stopRest} aria-label={over ? 'Fermer' : 'Passer la récup'}>
          <Icon name="x" size={22} />
        </button>
      </div>
    </div>
  );
}
