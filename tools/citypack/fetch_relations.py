"""Step 2 - pull every public transport relation of a region from the planet file.

Downloads only the relations section (~1 GB, 16 parallel ranges) and keeps route,
route_master and stop_area relations that reference one of the OSM objects already
present in the Overture extract.

Usage: python fetch_relations.py --raw raw/istanbul
"""
import argparse, json, os
from concurrent.futures import ThreadPoolExecutor
import osmium
import pyarrow.parquet as pq
import osmpbf as o


def known_ids(raw):
    ids = set()
    for layer in ("segment", "infrastructure"):
        for srcs in pq.read_table(f"{raw}/{layer}.parquet", columns=["sources"])["sources"].to_pylist():
            for s in srcs or []:
                r = s.get("record_id") or ""
                if r[:1] in "nwr" and "@" in r:
                    ids.add(r.split("@")[0])
    return ids


def download(path):
    if os.path.exists(path):
        return
    total = o.size()
    start = o.find_first(o.URL, total, (2, 0))
    head = o.http_range(o.URL, 0, 1 << 16)
    s, n = o.header_at(head, 0)                      # keep the OSMHeader blob so osmium accepts the file
    n_parts = 16
    step = (total - start) // n_parts + 1
    parts = [(start + i * step, min(start + (i + 1) * step, total) - 1) for i in range(n_parts)]
    with ThreadPoolExecutor(n_parts) as ex, open(path + ".tmp", "wb") as f:
        f.write(head[:s + n])
        for chunk in ex.map(lambda r: o.http_range(o.URL, *r), parts):
            f.write(chunk)
    os.rename(path + ".tmp", path)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw", required=True); a = ap.parse_args()
    pbf = os.path.join(os.path.dirname(a.raw.rstrip("/")), "relations.osm.pbf")
    download(pbf)
    ids = known_ids(a.raw)
    out = []
    kinds = {"route", "route_master", "public_transport"}
    masters = []
    fp = osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(
        osmium.filter.TagFilter(*[("type", k) for k in kinds]))
    for r in fp:
        t = r.tags["type"]
        members = [[m.type, m.ref, m.role] for m in r.members]
        rec = {"id": r.id, "tags": dict(r.tags), "members": members}
        if t == "route_master":
            masters.append(rec)
        elif any(f"{ty}{ref}" in ids for ty, ref, _ in members):
            out.append(rec)
    keep = {r["id"] for r in out}
    out += [m for m in masters if any(ty == "r" and ref in keep for ty, ref, _ in m["members"])]
    json.dump(out, open(f"{a.raw}/relations.json", "w"), ensure_ascii=False)
    print(len(out), "relations")


if __name__ == "__main__":
    main()
