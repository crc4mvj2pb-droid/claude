import { AlertTriangle, CalendarClock, Check, CircleAlert, CircleCheck, CircleX, Copy, Eye, EyeOff, Hand, LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { levelOf, strengthOf, type StrengthLevel } from '../../core/security/strength';
import type { OperationStatus } from '../../core/types';
import { LEVELS, STATUSES } from '../messages';
import { session } from '../session';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path d="M24.600 12.200A9.500 9.500 0 0 0 7.300 12M7.400 19.800A9.500 9.500 0 0 0 24.700 20" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M16 10.500a3.600 3.600 0 0 1 1.700 6.770l.9 4.730h-5.200l.9-4.730A3.600 3.600 0 0 1 16 10.500z" fill="#fff" />
    </svg>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'ghost' | 'danger'; busy?: boolean };
export function Button({ kind = 'plain', busy, children, className = '', disabled, ...p }: BtnProps) {
  return (
    <button type="button" {...p} disabled={disabled || busy} className={`btn ${kind} ${className}`}>
      {busy && <LoaderCircle size={16} className="spin" />}{children}
    </button>
  );
}
export function IconButton({ label, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" {...p} className={`icon-btn ${className}`} aria-label={label} title={label}>{children}</button>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <p className="error" role="alert">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function PasswordInput(p: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-input">
      <input spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" {...p} type={show ? 'text' : 'password'} className="mono" />
      <IconButton label={show ? 'Masquer' : 'Afficher'} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton>
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="switch" onClick={() => onChange(!checked)}><i /></button>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T | null; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}

export function Modal({ title, onClose, children, wide, className = '' }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Au clavier ou au lecteur d'écran, fermer doit ramener à l'endroit d'où l'on vient. React retire la fenêtre avant que le navigateur ne le fasse.
  useLayoutEffect(() => {
    const d = ref.current!, from = document.activeElement;
    if (!d.open) d.showModal();
    return () => { d.close(); if (from instanceof HTMLElement && from.isConnected) from.focus(); };
  }, []);
  return (
    <dialog ref={ref} className={`modal ${wide ? 'wide' : ''} ${className}`} aria-label={title}
      onCancel={e => { e.preventDefault(); onClose(); }} onPointerDown={e => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-in">
        <header><h2>{title}</h2><IconButton label="Fermer" onClick={onClose}><X size={18} /></IconButton></header>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ title, children, action, danger, onConfirm, onClose, typed }: {
  title: string; children: ReactNode; action: string; danger?: boolean; typed?: string; onConfirm: () => Promise<unknown>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">{children}
        {typed && <Field label={`Écrivez ${typed} pour confirmer`}>{id => <input id={id} value={text} onChange={e => setText(e.target.value)} autoComplete="off" />}</Field>}
      </div>
      <footer>
        <Button onClick={onClose}>Annuler</Button>
        <Button kind={danger ? 'danger' : 'primary'} busy={busy} disabled={!!typed && text !== typed}
          onClick={async () => { setBusy(true); await session.attempt(onConfirm); setBusy(false); onClose(); }}>{action}</Button>
      </footer>
    </Modal>
  );
}

const STATUS_ICON = { scheduled: CalendarClock, in_progress: LoaderCircle, success: CircleCheck, failed: CircleX, requires_action: Hand };
export function StatusBadge({ status }: { status: OperationStatus | 'scheduled' }) {
  const I = STATUS_ICON[status];
  return <span className={`status ${status}`}><I size={15} className={status === 'in_progress' ? 'spin' : ''} />{STATUSES[status]}</span>;
}

const LEVEL_ICON = { strong: CircleCheck, fair: CircleAlert, weak: AlertTriangle };
export function LevelBadge({ level }: { level: StrengthLevel }) {
  const I = LEVEL_ICON[level];
  return <span className={`level ${level}`}><I size={15} />{LEVELS[level]}</span>;
}

export function StrengthMeter({ password, inputs }: { password: string; inputs?: string[] }) {
  if (!password) return <div className="meter"><div className="bars" data-n="0"><i /><i /><i /><i /></div><span>Saisissez un mot de passe</span></div>;
  const s = strengthOf(password, inputs);
  const level = levelOf(s);
  return <div className={`meter ${level}`}><div className="bars" data-n={Math.max(1, s.score)}><i /><i /><i /><i /></div><span>{LEVELS[level]}</span></div>;
}

/** Chiffres et symboles teintés : un mot de passe recopié à la main se lit sans confusion. */
export function ColoredSecret({ value }: { value: string }) {
  return <>{[...value].map((c, i) => <span key={i} className={/[0-9]/.test(c) ? 'c-digit' : /[A-Za-z]/.test(c) ? '' : 'c-symbol'}>{c}</span>)}</>;
}

/** Masqué par défaut, remasqué seul après 30 s. */
export function SecretValue({ value, label = 'Mot de passe' }: { value: string; label?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(false); }, [value]);
  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(false), 30_000); return () => clearTimeout(t); }, [show]);
  return (
    <div className="secret">
      <code className="mono">{show ? <ColoredSecret value={value} /> : '••••••••••••'}</code>
      <IconButton label={show ? 'Masquer' : 'Afficher'} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton>
      <IconButton label={`Copier : ${label}`} onClick={() => void session.copy(value, label)}><Copy size={17} /></IconButton>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty">{icon}<h3>{title}</h3>{children}</div>;
}
export function Note({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad' | 'good'; children: ReactNode }) {
  const I = tone === 'good' ? Check : tone === 'info' ? CircleAlert : AlertTriangle;
  return <div className={`note ${tone}`}><I size={17} /><div>{children}</div></div>;
}

const HUES = [222, 262, 190, 12, 335, 150, 38, 290];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return <span className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42, ['--h' as string]: HUES[h % HUES.length] }}>{(name.trim()[0] ?? '?').toUpperCase()}</span>;
}

export function useNow(ms: number) {
  const [now, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return Math.max(now, 0);
}
