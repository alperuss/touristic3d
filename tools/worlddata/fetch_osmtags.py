"""Wikidata ids and tourism/historic tags of OSM ways and relations: Overture drops them for buildings, and they are what tells a
famous building from a well translated one.

Usage: python fetch_osmtags.py OUT.txt.gz [START_BYTE]      (streams the last third of the planet file, 31 GB, nothing is stored; ~10 min)
Needs the filter: cc -O2 -o osmtags osmtags.c -lz   (path in $OSMTAGS, default ./osmtags)
"""
import os, subprocess, sys, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from osmpbf import URL, find_first, http_range, size

if __name__ == "__main__":
    out = sys.argv[1]; end = size(); a = int(sys.argv[2]) if len(sys.argv) > 2 else find_first(URL, end, (1, 0)); step = 16_000_000; t0 = time.time(); p0 = a
    print("from byte", a, "of", end, flush=True)
    with open(out + ".tmp", "wb") as f, ThreadPoolExecutor(8) as ex:
        flt = subprocess.Popen([os.environ.get("OSMTAGS", "./osmtags")], stdin=subprocess.PIPE, stdout=subprocess.PIPE); gz = subprocess.Popen(["gzip", "-1"], stdin=flt.stdout, stdout=f)
        q = deque(); n = 0
        while a < end or q:
            while a < end and len(q) < 12: q.append(ex.submit(http_range, URL, a, min(end, a + step) - 1)); a += step
            flt.stdin.write(q.popleft().result()); n += 1
            if n % 100 == 0: print(f"{n * step / 1e9:.1f} GB of {(end - p0) / 1e9:.1f}, {time.time() - t0:.0f} s", flush=True)
        flt.stdin.close(); r = flt.wait(), gz.wait()
    if r != (0, 0): sys.exit(f"filter failed {r}")
    os.replace(out + ".tmp", out); print(f"done, {time.time() - t0:.0f} s, {os.path.getsize(out) / 1e6:.0f} MB")
