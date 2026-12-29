"use client";
import { useEffect, useRef, useState } from "react";

const VERT = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
/** Trois rendus du même point de vue, et leur profondeur : le décalage suit la distance réelle des objets. */
const FRAG = `precision highp float;varying vec2 v;uniform sampler2D a,b,c,d;uniform vec2 cover,off,m;uniform float h;
void main(){vec2 u=(v-.5)*cover*.965+.5+off;u.y=1.-u.y;float z=texture2D(d,u).r;vec2 q=u-m*(z-.32);z=texture2D(d,q).r;q=u-m*(z-.32);
vec3 x=mix(texture2D(a,q).rgb,texture2D(b,q).rgb,smoothstep(0.,1.,h));x=mix(x,texture2D(c,q).rgb,smoothstep(1.,2.,h));gl_FragColor=vec4(x,1.);}`;
const W = 2240, H = 1260;
const MOMENTS = ["Plein jour", "Fin de journée", "Heure bleue"];

export function Hero({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), hour = useRef({ goal: 2, now: 2 });
  const [value, setValue] = useState(2), [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current!;
    if (matchMedia("(max-width: 860px), (prefers-reduced-data: reduce)").matches) return;
    const gl = el.getContext("webgl", { antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dead = false, raf = 0; const textures: WebGLTexture[] = [];
    const mk = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram()!; gl.attachShader(pr, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0);
    const load = (src: string, unit: number, name: string) => new Promise<void>((ok, ko) => {
      const i = new Image(); i.onerror = ko; i.src = src;
      i.onload = () => { if (dead) return; gl.activeTexture(gl.TEXTURE0 + unit); const tx = gl.createTexture()!; textures.push(tx); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i(gl.getUniformLocation(pr, name), unit); ok(); };
    });
    const U = (n: string) => gl.getUniformLocation(pr, n), m = { x: 0, y: 0, gx: 0, gy: 0 };
    const size = () => { const r = Math.min(devicePixelRatio, 1.75); el.width = el.clientWidth * r; el.height = el.clientHeight * r; gl.viewport(0, 0, el.width, el.height); const ar = el.clientWidth / el.clientHeight, ia = W / H; const c = ar > ia ? [1, ia / ar] : [ar / ia, 1]; gl.uniform2f(U("cover"), c[0], c[1]); gl.uniform2f(U("off"), (1 - c[0]) * 0.1, 0); };
    const move = (e: PointerEvent) => { m.gx = e.clientX / innerWidth - 0.5; m.gy = e.clientY / innerHeight - 0.5; };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (scrollY > el.clientHeight) return;
      const h = hour.current, dh = (h.goal - h.now) * 0.07, dx = (m.gx - m.x) * 0.05, dy = (m.gy - m.y) * 0.05;
      h.now += dh; m.x += dx; m.y += dy;
      gl.uniform1f(U("h"), h.now); gl.uniform2f(U("m"), still ? 0 : m.x * 0.022, still ? 0 : m.y * 0.012 + Math.min(1, scrollY / el.clientHeight) * 0.03);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    Promise.all([load("/images/hero-day.webp", 0, "a"), load("/images/hero-gold.webp", 1, "b"), load("/images/hero-dusk.webp", 2, "c"), load("/images/hero-depth.webp", 3, "d")]).then(() => { if (dead) return; size(); addEventListener("resize", size); addEventListener("pointermove", move); draw(); setReady(true); }).catch(() => {});
    return () => { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", size); removeEventListener("pointermove", move); textures.forEach((t) => gl.deleteTexture(t)); };
  }, []);

  return (
    <section className="hero on-dark">
      <picture><source media="(max-width: 860px)" srcSet="/images/hero-portrait.webp" /><img src="/images/hero-dusk.webp" alt="Villa contemporaine à deux volumes au crépuscule, séjour éclairé ouvert sur un bassin" fetchPriority="high" width={W} height={H} /></picture>
      <canvas ref={canvas} className={ready ? "on" : ""} aria-hidden="true" />
      <div className="hero-text">
        {children}
        {ready && <label className="hour" style={{ gridColumn: 2 }}><span><b style={{ fontWeight: 540 }}>Heure du jour</b>{MOMENTS[Math.round(value)]}</span><input type="range" min={0} max={2} step={0.01} value={value} aria-valuetext={MOMENTS[Math.round(value)]} onChange={(e) => { const n = Number(e.target.value); setValue(n); hour.current.goal = n; }} /></label>}
      </div>
    </section>
  );
}
