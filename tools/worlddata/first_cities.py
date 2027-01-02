"""The short list of towns: the largest and most visited ones of public/world/cities.bin, in the same layout, so that the first search is answered before the long list has arrived.

Usage: python first_cities.py [public/world]     (build_places.py does it after every new cities.bin)

cities.bin weighs three megabytes, five seconds on a slow line; the short list a twentieth of it. src/geo/places.ts answers from it at once and again from the long one when that is there.
What is in it: the weight of a town (how well it is known, townnames.py) and its inhabitants decide, and islands, regions and ancient sites need less of both, because people look for them by name.
"""
import gzip, json, math, struct, sys
import numpy as np

COUNT, TYPES = 1500, {"u8": np.uint8, "u16": np.uint16, "i32": np.int32, "u32": np.uint32, "f32": np.float32, "i8": np.int8, "i16": np.int16}


def read(path):
    b = gzip.open(path, "rb").read(); n = struct.unpack_from("<I", b, 4)[0]; h = json.loads(b[8:8 + n])
    return h["meta"], {a["n"]: np.frombuffer(b, TYPES[a["t"]], a["c"], 8 + n + a["o"]) for a in h["arrays"]}


def unpack(a, zigzag=False):
    out, r, s = [], 0, 0
    for x in a.tolist():
        r |= (x & 127) << s; s += 7
        if x < 128: out.append(-(r + 1) // 2 if zigzag and r & 1 else r // 2 if zigzag else r); r = s = 0
    return np.cumsum(out) if zigzag else np.array(out)


def pick(meta, a, count=COUNT):
    """rows of the short list, in the old order"""
    n, pop, w = meta["n"], unpack(a["pop"]), a["weight"] / 2.3; towns = n - meta.get("areas", 0)
    s = w + 9 * np.log10(1 + pop); s[pop == 1] = w[pop == 1] + 30  # a quarter of a city counts by its fame alone
    s[towns:] = w[towns:] + 58; return np.sort(np.argsort(-s, kind="stable")[:count])


def cut(folder):
    from build_places import deltas, lines, varint, zpk
    meta, a = read(f"{folder}/cities.bin"); keep = pick(meta, a); towns = meta["n"] - meta.get("areas", 0); text = lambda k: a[k].tobytes().decode().split("\n"); cols = {}
    used, at = np.unique(a["region"][keep], return_inverse=True)
    for k in a:
        if k in ("lon", "lat"): cols[k] = deltas(unpack(a[k], True)[keep])
        elif k == "pop": cols[k] = varint(unpack(a[k])[keep])
        elif k == "region": cols[k] = at.astype(np.uint16)
        elif k in ("regions", "regions_en"): t = text(k); cols[k] = lines([t[i] for i in used])
        elif len(a[k]) == meta["n"] and a[k].dtype == np.uint8 and k in ("country", "weight"): cols[k] = a[k][keep]
        elif k == "country": cols[k] = a[k][keep]
        else: t = text(k); cols[k] = lines([t[i] for i in keep])
    n = zpk(f"{folder}/cities-first.bin", {**meta, "n": len(keep), "areas": int((keep >= towns).sum())}, cols); print(f"cities-first.bin: {len(keep)} towns, {n / 1e3:.0f} kB")


if __name__ == "__main__": cut(sys.argv[1] if len(sys.argv) > 1 else "public/world")
