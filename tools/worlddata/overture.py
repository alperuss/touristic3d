"""Column-pruned, row-group parallel scans over the public Overture GeoParquet release."""
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
import pyarrow as pa
import pyarrow.fs as pafs
import pyarrow.parquet as pq

RELEASE = "2026-12-16.0"


def fs():
    return pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"),
                             tls_ca_file_path=os.environ.get("AWS_CA_BUNDLE"), connect_timeout=30, request_timeout=120)


def scan(theme, typ, first, keep, rest=None, workers=32, progress=True):
    """Two-phase scan. `first`: columns read for every row group; keep(table)->boolean mask array.
    `rest`: extra columns read only for row groups with at least one hit. Returns one table."""
    f = fs(); base = f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}"
    files = [i.path for i in f.get_file_info(pafs.FileSelector(base)) if i.path.endswith(".parquet")]
    out, done, total = [], 0, 0

    def one_file(path):
        for attempt in range(4):
            try:
                pf = pq.ParquetFile(f.open_input_file(path), pre_buffer=True); return path, pf.metadata
            except OSError:
                if attempt == 3: raise

    def one(path, md, g):
        for attempt in range(4):
            try:
                pf = pq.ParquetFile(f.open_input_file(path), metadata=md, pre_buffer=True)
                a = pf.read_row_group(g, columns=first); m = keep(a)
                if not m.to_numpy(zero_copy_only=False).any(): return None
                t = a.filter(m)
                if rest:
                    b = pf.read_row_group(g, columns=rest).filter(m)
                    for c in b.column_names: t = t.append_column(b.schema.field(c), b.column(c))
                return t
            except OSError:
                if attempt == 3: raise

    with ThreadPoolExecutor(workers) as ex:
        metas = list(ex.map(one_file, files))
        jobs = [ex.submit(one, p, md, g) for p, md in metas for g in range(md.num_row_groups)]
        total = len(jobs)
        for j in as_completed(jobs):
            r = j.result(); done += 1
            if r is not None and r.num_rows: out.append(r)
            if progress and done % max(1, total // 20) == 0: print(f"{typ}: {done}/{total} row groups, {sum(t.num_rows for t in out)} hits", flush=True)
    return pa.concat_tables(out, promote_options="permissive") if out else None
