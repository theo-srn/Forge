// Briques d'interface partagées par tous les écrans.
import { type ReactNode, type Ref, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx, fmtInput, fmtNum, parseNum } from '../lib/format';
import { useScrollMemory } from '../lib/hooks';
import { goBack, type SheetHandle } from '../lib/router';
import { useToasts } from '../lib/toast';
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

/**
 * Champ numérique. Type texte + clavier numérique : le clavier français saisit une
 * virgule, qu'un champ `type="number"` refuse selon les navigateurs.
 */
export function NumberField({
  value,
  onChange,
  decimal,
  placeholder,
  ariaLabel,
  className,
  ref,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  decimal?: boolean;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  // Texte en cours de frappe ("62," n'est pas encore un nombre) ; `null` hors saisie.
  const [draft, setDraft] = useState<string | null>(null);
  // Vrai juste après la prise de focus : la première frappe remplace alors toute la valeur.
  const fresh = useRef(false);
  const shown = draft ?? fmtInput(value);
  return (
    <input
      ref={ref}
      className={className}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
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
        const atFocus = el.value;
        requestAnimationFrame(() => {
          if (document.activeElement === el && el.value === atFocus) el.setSelectionRange(0, el.value.length);
        });
      }}
      onPointerDown={(e) => {
        // Second tap dans le champ déjà actif : on veut placer le curseur, pas tout remplacer.
        if (document.activeElement === e.currentTarget) fresh.current = false;
      }}
      onChange={(e) => {
        const native = e.nativeEvent as InputEvent;
        const typed =
          fresh.current && native.data && (native.inputType === 'insertText' || native.inputType === 'insertCompositionText');
        fresh.current = false;
        let text = (typed ? native.data! : e.target.value).replace(/[^\d.,]/g, '');
        if (!decimal) text = text.replace(/[.,]/g, '');
        // Un seul séparateur décimal, deux décimales au plus.
        const m = text.match(/^(\d{0,4})(?:([.,])(\d{0,2}))?/);
        text = m ? m[1] + (m[2] ? m[2] + (m[3] ?? '') : '') : '';
        setDraft(text);
        onChange(parseNum(text));
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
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
        <div key={t.id} className={cx('toast', `toast-${t.kind}`)}>
          {t.kind === 'pr' && <Icon name="trophy" size={20} />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>,
    document.body,
  );
}
