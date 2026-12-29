"""Position and all names of OSM areas that Overture leaves out: archaeological sites, castle grounds, museum areas, temple precincts
(Machu Picchu, Pompeii, Petra, the Kremlin ... carry only historic=* or tourism=*, which none of its layers takes).

Usage: python fetch_outlines.py OSMTAGS.txt.gz OUT.txt.gz [WANTED.txt]     (31 GB of the planet streamed, nothing stored; ~20 min)
Line: id \\t lon \\t lat \\t size in metres \\t key=value ...      Filter program as in fetch_osmtags.py ($OSMTAGS).
"""
import gzip, math, os, subprocess, sys, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from osmpbf import URL, fields, find_first, http_range, probe, size

EXE = os.environ.get("OSMTAGS", "./osmtags")


def pick(ids, a, end, tmp, step=16_000_000):
    """streams the bytes a..end through the filter -> {id: (refs, tag strings)}"""
    with open(tmp + ".ids", "w") as f: f.write("\n".join(ids))
    t0 = time.time(); p0 = a
    with open(tmp + ".out", "wb") as f, ThreadPoolExecutor(8) as ex:
        flt = subprocess.Popen([EXE, tmp + ".ids"], stdin=subprocess.PIPE, stdout=f); q = deque(); n = 0
        while a < end or q:
            while a < end and len(q) < 12: q.append(ex.submit(http_range, URL, a, min(end, a + step) - 1)); a += step
            flt.stdin.write(q.popleft().result()); n += 1
            if n % 100 == 0: print(f"{n * step / 1e9:.1f} GB of {(end - p0) / 1e9:.1f}, {time.time() - t0:.0f} s", flush=True)
        flt.stdin.close()
        if flt.wait(): sys.exit("filter failed")
    r = {}
    for l in open(tmp + ".out", encoding="utf8", errors="replace"):
        p = l.rstrip("\n").split("\t"); r[p[0]] = ([x[1:] for x in p[1:] if x[0] == "@"], [x for x in p[1:] if x[0] != "@"])
    return r


def svarints(b):
    """packed sint64 -> running sums"""
    a = np.frombuffer(b, np.uint8); end = np.flatnonzero(a < 128); start = np.r_[0, end[:-1] + 1]; n = end - start; v = np.zeros(len(end), np.uint64)
    for k in range(int(n.max()) + 1): m = n >= k; v[m] |= (a[start[m] + k] & 127).astype(np.uint64) << np.uint64(7 * k)
    return np.cumsum((v >> np.uint64(1)).astype(np.int64) ^ -(v & np.uint64(1)).astype(np.int64))


def nodes(block):
    """ids, lon, lat of a block of dense nodes"""
    out = []; gran, la0, lo0 = 100, 0, 0
    for k, v in fields(block):
        if k == 2: out += [w for g, w in fields(v) if g == 2]
        elif k == 17: gran = v
        elif k == 19: la0 = v
        elif k == 20: lo0 = v
    d = [{k: v for k, v in fields(w) if k in (1, 8, 9)} for w in out]
    if not d: return None
    return tuple(np.concatenate([svarints(x[k]) for x in d]) for k in (1, 9, 8)) + ((lo0, la0, gran),)


def locate(want, end, total, samples=3000):
    """positions of nodes: the file is sorted by id, so a coarse table of (offset, first id) and interpolation find the block"""
    want = np.unique(np.asarray(want, np.int64)); pos = {}; t0 = time.time()
    def first(o):
        r = probe(URL, o, total); n = r and nodes(r[2]); return (r[0], int(n[0][0])) if n else None
    with ThreadPoolExecutor(24) as ex: tab = sorted({x for x in ex.map(first, np.linspace(0, end - 2_000_000, samples).astype(np.int64).tolist()) if x})
    off, ids = np.array([x[0] for x in tab] + [end]), np.array([x[1] for x in tab] + [2 ** 62]); print("node table", len(tab), f"{time.time() - t0:.0f} s", flush=True)
    def group(k):
        w = want[(want >= ids[k]) & (want < ids[k + 1])]; got = {}; i = 0; last = ids[k + 1] if k + 1 < len(ids) - 1 else int(want[-1]) + 1
        while i < len(w):
            lo, hi, a, b = int(off[k]), int(off[k + 1]), int(ids[k]), int(last); x = int(w[i])
            for step in range(40):
                at = lo + int((hi - lo) * min(0.98, max(0, (x - a) / max(1, b - a)))) - 60_000 if step < 6 else (lo + hi) // 2 - 60_000
                r = probe(URL, max(lo, at), total)
                if r is None or r[0] >= hi and at > lo: hi = max(lo + 1, at); continue
                n = nodes(r[2])
                if n is None: break
                if x < n[0][0]: hi, b = r[0], int(n[0][0]); continue
                if x > n[0][-1]: lo, a = r[1], int(n[0][-1]); continue
                while i < len(w) and w[i] <= n[0][-1]:
                    j = int(np.searchsorted(n[0], w[i]))
                    if n[0][j] == w[i]: lo0, la0, g = n[3]; got[int(w[i])] = ((lo0 + g * int(n[1][j])) / 1e9, (la0 + g * int(n[2][j])) / 1e9)
                    i += 1
                i -= 1; break
            i += 1
        return got
    ks = sorted(set((np.searchsorted(ids, want, "right") - 1).clip(0).tolist()))
    with ThreadPoolExecutor(24) as ex:
        for n, g in enumerate(ex.map(group, ks)):
            pos.update(g)
            if n % 300 == 0: print(f"nodes {n}/{len(ks)}, {len(pos)} of {len(want)}, {time.time() - t0:.0f} s", flush=True)
    return pos


if __name__ == "__main__":
    out = sys.argv[2]; tmp = out + ".tmp"; want = open(sys.argv[3]).read().split(); total = size(); w0, r0 = find_first(URL, total, (1, 0)), find_first(URL, total, (2, 0)); print("sections", w0, r0, total, flush=True)
    rel = pick([x for x in want if x[0] == "r"], r0, total, tmp + "r"); print("relations", len(rel), flush=True)
    ways = pick(sorted({x for x in want if x[0] == "w"} | {m for refs, _ in rel.values() for m in refs if m[0] == "w"}), w0, r0, tmp + "w"); print("ways", len(ways), flush=True)
    outline = lambda refs: [n for m in refs for n in ([m] if m[0] == "n" else ways.get(m, ([],))[0])]
    todo = {**rel, **{k: v for k, v in ways.items() if k in set(want)}}; pts = {k: outline(r) for k, (r, _) in todo.items()}
    pos = locate([int(n[1:]) for v in pts.values() for n in v], w0, total); n = 0
    with gzip.open(tmp, "wt", encoding="utf8") as f:
        for k, (_, tags) in todo.items():
            p = np.array([pos[int(x[1:])] for x in pts[k] if int(x[1:]) in pos])
            if not len(p): continue
            lo, la = (p.min(0) + p.max(0)) / 2; dx, dy = p.max(0) - p.min(0); n += 1
            f.write(f"{k}\t{lo:.6f}\t{la:.6f}\t{max(dx * math.cos(math.radians(la)), dy) * 111320:.0f}\t" + "\t".join(tags) + "\n")
    os.replace(tmp, out); print("done", n, "of", len(want), flush=True)
