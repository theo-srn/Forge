// Briques d'interface partagées par tous les écrans.
import { type ReactNode, type Ref, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx, fmtDurationInput, fmtInput, fmtNum, parseDuration, parseNum } from '../lib/format';
import { useScrollMemory } from '../lib/hooks';
import { goBack, type SheetHandle } from '../lib/router';
import { dismissToast, useToasts } from '../lib/toast';
import type { Level } from '../lib/types';
import { Icon, type IconName } from './Icon';

// ---------- Structure d'écran ----------

export function Screen({
  header,
  children,
  scrollKey,
}: {
  header: ReactNode;
  children: ReactNode;
  /** Si fourni, la position de défilement est conservée entre deux visites. */
  scrollKey?: string;
}) {
  const scrollRef = useScrollMemory(scrollKey);
  return (
    <section className="screen">
      {header}
      <div className="screen-body" ref={scrollRef}>
        {children}
      </div>
    </section>
  );
}

/** En-tête : grand titre pour un onglet, bouton retour pour un sous-écran. */
export function TopBar({
  title,
  back,
  right,
}: {
  title: ReactNode;
  /** Route de repli du bouton retour. Absent : en-tête d'onglet. */
  back?: string;
  right?: ReactNode;
}) {
  return (
    <header className={cx('topbar', back ? 'topbar-sub' : 'topbar-root')}>
      {back && (
        <button className="icon-btn" onClick={() => goBack(back)} aria-label="Retour">
          <Icon name="chevronLeft" />
        </button>
      )}
      <h1 className="topbar-title">{title}</h1>
      {right && <div className="topbar-right">{right}</div>}
    </header>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  className,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button className={cx('icon-btn', className)} onClick={onClick} aria-label={label}>
      <Icon name={icon} />
    </button>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={28} />
      </div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="tile">
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {sub && <div className="tile-sub">{sub}</div>}
    </div>
  );
}

/** Valeur en kilogrammes, unité en petit : pour les tuiles. */
export function Kg({ v, digits = 2 }: { v: number; digits?: number }) {
  return (
    <>
      {fmtNum(v, digits)}
      <small> kg</small>
    </>
  );
}

// ---------- Contrôles ----------

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          className={cx('segmented-item', o.value === value && 'is-on')}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Choix d'un niveau parmi quelques-uns, chacun avec sa pastille de couleur (vert, orange, rouge).
 * Toucher le choix en cours l'efface.
 */
export function LevelPicker<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; level: Level }[];
  value: T | undefined;
  onChange: (v: T | undefined) => void;
  label: string;
}) {
  return (
    <div className="levels" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            className={cx('level', `is-${o.level}`, on && 'is-on')}
            aria-pressed={on}
            onClick={() => onChange(on ? undefined : o.value)}
          >
            <span className="level-dot" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('toggle', checked && 'is-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

export function Stepper({
  display,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
}: {
  display: ReactNode;
  onMinus: () => void;
  onPlus: () => void;
  minusLabel: string;
  plusLabel: string;
}) {
  return (
    <div className="stepper">
      <button onClick={onMinus} aria-label={minusLabel}>
        <Icon name="minus" size={20} />
      </button>
      <output>{display}</output>
      <button onClick={onPlus} aria-label={plusLabel}>
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}

interface FieldProps {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}

/** Ce qui distingue un champ d'un autre : son clavier, et la façon d'écrire et de lire la valeur. */
interface Codec {
  inputMode: 'decimal' | 'numeric';
  format: (value: number | null) => string;
  /** Retire du texte en cours de frappe ce que le champ n'accepte pas. */
  clean: (text: string) => string;
  parse: (text: string) => number | null;
}

const noop = () => {};

/**
 * Champ de saisie d'un nombre. Type texte + clavier numérique : le clavier français saisit une
 * virgule, qu'un champ `type="number"` refuse selon les navigateurs.
 */
function ValueField({ value, onChange, placeholder, ariaLabel, className, ref, codec }: FieldProps & { codec: Codec }) {
  // Texte en cours de frappe ("62," n'est pas encore un nombre) ; `null` hors saisie.
  const [draft, setDraft] = useState<string | null>(null);
  // Vrai juste après la prise de focus : la première frappe remplace alors toute la valeur.
  const fresh = useRef(false);
  const shown = draft ?? codec.format(value);
  return (
    <input
      ref={ref}
      className={className}
      type="text"
      inputMode={codec.inputMode}
      enterKeyHint="done"
      autoComplete="off"
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={shown}
      onFocus={(e) => {
        setDraft(shown);
        fresh.current = true;
        // Sélection visible de toute la valeur, faite après le tap (qui placerait sinon le curseur).
        const el = e.currentTarget;
        requestAnimationFrame(() => {
          if (document.activeElement === el && fresh.current) el.setSelectionRange(0, el.value.length);
        });
      }}
      onPointerDown={(e) => {
        // Second tap dans le champ déjà actif : on veut placer le curseur, pas tout remplacer.
        if (document.activeElement === e.currentTarget) fresh.current = false;
      }}
      // `onInput` et non `onChange` : React tait `onChange` quand la frappe redonne la même valeur
      // (un « 3 » tapé sur « 3 »), et la frappe suivante passerait encore pour la première.
      onInput={(e) => {
        const native = e.nativeEvent as InputEvent;
        const typed =
          fresh.current && native.data && (native.inputType === 'insertText' || native.inputType === 'insertCompositionText');
        fresh.current = false;
        const el = e.currentTarget;
        const text = codec.clean(typed ? native.data! : el.value);
        // Le champ suit tout de suite le texte retenu, même s'il est identique au précédent.
        if (el.value !== text) el.value = text;
        setDraft(text);
        onChange(codec.parse(text));
      }}
      // Champ contrôlé : React attend un `onChange`, la saisie est traitée par `onInput`.
      onChange={noop}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

/** Un seul séparateur décimal, deux décimales au plus, `digits` chiffres avant. */
function numberCodec(decimal: boolean, digits: number): Codec {
  const shape = new RegExp(`^(\\d{0,${digits}})(?:([.,])(\\d{0,2}))?`);
  return {
    inputMode: decimal ? 'decimal' : 'numeric',
    format: fmtInput,
    clean: (raw) => {
      let text = raw.replace(/[^\d.,]/g, '');
      if (!decimal) text = text.replace(/[.,]/g, '');
      const m = text.match(shape);
      return m ? m[1] + (m[2] ? m[2] + (m[3] ?? '') : '') : '';
    },
    parse: parseNum,
  };
}

const NUMBER_CODECS = new Map<string, Codec>();

/** Champ numérique : entier, ou décimal avec `decimal`. `digits` : chiffres acceptés avant la virgule. */
export function NumberField({ decimal = false, digits = 4, ...props }: FieldProps & { decimal?: boolean; digits?: number }) {
  const key = `${decimal}-${digits}`;
  let codec = NUMBER_CODECS.get(key);
  if (!codec) {
    codec = numberCodec(decimal, digits);
    NUMBER_CODECS.set(key, codec);
  }
  return <ValueField {...props} codec={codec} />;
}

const DURATION_CODEC: Codec = {
  // Clavier décimal : sa virgule (ou son point) sert de deux-points entre minutes et secondes.
  inputMode: 'decimal',
  format: fmtDurationInput,
  clean: (raw) => {
    const m = raw
      .replace(/[^\d.,:]/g, '')
      .replace(/[.,]/g, ':')
      .match(/^(\d{0,3})(?:(:)(\d{0,2}))?/);
    return m ? m[1] + (m[2] ? ':' + (m[3] ?? '') : '') : '';
  },
  parse: parseDuration,
};

/** Durée saisie en minutes ("10"), ou en minutes et secondes ("7:42"). La valeur est en secondes. */
export function DurationField(props: FieldProps) {
  return <ValueField {...props} codec={DURATION_CODEC} />;
}

// ---------- Panneaux ----------

export function Sheet({
  sheet,
  title,
  children,
  full,
}: {
  sheet: SheetHandle;
  title?: string;
  children: ReactNode;
  /** Plein écran : pour les panneaux contenant un champ de saisie (le clavier ne les masque pas). */
  full?: boolean;
}) {
  if (!sheet.isOpen) return null;
  return createPortal(
    <div className="sheet-root">
      <div className="sheet-backdrop" onClick={sheet.close} />
      <div className={cx('sheet', full && 'sheet-full')} role="dialog" aria-modal="true" aria-label={title}>
        {!full && <div className="sheet-grip" />}
        {title && (
          <header className="sheet-head">
            <h2>{title}</h2>
            <IconButton icon="x" label="Fermer" onClick={sheet.close} />
          </header>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Ligne d'action dans un panneau. */
export function SheetAction({
  icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon: IconName;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button className={cx('sheet-action', danger && 'is-danger')} onClick={onClick} disabled={disabled}>
      <Icon name={icon} size={22} />
      <span>{children}</span>
    </button>
  );
}

export function ConfirmSheet({
  sheet,
  title,
  children,
  confirmLabel,
  onConfirm,
  danger,
}: {
  sheet: SheetHandle;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <Sheet sheet={sheet} title={title}>
      <div className="sheet-body">
        {children && <p className="sheet-text">{children}</p>}
        <button
          className={cx('btn', danger ? 'btn-danger' : 'btn-primary')}
          onClick={() => {
            sheet.close();
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button className="btn btn-ghost" onClick={sheet.close}>
          Annuler
        </button>
      </div>
    </Sheet>
  );
}

// ---------- Messages ----------

export function Toasts() {
  const toasts = useToasts();
  if (!toasts.length) return null;
  // Rendu hors de l'appli pour rester au-dessus des panneaux.
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx('toast', `toast-${t.kind}`, t.action && 'has-action')}>
          {t.kind === 'pr' && <Icon name="trophy" size={20} />}
          <span>{t.message}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action?.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}
