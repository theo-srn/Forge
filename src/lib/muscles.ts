// Groupes musculaires : la liste, et leur détection d'après le nom de l'exercice.
import { norm } from './format';
import type { Exercise, MuscleId } from './types';

/** Dans l'ordre d'affichage : haut du corps, tronc, jambes. */
export const MUSCLES: { id: MuscleId; label: string }[] = [
  { id: 'pectoraux', label: 'Pectoraux' },
  { id: 'dos', label: 'Dos' },
  { id: 'epaules', label: 'Épaules' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'triceps', label: 'Triceps' },
  { id: 'abdos', label: 'Abdos' },
  { id: 'quadriceps', label: 'Quadriceps' },
  { id: 'ischios', label: 'Ischios' },
  { id: 'fessiers', label: 'Fessiers' },
  { id: 'adducteurs', label: 'Adducteurs' },
  { id: 'mollets', label: 'Mollets' },
];

const LABELS = new Map(MUSCLES.map((m) => [m.id, m.label]));

export const muscleLabel = (id: MuscleId) => LABELS.get(id) ?? id;
export const isMuscleId = (v: unknown): v is MuscleId => LABELS.has(v as MuscleId);

/**
 * Règles appliquées au nom sans accents ni majuscules ; la première qui correspond l'emporte.
 * L'ordre compte : « leg curl » avant « curl », « rowing menton » avant « rowing », etc.
 */
const RULES: [RegExp, MuscleId[]][] = [
  // Jambes : les noms précis d'abord
  [/souleve de terre.*(roumain|jambes? tendues?)|romanian|\brdl\b|stiff/, ['ischios', 'fessiers']],
  [/souleve de terre|deadlift/, ['ischios', 'fessiers', 'dos']],
  [/good morning/, ['ischios', 'dos']],
  [/leg curl|ischio/, ['ischios']],
  [/leg extension|sissy/, ['quadriceps']],
  [/hip thrust|pont fessier|fessier|glute|abduct/, ['fessiers']],
  [/adduct/, ['adducteurs']],
  [/mollet|calf/, ['mollets']],
  // Abdos (avant « élévation » et « latéral », qui désignent sinon les épaules)
  [
    /crunch|gainage|planche|(releve|elevation)s? de (jambes|genoux|bassin)|abdo|russian twist|sit.?up|oblique|mountain climber/,
    ['abdos'],
  ],
  // Épaules (avant « développé », « rowing », « presse » et « écarté »)
  [
    /developpe (militaire|epaules?|arnold)|militaire|overhead press|shoulder press|arnold|presse (a |aux )?epaules?/,
    ['epaules', 'triceps'],
  ],
  [/(butterfly|pec deck|fly|ecarte).*(invers|reverse)|reverse fly/, ['epaules']],
  [/elevation|oiseau|face pull|rowing menton|epaule|deltoide|lateral/, ['epaules']],
  // Jambes : les mouvements de poussée
  [/squat|presse|leg press|fente|lunge|step.?up/, ['quadriceps', 'fessiers']],
  // Dos, hors tirages
  [/shrug|haussement|trapeze/, ['dos']],
  [/lombaire|hyperextension/, ['dos']],
  [/pull.?over/, ['dos', 'pectoraux']],
  // Bras
  [/developpe.*prise serree/, ['triceps', 'pectoraux']],
  [/triceps|barre au front|skull|kickback|pushdown/, ['triceps']],
  [/curl/, ['biceps']],
  // Pectoraux
  [/ecarte|pec|butterfly|\bfly\b/, ['pectoraux']],
  [/dips|pompe|push.?up/, ['pectoraux', 'triceps']],
  [/developpe|bench|chest press|couche/, ['pectoraux', 'triceps']],
  // Dos : tirages
  [/traction|pull.?up|chin.?up|tirage|rowing|\brow\b|pulldown|t.?bar/, ['dos', 'biceps']],
];

/** Groupes musculaires déduits du nom. Tableau vide si le nom n'est pas reconnu. */
export function guessMuscles(name: string): MuscleId[] {
  const n = norm(name);
  for (const [pattern, muscles] of RULES) if (pattern.test(n)) return muscles;
  return [];
}

/** Groupes d'un exercice : le choix fait à la main s'il existe, sinon la détection. */
export const musclesOf = (e: Exercise): MuscleId[] => e.muscles ?? guessMuscles(e.name);
