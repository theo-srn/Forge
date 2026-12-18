// Sauvegarde et restauration des données sous forme de fichier JSON.
import { isFeel } from './feel';
import { isoDate } from './format';
import { cleanDay, cleanNote, cleanTags, isMeal, isSteps } from './journal';
import { isKind, isUnit } from './kind';
import { isMuscleId } from './muscles';
import type {
  AppState,
  BodyWeight,
  DayLog,
  Exercise,
  RunEntry,
  Settings,
  Template,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types';

export interface Backup {
  app: 'forge';
  version: 1;
  exportedAt: number;
  exercises: Exercise[];
  workouts: Workout[];
  bodyweights: BodyWeight[];
  /** Journal quotidien. Absent des sauvegardes faites avant la version 1.4. */
  days: DayLog[];
  templates: Template[];
  settings: Partial<Settings>;
}

export function makeBackup(state: AppState): Backup {
  return {
    app: 'forge',
    version: 1,
    exportedAt: Date.now(),
    exercises: state.exercises,
    workouts: state.workouts,
    bodyweights: state.bodyweights,
    days: state.days,
    templates: state.templates,
    settings: state.settings,
  };
}

/** Longueur maximale de la note d'un exercice. */
export const NOTE_MAX = 300;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const positive = (v: unknown): v is number => isNum(v) && v > 0;
const whole = (n: number) => Math.max(1, Math.round(n));

function readSet(v: unknown): WorkoutSet | null {
  if (!isObj(v) || !isStr(v.id)) return null;
  return {
    id: v.id,
    weight: isNum(v.weight) ? v.weight : null,
    reps: isNum(v.reps) ? v.reps : null,
    done: v.done === true,
    ...(isNum(v.doneAt) ? { doneAt: v.doneAt } : {}),
    ...(isNum(v.distance) && v.distance > 0 ? { distance: v.distance } : {}),
    ...(isFeel(v.feel) ? { feel: v.feel } : {}),
  };
}

function readEntry(v: unknown): WorkoutExercise | null {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.exerciseId)) return null;
  return { id: v.id, exerciseId: v.exerciseId, sets: list(v.sets).map(readSet).filter((s) => s !== null) };
}

function readWorkout(v: unknown): Workout | null {
  if (!isObj(v) || !isStr(v.id) || !isNum(v.startedAt)) return null;
  return {
    id: v.id,
    name: typeof v.name === 'string' ? v.name : '',
    startedAt: v.startedAt,
    endedAt: isNum(v.endedAt) ? v.endedAt : v.startedAt,
    exercises: list(v.exercises).map(readEntry).filter((e) => e !== null),
  };
}

function readExercise(v: unknown): Exercise | null {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name)) return null;
  return {
    id: v.id,
    name: v.name,
    createdAt: isNum(v.createdAt) ? v.createdAt : Date.now(),
    ...(isNum(v.restSeconds) ? { restSeconds: v.restSeconds } : {}),
    ...(Array.isArray(v.muscles) ? { muscles: v.muscles.filter(isMuscleId) } : {}),
    ...(isKind(v.kind) ? { kind: v.kind } : {}),
    ...(isUnit(v.unit) ? { unit: v.unit } : {}),
    ...(isStr(v.note) && v.note.trim() ? { note: v.note.trim().slice(0, NOTE_MAX) } : {}),
  };
}

function readBodyWeight(v: unknown): BodyWeight | null {
  if (!isObj(v) || !isDate(v.date) || !isNum(v.weight)) return null;
  return { id: v.date, date: v.date, weight: v.weight };
}

function readRun(v: unknown): RunEntry | null {
  if (!isObj(v) || !positive(v.seconds)) return null;
  return { seconds: whole(v.seconds), ...(positive(v.km) ? { km: v.km } : {}) };
}

function readDay(v: unknown): DayLog | null {
  if (!isObj(v) || !isDate(v.date)) return null;
  return cleanDay({
    id: v.date,
    date: v.date,
    ...(isMeal(v.lunch) ? { lunch: v.lunch } : {}),
    ...(isMeal(v.dinner) ? { dinner: v.dinner } : {}),
    ...(isSteps(v.steps) ? { steps: v.steps } : {}),
    tags: cleanTags(list(v.tags).filter(isStr)),
    ...(isStr(v.note) ? { note: cleanNote(v.note) } : {}),
    pushups: list(v.pushups).filter(positive).map(whole),
    rope: list(v.rope).filter(positive).map(whole),
    runs: list(v.runs).map(readRun).filter((r) => r !== null),
  });
}

function readTemplate(v: unknown): Template | null {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name)) return null;
  return { id: v.id, name: v.name, exerciseIds: list(v.exerciseIds).filter(isStr) };
}

function readSettings(v: unknown): Partial<Settings> {
  if (!isObj(v)) return {};
  const out: Partial<Settings> = {};
  if (isNum(v.restSeconds) && v.restSeconds >= 5 && v.restSeconds <= 3600) out.restSeconds = v.restSeconds;
  if (typeof v.sound === 'boolean') out.sound = v.sound;
  if (typeof v.vibrate === 'boolean') out.vibrate = v.vibrate;
  if (typeof v.keepAwake === 'boolean') out.keepAwake = v.keepAwake;
  if (v.theme === 'dark' || v.theme === 'light' || v.theme === 'auto') out.theme = v.theme;
  if (isNum(v.goalWeight) && v.goalWeight >= 20 && v.goalWeight <= 400) out.goalWeight = v.goalWeight;
  return out;
}

/** Lit un fichier de sauvegarde. Lève une erreur (message en français) s'il n'est pas reconnu. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde valide.");
  }
  if (!isObj(raw) || raw.app !== 'forge') throw new Error("Ce fichier n'est pas une sauvegarde Forge.");
  if (raw.version !== 1) throw new Error("Cette sauvegarde vient d'une version plus récente de l'appli.");
  const not = <T>(x: T | null): x is T => x !== null;
  return {
    app: 'forge',
    version: 1,
    exportedAt: isNum(raw.exportedAt) ? raw.exportedAt : Date.now(),
    exercises: list(raw.exercises).map(readExercise).filter(not),
    workouts: list(raw.workouts).map(readWorkout).filter(not),
    bodyweights: list(raw.bodyweights).map(readBodyWeight).filter(not),
    // Un seul journal par jour : en cas de doublon, le dernier lu l'emporte.
    days: [...new Map(list(raw.days).map(readDay).filter(not).map((d) => [d.date, d])).values()],
    templates: list(raw.templates).map(readTemplate).filter(not),
    settings: readSettings(raw.settings),
  };
}

// ---------- Rappel de sauvegarde ----------

const DAY = 86_400_000;
/** Dès la première séance : une séance perdue ne se rattrape pas. */
const REMIND_FROM_WORKOUTS = 1;
const REMIND_AFTER_DAYS = 7;
/** Durée pendant laquelle « Plus tard » masque le rappel. */
export const SNOOZE_MS = 7 * DAY;

export interface BackupReminder {
  /** Jours écoulés depuis la dernière sauvegarde, ou `null` s'il n'y en a jamais eu. */
  days: number | null;
  /** Séances qui ne figurent dans aucune sauvegarde. */
  unsaved: number;
}

/**
 * Dit s'il est temps de proposer une sauvegarde : jamais faite, ou vieille d'une semaine
 * alors que de nouvelles séances ont été enregistrées depuis.
 */
export function backupReminder(
  settings: Pick<Settings, 'lastExportAt' | 'backupSnoozedUntil'>,
  workouts: Workout[],
  now: number = Date.now(),
): BackupReminder | null {
  if (workouts.length < REMIND_FROM_WORKOUTS) return null;
  if (settings.backupSnoozedUntil && now < settings.backupSnoozedUntil) return null;
  const last = settings.lastExportAt;
  if (!last) return { days: null, unsaved: workouts.length };
  const days = Math.floor((now - last) / DAY);
  if (days < REMIND_AFTER_DAYS) return null;
  const unsaved = workouts.filter((w) => w.startedAt > last).length;
  return unsaved ? { days, unsaved } : null;
}

/**
 * Propose le fichier de sauvegarde : feuille de partage sur mobile quand c'est possible
 * (sur iPhone, c'est le moyen fiable d'enregistrer dans Fichiers), téléchargement sinon.
 * Renvoie `false` si l'utilisateur a annulé.
 */
export async function shareBackup(backup: Backup): Promise<boolean> {
  const name = `forge-sauvegarde-${isoDate()}.json`;
  const file = new File([JSON.stringify(backup)], name, { type: 'application/json' });

  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Sauvegarde Forge' });
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      // Partage refusé : on retombe sur le téléchargement.
    }
  }

  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
