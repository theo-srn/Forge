// Panneau plein écran pour choisir ou créer un exercice : on tape un nom, on valide.
import { useEffect, useMemo, useRef, useState } from 'react';
import { cleanName, fmtRelative } from '../lib/format';
import type { SheetHandle } from '../lib/router';
import { searchExercises } from '../lib/search';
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

  const { matches, exact, suggestions } = useMemo(
    () => searchExercises(exercises, query, lastUsed),
    [exercises, query, lastUsed],
  );
  const name = cleanName(query);
  const canCreate = name.length > 0 && !exact;

  const pick = (exercise: Exercise | null) => {
    if (!exercise) return;
    close();
    onPick(exercise);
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

        {matches.map((e) => {
          const used = lastUsed.get(e.id);
          return (
            <button key={e.id} className="picker-row" onClick={() => pick(e)}>
              <span className="picker-text">
                <strong>{e.name}</strong>
                <small>
                  {exclude.has(e.id)
                    ? 'Déjà dans la séance'
                    : used
                      ? `Dernière fois ${fmtRelative(used)}`
                      : 'Jamais réalisé'}
                </small>
              </span>
              <Icon name="plus" size={20} className="muted" />
            </button>
          );
        })}

        {suggestions.length > 0 && (
          <>
            <h3 className="picker-section">Suggestions</h3>
            {suggestions.map((s) => (
              <button key={s} className="picker-row" onClick={() => pick(createExercise(s))}>
                <span className="picker-text">
                  <strong>{s}</strong>
                </span>
                <Icon name="plus" size={20} className="muted" />
              </button>
            ))}
          </>
        )}

        {!query && exercises.length === 0 && (
          <p className="picker-hint">
            Tape le nom de ton exercice (par exemple « Développé couché ») puis valide. Il sera ajouté à ta
            bibliothèque et proposé ici la prochaine fois.
          </p>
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
