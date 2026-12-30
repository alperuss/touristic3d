"""Buildings (and roads) that could be a sight: the two layers of Overture that are too big for fetch_places.py.

Usage: python fetch_buildings.py OSMTAGS.txt.gz OUT_DIR [building|segment]      (needs the output of fetch_osmtags.py; ~30 minutes, resumes)
A building is kept when OSM knows an object of that name with a wikidata, wikipedia, tourism or historic tag, when it has three or
more translations, or when its class says so. One small file per input file, so little memory is needed and a stopped run continues.
"""
import glob, gzip, os, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np
import pyarrow as pa, pyarrow.compute as pc, pyarrow.fs as pafs, pyarrow.parquet as pq
from overture import RELEASE, fs
from fetch_places import NAMES, isin, langs, named

pa.set_cpu_count(2); pa.set_io_thread_count(64)
CLS = "train_station monument museum castle palace stadium cathedral monastery basilica"


def tag_names(path):
    out = set()
    with gzip.open(path, "rt", encoding="utf8", errors="replace") as f:
        for l in f:
            if "\thighway=" in l or "\trailway=" in l or "\tboundary=" in l or "\tlanduse=res" in l or "\tname=" not in l: continue
            if "\tbuilding=" in l or "\ttourism=" in l or "\thistoric=" in l or "\tamenity=" in l or "\tman_made=" in l: out.add(l[l.index("\tname=") + 6:].split("\t", 1)[0].rstrip("\n"))
    return pa.array(sorted(out))


def main(tags, out, typ):
    theme, rest = ("buildings", ["bbox", "height", "sources.list.element.record_id"]) if typ == "building" else ("transportation", ["bbox", "sources.list.element.record_id"])
    known = tag_names(tags) if typ == "building" else None; print("names", len(known) if known is not None else "-", flush=True)
    def keep(t):
        if typ == "segment": return isin(t, "subtype", "road") & (langs(t) >= 3) & ~isin(t, "class", "motorway trunk service track path cycleway steps bridleway unknown")
        return named(t) & ((langs(t) >= 3) | isin(t, "class", CLS) | np.asarray(pc.fill_null(pc.is_in(pc.struct_field(t["names"], "primary"), known), False)))
    f = fs(); files = sorted(i.path for i in f.get_file_info(pafs.FileSelector(f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}")) if i.path.endswith(".parquet"))
    part = f"{out}/{typ}"; os.makedirs(part, exist_ok=True)

    def one(k):
        dst = f"{part}/{k:04d}.parquet"
        if os.path.exists(dst): return 0
        for attempt in range(5):
            try:
                pf = pq.ParquetFile(f.open_input_file(files[k]), pre_buffer=True); got = []; n = pf.num_row_groups
                for a in range(0, n, 16):
                    g = list(range(a, min(n, a + 16))); sizes = [pf.metadata.row_group(i).num_rows for i in g]; t = pf.read_row_groups(g, columns=NAMES, use_threads=False); m = keep(t.combine_chunks()); o = 0; hit = []
                    for i, s in zip(g, sizes):
                        if m[o:o + s].any(): hit.append((i, m[o:o + s]))
                        o += s
                    if not hit: continue
                    t = t.filter(pa.array(m)); more = pf.read_row_groups([i for i, _ in hit], columns=rest, use_threads=False).filter(pa.array(np.concatenate([x for _, x in hit])))
                    for c in more.column_names: t = t.append_column(more.schema.field(c), more[c])
                    got.append(t)
                r = pa.concat_tables(got) if got else pa.table({"names": pa.nulls(0)}); pq.write_table(r, dst + ".tmp", compression="zstd"); os.replace(dst + ".tmp", dst); return r.num_rows
            except OSError:
                if attempt == 4: raise
                time.sleep(2 * attempt + 1)

    t0 = time.time(); hits = 0
    with ThreadPoolExecutor(int(os.environ.get("WORKERS", 20))) as ex:
        for i, j in enumerate(as_completed([ex.submit(one, k) for k in range(len(files))])):
            hits += j.result()
            if i % 8 == 0: print(f"{typ}: {i + 1}/{len(files)} files, {hits} hits, {time.time() - t0:.0f} s", flush=True)
    t = pa.concat_tables([x for x in (pq.read_table(p) for p in sorted(glob.glob(f"{part}/*.parquet"))) if x.num_rows], promote_options="permissive")
    pq.write_table(t, f"{out}/{typ}.parquet", compression="zstd"); print(f"== {typ}: {t.num_rows} rows, {time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    for typ in sys.argv[3:] or ["building", "segment"]: main(sys.argv[1], sys.argv[2], typ)
