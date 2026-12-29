"""Shared helpers for the city pack builders: projection, terrain, zpk container."""
import gzip, json, math, struct
import numpy as np

# --- city definition (one dict per city; Istanbul is the first pack) ---------------------
CITY = dict(id="istanbul", lon0=28.99, lat0=41.02, min_x=-5000.0, max_x=5000.0, min_z=-4500.0, max_z=4500.0, tile=500.0, step=20.0)
NX = int((CITY["max_x"] - CITY["min_x"]) / CITY["tile"]); NZ = int((CITY["max_z"] - CITY["min_z"]) / CITY["tile"])
_p = math.radians(CITY["lat0"])
KX = 111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p) + 0.118 * math.cos(5 * _p)
KY = 111132.92 - 559.82 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)


def project(lon, lat):
    """lon/lat (scalars or arrays) -> world x (east), z (south) in metres."""
    return (np.asarray(lon) - CITY["lon0"]) * KX, -(np.asarray(lat) - CITY["lat0"]) * KY


def unproject(x, z):
    return np.asarray(x) / KX + CITY["lon0"], -np.asarray(z) / KY + CITY["lat0"]


def project_geom(g):
    import shapely
    return shapely.transform(g, lambda a: np.column_stack(project(a[:, 0], a[:, 1])))


def tile_of(x, z):
    return int((z - CITY["min_z"]) // CITY["tile"]) * NX + int((x - CITY["min_x"]) // CITY["tile"])


def tile_centre(t):
    return CITY["min_x"] + (t % NX + 0.5) * CITY["tile"], CITY["min_z"] + (t // NX + 0.5) * CITY["tile"]


# --- terrain: EXACTLY the interpolation the renderer uses (two triangles per cell) --------
class Terrain:
    """h[iz, ix] in metres on a regular grid. Cell diagonal runs (ix,iz)->(ix+1,iz+1)."""

    def __init__(self, h, step=CITY["step"], x0=CITY["min_x"], z0=CITY["min_z"]):
        self.h, self.step, self.x0, self.z0 = np.asarray(h, dtype=np.float64), step, x0, z0

    def __call__(self, x, z):
        x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
        nz, nx = self.h.shape
        fx = np.clip((x - self.x0) / self.step, 0, nx - 1.000001); fz = np.clip((z - self.z0) / self.step, 0, nz - 1.000001)
        ix = fx.astype(int); iz = fz.astype(int); u = fx - ix; v = fz - iz
        a = self.h[iz, ix]; b = self.h[iz, ix + 1]; c = self.h[iz + 1, ix]; d = self.h[iz + 1, ix + 1]
        return np.where(u >= v, a + (b - a) * u + (d - b) * v, a + (d - c) * u + (c - a) * v)


# --- zpk: one gzip member holding [ 'ZPK1' | u32 header bytes | json | 8-aligned arrays ] --
def write_zpk(path, arrays, meta=None):
    head = {"meta": meta or {}, "arrays": []}
    blobs, off = [], 0
    for name, arr in arrays.items():
        arr = np.ascontiguousarray(arr)
        code = {"int8": "i8", "uint8": "u8", "int16": "i16", "uint16": "u16", "int32": "i32", "uint32": "u32", "float32": "f32"}[arr.dtype.name]
        raw = arr.tobytes()
        head["arrays"].append({"n": name, "t": code, "o": off, "c": int(arr.size)})
        pad = (-len(raw)) % 8
        blobs.append(raw + b"\0" * pad); off += len(raw) + pad
    js = json.dumps(head, ensure_ascii=False, separators=(",", ":")).encode()
    js += b" " * ((-(8 + len(js))) % 8)
    with open(path, "wb") as f:
        f.write(gzip.compress(b"ZPK1" + struct.pack("<I", len(js)) + js + b"".join(blobs), 9, mtime=0))


def read_zpk(path):
    b = gzip.decompress(open(path, "rb").read())
    n = struct.unpack("<I", b[4:8])[0]; h = json.loads(b[8:8 + n]); base = 8 + n
    T = {"i8": np.int8, "u8": np.uint8, "i16": np.int16, "u16": np.uint16, "i32": np.int32, "u32": np.uint32, "f32": np.float32}
    return h["meta"], {a["n"]: np.frombuffer(b, T[a["t"]], a["c"], base + a["o"]) for a in h["arrays"]}


def heading(dx, dz):
    """Heading in radians, 0 = north (-z), clockwise."""
    return math.atan2(dx, -dz)
