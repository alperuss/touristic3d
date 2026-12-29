"""Step 3 - elevation from the public AWS "Terrain Tiles" set (terrarium PNG encoding).

Usage: python fetch_terrain.py --bbox 28.93,40.98,29.05,41.06 --out raw/istanbul/terrain.npz
"""
import argparse, io, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

Z = 14


def xy(lon, lat):
    n = 2 ** Z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def tile(p):
    x, y = p
    u = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png"
    im = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(u, timeout=60).read())).convert("RGB"), dtype=np.float32)
    return im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768


ap = argparse.ArgumentParser(); ap.add_argument("--bbox", required=True); ap.add_argument("--out", required=True)
a = ap.parse_args()
w, s, e, n = map(float, a.bbox.split(","))
x0, y1 = xy(w, s); x1, y0 = xy(e, n)
X = range(int(x0) - 1, int(x1) + 2); Y = range(int(y0) - 1, int(y1) + 2)
with ThreadPoolExecutor(12) as ex:
    T = list(ex.map(tile, [(x, y) for y in Y for x in X]))
rows = [np.hstack(T[i * len(X):(i + 1) * len(X)]) for i in range(len(Y))]
g = np.vstack(rows)
np.savez_compressed(a.out, elev=g, z=Z, x0=X[0], y0=Y[0])
print(g.shape, g.min(), g.max())
