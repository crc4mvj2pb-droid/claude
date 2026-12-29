"""Étalonnage des photographies. Usage : python studio/photos.py <sources> <agrandies> <heures> <portraits> <public/images>
Chaque ville a sa courbe : température, teinte des ombres et des hautes lumières, saturation, contraste, grain."""
import sys, os
import numpy as np
from PIL import Image, ImageFilter
SRC, UP, HEURES, PORT, OUT = sys.argv[1:6]; os.makedirs(OUT, exist_ok=True)
# recadrage (g, h, d, b) appliqué à la source d'origine
CROP = {"paris1": (0, 0, 1, .92), "paris3": (0, .4, 1, 1), "paris2": (0, .1, 1, 1), "london1": (0, .06, 1, .95), "london2": (0, 0, 1, .68), "rome1": (0, 0, 1, .85), "rome2": (0, 0, 1, .97), "tokyo1": (0, 0, 1, .80), "mex1": (0, .02, 1, .94)}
MAP = {"paris": ("paris1", "paris2", "paris3"), "london": ("london1", "london2", "iris"), "rome": ("rome1", "rome2", "olive"), "tokyo": ("tokyo1", "tokyo4", "tokyo3"), "mexico": ("mex1", "mex2", "chili"), "new-york": ("ny3", "ny4", "tea")}
#          expo  contraste sat   ombres (rvb)            lumières (rvb)
LOOK = {"paris": (0.94, 1.10, .74, (.010, .010, .016), (1.03, .985, .90)), "london": (1.0, 1.02, .66, (.030, .024, .014), (1.03, 1.0, .93)), "rome": (.98, 1.05, .72, (.016, .020, .010), (1.03, 1.0, .91)),
        "tokyo": (1.04, .96, .62, (.034, .026, .032), (1.02, .985, .985)), "mexico": (.98, 1.08, .92, (.030, .010, .006), (1.07, .97, .84)), "new-york": (.98, 1.08, .58, (.016, .014, .012), (1.03, 1.0, .93))}
def grade(im, look, grain=.012):
    e, c, s, lo, hi = look; a = np.asarray(im.convert("RGB")).astype(np.float32) / 255
    a = a * e; a = np.clip((a - .5) * c + .5, 0, 1); l = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    a = l + (a - l) * s; a = a * (1 - l) ** 0 * (np.array(hi, np.float32) * l + (1 - l)) + np.array(lo, np.float32) * (1 - l)
    a = a - np.maximum(0, a - .86) * .35                       # hautes lumières adoucies
    n = np.random.default_rng(7).normal(0, grain, a.shape[:2])[..., None]
    return Image.fromarray((np.clip(a + n, 0, 1) * 255 + .5).astype(np.uint8))
def load(k):
    p = f"{UP}/{k}.jpg"
    if os.path.exists(p): return Image.open(p).convert("RGB")
    im = Image.open(f"{SRC}/{k}.jpg").convert("RGB"); a, b, c, d = CROP.get(k, (0, 0, 1, 1)); W, H = im.size
    im = im.crop((int(a * W), int(b * H), int(c * W), int(d * H))); w = 1800 if im.width >= im.height else 1300
    return im.resize((w, round(w * im.height / im.width)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2)) if im.width < w else im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)
for slug, ks in MAP.items():
    for role, k in zip(("lieu", "moment", "matiere"), ks):
        im = load(k)
        if k == "london2" : im = im.crop((0, 0, im.width, min(im.height, int(im.width * 1.2))))
        if role != "lieu" and im.width > 1800: im = im.resize((1800, round(1800 * im.height / im.width)), Image.LANCZOS)
        look = LOOK[slug]
        if k == "tokyo3": look = (1.0, 1.0, .9, look[3], look[4])
        if k == "paris3": look = (1.9, 1.0, .5, look[3], (1.03, .96, .84))
        if k == "mex2": look = (.95, 1.08, .8, (.05, .014, .01), (1.08, .90, .74))
        if k == "ny3": look = (1.0, 1.02, .42, look[3], look[4])
        if k == "paris2": look = (1.12, 1.05, .55, (.012, .014, .024), (1.0, .98, .92))
        grade(im, look).save(f"{OUT}/{slug}-{role}.jpg", quality=86, optimize=True, progressive=True)
    for d, name in ((HEURES, f"heure-{slug}"), (PORT, f"{slug}-campagne")):
        p = f"{d}/{slug}.png"; q = p if os.path.exists(p) else None
        if q: grade(Image.open(q), (1, 1, 1, (0, 0, 0), (1, 1, 1)), .008).save(f"{OUT}/{name}.jpg", quality=90, optimize=True, progressive=True)
        else: print("manque", name)
# Ombre de feuillage (Rome) : rameaux dessinés puis floutés, comme projetés au sol.
from PIL import ImageDraw
rng = np.random.default_rng(3); W, H = 1600, 1000; base = np.ones((H, W), np.float32)
for depth in range(3):
    m = Image.new("L", (W, H), 0); d = ImageDraw.Draw(m)
    for _ in range(9):
        x, y = rng.uniform(-100, W + 100), rng.uniform(-150, H); an = rng.uniform(.3, 1.4)
        for i in range(26):
            x += np.cos(an) * 34; y += np.sin(an) * 34; an += rng.normal(0, .06); sc = (1 + depth * .5)
            for side in (-1, 1):
                b = an + side * rng.uniform(.5, 1.0); L = rng.uniform(80, 135) * sc; w = L * .13; cx, cy = np.cos(b), np.sin(b); px, py = -cy, cx
                pts = [(x + cx * L * t + px * w * np.sin(np.pi * t) * k, y + cy * L * t + py * w * np.sin(np.pi * t) * k) for k in (1, -1) for t in (np.linspace(0, 1, 8) if k == 1 else np.linspace(1, 0, 8))]
                d.polygon(pts, fill=255)
    base *= 1 - np.asarray(m.filter(ImageFilter.GaussianBlur(5 + depth * 13))).astype(np.float32) / 255 * (.62 - depth * .12)
Image.fromarray((np.dstack([.33 + .67 * base, .37 + .63 * base, .24 + .76 * base]) * 255).astype(np.uint8)).save(f"{OUT}/ombre-feuilles.webp", quality=70)
