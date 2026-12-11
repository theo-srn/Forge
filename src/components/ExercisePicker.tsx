// Panneau plein écran pour choisir ou créer un exercice : on tape un nom, on valide.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { groupExercises } from '../lib/catalog';
import { cleanName, fmtRelative } from '../lib/format';
import type { SheetHandle } from '../lib/router';
import { recentExercises, searchExercises } from '../lib/search';
import { historyIndex } from '../lib/stats';
import { createExercise, useStore } from '../lib/store';
import type { Exercise, ID } from '../lib/types';
import { Icon } from './Icon';
import { Sheet } from './ui';

/** Date de dernière utilisation de chaque exercice. */
export function useLastUsed(): Map<ID, number> {
  const workouts = useStore((s) => s.workouts);
  return useMemo(() => {
    const out = new Map<ID, number>();
    for (const [id, hist] of historyIndex(workouts)) {
      const last = hist.sessions[hist.sessions.length - 1];
      if (last) out.set(id, last.date);
    }
    return out;
  }, [workouts]);
}

function PickerBody({
  onPick,
  exclude,
  close,
}: {
  onPick: (exercise: Exercise) => void;
  exclude: Set<ID>;
  close: () => void;
}) {
  const exercises = useStore((s) => s.exercises);
  const lastUsed = useLastUsed();
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const { matches, exact } = useMemo(() => searchExercises(exercises, query, lastUsed), [exercises, query, lastUsed]);
  // Sans recherche : les derniers exercices réalisés, puis toute la bibliothèque rangée par groupe.
  const recents = useMemo(() => recentExercises(exercises, lastUsed), [exercises, lastUsed]);
  const groups = useMemo(() => groupExercises(exercises), [exercises]);
  const name = cleanName(query);
  const searching = name.length > 0;
  const canCreate = searching && !exact;

  const pick = (exercise: Exercise | null) => {
    if (!exercise) return;
    close();
    onPick(exercise);
  };

  const row = (e: Exercise, key: string) => {
    const used = lastUsed.get(e.id);
    return (
      <button key={key} className="picker-row" onClick={() => pick(e)}>
        <span className="picker-text">
          <strong>{e.name}</strong>
          <small>
            {exclude.has(e.id) ? 'Déjà dans la séance' : used ? `Dernière fois ${fmtRelative(used)}` : 'Jamais réalisé'}
          </small>
        </span>
        <Icon name="plus" size={20} className="muted" />
      </button>
    );
  };

  return (
    <>
      <form
        className="picker-search"
        onSubmit={(e) => {
          e.preventDefault();
          // Entrée : l'exercice exact s'il existe, sinon on le crée.
          if (exact) pick(exact);
          else if (canCreate) pick(createExercise(name));
        }}
      >
        <button type="button" className="icon-btn" onClick={close} aria-label="Fermer">
          <Icon name="chevronLeft" />
        </button>
        <div className="search-field">
          <Icon name="search" size={20} />
          <input
            ref={input}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nom de l'exercice"
            aria-label="Nom de l'exercice"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="sentences"
            spellCheck={false}
            maxLength={60}
          />
        </div>
      </form>

      <div className="picker-list">
        {canCreate && (
          <button className="picker-row picker-create" onClick={() => pick(createExercise(name))}>
            <span className="picker-badge">
              <Icon name="plus" size={20} />
            </span>
            <span className="picker-text">
              <strong>Créer « {name} »</strong>
              <small>Nouvel exercice</small>
            </span>
          </button>
        )}

        {searching ? (
          <>
            {matches.map((e) => row(e, e.id))}
            {matches.length === 0 && (
              <p className="picker-hint">Aucun exercice de ce nom : crée-le, il rejoindra ta bibliothèque.</p>
            )}
          </>
        ) : (
          <>
            {recents.length > 0 && (
              <>
                <h3 className="picker-section">Derniers réalisés</h3>
                {recents.map((e) => row(e, `recent-${e.id}`))}
              </>
            )}
            {groups.map((g) => (
              <Fragment key={g.label}>
                <h3 className="picker-section">{g.label}</h3>
                {g.items.map((e) => row(e, e.id))}
              </Fragment>
            ))}
          </>
        )}
      </div>
    </>
  );
}

export function ExercisePicker({
  sheet,
  onPick,
  exclude,
}: {
  sheet: SheetHandle;
  onPick: (exercise: Exercise) => void;
  /** Exercices déjà présents : signalés dans la liste. */
  exclude?: Set<ID>;
}) {
  return (
    <Sheet sheet={sheet} full title={undefined}>
      <PickerBody onPick={onPick} exclude={exclude ?? new Set()} close={sheet.close} />
    </Sheet>
  );
}
