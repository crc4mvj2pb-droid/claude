/** Page d'accueil. Les images sont des captures de la vraie démo (`npm run capture`), jamais des maquettes. */
import { ArrowRight, Check, FlaskConical, Lock, MonitorSmartphone, RefreshCw, TriangleAlert, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { DemoServiceHub, type Behavior } from '../../core/demo/services';
import { generatePassword, PRESETS } from '../../core/generator';
import { errorText } from '../messages';
import { session } from '../session';
import { Button, ColoredSecret, Logo } from '../ui/kit';
import dashboard from './dashboard.webp';
import lock from './lock.webp';
import phoneDashboard from './phone-dashboard.webp';
import phoneRotation from './phone-rotation.webp';
import phoneSecurity from './phone-security.webp';
import phoneVault from './phone-vault.webp';
import rotation from './rotation.webp';
import data from './scenes.json';
import type { Scene } from './scene';
import security from './security.webp';
import vault from './vault.webp';
import { CAP_COUNT, WORLDS } from './worlds';

type Spot = [x: number, y: number, w: number, h: number];
const spot = (k: keyof typeof data.spots) => data.spots[k] as Spot;
const row = (k: keyof typeof data.phone.spots) => data.phone.spots[k] as [y: number, h: number];
/** Même condition que dans styles.css : la fenêtre passe au-dessus du texte et montre l'application sur téléphone. */
const STACKED = '(max-width: 860px) and (orientation: portrait)';

const SHOTS = [
  { src: dashboard, at: spot('score'), phone: phoneDashboard, row: row('score'), tab: 'Score', alt: 'Tableau de bord : score de sécurité de 72 sur 100, huit mots de passe robustes, un moyen, quatre faibles.',
    title: 'Un score, et par où commencer', text: 'KEYGUARD évalue chaque mot de passe sur votre appareil, puis vous montre le compte à traiter en premier.' },
  { src: vault, at: spot('secret'), phone: phoneVault, row: row('secret'), tab: 'Coffre', alt: 'Coffre : liste des comptes et détail de Banque Alméria, son mot de passe affiché.',
    title: 'Des mots de passe que personne ne devine', text: 'Vingt caractères tirés au hasard. Vous n’avez plus à les retenir : ils restent chiffrés jusqu’à ce que vous les demandiez.' },
  { src: security, at: spot('leaks'), phone: phoneSecurity, row: row('leaks'), tab: 'Fuites', alt: 'Security Center : quatre comptes dont le mot de passe apparaît dans des fuites publiques.',
    title: 'Les fuites connues, vérifiées discrètement', text: 'La recherche passe par la base publique Pwned Passwords. Votre mot de passe ne quitte pas l’appareil : seul un fragment de son empreinte est envoyé.' },
  { src: rotation, at: spot('both'), phone: phoneRotation, row: row('both'), tab: 'Rotation', alt: 'Rotation interrompue : l’ancien et le nouveau mot de passe sont conservés côte à côte.',
    title: 'Un doute ? Les deux sont gardés', text: 'Si le site ne répond pas clairement, KEYGUARD conserve l’ancien et le nouveau mot de passe jusqu’à ce que la situation soit tranchée.' },
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Place la caméra : à 0 toute la fenêtre est visible, à 1 le détail la remplit. */
function pose([x, y, w, h]: Spot, t: number) {
  const z = 1 + (clamp(0.94 / Math.max(w, h), 1, 2.5) - 1) * t;
  const shift = (c: number) => clamp(0.5 - c * z, 1 - z, 0) * 100;
  return `translate(${shift(x + w / 2)}%, ${shift(y + h / 2)}%) scale(${z})`;
}

/** Sur téléphone, l'image garde sa largeur entière et glisse vers le détail : aucun mot n'est coupé sur les côtés. */
function slide([y, h]: [number, number], t: number, view: number) {
  const top = h < view ? y - (view - h) / 2 : y - 0.012;
  return `translateY(${-clamp(top, 0, Math.max(0, 1 - view)) * t * 100}%)`;
}

/** Appelle `draw` à chaque défilement, une fois par image au plus. */
function useScroll(draw: () => void) {
  const f = useRef(draw); f.current = draw;
  useEffect(() => {
    let id = 0;
    const ask = () => { id ||= requestAnimationFrame(() => { id = 0; f.current(); }); };
    ask(); addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask);
    return () => { cancelAnimationFrame(id); removeEventListener('scroll', ask); removeEventListener('resize', ask); };
  }, []);
}

export function Landing({ onCreate, onPair }: { onCreate: () => void; onPair: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enter = async () => {
    setBusy(true); setError(null);
    await new Promise(ok => setTimeout(ok, 30)); // laisse l'indicateur s'afficher avant le calcul de la clé
    try { await session.startDemo(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const restore = async (f: File | undefined) => { if (f) await session.attempt(async () => session.importBackup(await f.text())); };
  const actions = <div className="row wrap"><Button kind="primary" className="big" busy={busy} onClick={() => void enter()}><FlaskConical size={18} />Explorer la démo</Button>
    <Button className="big" onClick={onCreate}>Créer mon coffre<ArrowRight size={18} /></Button></div>;

  return (
    <div className="land">
      <header className="land-top"><div className="brand"><Logo size={30} /><b>KEYGUARD</b></div><Button onClick={() => void enter()} disabled={busy}>Ouvrir la démo</Button></header>
      <main>
        <Hero>{actions}{error && <p className="error" role="alert">{error}</p>}</Hero>
        <Tour />
        <Bench />
        <Loupe />
        <section className="land-end">
          <h2>Entrez, tout est déjà en place</h2>
          <p className="lead">La démo s’ouvre avec treize comptes fictifs. Rien n’est conservé quand vous la quittez.</p>
          {actions}
          <div className="row wrap links"><Button kind="ghost" onClick={onPair}><MonitorSmartphone size={15} />Relier à un autre appareil</Button>
            <label className="link-file"><Upload size={15} />Restaurer une sauvegarde<input type="file" accept="application/json,.json" onChange={e => { void restore(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
          <details className="data"><summary>Vos données et vos droits</summary><ul>
            <li>Votre coffre est chiffré sur cet appareil. Le mot de passe maître n’est ni enregistré ni envoyé, et personne ne peut le retrouver à votre place.</li>
            <li>Aucun cookie, aucune mesure d’audience, aucune publicité.</li>
            <li>Une analyse des fuites interroge Have I Been Pwned, seulement quand vous la demandez ou l’activez. Un fragment d’empreinte part pour les mots de passe ; l’adresse e-mail n’est envoyée que si vous fournissez votre propre clé.</li>
            <li>La synchronisation est facultative et demande la clé du propriétaire d’un serveur. Il ne reçoit que des données chiffrées.</li>
            <li>Vous pouvez tout exporter ou tout effacer depuis les Paramètres.</li></ul></details>
          <p className="fine">Aucun audit de sécurité indépendant n’a encore eu lieu : n’y mettez pas vos mots de passe les plus importants.</p>
          {__SITE__.pages && <nav className="row wrap links legal" aria-label="Informations légales"><a href="./confidentialite.html">Confidentialité</a>{__SITE__.legal && <a href="./mentions-legales.html">Mentions légales</a>}{__SITE__.contact && <a href="./contact.html">Contact</a>}<a href="./licences.txt">Licences</a></nav>}
          <p className="end-word" aria-hidden="true">KEYGUARD</p>
        </section>
      </main>
    </div>
  );
}

const fresh = () => generatePassword({ ...PRESETS.strong, length: CAP_COUNT });

/** Le cadenas et ses touches, puis, au défilement, l'entrée dans l'interface par le trou de la serrure. */
function Hero({ children }: { children: ReactNode }) {
  const [password, setPassword] = useState(fresh);
  const [n, setN] = useState(0);
  const [flat, setFlat] = useState(false);
  const box = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), inside = useRef<HTMLDivElement>(null), front = useRef<HTMLDivElement>(null), free = useRef<HTMLDivElement>(null), word = useRef<HTMLParagraphElement>(null);
  const scene = useRef<Scene | null>(null), first = useRef(password), depth = useRef(0);
  const world = WORLDS[n % WORLDS.length]!;

  useEffect(() => {
    let gone = false;
    void import('./scene').then(async m => {
      await document.fonts.ready;
      if (gone || !canvas.current) return;
      scene.current = m.createScene(canvas.current, first.current, WORLDS[0]!, still(), () => free.current!.getBoundingClientRect(), hole => {
        const e = inside.current; if (!e) return;
        const done = depth.current > 0.985;
        e.style.visibility = hole ? 'visible' : 'hidden'; e.style.clipPath = done ? 'none' : hole?.path ?? 'none';
      });
      scene.current.dive(depth.current);
      canvas.current.dataset.ready = '';
    }).catch(() => { if (!gone) setFlat(true); }); // pas de WebGL : une image fixe du cadenas prend la place
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, []);

  useScroll(() => {
    const e = box.current; if (!e) return;
    const run = e.offsetHeight - (e.firstElementChild as HTMLElement).offsetHeight, t = run > 40 ? clamp(-e.getBoundingClientRect().top / run) : 0;
    depth.current = clamp(t / 0.86); scene.current?.dive(depth.current);
    const out = 1 - clamp(depth.current / 0.24);
    front.current!.style.opacity = String(out); front.current!.inert = out < 0.1;
    word.current!.style.transform = `scale(${1 + depth.current * 1.6})`; word.current!.style.opacity = String(1 - clamp((depth.current - 0.15) / 0.3));
    (inside.current!.firstElementChild as HTMLElement).style.transform = `scale(${1.35 - 0.35 * ease(depth.current)})`;
    const bar = document.querySelector<HTMLElement>('.land-top')!, diving = depth.current > 0.12 && depth.current < 0.9 && !still();
    bar.toggleAttribute('data-over', e.getBoundingClientRect().bottom > 70 && depth.current < 0.9); bar.toggleAttribute('data-away', diving); bar.inert = diving;
  });

  const renew = () => { const p = fresh(); setPassword(p); setN(n + 1); scene.current?.renew(p, WORLDS[(n + 1) % WORLDS.length]!); };
  return (
    <section className={flat ? 'hero flat' : 'hero'} ref={box} style={{ '--world': world.bg } as CSSProperties}>
      <div className="hero-pin">
        <div className="hero-free" ref={free}><p className="hero-word" ref={word} aria-hidden="true">{[...'KEYGUARD'].map((c, i) => <span key={i} style={{ animationDelay: `${i * 45}ms` }}>{c}</span>)}</p>{flat && <img className="hero-still" src={lock} alt="" />}</div>
        {!flat && <canvas ref={canvas} aria-hidden="true" />}
        <div className="hero-front" ref={front}>
          <div className="hero-say">
            <h1>Vos mots de passe se renouvellent. Vos accès restent.</h1>
            <p>L’ancien n’est jamais retiré avant que le nouveau ait fait ses preuves.</p>
            {children}
          </div>
          <div className="hero-try">
            <code className="mono"><Roll value={password} plain /></code>
            <button type="button" className="spinner" onClick={renew}><RefreshCw size={20} />Renouveler</button>
          </div>
        </div>
        <div className="hero-in" ref={inside} aria-hidden="true"><picture><source media="(max-aspect-ratio: 1/1)" srcSet={phoneVault} /><img src={vault} alt="" /></picture></div>
      </div>
    </section>
  );
}

/** La fenêtre reste en place, la caméra suit le texte : recul, changement d'écran, plongée dans le détail. */
function Tour() {
  const stage = useRef<HTMLDivElement>(null), texts = useRef<(HTMLElement | null)[]>([]), images = useRef<(HTMLImageElement | null)[]>([]);
  useScroll(() => {
    const stacked = matchMedia(STACKED).matches, box = stage.current!.getBoundingClientRect(), line = stacked ? (Math.max(box.bottom, 0) + innerHeight) / 2 : innerHeight / 2 + 26;
    const win = stage.current!.firstElementChild!, view = win.clientHeight / (win.clientWidth * data.phone.h / data.phone.w);
    const mid = texts.current.map(e => { const r = e!.getBoundingClientRect(); return r.top + r.height / 2; });
    let i = 0; while (i < mid.length - 1 && mid[i + 1]! <= line) i++;
    // `gap` va de 0 (texte i au centre) à 1 (texte i+1 au centre).
    let gap = i < mid.length - 1 ? clamp((line - mid[i]!) / (mid[i + 1]! - mid[i]!)) : 0;
    if (still()) gap = Math.round(gap);
    const intro = i === 0 && gap === 0 && !still() ? ease(clamp(1 - (mid[0]! - line) / (innerHeight * 0.45))) : 1;
    images.current.forEach((im, k) => {
      if (!im) return;
      const zoom = k === i ? intro * (1 - ease(clamp((gap - 0.18) / 0.3))) : k === i + 1 ? ease(clamp((gap - 0.52) / 0.3)) : 0;
      const over = ease(clamp((gap - 0.44) / 0.12));
      im.style.transform = stacked ? slide(SHOTS[k]!.row, zoom, view) : pose(SHOTS[k]!.at, zoom);
      im.style.opacity = String(k === i ? 1 : k === i + 1 ? over : 0);
      im.style.zIndex = String(k === i + 1 ? 2 : 1);
    });
    texts.current.forEach((e, k) => e!.toggleAttribute('data-on', k === (gap > 0.5 ? i + 1 : i)));
  });
  return (
    <section className="tour" aria-label="Visite guidée">
      <div className="tour-stage" ref={stage}><div className="win">{SHOTS.map((s, k) => <picture key={s.tab}><source media={STACKED} srcSet={s.phone} /><img ref={e => { images.current[k] = e; }} src={s.src} alt={s.alt} style={{ opacity: k ? 0 : 1 }} /></picture>)}</div></div>
      <div className="tour-texts">{SHOTS.map((s, k) => <article key={s.tab} ref={e => { texts.current[k] = e; }}><h2>{s.title}</h2><p>{s.text}</p></article>)}</div>
    </section>
  );
}

const CASES: { id: Behavior; label: string }[] = [
  { id: 'normal', label: 'Accepte' }, { id: 'lost_applied', label: 'Coupe la connexion' }, { id: 'silent', label: 'Ment' }, { id: 'rejects', label: 'Refuse' },
];
type Phase = 'idle' | 'ask' | 'verify' | 'new' | 'old' | 'both';
const VERDICT: Record<Phase, string> = {
  idle: 'Choisissez la réaction du site, puis renouvelez.', ask: 'Demande de changement envoyée au site…', verify: 'Connexion avec le nouveau mot de passe, pour vérifier…',
  new: 'Le nouveau mot de passe a ouvert le compte. Il prend la place de l’ancien.', old: 'Le changement n’a pas eu lieu. L’ancien mot de passe ouvre toujours le compte et reste en place.',
  both: 'Impossible de savoir si le changement a eu lieu. Les deux mots de passe sont gardés.',
};

/** Banc d'essai : le service fictif de la démo détient sa propre copie du mot de passe et répond vraiment. */
function Bench() {
  const [kind, setKind] = useState<Behavior>('normal');
  const [phase, setPhase] = useState<Phase>('idle');
  const [old, setOld] = useState(() => generatePassword(PRESETS.strong));
  const [next, setNext] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const busy = phase === 'ask' || phase === 'verify';

  const run = async () => {
    const current = phase === 'new' && next ? next : old, candidate = generatePassword(PRESETS.strong);
    const site = new DemoServiceHub(800);
    setOld(current); setNext(candidate); setPhase('ask');
    await site.register('essai', current, kind);
    const answer = await site.change('essai', current, candidate);
    if (!alive.current) return;
    setPhase('verify');
    const proof = answer.status === 'rejected' ? 'invalid' : await site.login('essai', candidate);
    const fallback = proof === 'invalid' ? await site.login('essai', current) : null;
    if (alive.current) setPhase(proof === 'valid' ? 'new' : fallback === 'valid' ? 'old' : 'both');
  };
  const slot = (label: string, value: string | null, state: string, icon: ReactNode, tone: string) =>
    <div className={`slot ${tone}`}><span>{label}</span><code className="mono">{value ? <Roll value={value} /> : 'Pas encore créé'}</code><small>{icon}{state}</small></div>;
  return (
    <section className="bench">
      <div><h2>Essayez de le mettre en échec</h2><p className="lead">Décidez comment le site réagit au changement. Vous ne perdez l’accès dans aucun cas.</p></div>
      <div className="bench-box">
        <div className="segmented" role="group" aria-label="Réaction du site">{CASES.map(c => <button key={c.id} type="button" aria-pressed={kind === c.id} disabled={busy} onClick={() => { setKind(c.id); }}>{c.label}</button>)}</div>
        <div className="slots">
          {slot('Ancien', old, phase === 'new' ? 'Remplacé' : 'Conservé', phase === 'new' ? <Check size={15} /> : <Lock size={15} />, phase === 'new' ? 'off' : phase === 'both' ? 'doubt' : 'ok')}
          {slot('Nouveau', next, !next ? 'En attente' : busy ? 'Non vérifié' : phase === 'new' ? 'Vérifié' : phase === 'both' ? 'Conservé' : 'Écarté', busy ? <RefreshCw size={15} className="spin" /> : phase === 'new' ? <Check size={15} /> : phase === 'both' ? <TriangleAlert size={15} /> : <Lock size={15} />, phase === 'new' ? 'ok' : phase === 'both' ? 'doubt' : 'off')}
        </div>
        <div className="bench-foot"><p role="status">{VERDICT[phase]}</p><Button kind="primary" className="big" disabled={busy} onClick={() => void run()}><RefreshCw size={18} />Renouveler</Button></div>
      </div>
      <p className="fine">Version simplifiée, avec un site fictif. La démo complète utilise le vrai moteur de rotation.</p>
    </section>
  );
}

/** Les caractères défilent puis se fixent de gauche à droite. Décoratif : le texte final est donné tout de suite aux lecteurs d'écran. */
function Roll({ value, plain }: { value: string; plain?: boolean }) {
  const [shown, setShown] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    if (first.current && value === shown) { first.current = false; return; }
    if (still()) { setShown(value); return; }
    const t0 = performance.now(), noise = Array.from({ length: 12 }, () => generatePassword({ ...PRESETS.strong, length: value.length }));
    let id = 0;
    const tick = (t: number) => {
      const n = Math.floor(clamp((t - t0) / 700) * value.length);
      setShown(value.slice(0, n) + noise[Math.floor(t / 45) % 12]!.slice(n));
      if (n < value.length) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <><span className="sr">{value}</span><span aria-hidden="true">{plain ? shown : <ColoredSecret value={shown} />}</span></>;
}

function Loupe() {
  const [k, setK] = useState(0);
  const lens = useRef<HTMLDivElement>(null);
  const shot = SHOTS[k]!, [x, y, w, h] = shot.at;
  const aim = (px: number, py: number) => { lens.current?.style.setProperty('--x', String(clamp(px))); lens.current?.style.setProperty('--y', String(clamp(py))); };
  useEffect(() => aim(x + w * 0.15, y + h * 0.5), [k]);
  const move = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  return (
    <section className="loupe">
      <div className="loupe-head"><div><h2>Regardez de près</h2><p className="lead">Promenez la loupe sur l’écran, à la souris ou au doigt.</p></div>
        <div className="segmented" role="group" aria-label="Écran à examiner">{SHOTS.map((s, i) => <button key={s.tab} type="button" aria-pressed={i === k} onClick={() => setK(i)}>{s.tab}</button>)}</div></div>
      <div className="loupe-view" onPointerMove={move} onPointerDown={move}>
        <div className="win"><img key={k} src={shot.src} width={data.w} height={data.h} alt={shot.alt} draggable={false} /></div>
        <div className="lens" ref={lens} aria-hidden="true" style={{ backgroundImage: `url("${shot.src}")` } as CSSProperties} />
      </div>
      <p className="fine">Captures de la démo. Les personnes et les comptes sont fictifs.</p>
    </section>
  );
}
