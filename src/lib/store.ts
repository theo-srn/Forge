// État de l'application : tout est chargé en mémoire au démarrage,
// et chaque modification est répercutée dans IndexedDB.
import { useSyncExternalStore } from 'react';
import { type Backup, NOTE_MAX } from './backup';
import { isBuiltin, missingBuiltins, withBuiltins } from './catalog';
import * as db from './db';
import { cleanName, norm, uid } from './format';
import { cleanDay } from './journal';
import { guessKind, kindOf } from './kind';
import { clearMirror, loadMirror, looksEmpty, mirrorWeight, saveMirror } from './mirror';
import { historyIndex } from './stats';
import type {
  AppState,
  BodyWeight,
  CardioUnit,
  DayLog,
  Exercise,
  ExerciseKind,
  Feel,
  ID,
  MuscleId,
  Settings,
  Template,
  Workout,
} from './types';
import { buildEntry, countLoadedSets, finalize, patchSet, retypePending, weightsAsAid } from './workout';

export const DEFAULT_SETTINGS: Settings = {
  restSeconds: 90,
  sound: true,
  vibrate: true,
  keepAwake: true,
  theme: 'dark',
  lastExportAt: null,
  backupSnoozedUntil: null,
  goalWeight: null,
};

let state: AppState = {
  ready: false,
  persistent: true,
  loadError: false,
  saveError: false,
  protected: null,
  recovery: null,
  exercises: [],
  workouts: [],
  active: null,
  bodyweights: [],
  days: [],
  templates: [],
  settings: DEFAULT_SETTINGS,
  rest: null,
};

const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const getState = () => state;

/** Le sélecteur doit renvoyer une tranche de l'état telle quelle (pas d'objet recréé). */
export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

function diffCollection<T extends { id: string }>(
  store: db.CollectionName,
  prev: T[],
  next: T[],
  ops: db.WriteOp[],
) {
  if (prev === next) return;
  const before = new Map(prev.map((item) => [item.id, item]));
  for (const item of next) {
    if (before.get(item.id) !== item) ops.push({ store, key: item.id, value: item });
    before.delete(item.id);
  }
  for (const id of before.keys()) ops.push({ store, key: id, value: undefined });
}

const notify = () => listeners.forEach((fn) => fn());

/** Change un indicateur d'état sans rien enregistrer. */
function flag(patch: Partial<Pick<AppState, 'loadError' | 'saveError' | 'protected' | 'recovery'>>) {
  state = { ...state, ...patch };
  notify();
}

function commit(patch: Partial<AppState>) {
  const prev = state;
  state = { ...state, ...patch };
  if (prev.ready && state.persistent) {
    if (state.saveError) {
      // La base a déjà du retard : on la réécrit en entier plutôt que d'y ajouter un morceau.
      void resync();
    } else {
      const ops: db.WriteOp[] = [];
      diffCollection('exercises', prev.exercises, state.exercises, ops);
      diffCollection('workouts', prev.workouts, state.workouts, ops);
      diffCollection('bodyweights', prev.bodyweights, state.bodyweights, ops);
      diffCollection('days', prev.days, state.days, ops);
      diffCollection('templates', prev.templates, state.templates, ops);
      if (prev.settings !== state.settings) ops.push({ store: 'kv', key: 'settings', value: state.settings });
      if (prev.active !== state.active) ops.push({ store: 'kv', key: 'active', value: state.active ?? undefined });
      if (prev.rest !== state.rest) ops.push({ store: 'kv', key: 'rest', value: state.rest ?? undefined });
      if (ops.length) db.write(ops).then(afterWrite, onWriteError);
    }
    scheduleMirror();
  }
  notify();
}

// ---------- Enregistrement : reprise après un échec ----------

/** Nombre de créations de la base connu au dernier enregistrement complet. */
let creations = 0;
let syncing = false;
let syncAgain = false;

/**
 * Réécrit toute la base d'après ce que l'appli affiche. N'est appelé qu'après une lecture réussie :
 * l'état en mémoire fait alors foi.
 */
async function resync(): Promise<void> {
  if (!state.ready || !state.persistent) return;
  if (syncing) {
    syncAgain = true;
    return;
  }
  syncing = true;
  try {
    do {
      syncAgain = false;
      const s = state;
      await db.saveAll({
        exercises: s.exercises,
        workouts: s.workouts,
        bodyweights: s.bodyweights,
        templates: s.templates,
        days: s.days,
        settings: s.settings,
        active: s.active ?? undefined,
        rest: s.rest ?? undefined,
      });
    } while (syncAgain);
    creations = db.creations();
    if (state.saveError) flag({ saveError: false });
  } catch (err) {
    console.error(err);
    if (!state.saveError) flag({ saveError: true });
  } finally {
    syncing = false;
  }
}

function afterWrite() {
  // La base a été recréée vide entre-temps (effacée par le navigateur pendant que l'appli tournait) :
  // l'écriture n'y a mis qu'un morceau, on y remet tout.
  if (db.creations() !== creations) void resync();
}

function onWriteError(err: unknown) {
  console.error(err);
  void resync();
}

/** Nouvel essai d'enregistrement, depuis le bandeau d'alerte. */
export const retrySave = (): Promise<void> => resync();

// ---------- Copie de secours ----------

let mirrorTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleMirror() {
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(flushMirror, 1500);
}

/** Écrit la copie de secours sans attendre : appelé aussi quand l'appli passe en arrière-plan. */
export function flushMirror() {
  if (mirrorTimer === undefined) return;
  clearTimeout(mirrorTimer);
  mirrorTimer = undefined;
  // Tant qu'une copie attend d'être restaurée, on ne l'écrase pas avec une base vide.
  if (!state.ready || !state.persistent || state.recovery) return;
  saveMirror(state).catch((err) => console.error(err));
}

const byStart = (a: Workout, b: Workout) => a.startedAt - b.startedAt;
const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

export async function initStore() {
  let patch: Partial<AppState>;
  const [mirror, snap] = await Promise.all([
    loadMirror(),
    db.loadAll().catch((err: unknown) => {
      console.error(err);
      return null;
    }),
  ]);
  if (snap) {
    // La liste de base est complétée à chaque démarrage : une mise à jour peut l'avoir allongée.
    const added = missingBuiltins(snap.exercises);
    if (added.length) {
      db.write(added.map((e) => ({ store: 'exercises', key: e.id, value: e }))).then(afterWrite, onWriteError);
    }
    patch = {
      persistent: true,
      loadError: false,
      exercises: [...snap.exercises, ...added],
      workouts: snap.workouts.sort(byStart),
      bodyweights: snap.bodyweights.sort(byDate),
      days: snap.days.sort(byDate),
      templates: snap.templates,
      settings: { ...DEFAULT_SETTINGS, ...snap.settings },
      active: snap.active ?? null,
      rest: snap.rest ?? null,
    };
    creations = db.creations();
  } else {
    // Rien n'a pu être lu : l'appli l'affiche, et n'enregistre rien par-dessus des données peut-être intactes.
    patch = { persistent: false, loadError: true, exercises: withBuiltins([]) };
  }
  state = { ...state, ...patch, ready: true };
  // Base vide (ou illisible) alors qu'une copie de secours contient des données : on la propose.
  const lost = mirror !== null && mirrorWeight(mirror) > 0 && looksEmpty(state);
  state = { ...state, recovery: lost ? mirror : null };
  notify();
  if (snap && !lost && !looksEmpty(state)) scheduleMirror();
  // Demande au navigateur de ne pas purger les données en cas de manque de place.
  try {
    void navigator.storage?.persist?.().then((granted) => flag({ protected: granted }));
  } catch {
    /* non disponible */
  }
}

/** Nouvelle tentative de lecture, depuis l'écran d'erreur. */
export async function retryLoad() {
  state = { ...state, ready: false };
  notify();
  await initStore();
}

/** L'utilisateur choisit d'utiliser l'appli sans rien enregistrer (stockage indisponible). */
export function continueWithoutSaving() {
  flag({ loadError: false, recovery: null });
}

/** Remet en place les données de la copie de secours. */
export function restoreRecovery() {
  const found = state.recovery;
  if (!found || !state.persistent) return;
  state = { ...state, recovery: null };
  const { backup, active } = found;
  commit({
    exercises: withBuiltins(backup.exercises),
    workouts: [...backup.workouts].sort(byStart),
    bodyweights: [...backup.bodyweights].sort(byDate),
    days: [...backup.days].sort(byDate),
    templates: backup.templates,
    // Ces données ne figurent dans aucun fichier exporté : le rappel de sauvegarde reste d'actualité.
    settings: { ...DEFAULT_SETTINGS, ...backup.settings },
    active,
    rest: null,
  });
}

/** L'utilisateur ne veut pas de la copie : elle sera remplacée à la prochaine saisie. */
export function dismissRecovery() {
  flag({ recovery: null });
}

// ---------- Exercices ----------

export function findExerciseByName(name: string): Exercise | undefined {
  const key = norm(name);
  return state.exercises.find((e) => norm(e.name) === key);
}

/** Crée l'exercice, ou renvoie celui qui porte déjà ce nom. */
export function createExercise(rawName: string): Exercise | null {
  const name = cleanName(rawName);
  if (!name) return null;
  const existing = findExerciseByName(name);
  if (existing) return existing;
  // « Tractions assistées », « Gainage », « Vélo » : le type de séries est proposé d'après le nom.
  const kind = guessKind(name);
  const exercise: Exercise = { id: uid(), name, createdAt: Date.now(), ...(kind !== 'reps' ? { kind } : {}) };
  commit({ exercises: [...state.exercises, exercise] });
  return exercise;
}

/**
 * Renvoie `false` si le nom est vide ou déjà pris par un autre exercice.
 * Un exercice de la liste de base garde son nom.
 */
export function renameExercise(id: ID, rawName: string): boolean {
  const name = cleanName(rawName);
  if (!name) return false;
  const current = state.exercises.find((e) => e.id === id);
  if (!current || isBuiltin(current.name)) return false;
  const clash = findExerciseByName(name);
  if (clash && clash.id !== id) return false;
  commit({ exercises: state.exercises.map((e) => (e.id === id ? { ...e, name } : e)) });
  return true;
}

/** `seconds: undefined` revient au temps de récup par défaut. */
export function setExerciseRest(id: ID, seconds: number | undefined) {
  commit({
    exercises: state.exercises.map((e) => {
      if (e.id !== id) return e;
      const { restSeconds: _drop, ...rest } = e;
      return seconds === undefined ? rest : { ...rest, restSeconds: seconds };
    }),
  });
}

/** `muscles: undefined` revient à la détection d'après le nom. */
export function setExerciseMuscles(id: ID, muscles: MuscleId[] | undefined) {
  commit({
    exercises: state.exercises.map((e) => {
      if (e.id !== id) return e;
      const { muscles: _drop, ...rest } = e;
      return muscles === undefined ? rest : { ...rest, muscles };
    }),
  });
}

/**
 * Change le type de séries. Passer en « assisté » compte comme une aide les charges déjà
 * enregistrées pour cet exercice (20 kg devient −20 kg) : c'est définitif.
 */
export function setExerciseKind(id: ID, kind: ExerciseKind) {
  const from = kindOf(state.exercises.find((e) => e.id === id));
  const patch: Partial<AppState> = { exercises: state.exercises.map((e) => (e.id === id ? { ...e, kind } : e)) };
  let active = state.active;
  if (kind === 'assisted') {
    const workouts = state.workouts.map((w) => weightsAsAid(w, id));
    if (workouts.some((w, i) => w !== state.workouts[i])) patch.workouts = workouts;
    if (active) active = weightsAsAid(active, id);
  }
  // Séance en cours : ce qui était pré-rempli pour l'ancien type et n'a plus de sens est retiré.
  if (active) patch.active = retypePending(active, id, from, kind);
  commit(patch);
}

/** Unité de distance d'un exercice cardio. Les valeurs déjà saisies ne sont pas converties. */
export function setExerciseUnit(id: ID, unit: CardioUnit) {
  commit({ exercises: state.exercises.map((e) => (e.id === id ? { ...e, unit } : e)) });
}

/** Séries de cet exercice saisies avec une charge positive, séance en cours comprise. */
export function loadedSetCount(id: ID): number {
  return countLoadedSets(state.active ? [...state.workouts, state.active] : state.workouts, id);
}

/** Note libre de l'exercice (réglages machine, prise…). Une note vide la supprime. */
export function setExerciseNote(id: ID, raw: string) {
  const note = raw.trim().slice(0, NOTE_MAX);
  commit({
    exercises: state.exercises.map((e) => {
      if (e.id !== id) return e;
      const { note: _drop, ...rest } = e;
      return note ? { ...rest, note } : rest;
    }),
  });
}

/** Supprime l'exercice et tout son historique. Un exercice de la liste de base ne se supprime pas. */
export function deleteExercise(id: ID) {
  const target = state.exercises.find((e) => e.id === id);
  if (!target || isBuiltin(target.name)) return;
  const strip = (w: Workout): Workout => {
    const exercises = w.exercises.filter((e) => e.exerciseId !== id);
    return exercises.length === w.exercises.length ? w : { ...w, exercises };
  };
  commit({
    exercises: state.exercises.filter((e) => e.id !== id),
    workouts: state.workouts.map(strip).filter((w) => w.exercises.length > 0),
    active: state.active ? strip(state.active) : null,
    templates: state.templates.map((t) =>
      t.exerciseIds.includes(id) ? { ...t, exerciseIds: t.exerciseIds.filter((x) => x !== id) } : t,
    ),
  });
}

// ---------- Séance en cours ----------

export function startWorkout(templateId?: ID) {
  if (state.active) return;
  const template = templateId ? state.templates.find((t) => t.id === templateId) : undefined;
  const index = historyIndex(state.workouts);
  const byId = new Map(state.exercises.map((e) => [e.id, e]));
  const exercises = (template?.exerciseIds ?? [])
    .filter((id) => byId.has(id))
    .map((id) => buildEntry(id, index.get(id), kindOf(byId.get(id))));
  const active: Workout = {
    id: uid(),
    name: template?.name ?? '',
    startedAt: Date.now(),
    endedAt: null,
    exercises,
  };
  commit({ active, rest: null });
}

export function updateActive(next: Workout) {
  if (!state.active || state.active.id !== next.id) return;
  commit({ active: next });
}

export function addExerciseToActive(exerciseId: ID) {
  const active = state.active;
  if (!active) return;
  const kind = kindOf(state.exercises.find((e) => e.id === exerciseId));
  const entry = buildEntry(exerciseId, historyIndex(state.workouts).get(exerciseId), kind);
  commit({ active: { ...active, exercises: [...active.exercises, entry] } });
}

/** Enregistre la séance en cours. Renvoie `null` (et l'abandonne) si rien n'a été fait. */
export function finishWorkout(includeUnchecked: boolean): Workout | null {
  if (!state.active) return null;
  const done = finalize(state.active, includeUnchecked, Date.now());
  if (!done) {
    commit({ active: null, rest: null });
    return null;
  }
  commit({ workouts: [...state.workouts, done].sort(byStart), active: null, rest: null });
  return done;
}

export function discardWorkout() {
  commit({ active: null, rest: null });
}

// ---------- Séances passées ----------

export function saveWorkout(w: Workout) {
  commit({ workouts: state.workouts.map((x) => (x.id === w.id ? w : x)).sort(byStart) });
}

export function deleteWorkout(id: ID) {
  commit({ workouts: state.workouts.filter((w) => w.id !== id) });
}

// ---------- Chrono de récup ----------

/** `set` : la série qui vient d'être validée, pour en noter le ressenti depuis la barre de récup. */
export function startRest(seconds: number, label: string, set?: { entryId: ID; setId: ID }) {
  commit({ rest: { endsAt: Date.now() + seconds * 1000, duration: seconds, label, ...set } });
}

/** Note (ou efface) le ressenti d'une série de la séance en cours. */
export function setSetFeel(entryId: ID, setId: ID, feel: Feel | undefined) {
  if (state.active) commit({ active: patchSet(state.active, entryId, setId, { feel }) });
}

export function adjustRest(deltaSeconds: number) {
  const rest = state.rest;
  if (!rest) return;
  const now = Date.now();
  const endsAt = Math.max(now, rest.endsAt + deltaSeconds * 1000);
  const duration = deltaSeconds > 0 ? rest.duration + deltaSeconds : rest.duration;
  commit({ rest: { ...rest, endsAt, duration } });
}

export function stopRest() {
  if (state.rest) commit({ rest: null });
}

// ---------- Poids de corps ----------

export function setBodyWeight(date: string, weight: number) {
  const entry: BodyWeight = { id: date, date, weight };
  commit({ bodyweights: [...state.bodyweights.filter((b) => b.date !== date), entry].sort(byDate) });
}

export function deleteBodyWeight(date: string) {
  commit({ bodyweights: state.bodyweights.filter((b) => b.date !== date) });
}

// ---------- Journal quotidien ----------

/** Modifie le journal d'un jour. Un journal où plus rien n'est noté est retiré. */
export function updateDay(date: string, patch: Partial<Omit<DayLog, 'id' | 'date'>>) {
  const current = state.days.find((d) => d.date === date);
  const next = cleanDay({ ...(current ?? { id: date, date }), ...patch });
  const others = state.days.filter((d) => d.date !== date);
  commit({ days: next ? [...others, next].sort(byDate) : others });
}

// ---------- Séances types ----------

export function saveTemplate(template: Template) {
  const exists = state.templates.some((t) => t.id === template.id);
  commit({
    templates: exists
      ? state.templates.map((t) => (t.id === template.id ? template : t))
      : [...state.templates, template],
  });
}

export function deleteTemplate(id: ID) {
  commit({ templates: state.templates.filter((t) => t.id !== id) });
}

// ---------- Réglages et données ----------

export function updateSettings(patch: Partial<Settings>) {
  commit({ settings: { ...state.settings, ...patch } });
}

/** Remplace toutes les données par celles d'une sauvegarde. */
export function restoreBackup(backup: Backup) {
  commit({
    exercises: withBuiltins(backup.exercises),
    workouts: [...backup.workouts].sort(byStart),
    bodyweights: [...backup.bodyweights].sort(byDate),
    days: [...backup.days].sort(byDate),
    templates: backup.templates,
    // Les données restaurées figurent dans ce fichier : il tient lieu de dernière sauvegarde.
    settings: { ...DEFAULT_SETTINGS, ...backup.settings, lastExportAt: backup.exportedAt },
    active: null,
    rest: null,
  });
}

export function eraseEverything() {
  void clearMirror();
  commit({
    // La liste de base reste en place, remise à neuf.
    exercises: withBuiltins([]),
    workouts: [],
    bodyweights: [],
    days: [],
    templates: [],
    active: null,
    rest: null,
    settings: { ...state.settings, lastExportAt: null, backupSnoozedUntil: null },
  });
}
