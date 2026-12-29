"""Step 1 - download the raw Overture Maps features for a bounding box.

Overture is published as GeoParquet on a public S3 bucket. We only read the row
groups that intersect the box, so a city centre costs a few hundred MB of traffic.

Usage: python fetch_overture.py --bbox 28.93,40.98,29.05,41.06 --out raw/istanbul
"""
import argparse, os, sys, time
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pafs
import pyarrow.parquet as pq

RELEASE = "2026-12-16.0"
LAYERS = {
    "building": "theme=buildings/type=building",
    "building_part": "theme=buildings/type=building_part",
    "segment": "theme=transportation/type=segment",
    "connector": "theme=transportation/type=connector",
    "infrastructure": "theme=base/type=infrastructure",
    "land": "theme=base/type=land",
    "land_use": "theme=base/type=land_use",
    "water": "theme=base/type=water",
    "place": "theme=places/type=place",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", required=True, help="west,south,east,north")
    ap.add_argument("--out", required=True)
    ap.add_argument("--release", default=RELEASE)
    ap.add_argument("--layers", default=",".join(LAYERS))
    a = ap.parse_args()
    w, s, e, n = map(float, a.bbox.split(","))
    os.makedirs(a.out, exist_ok=True)

    proxy = os.environ.get("HTTPS_PROXY")
    ca = os.environ.get("AWS_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE")
    fs = pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy, tls_ca_file_path=ca) \
        if ca else pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy)

    flt = ((pc.field("bbox", "xmin") < e) & (pc.field("bbox", "xmax") > w)
           & (pc.field("bbox", "ymin") < n) & (pc.field("bbox", "ymax") > s))
    for name in a.layers.split(","):
        dst = os.path.join(a.out, name + ".parquet")
        if os.path.exists(dst):
            print(name, "cached"); continue
        t = time.time()
        d = ds.dataset(f"overturemaps-us-west-2/release/{a.release}/{LAYERS[name]}", filesystem=fs, format="parquet")
        tab = d.to_table(filter=flt)
        pq.write_table(tab, dst, compression="zstd")
        print(f"{name}: {tab.num_rows} rows in {time.time()-t:.0f}s", flush=True)


if __name__ == "__main__":
    main()
