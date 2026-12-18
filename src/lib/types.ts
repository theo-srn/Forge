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
 * `cardio` : durée d'effort et distance parcourue (vélo, tapis, rameur, escalier…).
 */
export type ExerciseKind = 'reps' | 'assisted' | 'timed' | 'cardio';

/** Ce que compte une machine de cardio : des kilomètres, des mètres ou des étages. */
export type CardioUnit = 'km' | 'm' | 'floors';

/** Ressenti d'une série, noté après coup : il oriente l'objectif de la séance suivante. */
export type Feel = 'easy' | 'medium' | 'hard';

/** Niveau affiché en couleur : vert, orange ou rouge. */
export type Level = 'good' | 'mid' | 'bad';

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
  /** Unité de distance d'un exercice cardio, choisie à la main. Absente : elle est déduite du nom. */
  unit?: CardioUnit;
  /** Note libre : réglages de la machine, prise, repères. */
  note?: string;
}

export interface WorkoutSet {
  id: ID;
  /** Charge en kg : positive = charge ou lest, négative = aide, `null` = poids du corps. */
  weight: number | null;
  /** Répétitions, ou durée en secondes pour un exercice chronométré ou cardio. */
  reps: number | null;
  /** Cardio : distance parcourue (ou étages montés), dans l'unité de l'exercice. */
  distance?: number;
  done: boolean;
  /** Moment où la série a été validée pendant la séance. */
  doneAt?: number;
  /** Chrono de série en cours (exercice chronométré ou cardio) : heure de départ. */
  timerAt?: number;
  /** Ressenti noté après la série : facile, moyen ou difficile. */
  feel?: Feel;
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

/** Qualité d'un repas : propre, moyen, ou écart (« cheat meal »). */
export type MealRating = 'clean' | 'medium' | 'cheat';

/** Palier de pas atteint dans la journée, en milliers : 0 pour moins de 5K, puis 5K, 10K, 15K, 20K et plus. */
export type StepsLevel = 0 | 5 | 10 | 15 | 20;

/** Une sortie de course à pied. */
export interface RunEntry {
  seconds: number;
  /** Distance en kilomètres, si elle a été notée. */
  km?: number;
}

/** Journal d'une journée : repas, pas et activités faites en dehors des séances. */
export interface DayLog {
  /** Identique à `date` : un seul journal par jour. */
  id: ID;
  /** AAAA-MM-JJ, en heure locale. */
  date: string;
  lunch?: MealRating;
  dinner?: MealRating;
  /** Absent : pas non notés. `0` : moins de 5 000 pas. */
  steps?: StepsLevel;
  /** Contexte de la journée : « Malade », « Voyage »… */
  tags?: string[];
  /** Note libre du jour. */
  note?: string;
  /** Pompes : répétitions de chaque série. */
  pushups?: number[];
  /** Corde à sauter : durée de chaque passage, en secondes. */
  rope?: number[];
  runs?: RunEntry[];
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
  /** Poids visé, en kg. `null` : pas d'objectif. */
  goalWeight: number | null;
}

export interface RestTimer {
  endsAt: number;
  /** Durée totale en secondes (sert à la barre de progression). */
  duration: number;
  /** Nom de l'exercice concerné, ou chaîne vide. */
  label: string;
  /** Série qui vient d'être validée : la barre de récup propose d'en noter le ressenti. */
  entryId?: ID;
  setId?: ID;
}

export interface AppState {
  ready: boolean;
  /** `false` si le stockage local est indisponible : les données ne survivent pas au rechargement. */
  persistent: boolean;
  /** La lecture des données a échoué au démarrage : l'appli le dit au lieu de s'afficher vide. */
  loadError: boolean;
  /** Des enregistrements ont échoué : la base a du retard sur ce qui est affiché. */
  saveError: boolean;
  /** Le navigateur s'engage à ne pas effacer les données pour gagner de la place. `null` : inconnu. */
  protected: boolean | null;
  /** Copie de secours retrouvée alors que la base est vide : à proposer en restauration. */
  recovery: { backup: import('./backup').Backup; active: Workout | null } | null;
  exercises: Exercise[];
  /** Séances terminées, triées de la plus ancienne à la plus récente. */
  workouts: Workout[];
  /** Séance en cours. */
  active: Workout | null;
  /** Pesées triées par date croissante. */
  bodyweights: BodyWeight[];
  /** Journaux quotidiens triés par date croissante. */
  days: DayLog[];
  templates: Template[];
  settings: Settings;
  rest: RestTimer | null;
}
