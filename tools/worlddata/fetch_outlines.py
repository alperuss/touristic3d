"""Position and all names of OSM areas that Overture leaves out: archaeological sites, castle grounds, museum areas, temple precincts
(Machu Picchu, Pompeii, Petra, the Kremlin ... carry only historic=* or tourism=*, which none of its layers takes).

Usage: python fetch_outlines.py OSMTAGS.txt.gz OUT.txt.gz [WANTED.txt]     (the planet file, 96 GB, is streamed, nothing of it is stored; ~45 min)
       python fetch_outlines.py nodes OUT.txt.gz                       (sights that are only a point in OSM; 65 GB, ~20 min)
Line: id \\t lon \\t lat \\t size in metres \\t key=value ...      Filter program as in fetch_osmtags.py ($OSMTAGS).
"""
import gzip, math, os, subprocess, sys, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from osmpbf import URL, find_first, http_range, probe, size


EXE = os.environ.get("OSMTAGS", "./osmtags")


def pick(ids, a, end, tmp, step=16_000_000, nodes=False):
    """streams the bytes a..end through the filter -> {id: (refs, tag strings)}"""
    t0 = time.time(); p0 = a
    if not os.path.exists(tmp + ".done"):   # a stopped run continues after the finished parts
        if ids:
            with open(tmp + ".ids", "w") as f: f.write("\n".join(ids))
        with open(tmp + ".out", "wb") as f, ThreadPoolExecutor(8) as ex:
            flt = subprocess.Popen([EXE, tmp + ".ids" if ids else "nodes"], stdin=subprocess.PIPE, stdout=f); q = deque(); n = 0
            while a < end or q:
                while a < end and len(q) < 12: q.append(ex.submit(http_range, URL, a, min(end, a + step) - 1)); a += step
                flt.stdin.write(q.popleft().result()); n += 1
                if n % 100 == 0: print(f"{n * step / 1e9:.1f} GB of {(end - p0) / 1e9:.1f}, {time.time() - t0:.0f} s", flush=True)
            flt.stdin.close()
            if flt.wait(): sys.exit("filter failed")
        open(tmp + ".done", "w").close()
    if not ids: return
    if nodes: return {p[0]: (int(p[1]) / 1e7, int(p[2]) / 1e7) for p in (l.split("\t") for l in open(tmp + ".out"))}
    r = {}
    for l in open(tmp + ".out", encoding="utf8", errors="replace"):
        p = l.rstrip("\n").split("\t"); r[p[0]] = ([x[1:] for x in p[1:] if x[0] == "@"], [x for x in p[1:] if x[0] != "@"])
    return r


def positions(want, end, total, tmp, parts=2):
    """reads the whole node section (65 GB)"""
    cut = [0] + [probe(URL, end * k // parts, total)[0] for k in range(1, parts)] + [end]; ids = sorted({n for n in want})
    with ThreadPoolExecutor(parts) as ex: got = list(ex.map(lambda k: pick(ids, cut[k], cut[k + 1], f"{tmp}n{k}", nodes=True), range(parts)))
    return {k: v for g in got for k, v in g.items()}


if __name__ == "__main__":
    if sys.argv[1] == "nodes":   # python fetch_outlines.py nodes OUT.txt.gz: museums, monuments ... that are only a point in OSM
        out = sys.argv[2]; tmp = out + ".tmp"; total = size(); w0 = find_first(URL, total, (1, 0)); cut = [0, probe(URL, w0 // 2, total)[0], w0]
        with ThreadPoolExecutor(2) as ex: list(ex.map(lambda k: pick(None, cut[k], cut[k + 1], f"{tmp}s{k}", nodes=True), range(2)))
        with gzip.open(tmp, "wb") as f: [f.write(open(f"{tmp}s{k}.out", "rb").read()) for k in range(2)]
        os.replace(tmp, out); sys.exit(0)
    out = sys.argv[2]; tmp = out + ".tmp"; want = open(sys.argv[3]).read().split(); total = size(); w0, r0 = find_first(URL, total, (1, 0)), find_first(URL, total, (2, 0)); print("sections", w0, r0, total, flush=True)
    rel = pick([x for x in want if x[0] == "r"], r0, total, tmp + "r"); print("relations", len(rel), flush=True)
    ways = pick(sorted({x for x in want if x[0] == "w"} | {m for refs, _ in rel.values() for m in refs if m[0] == "w"}), w0, r0, tmp + "w"); print("ways", len(ways), flush=True)
    outline = lambda refs: [n for m in refs for n in ([m] if m[0] == "n" else ways.get(m, ([],))[0])]
    todo = {**rel, **{k: v for k, v in ways.items() if k in set(want)}}; pts = {k: outline(r) for k, (r, _) in todo.items()}
    pos = positions([n for v in pts.values() for n in v], w0, total, tmp); n = 0
    with gzip.open(tmp, "wt", encoding="utf8") as f:
        for k, (_, tags) in todo.items():
            p = np.array([pos[x] for x in pts[k] if x in pos])
            if not len(p): continue
            lo, la = (p.min(0) + p.max(0)) / 2; dx, dy = p.max(0) - p.min(0); n += 1
            f.write(f"{k}\t{lo:.6f}\t{la:.6f}\t{max(dx * math.cos(math.radians(la)), dy) * 111320:.0f}\t" + "\t".join(tags) + "\n")
    os.replace(tmp, out); print("done", n, "of", len(want), flush=True)
