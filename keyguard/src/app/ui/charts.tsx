import { useEffect, useRef, useState } from 'react';
import type { VaultHealth } from '../../core/security/analysis';
import { DAY, isScheduled } from '../../core/security/analysis';
import type { Account } from '../../core/types';
import { date, relative } from '../messages';

export const scoreWord = (s: number) => (s >= 85 ? 'Excellent' : s >= 70 ? 'Bon' : s >= 50 ? 'À renforcer' : 'Fragile');

/** Le chiffre rejoint sa valeur en même temps que l'arc. */
function useCount(to: number) {
  const [n, setN] = useState(to), from = useRef(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(to); return; }
    const a = from.current, t0 = performance.now(); let id = 0;
    const tick = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 900)); setN(from.current = Math.round(a + (to - a) * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);
  }, [to]);
  return n;
}

export function ScoreDial({ score }: { score: number | null }) {
  const R = 84, C = 2 * Math.PI * R, arc = 0.75;
  const v = (score ?? 0) / 100, shown = useCount(score ?? 0);
  return (
    <div className="dial" role="img" aria-label={score === null ? 'Score indisponible' : `Score de sécurité ${score} sur 100, ${scoreWord(score)}`}>
      <svg viewBox="0 0 200 200">
        <g transform="rotate(135 100 100)" fill="none" strokeWidth="10" strokeLinecap="round">
          <circle cx="100" cy="100" r={R} stroke="var(--track)" strokeDasharray={`${C * arc} ${C}`} />
          {score !== null && score > 0 && <circle className="dial-v" cx="100" cy="100" r={R} stroke="var(--accent)" strokeDasharray={`${C * arc * v} ${C}`} />}
        </g>
      </svg>
      <div><strong>{score === null ? '–' : shown}</strong><span>{score === null ? 'Aucun compte' : scoreWord(score)}</span></div>
    </div>
  );
}

export function StrengthBar({ h }: { h: VaultHealth }) {
  const parts = [['strong', h.strong, h.strong > 1 ? 'robustes' : 'robuste'], ['fair', h.fair, h.fair > 1 ? 'moyens' : 'moyen'], ['weak', h.weak, h.weak > 1 ? 'faibles' : 'faible']] as const;
  return (
    <div className="sbar">
      <div className="sbar-track" aria-hidden="true">{parts.map(([k, n, w]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} title={`${n} ${w}`} />)}</div>
      <ul>{parts.map(([k, n, w]) => <li key={k}><i className={k} /><b>{n}</b> {w}</li>)}</ul>
    </div>
  );
}

/** Les 90 prochains jours sur une ligne. Les points trop proches s'empilent sur plusieurs étages. */
export function Horizon({ accounts, now, onPick }: { accounts: Account[]; now: number; onPick: (id: string) => void }) {
  const SPAN = 90;
  const list = accounts.filter(a => !a.deletedAt && isScheduled(a) && a.rotation.nextAt! < now + SPAN * DAY).sort((a, b) => a.rotation.nextAt! - b.rotation.nextAt!);
  const lanes: number[] = [];
  const items = list.map(a => {
    const x = Math.max(0, (a.rotation.nextAt! - now) / (SPAN * DAY)) * 100;
    let lane = lanes.findIndex(last => x - last > 22);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = x;
    return { a, x, lane };
  });
  return (
    <div className="horizon">
      <div className="horizon-plot" style={{ height: Math.max(1, lanes.length) * 34 + 8 }}>
        {[0, 30, 60, 90].map(d => <i key={d} className="tick" style={{ left: `${(d / SPAN) * 100}%` }} />)}
        {items.map(({ a, x, lane }) => (
          <button type="button" key={a.id} className={x > 78 ? 'pin flip' : 'pin'} style={{ left: `${x}%`, bottom: lane * 34 }}
            onClick={() => onPick(a.id)} title={`${a.name}, ${date(a.rotation.nextAt!)} (${relative(a.rotation.nextAt!, now)})`}><i /><span>{a.name}</span></button>
        ))}
      </div>
      <div className="horizon-axis"><span>Aujourd’hui</span><span>30 j</span><span>60 j</span><span>90 j</span></div>
    </div>
  );
}
