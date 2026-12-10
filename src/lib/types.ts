export type ID = string;

export type MuscleId =
  | 'pectoraux'
  | 'dos'
  | 'epaules'
  | 'biceps'
  | 'triceps'
  | 'abdos'
  | 'quadriceps'
  | 'ischios'
  | 'fessiers'
  | 'adducteurs'
  | 'mollets';

/**
 * Type de séries d'un exercice.
 * `reps` : charge × répétitions (sans charge : poids du corps).
 * `assisted` : la charge saisie est une aide.
 * `timed` : durée tenue, en secondes.
 */
export type ExerciseKind = 'reps' | 'assisted' | 'timed';

export interface Exercise {
  id: ID;
  name: string;
  createdAt: number;
  /** Temps de récup propre à l'exercice, en secondes. Sinon : réglage par défaut. */
  restSeconds?: number;
  /** Groupes musculaires choisis à la main. Absent : ils sont déduits du nom. */
  muscles?: MuscleId[];
  /** Type de séries choisi à la main. Absent : il est déduit du nom. */
  kind?: ExerciseKind;
  /** Note libre : réglages de la machine, prise, repères. */
  note?: string;
}

export interface WorkoutSet {
  id: ID;
  /** Charge en kg : positive = charge ou lest, négative = aide, `null` = poids du corps. */
  weight: number | null;
  /** Répétitions, ou secondes tenues pour un exercice chronométré. */
  reps: number | null;
  done: boolean;
  /** Moment où la série a été validée pendant la séance. */
  doneAt?: number;
  /** Chrono de série en cours (exercice chronométré) : heure de départ. */
  timerAt?: number;
}

export interface WorkoutExercise {
  id: ID;
  exerciseId: ID;
  sets: WorkoutSet[];
}

export interface Workout {
  id: ID;
  /** Nom de la séance type d'origine, ou chaîne vide. */
  name: string;
  startedAt: number;
  /** `null` tant que la séance est en cours. */
  endedAt: number | null;
  exercises: WorkoutExercise[];
}

export interface BodyWeight {
  /** Identique à `date` : une seule pesée par jour. */
  id: ID;
  /** AAAA-MM-JJ, en heure locale. */
  date: string;
  weight: number;
}

export interface Template {
  id: ID;
  name: string;
  exerciseIds: ID[];
}

export type ThemeSetting = 'dark' | 'light' | 'auto';

export interface Settings {
  /** Temps de récup par défaut, en secondes. */
  restSeconds: number;
  sound: boolean;
  vibrate: boolean;
  keepAwake: boolean;
  theme: ThemeSetting;
  lastExportAt: number | null;
  /** Le rappel de sauvegarde reste masqué jusqu'à cette date. */
  backupSnoozedUntil: number | null;
}

export interface RestTimer {
  endsAt: number;
  /** Durée totale en secondes (sert à la barre de progression). */
  duration: number;
  /** Nom de l'exercice concerné, ou chaîne vide. */
  label: string;
}

export interface AppState {
  ready: boolean;
  /** `false` si le stockage local est indisponible : les données ne survivent pas au rechargement. */
  persistent: boolean;
  exercises: Exercise[];
  /** Séances terminées, triées de la plus ancienne à la plus récente. */
  workouts: Workout[];
  /** Séance en cours. */
  active: Workout | null;
  /** Pesées triées par date croissante. */
  bodyweights: BodyWeight[];
  templates: Template[];
  settings: Settings;
  rest: RestTimer | null;
}
