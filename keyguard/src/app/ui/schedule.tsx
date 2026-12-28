import { useState } from 'react';
import type { Account } from '../../core/types';
import { isQueued, MAX_FREQUENCY } from '../../core/vault/accounts';
import { date } from '../messages';
import { session, useOpen } from '../session';
import { Switch } from './kit';

export function FrequencyPicker({ days, onChange, label, disabled }: { days: number; onChange: (d: number) => void; label: string; disabled?: boolean }) {
  const std = [30, 60, 90];
  const [custom, setCustom] = useState(!std.includes(days));
  const [text, setText] = useState(String(days));
  const n = Number(text);
  const valid = Number.isInteger(n) && n >= 1 && n <= MAX_FREQUENCY;
  const commit = () => { if (valid) { if (n !== days) onChange(n); } else setText(String(days)); };
  return (
    <span className="freq">
      <select aria-label={label} disabled={disabled} value={custom ? 'custom' : String(days)} onChange={e => {
        if (e.target.value === 'custom') { setCustom(true); setText(String(days)); } else { setCustom(false); onChange(Number(e.target.value)); }
      }}>{std.map(d => <option key={d} value={d}>{d} jours</option>)}<option value="custom">Personnalisée</option></select>
      {custom && <span className="freq-n"><input type="number" min={1} max={MAX_FREQUENCY} aria-label={`${label}, en jours`} disabled={disabled} value={text} aria-invalid={!valid}
        onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />jours</span>}
    </span>
  );
}

export function ScheduleControl({ account: a, compact }: { account: Account; compact?: boolean }) {
  const { accounts } = useOpen();
  const save = (on: boolean, days: number) => void session.attempt(() => accounts.setSchedule(a.id, on, days));
  return (
    <div className={compact ? 'schedule compact' : 'schedule'}>
      <Switch label={`Rotation de ${a.name}`} checked={a.rotation.enabled} onChange={v => save(v, a.rotation.everyDays)} />
      {!compact && <span>{a.rotation.enabled ? 'Activée' : 'Désactivée'}</span>}
      <FrequencyPicker key={a.id} label={`Fréquence pour ${a.name}`} days={a.rotation.everyDays} onChange={d => save(a.rotation.enabled, d)} />
      {!compact && a.rotation.nextAt && a.rotation.state === 'idle' && <span className="muted">Prochaine : {date(a.rotation.nextAt)}{isQueued(a) ? ' (ajouté au prochain cycle)' : ''}</span>}
    </div>
  );
}
