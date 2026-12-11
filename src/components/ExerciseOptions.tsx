// Réglages d'un exercice partagés par sa fiche et par la séance : récup, type de séries, unité et note.
import { useEffect, useRef, useState } from 'react';
import { NOTE_MAX } from '../lib/backup';
import { fmtClock, plural } from '../lib/format';
import { KIND_HINT, kindOf, KINDS, unitOf, UNITS } from '../lib/kind';
import { type SheetHandle, useSheet } from '../lib/router';
import {
  loadedSetCount,
  setExerciseKind,
  setExerciseNote,
  setExerciseRest,
  setExerciseUnit,
  useStore,
} from '../lib/store';
import { toast } from '../lib/toast';
import type { Exercise, ExerciseKind } from '../lib/types';
import { ConfirmSheet, Segmented, Sheet, Stepper } from './ui';

/**
 * Temps de récup d'un exercice : soit le temps par défaut (celui des réglages), soit un temps
 * qui lui est propre. Le choix est toujours affiché : on voit lequel des deux s'applique.
 */
export function RestRow({ exercise }: { exercise: Exercise }) {
  const defaultRest = useStore((s) => s.settings.restSeconds);
  const custom = exercise.restSeconds !== undefined;
  const rest = exercise.restSeconds ?? defaultRest;
  const setRest = (seconds: number) => setExerciseRest(exercise.id, Math.min(600, Math.max(15, seconds)));

  return (
    <div className="row kind-row">
      <span className="row-text">
        <strong>Temps de récup</strong>
        <small>
          {custom
            ? 'Cet exercice a son propre temps : celui des réglages ne s’applique pas.'
            : 'Le temps par défaut, celui des réglages, commun à tous les exercices.'}
        </small>
      </span>
      <Segmented
        label="Temps de récup de l'exercice"
        value={custom ? 'custom' : 'default'}
        // « Personnalisé » part du temps en cours, à ajuster ensuite.
        onChange={(mode) => setExerciseRest(exercise.id, mode === 'custom' ? rest : undefined)}
        options={[
          { value: 'default', label: `Par défaut · ${fmtClock(defaultRest)}` },
          { value: 'custom', label: 'Personnalisé' },
        ]}
      />
      {custom && (
        <div className="rest-custom">
          <span>Récup pour cet exercice</span>
          <Stepper
            display={fmtClock(rest)}
            onMinus={() => setRest(rest - 15)}
            onPlus={() => setRest(rest + 15)}
            minusLabel="Réduire la récup de 15 secondes"
            plusLabel="Allonger la récup de 15 secondes"
          />
        </div>
      )}
    </div>
  );
}

/** Choix du type de séries : reps, assisté, durée ou cardio — et, en cardio, de ce que compte la machine. */
export function KindRow({ exercise }: { exercise: Exercise }) {
  const kind = kindOf(exercise);
  const confirm = useSheet();
  // Séries dont la charge deviendrait une aide : demandé avant de convertir.
  const [loaded, setLoaded] = useState(0);

  const choose = (next: ExerciseKind) => {
    if (next === kind) return;
    const count = next === 'assisted' ? loadedSetCount(exercise.id) : 0;
    if (count > 0) {
      setLoaded(count);
      confirm.open();
    } else {
      setExerciseKind(exercise.id, next);
    }
  };

  return (
    <>
      <div className="row kind-row">
        <span className="row-text">
          <strong>Type de séries</strong>
          <small>{KIND_HINT[kind]}</small>
        </span>
        <Segmented label="Type de séries" value={kind} onChange={choose} options={KINDS} />
      </div>
      {kind === 'cardio' && (
        <div className="row kind-row">
          <span className="row-text">
            <strong>Distance comptée en</strong>
            <small>Ce qu'affiche la machine. Changer d'unité ne convertit pas les valeurs déjà saisies.</small>
          </span>
          <Segmented
            label="Unité de distance"
            value={unitOf(exercise)}
            onChange={(unit) => setExerciseUnit(exercise.id, unit)}
            options={UNITS}
          />
        </div>
      )}
      <ConfirmSheet
        sheet={confirm}
        title="Passer en assisté ?"
        confirmLabel="Compter les charges comme une aide"
        onConfirm={() => {
          setExerciseKind(exercise.id, 'assisted');
          toast('Charges converties en aide');
        }}
      >
        {`« ${exercise.name} » a déjà ${plural(loaded, 'série enregistrée', 'séries enregistrées')} avec une charge. ${
          loaded > 1 ? 'Elles seront comptées' : 'Elle sera comptée'
        } comme une aide : 20 kg devient −20 kg. Ce changement est définitif, même en revenant ensuite à « Reps ».`}
      </ConfirmSheet>
    </>
  );
}

function NoteForm({ exercise, close }: { exercise: Exercise; close: () => void }) {
  const [text, setText] = useState(exercise.note ?? '');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  return (
    <form
      className="sheet-body note-form"
      onSubmit={(e) => {
        e.preventDefault();
        setExerciseNote(exercise.id, text);
        close();
        toast(text.trim() ? 'Note enregistrée' : 'Note supprimée');
      }}
    >
      <textarea
        ref={area}
        className="text-area"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        maxLength={NOTE_MAX}
        placeholder="Ex. : dossier 4, genoux 2, cheville 3"
        aria-label={`Note pour ${exercise.name}`}
        autoCapitalize="sentences"
      />
      <p className="sheet-text">
        Réglages de la machine, prise, repères… La note s'affiche sous le nom de l'exercice pendant la séance.
      </p>
      <button type="submit" className="btn btn-primary">
        Enregistrer
      </button>
      {exercise.note && (
        <button
          type="button"
          className="btn btn-ghost is-danger"
          onClick={() => {
            setExerciseNote(exercise.id, '');
            close();
            toast('Note supprimée');
          }}
        >
          Supprimer la note
        </button>
      )}
    </form>
  );
}

/** Panneau plein écran pour écrire la note d'un exercice. */
export function NoteSheet({ sheet, exercise }: { sheet: SheetHandle; exercise: Exercise | undefined }) {
  if (!exercise) return null;
  return (
    <Sheet sheet={sheet} full title={`Note · ${exercise.name}`}>
      <NoteForm exercise={exercise} close={sheet.close} />
    </Sheet>
  );
}
