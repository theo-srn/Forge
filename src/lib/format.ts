export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

// ---------- Nombres ----------

const numberFormats = new Map<number, Intl.NumberFormat>();

export function fmtNum(n: number, maxDigits = 2): string {
  let nf = numberFormats.get(maxDigits);
  if (!nf) {
    nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: maxDigits });
    numberFormats.set(maxDigits, nf);
  }
  return nf.format(n);
}

export const fmtKg = (n: number, maxDigits = 2) => `${fmtNum(n, maxDigits)} kg`;

/** Nombre signé avec un vrai signe moins : "−20". */
export const fmtSigned = (n: number, maxDigits = 2) => (n < 0 ? `−${fmtNum(-n, maxDigits)}` : fmtNum(n, maxDigits));

/** Charge d'une série : "62,5 kg", ou "−20 kg" quand c'est une aide. */
export const fmtLoad = (kg: number) => `${fmtSigned(kg)} kg`;

/** Valeur telle qu'affichée dans un champ de saisie (virgule décimale). */
export function fmtInput(n: number | null | undefined): string {
  return n == null ? '' : String(n).replace('.', ',');
}

/** Accepte la virgule (clavier français) comme le point. */
export function parseNum(text: string): number | null {
  const t = text.replace(',', '.').trim();
  if (!t || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------- Durées ----------

/** 95 → "1:35", 3725 → "1:02:05" */
export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Durée d'une série : "45 s", puis "1:30" à partir d'une minute. */
export const fmtSeconds = (s: number) => (s < 60 ? `${Math.round(s)} s` : fmtClock(s));

/** "42 min", "1 h 05" */
export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

// ---------- Dates ----------

export function isoDate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Date locale à midi : à l'abri des changements d'heure. */
export function fromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

const dfShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const dfShortYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const dfWeekdayDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const dfLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const dfLongYear = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dfMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const dfTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dfWeekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const sameYear = (ts: number) => new Date(ts).getFullYear() === new Date().getFullYear();

/** "12 nov." — avec l'année si ce n'est pas l'année en cours. */
export const fmtDate = (ts: number) => (sameYear(ts) ? dfShort : dfShortYear).format(ts);
/** "jeu. 12 nov." */
export const fmtDateWeekday = (ts: number) => (sameYear(ts) ? dfWeekdayDay : dfShortYear).format(ts);
/** "Jeudi 12 novembre" */
export const fmtDateLong = (ts: number) => capitalize((sameYear(ts) ? dfLong : dfLongYear).format(ts));
/** "Décembre 2026" */
export const fmtMonth = (ts: number) => capitalize(dfMonth.format(ts));
/** "18:42" */
export const fmtTime = (ts: number) => dfTime.format(ts);
/** "jeu" */
export const fmtWeekday = (ts: number) => dfWeekday.format(ts).replace('.', '');

/** Nombre de jours calendaires écoulés depuis `ts`. */
export function daysAgo(ts: number, now: number = Date.now()): number {
  const a = new Date(ts);
  const b = new Date(now);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((db - da) / 86400000);
}

/** "aujourd'hui", "hier", "il y a 3 j", puis la date. */
export function fmtRelative(ts: number): string {
  const d = daysAgo(ts);
  if (d <= 0) return "aujourd'hui";
  if (d === 1) return 'hier';
  if (d < 7) return `il y a ${d} j`;
  return fmtDate(ts);
}

// ---------- Texte ----------

/** Minuscules, sans accents, espaces réduits : sert à comparer et chercher des noms. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanName(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim().slice(0, 60);
  return capitalize(t);
}

export const plural = (n: number, one: string, many: string = one + 's') => `${n} ${n > 1 ? many : one}`;

// ---------- Séries ----------

/** "60 kg × 10", "−20 kg × 8" avec une aide, "10 reps" sans charge, "45 s" pour une série chronométrée. */
export function describeSet(weight: number | null, reps: number | null, timed = false): string {
  const r = reps ?? 0;
  if (timed) return weight ? `${fmtLoad(weight)} × ${fmtSeconds(r)}` : fmtSeconds(r);
  return weight ? `${fmtLoad(weight)} × ${r}` : `${r} reps`;
}

/** Forme courte, sans unité de charge : "60 × 10". */
export function shortSet(weight: number | null, reps: number, timed = false): string {
  const qty = timed ? fmtSeconds(reps) : String(reps);
  if (weight) return `${fmtSigned(weight)} × ${qty}`;
  return timed ? qty : `${qty} reps`;
}
