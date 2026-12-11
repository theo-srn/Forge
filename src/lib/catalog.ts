// Liste de base des exercices : toujours présente dans la bibliothèque,
// elle ne peut être ni renommée ni supprimée. Les exercices créés à la main s'y ajoutent.
import { norm } from './format';
import { guessKind, kindOf } from './kind';
import { musclesOf } from './muscles';
import type { Exercise, MuscleId } from './types';

export const CATALOG: { label: string; names: string[] }[] = [
  {
    label: 'Pectoraux',
    names: [
      'Développé couché',
      'Développé incliné',
      'Développé décliné',
      'Développé couché haltères',
      'Développé incliné haltères',
      'Chest press',
      'Développé incliné machine',
      'Écarté couché haltères',
      'Écarté à la poulie',
      'Pec deck',
      'Pompes',
      'Dips',
      'Dips assistés',
    ],
  },
  {
    label: 'Dos',
    names: [
      'Tractions',
      'Tractions assistées',
      'Tirage vertical',
      'Tirage vertical prise serrée',
      'Tirage horizontal',
      'Rowing barre',
      'Rowing haltère',
      'Rowing T-bar',
      'Rowing assis machine',
      'Soulevé de terre',
      'Pull-over',
      'Extensions lombaires',
      'Shrugs',
    ],
  },
  {
    label: 'Épaules',
    names: [
      'Développé militaire',
      'Développé épaules haltères',
      'Développé épaules machine',
      'Développé Arnold',
      'Élévations latérales',
      'Élévations latérales à la poulie',
      'Élévations frontales',
      'Oiseau',
      'Pec deck inversé',
      'Face pull',
      'Rowing menton',
    ],
  },
  {
    label: 'Biceps',
    names: [
      'Curl barre',
      'Curl barre EZ',
      'Curl haltères',
      'Curl marteau',
      'Curl pupitre',
      'Curl incliné',
      'Curl à la poulie',
      'Curl concentré',
      'Curl machine',
    ],
  },
  {
    label: 'Triceps',
    names: [
      'Extension triceps à la poulie',
      'Extension triceps à la corde',
      'Extension triceps nuque',
      'Barre au front',
      'Développé couché prise serrée',
      'Kickback triceps',
      'Dips entre deux bancs',
    ],
  },
  {
    label: 'Jambes',
    names: [
      'Squat',
      'Squat avant',
      'Squat guidé',
      'Hack squat',
      'Goblet squat',
      'Presse à cuisses',
      'Fentes',
      'Fentes bulgares',
      'Fentes marchées',
      'Step-up',
      'Leg extension',
      'Leg curl',
      'Soulevé de terre roumain',
      'Soulevé de terre jambes tendues',
      'Good morning',
      'Hip thrust',
      'Kickback fessiers',
      'Abducteurs',
      'Adducteurs',
      'Mollets debout',
      'Mollets assis',
      'Mollets à la presse',
    ],
  },
  {
    label: 'Abdos',
    names: [
      'Crunch',
      'Crunch à la poulie',
      'Crunch machine',
      'Relevé de jambes',
      'Gainage',
      'Gainage latéral',
      'Roue abdominale',
      'Russian twist',
      'Mountain climbers',
    ],
  },
  {
    label: 'Cardio',
    names: [
      'Vélo',
      'Vélo elliptique',
      'Tapis de course',
      'Marche sur tapis',
      'Marche inclinée',
      'Rameur',
      'SkiErg',
      'Machine à escalier',
    ],
  },
];

/** Groupe des exercices créés à la main dont ni le nom ni les muscles ne disent où les ranger. */
export const OTHER_GROUP = 'Autres';

const GROUP_OF = new Map<string, string>();
for (const group of CATALOG) for (const name of group.names) GROUP_OF.set(norm(name), group.label);

const MUSCLE_GROUP: Record<MuscleId, string> = {
  pectoraux: 'Pectoraux',
  dos: 'Dos',
  epaules: 'Épaules',
  biceps: 'Biceps',
  triceps: 'Triceps',
  abdos: 'Abdos',
  quadriceps: 'Jambes',
  ischios: 'Jambes',
  fessiers: 'Jambes',
  adducteurs: 'Jambes',
  mollets: 'Jambes',
};

/** Vrai pour un exercice de la liste de base (reconnu à son nom, sans accents ni casse). */
export const isBuiltin = (name: string): boolean => GROUP_OF.has(norm(name));

/**
 * Groupe où ranger un exercice : celui de la liste de base, sinon « Cardio » ou le groupe
 * de son premier muscle, sinon « Autres ».
 */
export function groupOf(e: Exercise): string {
  const builtin = GROUP_OF.get(norm(e.name));
  if (builtin) return builtin;
  if (kindOf(e) === 'cardio') return 'Cardio';
  const first = musclesOf(e)[0];
  return first ? MUSCLE_GROUP[first] : OTHER_GROUP;
}

export interface ExerciseGroup {
  label: string;
  items: Exercise[];
}

/** Bibliothèque rangée par groupe, dans l'ordre de la liste de base ; ordre alphabétique dans un groupe. */
export function groupExercises(exercises: Exercise[]): ExerciseGroup[] {
  const groups = new Map<string, Exercise[]>();
  for (const label of [...CATALOG.map((g) => g.label), OTHER_GROUP]) groups.set(label, []);
  for (const e of exercises) groups.get(groupOf(e))?.push(e);
  const out: ExerciseGroup[] = [];
  for (const [label, items] of groups) {
    if (items.length) out.push({ label, items: items.sort((a, b) => a.name.localeCompare(b.name, 'fr')) });
  }
  return out;
}

/**
 * Identifiant d'un exercice de la liste de base, tiré de son nom. Deux fenêtres de l'appli qui
 * complètent la liste en même temps écrivent ainsi les mêmes entrées, sans doublon.
 */
export const builtinId = (name: string): string => `base-${norm(name).replace(/[^a-z0-9]+/g, '-')}`;

/** Exercices de la liste de base absents de la bibliothèque, prêts à y être ajoutés. */
export function missingBuiltins(exercises: Exercise[], now: number = Date.now()): Exercise[] {
  const known = new Set(exercises.map((e) => norm(e.name)));
  const out: Exercise[] = [];
  for (const group of CATALOG) {
    for (const name of group.names) {
      if (known.has(norm(name))) continue;
      // « Tractions assistées », « Gainage », « Vélo » : le type de séries est posé d'après le nom.
      const kind = guessKind(name);
      out.push({ id: builtinId(name), name, createdAt: now, ...(kind !== 'reps' ? { kind } : {}) });
    }
  }
  return out;
}

/** La bibliothèque complétée par la liste de base. Renvoie le tableau tel quel s'il ne manque rien. */
export function withBuiltins(exercises: Exercise[], now: number = Date.now()): Exercise[] {
  const missing = missingBuiltins(exercises, now);
  return missing.length ? [...exercises, ...missing] : exercises;
}
