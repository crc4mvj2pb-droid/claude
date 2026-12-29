"""Post-traitement : assemble les séquences en planches WebP.
Usage : python studio/pack.py <rendus> <stills> <public/flacons> [parfum…]   (un processus par parfum pour aller plus vite)"""
import sys, os, glob
import cv2, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
LIQ = ["paris", "london", "rome", "tokyo", "mexico", "new-york"]

def tint(path, slug=None):
    """L'alpha sort de Cycles sans débruitage : lissage bilatéral, uniquement dans les zones translucides."""
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255
    al = a[..., 3:]; pre = np.dstack([a[..., :3] * al, al])
    f = pre.copy()
    for _ in range(3):
        f = np.dstack([cv2.bilateralFilter(f[..., i].copy(), 9, 0.10, 4) for i in range(4)])
    m = ((al > 0.02) & (al < 0.97)).astype(np.float32); m = cv2.erode(m[..., 0], np.ones((2, 2)))[..., None]
    o = cv2.GaussianBlur(f * m + pre * (1 - m), (3, 3), 0.6)  # contours adoucis
    rgb = np.where(o[..., 3:] > 1e-3, o[..., :3] / np.maximum(o[..., 3:], 1e-3), 0)
    im = Image.fromarray((np.clip(np.dstack([rgb, o[..., 3:]]), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    w = im.width; return im.crop((0, round(w * .117), w, round(w * .117) + round(w * 5 / 6)))  # cadre 6:5 au plus près du flacon

if __name__ == "__main__":
    seq, stills, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
    for slug in sys.argv[4:] or LIQ:
        p = f"{stills}/{slug}/000.png"
        if os.path.exists(p):
            im = tint(p, slug); im.save(f"{out}/{slug}.webp", quality=88, method=6)
            im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f"{out}/{slug}-s.webp", quality=84, method=6)
        fr = sorted(glob.glob(f"{seq}/{slug}/*.png"))
        if len(fr) < 54: print(slug, "séquence incomplète", len(fr)); continue
        ims = [tint(f, slug) for f in fr]; w, h = ims[0].size
        for name, sc, q in (("l", 1, 80), ("s", 0.5, 76)):
            W, H = int(w * sc), int(h * sc); per = 9 if name == "l" else 54; cols = 3 if name == "l" else 9
            for s in range(0, 54, per):
                sh = Image.new("RGBA", (cols * W, per // cols * H))
                for i in range(per): sh.paste(ims[s + i].resize((W, H), Image.LANCZOS), (i % cols * W, i // cols * H))
                sh.save(f"{out}/{slug}-{name}{s // per}.webp", quality=q, method=4)
        print(slug, "ok")
