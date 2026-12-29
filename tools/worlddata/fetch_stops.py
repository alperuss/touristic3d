"""Every public transport stop, platform and station on Earth (Overture infrastructure, subtype transit) -> stops.parquet

Usage: python fetch_stops.py OUT_DIR
"""
import sys, time
import pyarrow.compute as pc, pyarrow.parquet as pq, pyarrow as pa
from overture import scan

KEEP = pa.array(["bus_stop", "stop_position", "platform", "ferry_terminal", "subway_station", "railway_station", "bus_station", "tram_stop", "railway_halt", "halt", "station", "aerialway_station", "bus_route", "railway_stop"])
t = time.time()
tab = scan("base", "infrastructure", ["subtype", "class", "bbox", "sources"], lambda a: pc.and_(pc.equal(a["subtype"], "transit"), pc.is_in(a["class"], KEEP)), ["names", "source_tags"], workers=24)
pq.write_table(tab, f"{sys.argv[1]}/stops.parquet", compression="zstd")
print(tab.num_rows, f"{time.time()-t:.0f}s", pc.value_counts(tab["class"]).to_pylist())
