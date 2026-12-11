// Chrono de récup, affiché au-dessus de la barre d'onglets.
import { primeAudio } from '../lib/alert';
import { FEELS } from '../lib/feel';
import { cx, fmtClock } from '../lib/format';
import { useNow } from '../lib/hooks';
import { kindOf } from '../lib/kind';
import { adjustRest, getState, setSetFeel, startRest, stopRest, useStore } from '../lib/store';
import { Icon } from './Icon';
import { LevelPicker } from './ui';

export function RestBar({ showIdle }: { showIdle: boolean }) {
  const rest = useStore((s) => s.rest);
  const active = useStore((s) => s.active);
  const exercises = useStore((s) => s.exercises);
  const defaultRest = useStore((s) => s.settings.restSeconds);
  const now = useNow(200, rest !== null);
  const hasActive = active !== null;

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

  // « now » peut dater d'avant le lancement de la récup le temps d'un affichage : jamais plus que la durée prévue.
  const remainingMs = Math.min(rest.endsAt - now, rest.duration * 1000);
  const over = remainingMs <= 0;
  const seconds = over ? Math.floor(-remainingMs / 1000) : Math.ceil(remainingMs / 1000);
  const progress = over ? 1 : Math.min(1, Math.max(0, 1 - remainingMs / (rest.duration * 1000)));

  // La série qui vient d'être validée : c'est pendant la récup qu'on en note le ressenti.
  const entry = rest.entryId ? active?.exercises.find((e) => e.id === rest.entryId) : undefined;
  const set = entry?.sets.find((s) => s.id === rest.setId);
  const rated = entry && set?.done && kindOf(exercises.find((e) => e.id === entry.exerciseId)) !== 'cardio' ? set : null;

  return (
    <div className={cx('restbar', over && 'is-over')} role="timer" aria-label="Chrono de récupération">
      <div className="restbar-track">
        <div className="restbar-fill" style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="restbar-row">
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
      {entry && rated && (
        <LevelPicker
          label="Ressenti de la série"
          options={FEELS}
          value={rated.feel}
          onChange={(feel) => setSetFeel(entry.id, rated.id, feel)}
        />
      )}
    </div>
  );
}
