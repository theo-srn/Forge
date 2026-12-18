import type { CardioUnit } from './types';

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

/** Écart de poids signé : "+0,8 kg", "−1,2 kg", ou "=" quand il s'arrondit à zéro. */
export function fmtDelta(delta: number, digits = 1): string {
  const unit = 10 ** digits;
  const rounded = Math.round(delta * unit) / unit;
  if (rounded === 0) return '=';
  return `${rounded > 0 ? '+' : '−'}${fmtNum(Math.abs(rounded), digits)} kg`;
}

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

/** Durée d'un effort cardio : "45 s", "10 min", "1 h 05", ou "7:42" quand il y a des secondes. */
export function fmtEffort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  return s % 60 === 0 ? fmtDuration(s * 1000) : fmtClock(s);
}

/** Durée telle qu'affichée dans un champ de saisie, en minutes : "10", ou "7:42" avec des secondes. */
export function fmtDurationInput(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const s = Math.max(0, Math.round(seconds));
  return s % 60 === 0 ? String(s / 60) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Lit une durée saisie en minutes : "10" → 600 s, "7:42" → 462 s.
 * La virgule et le point du clavier numérique valent deux-points : "7,42" → 462 s.
 */
export function parseDuration(text: string): number | null {
  const m = text.trim().match(/^(\d*)(?:[:.,](\d*))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const total = Number(m[1] || 0) * 60 + Number(m[2] || 0);
  return total > 0 ? total : null;
}

// ---------- Cardio ----------

/** "2,8 km", "2 000 m", "45 étages" */
export function fmtDistance(d: number, unit: CardioUnit): string {
  if (unit === 'km') return `${fmtNum(d)} km`;
  if (unit === 'm') return `${fmtNum(d, 0)} m`;
  return `${fmtNum(d, 0)} ${d > 1 ? 'étages' : 'étage'}`;
}

/** Vitesse moyenne : en km/h pour une distance, en étages par minute pour un escalier. */
export function speedOf(distance: number, seconds: number, unit: CardioUnit): number {
  if (seconds <= 0) return 0;
  if (unit === 'floors') return (distance / seconds) * 60;
  return ((unit === 'm' ? distance / 1000 : distance) / seconds) * 3600;
}

/** "16,8 km/h", "4,5 étages/min" (ou "4,5 ét./min" en version courte). */
export function fmtSpeed(speed: number, unit: CardioUnit, short = false): string {
  const per = unit === 'floors' ? (short ? 'ét./min' : 'étages/min') : 'km/h';
  return `${fmtNum(speed, 1)} ${per}`;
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

/** Date décalée de `days` jours : addDays('2026-12-31', 1) → '2027-01-01'. */
export function addDays(iso: string, days: number): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() + days);
  return isoDate(d);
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

/** Façon de lire les séries d'un exercice. */
export interface SetFormat {
  /** La valeur `reps` d'une série est une durée en secondes. */
  timed: boolean;
  /** Cardio : unité de la distance. `null` pour les autres exercices. */
  unit: CardioUnit | null;
}

export const REPS_FORMAT: SetFormat = { timed: false, unit: null };
export const TIMED_FORMAT: SetFormat = { timed: true, unit: null };
export const cardioFormat = (unit: CardioUnit): SetFormat => ({ timed: true, unit });

/**
 * "60 kg × 10", "−20 kg × 8" avec une aide, "10 reps" sans charge, "45 s" pour une série
 * chronométrée, "2,8 km en 10 min" en cardio.
 */
export function describeSet(
  weight: number | null,
  reps: number | null,
  format: SetFormat = REPS_FORMAT,
  distance = 0,
): string {
  const r = reps ?? 0;
  if (format.unit) return distance > 0 ? `${fmtDistance(distance, format.unit)} en ${fmtEffort(r)}` : fmtEffort(r);
  if (format.timed) return weight ? `${fmtLoad(weight)} × ${fmtSeconds(r)}` : fmtSeconds(r);
  return weight ? `${fmtLoad(weight)} × ${r}` : `${r} reps`;
}

/** Forme courte, sans unité de charge : "60 × 10", ou "2,8 km · 10 min" en cardio. */
export function shortSet(weight: number | null, reps: number, format: SetFormat = REPS_FORMAT, distance = 0): string {
  if (format.unit) return distance > 0 ? `${fmtDistance(distance, format.unit)} · ${fmtEffort(reps)}` : fmtEffort(reps);
  const qty = format.timed ? fmtSeconds(reps) : String(reps);
  if (weight) return `${fmtSigned(weight)} × ${qty}`;
  return format.timed ? qty : `${qty} reps`;
}
