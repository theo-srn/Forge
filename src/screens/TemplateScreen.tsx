// Création et modification d'une séance type (liste ordonnée d'exercices).
import { useMemo, useState } from 'react';
import { ExercisePicker } from '../components/ExercisePicker';
import { Icon } from '../components/Icon';
import { ConfirmSheet, IconButton, Screen, TopBar } from '../components/ui';
import { cleanName, uid } from '../lib/format';
import { goBack, useSheet } from '../lib/router';
import { deleteTemplate, getState, saveTemplate, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { ID } from '../lib/types';

/**
 * `id` : identifiant de la séance type, ou "nouveau".
 * `fromWorkout` : séance passée dont on reprend les exercices.
 */
export function TemplateScreen({ id, fromWorkout }: { id: string; fromWorkout?: string }) {
  const exercises = useStore((s) => s.exercises);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);
  const isNew = id === 'nouveau';

  const [initial] = useState(() => {
    const state = getState();
    const existing = state.templates.find((t) => t.id === id);
    if (existing) return { name: existing.name, exerciseIds: existing.exerciseIds, found: true };
    const source = fromWorkout ? state.workouts.find((w) => w.id === fromWorkout) : undefined;
    return {
      name: source?.name ?? '',
      exerciseIds: source ? [...new Set(source.exercises.map((e) => e.exerciseId))] : [],
      found: isNew,
    };
  });
  const [name, setName] = useState(initial.name);
  const [ids, setIds] = useState<ID[]>(initial.exerciseIds);
  const picker = useSheet();
  const remove = useSheet();

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    setIds(next);
  };

  const save = () => {
    const clean = cleanName(name);
    if (!clean) {
      toast('Donne un nom à ta séance type', 'error');
      return;
    }
    saveTemplate({ id: isNew ? uid() : id, name: clean, exerciseIds: ids.filter((x) => names.has(x)) });
    toast(isNew ? 'Séance type créée' : 'Séance type enregistrée');
    goBack('/');
  };

  if (!initial.found) {
    return (
      <Screen header={<TopBar title="Séance type" back="/" />}>
        <p className="hint-card">Cette séance type n'existe plus.</p>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <TopBar
          title={isNew ? 'Nouvelle séance type' : 'Séance type'}
          back="/"
          right={
            <button className="btn btn-primary btn-sm" onClick={save}>
              Enregistrer
            </button>
          }
        />
      }
    >
      <div className="card field">
        <label htmlFor="tpl-name">Nom</label>
        <input
          id="tpl-name"
          className="text-input"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Push, Pull, Jambes…"
          maxLength={40}
          autoComplete="off"
          enterKeyHint="done"
          autoFocus={isNew && !fromWorkout}
        />
      </div>

      <section className="section">
        <header className="section-head">
          <h2>Exercices</h2>
          <span className="section-count">{ids.length}</span>
        </header>
        {ids.length === 0 ? (
          <p className="hint-card">
            Ajoute les exercices dans l'ordre où tu les fais. Au démarrage de la séance, chacun sera pré-rempli avec
            tes séries de la dernière fois.
          </p>
        ) : (
          <ol className="card tpl-list">
            {ids.map((exId, i) => (
              <li key={exId}>
                <span className="set-num">{i + 1}</span>
                <span className="tpl-item">{names.get(exId) ?? 'Exercice supprimé'}</span>
                <IconButton icon="arrowUp" label="Monter" onClick={() => move(i, -1)} className={i === 0 ? 'is-faded' : ''} />
                <IconButton
                  icon="arrowDown"
                  label="Descendre"
                  onClick={() => move(i, 1)}
                  className={i === ids.length - 1 ? 'is-faded' : ''}
                />
                <IconButton icon="x" label="Retirer" onClick={() => setIds(ids.filter((x) => x !== exId))} />
              </li>
            ))}
          </ol>
        )}
        <button className="btn btn-dashed" onClick={picker.open}>
          <Icon name="plus" size={22} />
          Ajouter un exercice
        </button>
      </section>

      {!isNew && (
        <button className="btn btn-ghost is-danger" onClick={remove.open}>
          <Icon name="trash" size={20} />
          Supprimer cette séance type
        </button>
      )}

      <ExercisePicker
        sheet={picker}
        exclude={new Set(ids)}
        onPick={(e) => setIds((cur) => (cur.includes(e.id) ? cur : [...cur, e.id]))}
      />

      <ConfirmSheet
        sheet={remove}
        title="Supprimer cette séance type ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          deleteTemplate(id);
          toast('Séance type supprimée');
          goBack('/');
        }}
      >
        Tes séances passées et tes exercices ne sont pas touchés.
      </ConfirmSheet>
    </Screen>
  );
}
