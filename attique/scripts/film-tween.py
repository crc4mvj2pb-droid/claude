"""Vues intermédiaires du film : la géométrie de chaque vue est calculée pour de vrai (film.py … geo), seules les couleurs viennent
des deux images rendues qui l'encadrent, là où elles voient réellement le même point. Aucun fondu entre deux cadrages.

python scripts/film-tween.py <dossier des images> <dossier de sortie> [première] [dernière]     (Python avec bpy)
"""
import json
import os
import shutil
import sys

import bpy
import numpy as np
from mathutils import Matrix

STEP, FINE = 12, 84  # vues par image du plan à la maison finie (jusqu'à l'image FINE) ; trois fois moins pendant la visite
src, out = sys.argv[1:3]
have = sorted(int(f[:3]) for f in os.listdir(src) if f.endswith(".png") and len(f) == 7)
first, last = int(sys.argv[3]) if len(sys.argv) > 3 else have[0], int(sys.argv[4]) if len(sys.argv) > 4 else have[-1]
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


def read(q):
    c = json.load(open(f"{src}/geo/{name(q)}.json"))
    return np.clip(pixels(f"{src}/geo/{name(q)}_z.exr")[..., 0], .05, 500), Matrix(c["m"]), c["lens"] / c["sensor"]


def exact(i):
    return os.path.exists(f"{src}/geo/{name(i / STEP)}_z.exr")


kept = {}


def geometry(i):
    """Profondeur de la vue i : calculée si elle existe, sinon portée depuis les deux vues calculées les plus proches."""
    if exact(i):
        if i not in kept:
            if len(kept) > 3:
                kept.pop(min(kept))
            kept[i] = read(i / STEP)
        return kept[i]
    lo, hi = next(k for k in range(i, -1, -1) if exact(k)), next(k for k in range(i, i + 40) if exact(k))
    a, b, u = geometry(lo), geometry(hi), (i - lo) / (hi - lo)
    cam = a[1].to_quaternion().slerp(b[1].to_quaternion(), u).to_matrix().to_4x4()
    cam.translation = a[1].translation.lerp(b[1].translation, u)
    f = a[2] * (1 - u) + b[2] * u
    p, q = (splat(g, cam, f) for g in ((a, b) if u <= .5 else (b, a)))
    z = np.where(p < 1e8, p, q)
    for _ in range(12):  # derniers trous : on prolonge le fond
        hole = z > 1e8
        if not hole.any():
            break
        z = np.where(hole, ring(np.where(hole, -1, z), np.maximum), z)
        z = np.where(z < 0, 1e9, z)
    return np.where(z > 1e8, 400, z).astype(np.float32), cam, f


def splat(g, cam, f):
    z, m, f0 = g
    H, W = z.shape
    x, y = np.meshgrid((np.arange(W, dtype=np.float32) + .5) / W - .5, ((np.arange(H, dtype=np.float32) + .5) / H - .5) * H / W)
    r = np.array(cam.inverted() @ m, np.float32)
    P = np.stack([x / f0 * z, -y / f0 * z, -z], -1) @ r[:3, :3].T + r[:3, 3]
    d = np.maximum(-P[..., 2], 1e-3)
    u, v = (P[..., 0] / d * f + .5) * W - .5, (-P[..., 1] / d * f * W / H + .5) * H - .5
    # Le plus proche l'emporte : on écrit du fond vers l'avant.
    order = np.argsort(-d, axis=None, kind="stable")
    u, v, d = u.ravel()[order], v.ravel()[order], d.ravel()[order]
    buf = np.full((H + 2) * (W + 2), 1e9, np.float32)
    ok = (u > -1) & (u < W) & (v > -1) & (v < H)
    u, v, d = u[ok], v[ok], d[ok]
    full = [((np.floor(v).astype(np.int32) + 1 + b) * (W + 2) + np.floor(u).astype(np.int32) + 1 + a) for a in (0, 1) for b in (0, 1)]
    for k in full:
        t = np.full_like(buf, 1e9)
        t[k] = d
        buf = np.minimum(buf, t)
    return buf.reshape(H + 2, W + 2)[1:-1, 1:-1]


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


def view(n):
    img = pixels(f"{src}/{n:03d}.png")[..., :3]
    z, m, f = geometry(n * STEP)
    lo, hi = ring(z, np.minimum), ring(z, np.maximum)
    return dict(img=img, m=m, f=f, lo=lo, hi=hi, edge=(ring(ring(hi, np.maximum), np.maximum) / ring(ring(lo, np.minimum), np.minimum)) - 1)


def tween(a, b, i, u):
    z, cam, f = geometry(i)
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
        rim = 1 / (1 + 30 * np.clip(sample(s["edge"], px, py) - .1, 0, 20))  # contour : un pixel y mêle deux plans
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
    for i in range(prev[0] * STEP + 1, n * STEP) if prev else ():
        if i > FINE * STEP and i % 4:
            continue
        real = f"{src}/{name(i / STEP)}.png"
        if os.path.exists(real):  # vue rendue pour de vrai
            shutil.copy(real, f"{out}/{i:04d}.png")
        elif exact(prev[0] * STEP):  # sans géométrie (la table, où les objets bougent), on n'invente rien
            todo.append(i)
    if exact(n * STEP) and (todo or n < last):
        v = view(n)
        for i in todo:
            if not os.path.exists(f"{out}/{i:04d}.png"):
                save(tween(prev[1], v, i, (i / STEP - prev[0]) / (n - prev[0])), f"{out}/{i:04d}.png")
    else:
        v = None
    shutil.copy(f"{src}/{n:03d}.png", f"{out}/{n * STEP:04d}.png")
    prev = (n, v)
    print("VUES", n, flush=True)
