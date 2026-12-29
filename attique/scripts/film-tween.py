"""Vues intermédiaires du film : la géométrie de chaque vue est calculée pour de vrai (film.py … geo), seules les couleurs viennent
des deux images rendues qui l'encadrent, là où elles voient réellement le même point. Aucun fondu entre deux cadrages.

python scripts/film-tween.py <dossier des images> <dossier de sortie> [vues par image = 3] [première] [dernière]     (Python avec bpy)
"""
import json
import os
import shutil
import sys

import bpy
import numpy as np
from mathutils import Matrix

src, out, M = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 3
have = sorted(int(f[:3]) for f in os.listdir(src) if f.endswith(".png") and len(f) == 7)
first, last = int(sys.argv[4]) if len(sys.argv) > 4 else have[0], int(sys.argv[5]) if len(sys.argv) > 5 else have[-1]
os.makedirs(out, exist_ok=True)


def name(q):
    return f"{int(q + 1e-6):03d}" + (f"_{round(q % 1 * 100):02d}" if 1e-6 < q % 1 < 1 - 1e-6 else "")


def pixels(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * im.channels, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, im.channels)[::-1].copy()
    bpy.data.images.remove(im)
    return a


def geometry(q):
    c = json.load(open(f"{src}/geo/{name(q)}.json"))
    return np.clip(pixels(f"{src}/geo/{name(q)}_z.exr")[..., 0], .05, 500), Matrix(c["m"]), c["lens"] / c["sensor"]


def ring(z, op):
    p = np.pad(z, 1, mode="edge")
    r = z
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            r = op(r, p[1 + a:p.shape[0] - 1 + a, 1 + b:p.shape[1] - 1 + b])
    return r


def sample(im, u, v):
    """Lecture bilinéaire, (u, v) de 0 à 1."""
    h, w = im.shape[:2]
    u, v = np.clip(u * w - .5, 0, w - 1.001), np.clip(v * h - .5, 0, h - 1.001)
    i, j = u.astype(np.int32), v.astype(np.int32)
    a, b = u - i, v - j
    if im.ndim == 3:
        a, b = a[..., None], b[..., None]
    return (im[j, i] * (1 - a) + im[j, i + 1] * a) * (1 - b) + (im[j + 1, i] * (1 - a) + im[j + 1, i + 1] * a) * b


def shrink(im, w, h):
    """Moyenne de surface vers la taille finale (facteur 1,5 : 3 points pour 2)."""
    H, W = im.shape[:2]
    big = im.repeat(2, 0).repeat(2, 1)
    k = big.shape[0] // h
    return big[:h * k, :w * k].reshape(h, k, w, k, -1).mean((1, 3))


def view(q):
    img = pixels(f"{src}/{name(q)}.png")[..., :3]
    z, m, f = geometry(q)
    return dict(img=img, m=m, f=f, lo=ring(z, np.minimum), hi=ring(z, np.maximum))


def tween(a, b, q, u):
    z, cam, f = geometry(q)
    H, W = z.shape
    h, w = a["img"].shape[:2]
    x, y = np.meshgrid((np.arange(W, dtype=np.float32) + .5) / W - .5, ((np.arange(H, dtype=np.float32) + .5) / H - .5) * H / W)
    pts = np.stack([x / f * z, -y / f * z, -z], -1)
    acc, tot = 0, 0
    for s, t in ((a, 1 - u), (b, u)):
        r = np.array(s["m"].inverted() @ cam, np.float32)
        P = pts @ r[:3, :3].T + r[:3, 3]
        d = np.maximum(-P[..., 2], 1e-3)
        px, py = P[..., 0] / d * s["f"] + .5, -P[..., 1] / d * s["f"] * W / H + .5
        lo, hi = sample(s["lo"], px, py), sample(s["hi"], px, py)
        side = np.minimum(np.minimum(px, 1 - px), np.minimum(py, 1 - py))
        gap = np.maximum(np.maximum(lo - d, d - hi) / d - .012, 0) + np.maximum(-side, 0) * 4 + (P[..., 2] > -.02)
        rim = 1 / (1 + 30 * np.maximum((hi - lo) / d - .06, 0))  # contour : un pixel y mêle deux plans
        # Le poids décroît sans seuil : ce que les deux images voient est stable, le reste vient de celle qui le voit le mieux.
        k = np.exp(-np.minimum(gap * 60, 16)) * rim * np.clip(side / .05, .03, 1) * t ** 1.5 + 1e-9
        acc, tot = acc + sample(s["img"], px, py) * k[..., None], tot + k
    return shrink(acc / tot[..., None], w, h)


def save(im, path):
    h, w = im.shape[:2]
    o = bpy.data.images.new("o", w, h)
    o.colorspace_settings.name = "Non-Color"
    o.pixels.foreach_set(np.dstack([im, np.ones((h, w, 1), np.float32)])[::-1].astype(np.float32).ravel())
    o.filepath_raw, o.file_format = path, "PNG"
    o.save()
    bpy.data.images.remove(o)


prev = None
for n in [n for n in have if first <= n <= last]:
    todo = []
    for i in range(1, (n - prev[0]) * M if prev else 1):
        q = prev[0] + i / M
        if os.path.exists(f"{src}/{name(q)}.png"):  # vue rendue pour de vrai
            shutil.copy(f"{src}/{name(q)}.png", f"{out}/{prev[0] * M + i:03d}.png")
        else:
            todo.append((i, q))
    if (n + 1 <= last or todo) and os.path.exists(f"{src}/geo/{name(n)}.json"):
        v = view(n)
        for i, q in todo:
            save(tween(prev[1], v, q, i / ((n - prev[0]) * M)), f"{out}/{prev[0] * M + i:03d}.png")
    else:
        assert not todo, f"profondeur manquante : {n}"
        v = None
    shutil.copy(f"{src}/{name(n)}.png", f"{out}/{n * M:03d}.png")
    prev = (n, v)
    print("VUES", n, flush=True)
