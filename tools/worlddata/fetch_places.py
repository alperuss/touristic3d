"""Raw material for build_places.py: named things of the planet that could be a sight, a street or a city.

Usage: python fetch_places.py OUT_DIR [division land_use ...]     (about 25 minutes, mostly waiting for the network)

Only `names`, `subtype`, `class` and `wikidata` are read for every row group; position, height and tags only where something
was kept. Everything comes from Overture Maps (OpenStreetMap part: ODbL; places part: CDLA-Permissive-2.0 / Apache-2.0).
"""
import os, sys, time
import numpy as np
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
from overture import scan

pa.set_cpu_count(2)


def flat(a):
    return a.combine_chunks() if isinstance(a, pa.ChunkedArray) else a


def langs(t):
    """number of translations per row"""
    com = pc.struct_field(flat(t["names"]), "common")
    return np.diff(np.asarray(com.offsets)) if len(com) else np.zeros(0, int)


def named(t):
    return ~np.asarray(pc.is_null(pc.struct_field(flat(t["names"]), "primary")))


def isin(t, col, vals):
    return np.asarray(pc.fill_null(pc.is_in(flat(t[col]), pa.array(vals.split())), False))


def valid(t, col):
    return np.asarray(pc.is_valid(flat(t[col])))


NAMES = ["names.primary", "names.common", "subtype", "class"]
LAND_USE = "stadium theme_park water_park zoo plaza pedestrian national_park natural_monument garden religious castle"
INFRA = "viewpoint artwork attraction monument memorial museum castle international_airport airport regional_airport seaplane_airport ferry_terminal railway_station pier lighthouse observation bell_tower minaret clock_tower cooling_tower defensive watchtower diving"
LAND = "volcano beach cave_entrance geyser hot_spring arch glacier"
WATER = "waterfall fountain geyser hot_spring lagoon canal"
BUILDING_SUB, BUILDING_CLS = "religious entertainment", "train_station library monument museum castle palace tower stadium cathedral monastery mosque temple shrine synagogue basilica"
PLACE = ("museum history_museum art_museum science_museum natural_history_museum military_museum childrens_museum castle palace fort monument memorial_site sculpture_statue zoo aquarium "
         "botanical_garden amusement_park water_park theatre_venue opera_house stadium soccer_stadium football_stadium cathedral ruin archaeological_site landmark lookout scenic_viewpoint "
         "pier waterfall cave bridge farmers_market public_market market public_plaza national_park historic_site beach lighthouse")

JOBS = {
    "division": ("divisions", ["names", "subtype", "class", "population", "wikidata", "country", "region", "capital_of_divisions"], None, ["bbox", "hierarchies", "cartography"]),
    "land_use": ("base", NAMES + ["wikidata"], lambda t: named(t) & ((langs(t) >= 1) | valid(t, "wikidata") | isin(t, "class", LAND_USE)), ["bbox", "source_tags"]),
    "infrastructure": ("base", NAMES + ["wikidata"], lambda t: named(t) & ~isin(t, "class", "bus_stop stop_position platform manhole") & ((langs(t) >= 2) | valid(t, "wikidata") | isin(t, "class", INFRA)), ["bbox", "source_tags", "height"]),
    "land": ("base", NAMES + ["wikidata"], lambda t: named(t) & ((langs(t) >= 2) | valid(t, "wikidata") | isin(t, "class", LAND)), ["bbox", "source_tags"]),
    "water": ("base", NAMES + ["wikidata"], lambda t: named(t) & ~isin(t, "class", "stream drain ditch") & ((langs(t) >= 3) | isin(t, "class", WATER)), ["bbox", "source_tags"]),
    "place": ("places", ["names.primary", "names.common", "taxonomy.primary", "confidence"], lambda t: named(t) & np.asarray(pc.fill_null(pc.is_in(pc.struct_field(flat(t["taxonomy"]), "primary"), pa.array(PLACE.split())), False)) & (np.nan_to_num(np.asarray(flat(t["confidence"]), float)) >= 0.6), ["bbox", "operating_status"]),
    "building": ("buildings", NAMES, lambda t: named(t) & ((langs(t) >= 1) | isin(t, "subtype", BUILDING_SUB) | isin(t, "class", BUILDING_CLS)), ["bbox", "height", "sources"]),
    "segment": ("transportation", NAMES, lambda t: isin(t, "subtype", "road") & (langs(t) >= 3), ["bbox"]),
}

if __name__ == "__main__":
    out = sys.argv[1]
    for typ in sys.argv[2:] or JOBS:
        theme, first, keep, rest = JOBS[typ]; f = f"{out}/{typ}.parquet"
        if os.path.exists(f): continue
        t0 = time.time()
        t = scan(theme, typ, first, (lambda t: pa.array(np.ones(t.num_rows, bool))) if keep is None else lambda t, k=keep: pa.array(k(t)), rest, workers=int(os.environ.get("WORKERS", 28)))
        pq.write_table(t, f + ".tmp", compression="zstd"); os.replace(f + ".tmp", f)
        print(f"== {typ}: {t.num_rows} rows, {time.time() - t0:.0f} s, {os.path.getsize(f) / 1e6:.0f} MB", flush=True)
