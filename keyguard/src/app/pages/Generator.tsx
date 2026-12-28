import { Copy, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { entropyBits, generatePassword, MAX_LENGTH, MIN_LENGTH, PRESETS, type Complexity } from '../../core/generator';
import type { GeneratorOptions } from '../../core/types';
import { nav } from '../nav';
import { session } from '../session';
import { Button, ColoredSecret, Segmented, StrengthMeter, Switch } from '../ui/kit';

const same = (a: GeneratorOptions, b: GeneratorOptions) => (Object.keys(a) as (keyof GeneratorOptions)[]).every(k => a[k] === b[k]);

export function GeneratorControls({ value: o, onChange, min = MIN_LENGTH }: { value: GeneratorOptions; onChange: (o: GeneratorOptions) => void; min?: number }) {
  const preset = (Object.keys(PRESETS) as Complexity[]).find(k => same(PRESETS[k], o)) ?? null;
  const kinds: [keyof GeneratorOptions, string, string][] = [['upper', 'Majuscules', 'A à Z'], ['lower', 'Minuscules', 'a à z'], ['digits', 'Chiffres', '0 à 9'], ['symbols', 'Caractères spéciaux', '! @ # $ % …']];
  const on = kinds.filter(([k]) => o[k]).length;
  return (
    <div className="controls">
      <div className="control"><span>Niveau de complexité{!preset && <small>Réglage personnalisé</small>}</span>
        <Segmented label="Niveau de complexité" value={preset} onChange={k => onChange({ ...PRESETS[k], length: Math.max(min, PRESETS[k].length) })} options={[['standard', 'Standard'], ['strong', 'Fort'], ['maximum', 'Maximal']]} /></div>
      <div className="control"><label htmlFor="gen-length">Longueur <small>{o.length} caractères</small></label><input id="gen-length" type="range" min={min} max={MAX_LENGTH} value={o.length} style={{ ['--p' as string]: `${((o.length - min) / (MAX_LENGTH - min)) * 100}%` }} onChange={e => onChange({ ...o, length: Number(e.target.value) })} /></div>
      {kinds.map(([k, l, h]) => <div className="control" key={k}><span>{l}<small>{h}</small></span><Switch label={l} checked={o[k] as boolean} disabled={!!o[k] && on === 1} onChange={v => onChange({ ...o, [k]: v })} /></div>)}
      <div className="control"><span>Exclure les caractères ambigus<small>I, l, 1, O, 0, B, 8…</small></span><Switch label="Exclure les caractères ambigus" checked={o.excludeAmbiguous} onChange={v => onChange({ ...o, excludeAmbiguous: v })} /></div>
    </div>
  );
}

export function Generator() {
  const [o, setO] = useState<GeneratorOptions>(PRESETS.strong);
  const [pw, setPw] = useState(() => generatePassword(PRESETS.strong));
  const change = (n: GeneratorOptions) => { setO(n); setPw(generatePassword(n)); };
  return (
    <div className="page narrow">
      <h1>Générateur</h1>
      <div className="gen-out">
        <output className="mono" aria-label="Mot de passe généré"><ColoredSecret value={pw} /></output>
        <div className="row between wrap"><StrengthMeter password={pw} /><span className="muted">{Math.round(entropyBits(o))} bits d’entropie</span></div>
        <div className="row wrap"><Button kind="primary" onClick={() => void session.copy(pw, 'Mot de passe')}><Copy size={16} />Copier</Button><Button onClick={() => setPw(generatePassword(o))}><RefreshCw size={16} />Un autre</Button><Button kind="ghost" onClick={() => nav.draft(pw)}><Plus size={16} />Créer un compte avec</Button></div>
      </div>
      <GeneratorControls value={o} onChange={change} />
      <p className="muted">Tirage par le générateur cryptographique du système, sans biais. Rien n’est enregistré ni envoyé.</p>
    </div>
  );
}
