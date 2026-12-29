"""Search data of the whole world: public/world/cities.bin and public/world/places/.

Usage: python build_places.py RAW_DIR OUT_DIR [cities|sights|all]
  RAW_DIR = output of fetch_places.py (*.parquet) and fetch_osmtags.py (osmtags.txt.gz)

cities.bin        gzip'd zpk, towns in country order, coordinates as delta varints; read by src/geo/places.ts
places/index.json {"tiles": [[z, x, y, n], ...]}: quadtree leaves; places/top.bin: the best known places on Earth
places/z-x-y.bin  gzip'd zpk with the sights, stations, airports and piers of one leaf

Sources: Overture Maps (OpenStreetMap part ODbL, places part CDLA-Permissive-2.0 / Apache-2.0), OSM tags (ODbL).
"""
import gzip, json, math, os, re, struct, sys, unicodedata
import sights
import numpy as np
import pandas as pd
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

pa.set_cpu_count(2)
LANGS = ["tr", "en", "de", "fr", "es", "it", "ru", "ar", "ja", "zh"]


# ------------------------------------------------------------------------------------------------- container
def zpk(path, meta, arrays):
    """same layout as src/core/pack.ts parseZpk"""
    t = {"int8": "i8", "uint8": "u8", "int16": "i16", "uint16": "u16", "int32": "i32", "uint32": "u32", "float32": "f32"}
    head, body, off = [], [], 0
    for n, a in arrays.items():
        a = np.asarray(a); b = a.tobytes(); pad = -len(b) % 4
        head.append({"n": n, "t": t[a.dtype.name], "o": off, "c": len(a)}); body.append(b + b"\0" * pad); off += len(b) + pad
    h = json.dumps({"meta": meta, "arrays": head}, separators=(",", ":"), ensure_ascii=False).encode(); h += b" " * (-len(h) % 4)
    raw = b"ZPK1" + struct.pack("<I", len(h)) + h + b"".join(body)
    z = gzip.compress(raw, 9, mtime=0)
    with open(path, "wb") as f: f.write(z)
    return len(z)


def varint(v):
    out = bytearray()
    for x in np.asarray(v, dtype=np.int64).tolist():
        while x > 127: out.append(x & 127 | 128); x >>= 7
        out.append(x)
    return np.frombuffer(bytes(out), np.uint8)


def deltas(v):
    d = np.diff(np.asarray(v, dtype=np.int64), prepend=0)
    return varint(np.where(d < 0, -2 * d - 1, 2 * d))


def lines(v): return np.frombuffer("\n".join(v).encode(), np.uint8)


# ------------------------------------------------------------------------------------------------- names
def scripts(s):
    r = set()
    for c in s:
        o = ord(c)
        if c.isalpha(): r.add("latin" if o < 0x250 or 0x1e00 <= o < 0x1f00 else "greek" if 0x370 <= o < 0x400 or 0x1f00 <= o < 0x2000 else "cyr" if 0x400 <= o < 0x530 else "arab" if 0x600 <= o < 0x780 or 0xfb50 <= o < 0xff00 and o > 0xfb4f else "cjk" if 0x2e80 <= o < 0xa000 or 0xf900 <= o < 0xfb00 else "hang" if 0xac00 <= o < 0xd7b0 else "geor" if 0x10a0 <= o < 0x1100 else "armn" if 0x530 <= o < 0x590 else "o%d" % (o >> 7))
    return r


CYR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяіїєґўјљњћђџѓќѕәғқңөұүһ", "a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch|y||e yu ya i yi ye g u j lj nj ć đ dž gj kj dz a gh q ng o u u h".replace("|y|", " _ y _").split()))
GRE = dict(zip("αβγδεζηθικλμνξοπρσςτυφχψω", "a v g d e z i th i k l m n x o p r s s t y f ch ps o".split()))
GEO = dict(zip("აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ", "a b g d e v z t i k l m n o p zh r s t u p k gh q sh ch ts dz ts ch kh j h".split()))
ARM = dict(zip("աբգդեզէըթժիլխծկհձղճմյնշոչպջռսվտրցւփքօֆև", "a b g d e z e y t zh i l kh ts k h dz gh ch m y n sh o ch p j r s v t r ts v p k o f ev".split()))
TRANSLIT = {**CYR, **GRE, **GEO, **ARM, "_": ""}


def latin(s):
    """readable Latin spelling of Cyrillic, Greek, Georgian and Armenian names that have no English name in the data"""
    s = re.sub("[Αα][ΥυΎύ](?=[αβγδεζηλμνορυωάέήίόύώ])", "av", s); s = re.sub("ου|ού", "ou", s); s = re.sub("Ου|Ού", "Ou", s); s = re.sub("μπ", "b", s); s = re.sub("Μπ", "B", s); s = re.sub("Ντ", "D", s); s = re.sub("Γκ", "G", s); s = re.sub("ու", "u", s); s = re.sub("Ու", "U", s)
    out = []
    for c in unicodedata.normalize("NFC", s):
        b = c.lower()
        if b not in TRANSLIT and unicodedata.normalize("NFD", b)[0] in GRE: b = unicodedata.normalize("NFD", b)[0]
        t = TRANSLIT.get(b)
        if t == "_": t = ""
        out.append(c if t is None else t if c == c.lower() else t[:1].upper() + t[1:])
    return "".join(out)


SPLIT = re.compile(r"\s+[/|–—-]\s+|\s*/\s*|\s*;\s*|\s+-\s+")


def clean(primary, common):
    """(local name, {lang: name}) without bilingual doubles such as 'Bruxelles - Brussel' or 'Tanger ⵟⴰⵏⵊⴰ طنجة'"""
    com = {k: v.strip() for k, v in common.items() if v and v.strip()}
    zh = com.get("zh-Hans") or com.get("zh") or com.get("zh-Hant")
    names = {l: com[l] for l in LANGS if com.get(l)}
    if zh: names["zh"] = zh
    p = re.sub(r"\s+", " ", primary).strip()
    if len(scripts(p) - {"cjk"} | ({"cjk"} if "cjk" in scripts(p) else set())) > 1:   # several scripts in one label: keep the first run of one script
        first = next((s for w in p.split(" ") for s in scripts(w)), None)
        run = []
        for w in p.split(" "):
            s = scripts(w)
            if s and first not in s: break
            run.append(w)
        q = " ".join(run).strip(" -/|(")
        if len(q) > 2 or first == "cjk" and len(q) > 1: p = q
    parts = [x for x in SPLIT.split(p) if x]
    if len(parts) == 2 and all(len(x) > 2 for x in parts) and any(x in com.values() for x in parts): p = parts[0]
    if "en" not in names and not scripts(p) & {"latin"} and scripts(p) & {"cyr", "greek", "geor", "armn"}: names["en"] = latin(p)
    names = {k: v.split(";")[0].strip() for k, v in names.items()}
    return p, {k: v for k, v in names.items() if v and v != p}


def fold(s):
    s = unicodedata.normalize("NFKD", s.lower().replace("ı", "i"))
    return re.sub(r"[\W_]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def name_columns(rows):
    """rows of (name, names): '' = same as the local name or unknown, '=' = same as English"""
    cols = {"name": lines([n for n, _ in rows])}
    for l in LANGS: cols["n_" + l] = lines([("=" if l != "en" and m.get(l) and m[l] == m.get("en") else m.get(l, "")) for _, m in rows])
    return cols


# ------------------------------------------------------------------------------------------------- raw tables
def common_count(t): return np.diff(np.asarray(pc.struct_field(t["names"].combine_chunks(), "common").offsets))
def centre(t):
    b = t["bbox"].combine_chunks(); x0, y0, x1, y1 = (np.asarray(pc.struct_field(b, k), float) for k in ("xmin", "ymin", "xmax", "ymax"))
    lon, lat = (x0 + x1) / 2, (y0 + y1) / 2
    return lon, lat, np.maximum((x1 - x0) * np.cos(np.radians(lat)), y1 - y0) * 111320


def pairs(m): return dict(m) if m else {}


def km(lon0, lat0, lon1, lat1): return np.hypot((np.asarray(lon1) - lon0) * np.cos(np.radians(lat0)), np.asarray(lat1) - lat0) * 111.2


class Near:
    """points in a hash grid of `cell` degrees"""
    def __init__(self, lon, lat, cell):
        self.lon, self.lat, self.c = np.asarray(lon), np.asarray(lat), cell; self.g = {}
        for i, k in enumerate(zip(np.floor(self.lon / cell).astype(int).tolist(), np.floor(self.lat / cell).astype(int).tolist())): self.g.setdefault(k, []).append(i)
    def at(self, lon, lat, r):
        n = max(1, math.ceil(r / 111.2 / self.c)); m = max(1, math.ceil(r / 111.2 / self.c / max(0.05, math.cos(math.radians(lat))))); a, b = math.floor(lon / self.c), math.floor(lat / self.c)
        i = [j for x in range(a - m, a + m + 1) for y in range(b - n, b + n + 1) for j in self.g.get((x, y), ())]
        if not i: return np.zeros(0, int), np.zeros(0)
        i = np.array(i); d = km(lon, lat, self.lon[i], self.lat[i]); k = d <= r
        return i[k], d[k]


# ------------------------------------------------------------------------------------------------- towns
def town_table(raw, sights=None):
    t = pq.read_table(f"{raw}/division.parquet"); L = common_count(t); sub = t["subtype"].to_pandas(); cls = t["class"].to_pandas()
    pop = np.asarray(t["population"].fill_null(0)); wd = np.asarray(pc.is_valid(t["wikidata"])); loc = (sub == "locality").to_numpy(); hood = sub.isin(["macrohood", "neighborhood", "borough"]).to_numpy()
    lon, lat, _ = centre(t); famous = np.zeros(len(L))
    if sights is not None:   # a village with real sights is a destination even if nobody lives there
        g = Near(sights["lon"], sights["lat"], 0.05); f = sights["fame"]
        for i in np.flatnonzero((loc | hood) & wd & (pop < 3000) & (L >= 1)): j, d = g.at(lon[i], lat[i], 1.5); famous[i] = np.sort(np.maximum(0, f[j] - 28))[-5:].sum() if len(j) else 0
    city, town = (cls == "city").to_numpy(), (cls == "town").to_numpy()
    keep = loc & ((pop >= 3000) | city | town & ((L >= 1) | wd) | wd & (L >= 8) | wd & (famous >= 45) | wd & (pop >= 1500) & (L >= 3)) | hood & wd & ((L >= 6) & (famous >= 30) | (famous >= 60))
    # city districts that are known abroad: Kadikoy, Shibuya, Manhattan
    r = t.filter(pa.array(keep)).select(["names", "subtype", "class", "population", "wikidata", "country", "region", "capital_of_divisions", "hierarchies", "cartography"]).to_pylist()
    ix = np.flatnonzero(keep); regions = {}
    q = t.filter(pa.array((sub == "region").to_numpy())).select(["names", "region", "country"]).to_pylist()
    for x in q:
        k = x["region"] or x["country"]; c = len(x["names"]["common"] or [])
        if k and c >= regions.get(k, (-1,))[0]: regions[k] = (c, clean(x["names"]["primary"], pairs(x["names"]["common"])))
    out = []
    for i, x in zip(ix, r):
        name, names = clean(x["names"]["primary"], pairs(x["names"]["common"])); cap = [c["subtype"] for c in x["capital_of_divisions"] or []]; p = int(pop[i])
        if x["subtype"] != "locality": p = 0
        w = 6.6 * math.log10(max(p, {"city": 40000, "town": 4000}.get(x["class"], 700)) / 500) + 7.6 * math.log2(1 + min(L[i], 260)) + (8 if "country" in cap else 2 if "region" in cap else 0) + min(6, famous[i] / 40)
        reg = regions.get(x["region"] or "", (0, None))[1]
        if x["subtype"] != "locality":   # a district: its town is more useful than its province
            up = [h["name"] for h in (x["hierarchies"] or [[]])[0] if h["subtype"] == "locality"]; reg = (up[-1], {}) if up else reg
        out.append(dict(name=name, names=names, L=int(L[i]), pop=p, wd=x["wikidata"], cc=x["country"] or "", lon=round(lon[i], 4), lat=round(lat[i], 4), w=w, region=reg, cap="country" in cap, cls=x["class"], sub=x["subtype"]))
    # the same town twice: same id, or (nearly) the same name a few km away
    out.sort(key=lambda c: -c["w"]); g = Near([c["lon"] for c in out], [c["lat"] for c in out], 0.2); drop = set(); keyf = [{fold(v) for v in [c["name"], *c["names"].values()]} for c in out]
    for a, c in enumerate(out):
        if a in drop: continue
        j, d = g.at(c["lon"], c["lat"], 25)
        for b, dist in zip(j, d):
            if b <= a or b in drop: continue
            o = out[b]; same = keyf[a] & keyf[b]
            part = o["pop"] and 0.4 < c["pop"] / o["pop"] < 2.5 and any(x.startswith(y + " ") for x in keyf[b] for y in keyf[a] if len(y) > 3)
            if o["wd"] and o["wd"] == c["wd"] or same and dist < (12 if o["w"] < c["w"] - 5 else 6) or part and dist < 25: drop.add(b); c["pop"] = max(c["pop"], o["pop"] if o["sub"] == "locality" and dist < 8 else 0)
    out = [c for i, c in enumerate(out) if i not in drop]
    return out[:120000]


def write_cities(cities, path):
    cities = sorted(cities, key=lambda c: (c["cc"], round(c["lat"] * 2), c["lon"])); cc = sorted({c["cc"] for c in cities}); regs, ri = {}, []
    for c in cities: k = c["region"][0] if c["region"] else ""; regs.setdefault(k, (len(regs), c["region"][1].get("en", "") if c["region"] else "")); ri.append(regs[k][0])
    w = np.clip([c["w"] for c in cities], 0, 100); alt = [""] * len(cities)
    n = zpk(path, {"n": len(cities), "countries": cc, "licence": "ODbL, (c) OpenStreetMap contributors, Overture Maps Foundation"}, {
        **name_columns([(c["name"], c["names"]) for c in cities]), "alt": lines(alt), "country": np.array([cc.index(c["cc"]) for c in cities], np.uint8 if len(cc) < 256 else np.uint16), "regions": lines(regs), "regions_en": lines([v[1] for v in regs.values()]),
        "region": np.array(ri, np.uint16), "lon": deltas([round(c["lon"] * 1e4) for c in cities]), "lat": deltas([round(c["lat"] * 1e4) for c in cities]), "pop": varint([c["pop"] for c in cities]), "weight": np.round(w * 2.5).astype(np.uint8)})
    print(f"cities.bin: {len(cities)} towns, {n / 1e6:.2f} MB, {len(cc)} countries, {len(regs)} regions")


# ------------------------------------------------------------------------------------------------- sights
def osm_id(sources):
    for s in sources or []:
        r = s.get("record_id") or ""
        if r[:1] in "wrn" and "@" in r: return r.split("@")[0]
    return ""


def building_tags(raw):
    """OSM tags of the buildings we kept, by id"""
    f = pq.ParquetFile(f"{raw}/building.parquet"); want = set()
    for b in f.iter_batches(100000, columns=["sources"]): want.update(map(osm_id, b["sources"].to_pylist()))
    tags = {}; keys = set(sights.TKEYS) | {"wikidata"}
    with gzip.open(f"{raw}/osmtags.txt.gz", "rt", encoding="utf8", errors="replace") as g:
        for l in g:
            k = l[:l.index("\t")]
            if k in want: tags[k] = {a: b for a, _, b in (x.partition("=") for x in l.rstrip("\n").split("\t")[1:]) if a in keys}
    print("buildings", len(want), "with tags", len(tags), flush=True)
    return lambda src: tags.get(osm_id(src), {})


def noise_map(raw):
    """how many translations an ordinary school or housing estate has around here: some mappers translate everything"""
    f = pq.ParquetFile(f"{raw}/land_use.parquet"); g = {}
    for b in f.iter_batches(200000, columns=["names", "class", "bbox"]):
        m = np.asarray(pc.is_in(b["class"], pa.array("school kindergarten residential industrial cemetery hospital commercial allotments pitch playground college parking".split()))); L = np.diff(np.asarray(pc.struct_field(b["names"], "common").offsets))[m]
        x, y = (np.floor(np.asarray(pc.struct_field(b["bbox"], k), float)[m] * 10).astype(int).tolist() for k in ("xmin", "ymin"))
        for k, v in zip(zip(x, y), L.tolist()): g.setdefault(k, []).append(v)
    n = {k: float(np.percentile(v, 85)) for k, v in g.items() if len(v) >= 4}
    return lambda lon, lat: max(0.0, n.get((math.floor(lon * 10), math.floor(lat * 10)), 0) - 2)


def candidates(raw):
    noise = noise_map(raw); admin = set()
    for b in pq.ParquetFile(f"{raw}/division.parquet").iter_batches(400000, columns=["wikidata", "subtype"]): admin.update(b["wikidata"].filter(pc.and_(pc.is_valid(b["wikidata"]), pc.not_equal(b["subtype"], "microhood"))).to_pylist())
    out = []
    for typ in ("land_use", "infrastructure", "land", "water", "building"):
        if not os.path.exists(f"{raw}/{typ}.parquet"): print("missing", typ); continue
        n0 = len(out)
        for prim, com, L, (cat, extra), w, T, x, h, cls in sights.raw_rows(raw, typ, building_tags(raw) if typ == "building" else None):
            if w in admin and T.get("tourism") not in sights.SEE and cat not in sights.HUB and not T.get("historic"): continue
            lon, lat = (x["xmin"] + x["xmax"]) / 2, (x["ymin"] + x["ymax"]) / 2; size = max((x["xmax"] - x["xmin"]) * math.cos(math.radians(lat)), x["ymax"] - x["ymin"]) * 111320
            name, names = clean(prim, com); f = sights.score(L, noise(lon, lat), T, w, extra, size, cat, cls)
            if len(name) < 2 or name.isdigit(): continue
            try: h = float(h or T.get("height", "0").split()[0].replace("m", "").replace(",", "."))
            except ValueError: h = 0
            out.append(dict(name=name, names=names, L=L, cat=cat, wd=w, lon=lon, lat=lat, size=size, h=h if cat not in ("nature", "park", "square", "beach") and 0 < h < 900 else 0, f=f, see=T.get("tourism") in sights.SEE or T.get("historic") is not None, src=typ[0], cls=cls, alt=None))
        print(typ, len(out) - n0, flush=True)
    return out


def merge(a, b):
    """b is the same thing as a: keep the better known one, complete it"""
    for l, v in b["names"].items():
        if v != a["name"]: a["names"].setdefault(l, v)
    if b["name"] != a["name"] and b["name"] not in a["names"].values() and not a["alt"]: a["alt"] = b["name"]
    a["h"] = max(a["h"], b["h"] if b["size"] < 400 else 0); a["wd"] = a["wd"] or b["wd"]; a["see"] |= b["see"]
    if a["cat"] in ("other", "building") and b["cat"] not in ("other", "building"): a["cat"] = b["cat"]
    # an area says how big it is, a point does not; the footprint of the building is the better place to walk to
    if b["src"] == "b" and a["src"] != "b" and a["cat"] in ("mosque", "church", "palace", "museum", "tower", "castle", "theatre", "stadium", "temple", "building") and b["size"] > 8 and b["f"] > a["f"] - 25: a["lon"], a["lat"] = b["lon"], b["lat"]
    a["size"] = max(a["size"], b["size"] if b["size"] < 3000 else 0); a["f"] = max(a["f"], b["f"]) + 1


def dedupe(c):
    c.sort(key=lambda p: -p["f"] - p["L"] / 100); by, out = {}, []
    for p in c:   # one entry per Wikidata item (stations: per 3 km, lines and long walls share one item)
        o = by.get(p["wd"]) if p["wd"] else None
        if o is None: out.append(p); by[p["wd"]] = p if p["wd"] else None; continue
        if (o["cat"] in sights.HUB) != (p["cat"] in sights.HUB): out.append(p); continue
        if km(o["lon"], o["lat"], p["lon"], p["lat"]) < 3 + o["size"] / 1000: merge(o, p)
    c = out; g = Near([p["lon"] for p in c], [p["lat"] for p in c], 0.005); keys = [{fold(v) for v in [p["name"], *p["names"].values()]} for p in c]; gone = set()
    for a, p in enumerate(c):
        if a in gone: continue
        hub = p["cat"] in sights.HUB; r = 0.5 if hub else 0.25 + min(0.8, p["size"] / 2000)
        j, d = g.at(p["lon"], p["lat"], r)
        for b, dist in zip(j, d):
            if b <= a or b in gone or (c[b]["cat"] in sights.HUB) != hub: continue
            if hub and (c[b]["cat"] != p["cat"] or p["cat"] == "airport" and False): continue
            if keys[a] & keys[b]: gone.add(b); merge(p, c[b]); keys[a] |= keys[b]
    return [p for i, p in enumerate(c) if i not in gone]


if __name__ == "__main__":
    raw, out, what = sys.argv[1], sys.argv[2], (sys.argv[3:] or ["all"])[0]
    if what == "cities": write_cities(town_table(raw), f"{out}/cities.bin")
