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

export interface Exercise {
  id: ID;
  name: string;
  createdAt: number;
  /** Temps de récup propre à l'exercice, en secondes. Sinon : réglage par défaut. */
  restSeconds?: number;
  /** Groupes musculaires choisis à la main. Absent : ils sont déduits du nom. */
  muscles?: MuscleId[];
}

export interface WorkoutSet {
  id: ID;
  /** Charge en kg. `null` = pas de charge (poids du corps). */
  weight: number | null;
  reps: number | null;
  done: boolean;
  /** Moment où la série a été validée pendant la séance. */
  doneAt?: number;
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
