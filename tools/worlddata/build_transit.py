"""Public transport lines of the whole planet -> public/world/transit/{index.json,*.bin}

Input : relations.osm.pbf (all OSM relations), stops.parquet (fetch_stops.py), division.parquet (fetch_places.py),
        optional water.parquet and rail.parquet (this script, stages "water" and "rail": ferry ways, metro tracks and rail tunnels from the Overture segments)
Usage : python build_transit.py WORK RELATIONS STOPS DIVISIONS OUT [stage ...]
        stages in order: relations stops cities water rail lines group pack   (default: all; every stage caches its result in WORK)

Data (c) OpenStreetMap contributors, ODbL. The binary layout is documented at encode() and read by src/geo/transit.ts.
"""
import gzip, json, math, os, pickle, re, shutil, sys, time
from array import array
from collections import Counter, defaultdict
import numpy as np

LANGS = ("tr", "en", "de", "fr", "es", "it", "ru", "ar", "ja", "zh")          # order = language code in the file
MODES = ("bus", "trolleybus", "tram", "metro", "rail", "funicular", "monorail", "ferry")  # order = mode code in the file
BUS, TROLLEY, TRAM, METRO, RAIL, FUNI, MONO, FERRY = range(8)
ROUTE_MODE = {"bus": BUS, "share_taxi": BUS, "minibus": BUS, "trolleybus": TROLLEY, "tram": TRAM, "light_rail": TRAM, "subway": METRO,
              "train": RAIL, "funicular": FUNI, "monorail": MONO, "ferry": FERRY}
GROUP = (0, 0, 0, 1, 2, 3, 4, 5)     # modes that may share one physical stop
CLASSES = ("bus_stop", "platform", "stop_position", "railway_station", "subway_station", "railway_halt", "bus_station", "ferry_terminal")
KEEP = set(("type route route_master ref name official_name from to network network:short operator colour color service passenger interval frequency "
            "headway state disused abandoned proposed construction roundtrip bus school on_demand opening_hours highspeed usage seasonal").split()) | {"name:en"}


def log(*a):
    print(f"[{time.strftime('%H:%M:%S')}]", *a, flush=True)


def dist_m(x0, y0, x1, y1):
    return math.hypot((x1 - x0) * 111320 * math.cos(math.radians((y0 + y1) / 2)), (y1 - y0) * 111000)


# ---------------------------------------------------------------- relations -> compact arrays
def stage_relations(work, pbf):
    import osmium
    meta, masters, roles = [], [], {}
    typ, ref, role, off = bytearray(), array("q"), bytearray(), array("q", [0])
    fp = osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(("type", "route"), ("type", "route_master")))
    for r in fp:
        tg = {t.k: t.v for t in r.tags}
        kind = tg["type"]; tg = {k: v for k, v in tg.items() if k in KEEP}
        if kind == "route":
            k = next((x for x in tg.get("route", "").split(";") if x in ROUTE_MODE), None)
            if not k: continue
            tg["route"] = k; meta.append((r.id, tg)); ways = k in ("ferry", "funicular", "monorail")
            for m in r.members:
                ro = m.role
                if m.type != "n" and not ways and not ro.startswith(("platform", "stop", "station")): continue
                typ.append("nwr".index(m.type)); ref.append(m.ref); role.append(roles.setdefault(ro, len(roles)) if ro in roles or len(roles) < 255 else 255)
            off.append(len(ref))
        elif tg.get("route_master") in ROUTE_MODE:
            masters.append((r.id, tg, [m.ref for m in r.members if m.type == "r"]))
    pickle.dump(dict(meta=meta, masters=masters, typ=np.frombuffer(typ, np.uint8), ref=np.array(ref), role=np.frombuffer(role, np.uint8), off=np.array(off), roles=list(roles)),
                open(f"{work}/relations.pkl", "wb"), 4)
    log("relations", len(meta), "routes", len(masters), "masters", len(ref), "members")


# ---------------------------------------------------------------- stops: coordinates of everything, names only of what is used
def stage_stops(work, parquet):
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
    f = pq.ParquetFile(parquet); cols = defaultdict(list)
    for g in range(f.num_row_groups):
        t = f.read_row_group(g, columns=["sources", "class", "bbox"])
        ids = pc.struct_field(pc.list_element(t["sources"].combine_chunks(), 0), "record_id")
        ty = pc.index_in(pc.utf8_slice_codeunits(ids, 0, 1), pa.array(["n", "w", "r"])).to_numpy()
        num = pc.cast(pc.replace_substring_regex(pc.utf8_slice_codeunits(ids, 1), "@.*", ""), pa.int64()).to_numpy()
        b = t["bbox"].combine_chunks(); b = {k: b.field(k).to_numpy() for k in ("xmin", "xmax", "ymin", "ymax")}
        cols["k"].append(num * 4 + ty); cols["x"].append((b["xmin"] + b["xmax"]) / 2); cols["y"].append((b["ymin"] + b["ymax"]) / 2)
        cols["hx"].append(((b["xmax"] - b["xmin"]) / 2).astype(np.float32)); cols["hy"].append(((b["ymax"] - b["ymin"]) / 2).astype(np.float32))
        cols["c"].append(pc.index_in(t["class"].combine_chunks(), pa.array(CLASSES)).to_numpy().astype(np.int8))
    a = {k: np.concatenate(v) for k, v in cols.items()}; del cols
    D = pickle.load(open(f"{work}/relations.pkl", "rb"))
    used = np.isin(a["k"], D["ref"] * 4 + D["typ"]) | np.isin(a["c"], (3, 4, 5, 7)) ; del D       # + all stations and piers, for names
    names, extra, flag = [], [], bytearray(); row = 0
    LI = {l: i for i, l in enumerate(LANGS)}; LI["zh-Hans"] = 9
    intern = {}
    for g in range(f.num_row_groups):
        n = f.metadata.row_group(g).num_rows; idx = np.flatnonzero(used[row:row + n]); row += n
        for off in range(0, len(idx), 200000):
            t = f.read_row_group(g, columns=["names", "source_tags"]).take(pa.array(idx[off:off + 200000]))
            nm = t["names"].combine_chunks()
            for p, co, tg in zip(pc.struct_field(nm, "primary").to_pylist(), pc.struct_field(nm, "common").to_pylist(), t["source_tags"].to_pylist()):
                p = re.sub(r"\s+", " ", p or "").strip(); tg = dict(tg or ())
                names.append(intern.setdefault(p, p))
                e = {}
                for l, v in co or ():
                    if l in LI and v and v.strip() != p: e.setdefault(LI[l], re.sub(r"\s+", " ", v).strip())
                extra.append(tuple(sorted(e.items())) or None)
                fl = (tg.get("shelter") == "yes" or tg.get("covered") == "yes") * 1 | (tg.get("bench") == "yes") * 2
                lv = tg.get("layer") or tg.get("level") or ""
                if lv.startswith("-") or tg.get("location") == "underground" or tg.get("tunnel") == "yes": fl |= 4       # known to be underground
                elif re.match(r"[1-9]", lv) or tg.get("location") in ("overground", "elevated", "surface", "bridge", "roof") or tg.get("bridge") == "yes": fl |= 8  # known not to be
                flag.append(fl)
    a = {k: v[used] for k, v in a.items()}; a["f"] = np.frombuffer(flag, np.uint8)
    o = np.argsort(a["k"], kind="stable")
    pickle.dump(dict(a={k: v[o] for k, v in a.items()}, names=[names[i] for i in o], extra=[extra[i] for i in o]), open(f"{work}/stops.pkl", "wb"), 4)
    log("stops", len(o), "used or station")


def stage_cities(work, parquet):
    """Every named settlement: country + population, for driving side, night bus conventions and headway estimates."""
    import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
    t = pq.read_table(parquet, columns=["class", "population", "country", "bbox", "names"])
    t = t.filter(pc.is_valid(t["class"])); b = t["bbox"].combine_chunks()
    pop = t["population"].fill_null(0).to_numpy(); big = np.flatnonzero(pop >= 15000); nm = pc.struct_field(t["names"].combine_chunks(), "primary")
    np.savez(f"{work}/cities.npz", x=b.field("xmin").to_numpy(), y=b.field("ymin").to_numpy(), pop=pop, c=np.array(t["country"].fill_null("").to_pylist(), "U2"),
             big=big, name=np.array([n or "" for n in nm.take(pa.array(big)).to_pylist()], dtype="U40"))
    log("cities", len(pop))


def stage_water(work):
    """Ferry ways. Overture keeps them as transportation segments of subtype water (about 15 minutes, 10 GB of range requests)."""
    import pyarrow.compute as pc, pyarrow.parquet as pq
    from overture import scan
    r = scan("transportation", "segment", ["subtype"], lambda a: pc.equal(a["subtype"], "water"), ["geometry", "names", "sources"], workers=14)
    pq.write_table(r, f"{work}/water.parquet", compression="zstd"); log("water", r.num_rows)


def stage_rail(work):
    """Metro-like tracks and every rail tunnel, to know which stations are underground (like stage water about 10 minutes)."""
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
    from overture import scan

    def keep(a):
        ok = np.isin(a["class"].fill_null("").to_numpy(zero_copy_only=False).astype(str), ("subway", "light_rail", "monorail")) & pc.equal(a["subtype"], "rail").fill_null(False).to_numpy(zero_copy_only=False)
        rail = np.flatnonzero(pc.and_(pc.equal(a["subtype"], "rail"), pc.is_valid(a["rail_flags"])).to_numpy(zero_copy_only=False))
        for i, v in zip(rail.tolist(), a["rail_flags"].take(pa.array(rail)).to_pylist() if len(rail) else ()):
            if any("is_tunnel" in (f["values"] or ()) for f in v or ()): ok[i] = True
        return pa.array(ok)
    r = scan("transportation", "segment", ["subtype", "class", "rail_flags"], keep, ["geometry"], workers=8)
    pq.write_table(r, f"{work}/rail.parquet", compression="zstd"); log("rail", r.num_rows)
    del r; rail_points(work)


# ---------------------------------------------------------------- lines
LEFT = set("AG AU BB BD BM BN BS BT BW CK CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW".split())
NIGHT_N = set("GB FR DE AT ES HK CH NL BE DK SE FI PL IT PT GR NO LU IE HR SI SK EE LV LT AD".split())       # countries where bus "N12" means night bus
GENERIC = re.compile(r"\b(?:the|bus|buses|buss|busz|busslinje|autobus|autobús|autobuses|autobusy|autobuz|autobusová|omnibus|colectivo|ônibus|linha|linea|línea|linia|linie|linje|lijn|ligne|line|route|no|nr|n|"
                     r"tram|tramvaj|tramvai|tramwaj|tramway|tranvía|straßenbahn|strassenbahn|stadtbahn|metro|métro|metró|subway|u bahn|s bahn|trolleybus|trolejbus|trólebus|obus|filobus|ferry|train|stadtbus|buslinie|hat|hattı|otobüs|"
                     r"автобус|троллейбус|трамвай|тролейбус|маршрут|маршрутка|маршрутное такси|линия|линија|λεωφορείο|γραμμή)\b|[路線线号號公交巴士系統]")
ARROW = re.compile(r"\s*(?:→|⇒|➔|➡️?|⇨|=>|->|-->|–>|⇄|⇔|↔|<=>|<->|⇆|>|►|▶)\s*")
LONG_TRAIN = re.compile(r"\b(?:ICE?|ECE?|TGV|AVE|Amtrak|Nightjet|NJ|EN|Eurostar|Thalys|Intercity|InterCity|Intercités|Frecci\w*|Italo|Ouigo|Inlandsbanan|Railjet|RJX?|FlixTrain|Shinkansen|KTX|Express Mail|Rajdhani|Shatabdi|"
                        r"Vande Bharat|Talgo|Alvia|Euromed|Sapsan|Сапсан|Ласточка|скорый|пассажирский поезд|Поезд|新幹線|高铁|特急|Limited Express|VIA Rail|EuroNight|Alfa Pendular|SuperCity|Pendolino|Snälltåget)\b|新幹線|高铁|特急", re.I)
NO_NAME = re.compile(r"^(?:(?:gleis|track|platform|voie|binario|spor|spår|vía|via|perron|peron|nástupiště|kolej|bahnsteig|steig|quai|andén|plataforma|путь|платформа|peronu?)?\s*[\dA-Za-z]{0,2}(?:\s*[-/&;,+]\s*\d*\w?)*|\d+番線.*|\d+\s*站台|\d+番のりば.*)$", re.I)


TRACK = re.compile(r"[\s,;:/(\u2013-]*\b(?:voies?|gleis|tracks?|platforms?|binari[oi]|v[ií]as?|peron|spoor|bahnsteig|perron|nástupiště|kolej|andén|путь|платформа)\s*\d+\w?(?:\s*(?:[-/&;,+]|et|und|and|y|e|и)\s*\d+\w?)*\s*\)?$", re.I)
FUNI_NAME = re.compile(r"f[uü]ni[ck][uü]l|\bt[üu]nel\b|standseilbahn|фуникул|фунікул|ケーブルカー|\bincline\b|cliff (?:lift|railway)", re.I)


def norm(s):
    return re.sub(r"[\W_]+", " ", s.lower()).strip()


def colour(v):
    from PIL import ImageColor
    v = (v or "").split(";")[0].strip().lower().replace(" ", "").replace("_", "")
    if re.fullmatch(r"[0-9a-f]{6}|[0-9a-f]{3}", v): v = "#" + v
    try:
        r, g, b = ImageColor.getrgb(v)[:3]
    except ValueError:
        return -1
    return r << 16 | g << 8 | b


def minutes(v):
    """OSM interval: minutes, HH:MM or HH:MM:SS, also ranges. -> minutes or 0."""
    out = []
    for p in re.split(r"\s*(?:-|–|;|,|/|\bto\b)\s*", (v or "").strip()):
        m = re.fullmatch(r"(\d+):(\d\d)(?::(\d\d))?", p)
        if m: out.append(int(m[1]) * 60 + int(m[2]) + int(m[3] or 0) / 60)
        elif re.fullmatch(r"\d+(?:\.\d+)?(?: ?min\w*)?", p): out.append(float(re.match(r"[\d.]+", p)[0]))
    out = [x for x in out if 1 <= x <= 1440]
    return sum(out[:2]) / len(out[:2]) if out else 0


def line_name(name, ref):
    """The proper name of a line ("Victoria line", "山手線") or '' when the tag only repeats number, type or terminals."""
    name = re.sub(r"\s+", " ", name or "").strip()
    head, sep, tail = name.partition(":")
    if sep and (ref and ref.lower() in head.lower() or len(head) <= 24): name = head
    if ARROW.search(name): return ""
    rest = norm(name).replace(norm(ref), " ", 1) if ref else norm(name)
    return name[:60] if re.sub(r"\s+", "", GENERIC.sub(" ", rest)) else ""


def unit(x, y):
    a, b = np.radians(x), np.radians(y)
    return np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1) * 6371000


def pair_up(items, near):
    """[(stop, isPlatform)] in travel order -> [[stop_position|-1, platform|-1]] halts. Handles interleaved, single-kind and 'all stops, then all platforms' lists."""
    out = []
    for u, p in items:
        if out:
            q = out[-1]
            if q[p] == u: continue
            if q[p] < 0 and near(q[1 - p], u): q[p] = u; continue
        h = [-1, -1]; h[p] = u; out.append(h)
    S = [h for h in out if h[1] < 0]; P = [h for h in out if h[0] < 0]; both = len(out) - len(S) - len(P)
    if min(len(S), len(P)) >= 2 and both < 0.34 * (both + min(len(S), len(P))):
        seq = [h[1] < 0 for h in out if (h[0] < 0) != (h[1] < 0)]
        if sum(a != b for a, b in zip(seq, seq[1:])) <= 3:                       # two separate lists of the same halts
            main, other = (P, S) if len(P) >= 0.7 * len(S) else (S, P); k = 0 if main is P else 1
            out = [h for h in out if h[1 - k] >= 0]; free = [h[k] for h in other]
            for h in out:
                if h[k] < 0:
                    j = next((j for j, u in enumerate(free) if near(h[1 - k], u)), None)
                    if j is not None: h[k] = free.pop(j)
    return out


def reorder(px, py, start):
    """Order of an unordered stop list along its corridor: nearest neighbour + 2-opt (open path)."""
    n = len(px); d = np.hypot(px[:, None] - px, py[:, None] - py)
    if start < 0: start = int(np.argmax(d[int(np.argmax(d.sum(0)))]))
    left = set(range(n)); left.remove(start); o = [start]
    while left:
        j = min(left, key=lambda j: d[o[-1], j]); o.append(j); left.remove(j)
    for _ in range(12):
        better = False
        for i in range(1, n - 1):
            a = o[i - 1]; row = np.array(o[i + 1:]); nxt = np.array(o[i + 2:] + [-1])
            gain = d[a, o[i]] + np.where(nxt >= 0, d[row, nxt], 0) - d[a, row] - np.where(nxt >= 0, d[o[i], nxt], 0)
            k = int(np.argmax(gain))
            if gain[k] > 1: o[i:i + 2 + k] = o[i:i + 2 + k][::-1]; better = True
        if not better: break
    return o, sum(d[a, b] for a, b in zip(o, o[1:]))


def displaced(x, y, least, share, slack):
    """Mappers append forgotten stops to the end of a relation. Moves a stop whose detour vanishes elsewhere in the list; None = nothing to do."""
    o = list(range(len(x))); moved = False
    for _ in range(5):
        px, py = x[o], y[o]; st = np.hypot(np.diff(px), np.diff(py)); T = max(least, share * st.sum()); g = np.append(st, 0) + np.insert(st, 0, 0); g[1:-1] -= np.hypot(px[2:] - px[:-2], py[2:] - py[:-2]); hit = None
        for j in np.argsort(-g)[:4].tolist():
            if g[j] < T: break
            k = np.delete(np.arange(len(o)), j); qx, qy = px[k], py[k]; e = np.hypot(qx - px[j], qy - py[j]); c = np.concatenate([[e[0]], e[1:] + e[:-1] - np.hypot(np.diff(qx), np.diff(qy)), [e[-1]]]); i = int(np.argmin(c))
            if g[j] - c[i] > T and c[i] < slack * g[j] and i != j: hit = (j, i); break
        if not hit: break
        v = o.pop(hit[0]); o.insert(hit[1], v); moved = True
    return o if moved else None


def ferry_ways(work):
    """way id -> [(end0, end1, metres, name)] of its segments"""
    import pyarrow.compute as pc, pyarrow.parquet as pq, shapely
    if not os.path.exists(f"{work}/water.parquet"): return {}
    t = pq.read_table(f"{work}/water.parquet"); out = defaultdict(list)
    ids = pc.struct_field(pc.list_element(t["sources"].combine_chunks(), 0), "record_id").to_pylist()
    names = pc.struct_field(t["names"].combine_chunks(), "primary").to_pylist()
    for i, n, g in zip(ids, names, shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))):
        if not i or i[0] != "w": continue
        c = shapely.get_coordinates(g); k = np.cos(np.radians(c[:, 1].mean())) * 111320
        out[int(i[1:].split("@")[0])].append((tuple(c[0]), tuple(c[-1]), float(np.hypot(np.diff(c[:, 0]) * k, np.diff(c[:, 1]) * 111000).sum()), n or ""))
    return out


NIGHT = re.compile(r"night ?bus|nachtbus|nachtlinie|noctilien|noctambus|nattbuss|natbus|nocturn|noctur|\bnočn|\bnocn|ночной|深夜|\bgece\b|\bnotturn|night route", re.I)
SCHOOL = re.compile(r"school ?bus|schülerverkehr|schulbus|scolaire|школьный|scuolabus|szkoln|スクールバス|校车", re.I)
DEAD = ("disused", "abandoned", "proposed", "construction")


def stage_lines(work):
    from scipy.spatial import cKDTree
    D = pickle.load(open(f"{work}/relations.pkl", "rb")); T = pickle.load(open(f"{work}/stops.pkl", "rb")); C = np.load(f"{work}/cities.npz")
    a, names, extra = T["a"], T["names"], T["extra"]; meta, off, roles = D["meta"], D["off"], D["roles"] + [""] * (256 - len(D["roles"]))
    key = D["ref"] * 4 + D["typ"]; i = np.minimum(np.searchsorted(a["k"], key), len(a["k"]) - 1); U = np.where(a["k"][i] == key, i, -1); del key, i
    X, Y, cls, flg = a["x"], a["y"], a["c"], a["f"]

    # ---- ferries that are only drawn as ways: their ends become stops
    ways = ferry_ways(work); PX, PY, PN, PE = [], [], [], []; base = len(X)
    piers = np.flatnonzero(cls == 7); ptree = cKDTree(unit(X[piers], Y[piers])); named = piers[np.array([bool(names[p]) for p in piers])]; ntree = cKDTree(unit(X[named], Y[named]))
    pend = {}

    def pier(e):
        k = (round(e[0], 4), round(e[1], 4))
        if k not in pend:
            d, j = ntree.query(unit(np.array(e[0]), np.array(e[1]))); u = named[j] if d < 500 else None
            pend[k] = base + len(PX); PX.append(e[0]); PY.append(e[1]); PN.append(names[u] if u is not None else ""); PE.append(extra[u] if u is not None else None)
        return pend[k]

    def ferry_pairs(segs):
        """[(stops in order, name)] of a set of ferry segments: walk between piers, through junctions at sea"""
        adj = defaultdict(list); pos = {}
        for s, (p, q, L, n) in enumerate(segs):
            kp, kq = (round(p[0], 5), round(p[1], 5)), (round(q[0], 5), round(q[1], 5)); pos[kp] = p; pos[kq] = q
            if kp != kq: adj[kp].append((kq, L, n)); adj[kq].append((kp, L, n))
        if not adj: return []
        ks = list(adj); d, _ = ptree.query(unit(np.array([k[0] for k in ks]), np.array([k[1] for k in ks])))
        term = {k for k, x in zip(ks, d) if len(adj[k]) == 1 or x < 200}
        if all(len(v) <= 2 for v in adj.values()) and len([k for k in ks if len(adj[k]) == 1]) == 2 and len(segs) == len(ks) - 1:       # one simple path
            o = [next(k for k in ks if len(adj[k]) == 1)]; prev = None
            while True:
                nx = [q for q, _, _ in adj[o[-1]] if q != prev]
                if not nx: break
                prev = o[-1]; o.append(nx[0])
            return [([pier(pos[k]) for k in o if k in term], next((n for _, _, _, n in segs if n), ""))]
        out = []
        for s in term:
            seen = {s: (0, "")}; todo = [s]
            while todo:
                k = todo.pop(0)
                if k != s and k in term: continue
                for q, L, n in adj[k]:
                    if q not in seen or seen[q][0] > seen[k][0] + L: seen[q] = (seen[k][0] + L, n or seen[k][1]); todo.append(q)
            out += [([pier(pos[s]), pier(pos[k])], n) for k, (L, n) in seen.items() if k in term and s < k]
        return out if len(out) <= 12 else []

    # ---- stop lists
    mode = np.array([ROUTE_MODE[t["route"]] for _, t in meta]); isLR = np.array([t["route"] == "light_rail" for _, t in meta])
    kind = np.array([1 if r.startswith("platform") else 0 if r.startswith(("stop", "station")) else 2 for r in roles]); side = np.array([1 if r.startswith("forward") else 2 if r.startswith("backward") else 0 for r in roles])
    pats = []      # [route index, variant, halts [[S,P]..], order repaired]
    drop = Counter(); usedWays = set(); extraMeta = []; kx = np.cos(np.radians(Y)) * 111320

    def near_fn(D0, D1):
        def near(u, v):
            d = math.hypot((X[u] - X[v]) * kx[u], (Y[u] - Y[v]) * 111000)
            return d < D0 or d < D1 and (names[u] == names[v] or not names[u] or not names[v])
        return near
    nearS, nearR = near_fn(40, 110), near_fn(120, 320)
    halts = defaultdict(list)
    for u in np.flatnonzero((cls >= 1) & (cls <= 5)).tolist():
        if names[u]: halts[norm(names[u])].append(u)

    def ends_by_name(tg):
        """Funicular drawn without stops: two stations with the names of its ends, 60 m - 4 km apart anywhere on earth."""
        e = [tg.get("from", ""), tg.get("to", "")]
        if not all(e): e = [x for x in ARROW.split(re.sub(r"^.*?:", "", tg.get("name", ""))) if x.strip()]
        if len(e) != 2: return None
        a, b = (np.array(halts.get(norm(x), []), int)[:400] for x in e)
        if not len(a) or not len(b): return None
        d = np.hypot((X[a][:, None] - X[b]) * kx[a][:, None], (Y[a][:, None] - Y[b]) * 111000); d[d < 60] = 1e9; i, j = np.unravel_index(np.argmin(d), d.shape)
        return (int(a[i]), int(b[j])) if d[i, j] < 4000 else None
    for n, (rid, tg) in enumerate(meta):
        A, B = off[n], off[n + 1]; m = mode[n]
        if m == FERRY: usedWays.update(int(r) for r, t in zip(D["ref"][A:B], D["typ"][A:B]) if t == 1)
        nm = tg.get("name", "")
        if tg.get("state") in ("proposed", "construction", "suspended", "disused", "abandoned") or any(tg.get(k, "no") != "no" for k in DEAD): drop["dead"] += 1; continue
        if m <= 1 and (tg.get("bus") in ("school", "on_demand") or tg.get("school", "no") != "no" or tg.get("service") == "school" or tg.get("on_demand") == "yes" or SCHOOL.search(nm)): drop["school/on demand"] += 1; continue
        if tg.get("usage") in ("freight", "industrial", "military"): drop["freight"] += 1; continue
        u = U[A:B]; ok = u >= 0; u = u[ok]; ro = D["role"][A:B][ok]
        if len(u) < 2:
            if m == FERRY:
                got = ferry_pairs([s for r, t in zip(D["ref"][A:B], D["typ"][A:B]) if t == 1 for s in ways.get(int(r), ())])
                got = [g for g in got if len(g[0]) >= 2]
                pats += [[n, 2 * v, [[x, -1] for x in g[0]], False] for v, g in enumerate(got[:6])]
                drop["ferry from ways" if got else "no stops"] += 1
            elif m == FUNI and (got := ends_by_name(tg)): pats.append([n, 0, [[u, -1] for u in got], False]); drop["funicular by name"] += 1
            else: drop["no stops"] += 1
            continue
        p = kind[ro]; p = np.where(p == 2, cls[u] <= 1, p).tolist(); fb = side[ro]; u = u.tolist(); near = nearS if GROUP[m] == 0 else nearR
        if (fb == 2).any() and GROUP[m] == 0:
            pats.append([n, 0, pair_up([(x, y) for x, y, z in zip(u, p, fb) if z != 2], near), False])
            pats.append([n, 1, pair_up([(x, y) for x, y, z in zip(u, p, fb) if z != 1][::-1], near), False]); continue
        pats.append([n, 0, pair_up(list(zip(u, p)), near), False])
    log("stop lists", len(pats), dict(drop))

    # ---- ferry ways outside relations
    loose = [s for w, ss in ways.items() if w not in usedWays for s in ((w,) + s for s in ss)]; root = {}

    def find(k):
        while root.setdefault(k, k) != k: root[k] = root[root[k]]; k = root[k]
        return k
    for w, p, q, L, nm in loose: root[find((round(p[0], 5), round(p[1], 5)))] = find((round(q[0], 5), round(q[1], 5)))
    comp = defaultdict(list)
    for s in loose: comp[find((round(s[1][0], 5), round(s[1][1], 5)))].append(s)
    nway = 0
    for ss in comp.values():
        for v, (st, nm) in enumerate(ferry_pairs([s[1:] for s in ss])):
            if len(st) < 2: continue
            e, f = st[0] - base, st[-1] - base; far = math.hypot((PX[e] - PX[f]) * math.cos(math.radians(PY[e])) * 111320, (PY[e] - PY[f]) * 111000); a1, b1 = norm(PN[e]), norm(PN[f])
            if len(st) == 2 and (far < 40 or not nm and far < 400 and a1 and b1 and (a1.startswith(b1[:8]) or b1.startswith(a1[:8]))): continue      # berths of one pier
            meta.append((-(ss[0][0] * 16 + min(v, 15)), {"route": "ferry", "name": nm})); pats.append([len(meta) - 1, 0, [[x, -1] for x in st], False]); nway += 1
    mode = np.concatenate([mode, np.full(nway, FERRY)]); isLR = np.concatenate([isLR, np.zeros(nway, bool)])
    X = np.concatenate([X, np.array(PX, float)]); Y = np.concatenate([Y, np.array(PY, float)]); cls = np.concatenate([cls, np.full(len(PX), 7, np.int8)]); flg = np.concatenate([flg, np.zeros(len(PX), np.uint8)])
    names += PN; extra += PE; kx = np.cos(np.radians(Y)) * 111320
    log("ferry ways without relation:", nway, "lines from", len(loose), "segments")

    pats = [p for p in pats if len(p[2]) >= 2]

    # ---- country of every pattern
    ctree = cKDTree(unit(C["x"], C["y"])); mid = np.array([p[2][len(p[2]) // 2][0] if p[2][len(p[2]) // 2][0] >= 0 else p[2][len(p[2]) // 2][1] for p in pats])
    country = C["c"][ctree.query(unit(X[mid], Y[mid]))[1]]; left = np.isin(country, list(LEFT))

    # ---- repair unordered lists
    fixed = Counter(); more = []
    rep = lambda h, m: (h[1] if h[1] >= 0 else h[0]) if GROUP[m] == 0 else (h[0] if h[0] >= 0 else h[1])
    for q, pt in enumerate(pats):
        n, var, H, _ = pt; m = mode[n]
        if len(H) < 6: continue
        r = np.array([rep(h, m) for h in H]); x, y = X[r] * kx[r[0]], Y[r] * 111000; step = np.hypot(np.diff(x), np.diff(y)); L = step.sum()
        dm = np.hypot(x[:, None] - x, y[:, None] - y); np.fill_diagonal(dm, 1e9)
        if step.mean() < 3.2 * np.maximum(dm.min(0), 60).mean(): continue
        groups = []                                              # one entry per place, both sides of the street together
        for j, h in enumerate(H):
            g = next((g for g in groups if dm[g[0], j] < 130 and names[r[g[0]]] == names[r[j]] and names[r[j]] or dm[g[0], j] < 8), None)
            if g: g.append(j)
            else: groups.append([j])
        if len(groups) < 4 or len(groups) > 200: continue
        gx = np.array([x[g].mean() for g in groups]); gy = np.array([y[g].mean() for g in groups]); gn = [norm(names[r[g[0]]]) for g in groups]
        fr, to = norm(meta[n][1].get("from", "")), norm(meta[n][1].get("to", ""))
        idx = lambda s: next((j for j, g in enumerate(gn) if s and (g == s or g.startswith(s) or s.startswith(g) and g)), -1)
        i0, i1 = idx(fr), idx(to); o, L2 = reorder(gx, gy, i0 if i0 >= 0 else i1)
        if L2 > 0.6 * L: fixed["kept"] += 1; continue
        if i0 < 0 and i1 >= 0: o = o[::-1]
        two = sum(len(g) > 1 for g in groups) >= 0.35 * len(groups)

        def walk(o):
            out = []
            for t, j in enumerate(o):
                b, c = o[max(t - 1, 0)], o[min(t + 1, len(o) - 1)]; dx, dy = gx[c] - gx[b], gy[c] - gy[b]
                out.append(H[max(groups[j], key=lambda k: (dx * (y[k] - gy[j]) - dy * (x[k] - gx[j])) * (1 if left[q] else -1))])
            return out
        pt[2] = walk(o); pt[3] = True; fixed["repaired"] += 1
        if two: more.append([n, 1, walk(o[::-1]), True]); fixed["split in two directions"] += 1
    for pt in pats:
        n, var, H, done = pt; m = mode[n]
        if done or m == FERRY or len(H) < 5: continue
        r = np.array([rep(h, m) for h in H]); o = displaced(X[r] * kx[r[0]], Y[r] * 111000, *((2500, .12, .1) if GROUP[m] == 0 and m != TRAM else (1000, .04, .25)))
        if o: pt[2] = [H[j] for j in o]; fixed["stop moved to its place"] += 1
    k0 = len(pats); pats += more
    if more: mid2 = np.array([rep(p[2][0], 0) for p in more]); cc = C["c"][ctree.query(unit(X[mid2], Y[mid2]))[1]]; country = np.concatenate([country, cc]); left = np.isin(country, list(LEFT))
    log("unordered lists", dict(fixed))

    # ---- light rail is a tram, a metro or an S-Bahn; long-distance, night... services go
    def length(H, m):
        r = np.array([rep(h, m) for h in H]); return np.hypot(np.diff(X[r]) * kx[r[:-1]], np.diff(Y[r]) * 111000)
    lrs = defaultdict(list)
    for n, var, H, _ in pats:
        if isLR[n] and len(H) > 2: t = meta[n][1]; lrs[t.get("network"), t.get("operator"), t.get("ref")].append(float(np.median(length(H, RAIL))))
    keep = []
    for q, (n, var, H, _) in enumerate(pats):
        t = meta[n][1]; m = mode[n]; ref = t.get("ref", ""); nm = t.get("name", ""); cc = country[q]; sv = t.get("service", "")
        if isLR[n]:
            sp = np.median(lrs.get((t.get("network"), t.get("operator"), ref)) or [600])
            m = RAIL if re.match(r"S ?\d", ref) and cc in ("DE", "AT", "CH") else METRO if sp > 820 or "Docklands" in nm + t.get("network", "") or "DLR" in nm + ref + t.get("network", "") else TRAM
            mode[n] = m
        if (isLR[n] or m == TRAM) and len(H) <= 4 and FUNI_NAME.search(nm) and length(H, m).sum() < 3000: m = mode[n] = FUNI
        oh = re.search(r"(\d\d?):\d\d\s*-\s*(\d\d?):\d\d", t.get("opening_hours", "")); night = oh and (int(oh[1]) >= 21 or int(oh[1]) < 3) and int(oh[2]) % 24 <= 8 and t["opening_hours"].count(":") <= 4
        if sv == "night" or NIGHT.search(nm) and not (oh and not night) or night or m == BUS and cc in NIGHT_N and re.fullmatch(r"N ?\d{1,3}[A-Za-z]?", ref) and not (oh and 4 <= int(oh[1]) <= 19):
            drop["night"] += 1; continue
        if m == RAIL:
            L = length(H, m); sp = L.sum() / max(len(H) - 1, 1); local = sv in ("regional", "commuter", "suburban", "urban", "local", "light_rail") or t.get("passenger") in ("suburban", "urban", "local", "regional")
            lt = (LONG_TRAIN.search(ref) or LONG_TRAIN.search(nm.split(":")[0]) or t.get("highspeed", "no") != "no") and not (cc in ("BE", "NL", "LU", "CH", "DK") and sp < 30000)
            if sv in ("long_distance", "high_speed", "national", "international", "car", "car_shuttle", "sleeper") or t.get("passenger") in ("national", "international", "long_distance") or sp > 45000 or L.sum() > 450000 or lt and not local or not local and sp > 28000:
                drop["long distance train"] += 1; continue
        if m == FERRY and length(H, m).max() > 400000: drop["very long ferry"] += 1; continue
        if m <= 1 and length(H, m).mean() > 40000: drop["coach"] += 1; continue
        keep.append(q)
    pats = [pats[q] for q in keep]; country = country[keep]; left = left[keep]
    log("kept patterns", len(pats), dict(drop))
    pickle.dump(dict(pats=pats, country=country, left=left, mode=mode, meta=meta, masters=D["masters"], X=X, Y=Y, hx=a["hx"], hy=a["hy"], k=a["k"], cls=cls, flg=flg, names=names, extra=extra), open(f"{work}/patterns.pkl", "wb"), 4)


def headways(A, m):
    """Weekday daytime minutes between departures. A: city population, lines at the median stop, median stop spacing m, length m, stops.
    Coefficients: log-linear fits on the 10 000 lines that carry an interval tag (median error x1.4 - x1.65), then lowered a little because
    tagged lines are biased towards sparse timetables."""
    p, n, s, l = np.log10(np.clip(A[:, 0], 5e3, 1.5e7)), np.log(np.clip(A[:, 1], 1, 60)), np.log(np.clip(A[:, 2], 100, 2e4)), np.log(np.clip(A[:, 3], 500, 2e5))
    F = {BUS: (np.exp(3.14 - .254 * p - .094 * n + .109 * s + .115 * l) * .8, 5, 90), TRAM: (np.exp(3.49 - .193 * p + .34 * n + .154 * s - .097 * l) * .85, 5, 30),
         METRO: (np.exp(-1.41 - .424 * p + .172 * n + .92 * s) * .65, 3, 15), RAIL: (np.exp(3.37 - .372 * p + .13 * n + .144 * s + .094 * l) * .85, 6, 120),
         FUNI: (np.full(len(m), 12.), 5, 30), MONO: (np.full(len(m), 6.), 3, 15),
         FERRY: (np.maximum(np.exp(2.49 - .212 * p - .389 * n + .131 * s + .171 * l), np.where(A[:, 3] > 8000, A[:, 3] * .0034, 0)), 10, 1440)}
    F[TROLLEY] = F[BUS]; out = np.zeros(len(m))
    for k, (v, lo, hi) in F.items(): out = np.where(m == k, np.clip(v, lo, hi), out)
    return [int(round(x)) if x < 30 else int(round(x / 5) * 5) for x in out]


def stage_group(work):
    """Physical stops, lines = groups of patterns, reverse directions, headways -> lines.pkl"""
    from scipy.spatial import cKDTree
    P = pickle.load(open(f"{work}/patterns.pkl", "rb")); C = np.load(f"{work}/cities.npz")
    pats, country, left, mode, meta, X, Y, cls, flg, names, extra = (P[k] for k in ("pats", "country", "left", "mode", "meta", "X", "Y", "cls", "flg", "names", "extra"))
    kx = np.cos(np.radians(Y)) * 111320; nreal = len(P["k"])
    d2 = lambda u, v: math.hypot((X[u] - X[v]) * kx[u], (Y[u] - Y[v]) * 111000)
    blank = lambda u: not names[u] or bool(NO_NAME.match(names[u])) or not TRACK.sub("", names[u])

    # ---- street stops: the pole/platform is the place; a stop_position alone borrows the pole known from other lines
    vote = defaultdict(Counter); usedP = set()
    for n, var, H, _ in pats:
        if GROUP[mode[n]]: continue
        for s, p in H:
            if p >= 0:
                usedP.add(p)
                if s >= 0: vote[s][p] += 1
    up = np.array(sorted(usedP)); nodes = up[(P["k"][up] & 3) == 0]; areas = up[(P["k"][up] & 3) != 0]
    canon = {}; nt = cKDTree(unit(X[nodes], Y[nodes]))                     # platform area <-> pole node of the same halt
    R = np.hypot(P["hx"][areas] * kx[areas], P["hy"][areas] * 111000) + 5
    for w, js in zip(areas.tolist(), nt.query_ball_point(unit(X[areas], Y[areas]), R)):
        ins = [int(nodes[j]) for j in js if abs(X[nodes[j]] - X[w]) * kx[w] < P["hx"][w] * kx[w] + 4 and abs(Y[nodes[j]] - Y[w]) * 111000 < P["hy"][w] * 111000 + 4 and (names[nodes[j]] == names[w] or not names[nodes[j]] or not names[w])]
        if ins:
            v = min(ins, key=lambda v: d2(w, v)); canon[w] = v; flg[v] |= flg[w]
            if not names[v]: names[v], extra[v] = names[w], extra[w]
    log("platform areas merged into poles", len(canon), "of", len(areas))
    byname = defaultdict(list)
    for u in up.tolist():
        if u not in canon and names[u]: byname[names[u]].append(u)
    SX, SY, SN, SE, SG, SF = [], [], [], [], [], []; made = {}; seat = {}

    def stop(k, x, y, nm, ex, g, f):
        if k in made: return made[k]
        q = (g, round(x * 1e5), round(y * 1e5)); i = seat.get(q)
        if i is None: i = seat[q] = len(SX); SX.append(q[1]); SY.append(q[2]); SN.append(nm); SE.append(ex); SG.append(g); SF.append(f)
        made[k] = i; return i

    road = Counter(); axis = {}
    hal = [None] * len(pats)
    for q, (n, var, H, _) in enumerate(pats):
        m = mode[n]
        if GROUP[m]: continue
        r = [h[1] if h[1] >= 0 else h[0] for h in H]; out = []
        for j, (s, p) in enumerate(H):
            if p < 0 and s in vote: p = vote[s].most_common(1)[0][0] if len(vote[s]) == 1 else -1
            a, b = r[max(j - 1, 0)], r[min(j + 1, len(r) - 1)]; dx, dy = (X[b] - X[a]) * kx[a], (Y[b] - Y[a]) * 111000; l = math.hypot(dx, dy) or 1; dx /= l; dy /= l; sg = -1 if left[q] else 1
            if p < 0:                                                      # on the carriageway: look for a pole on the kerb side, else step to the kerb
                best = None
                for v in (byname.get(names[s], ()) if names[s] else ()):
                    if abs(Y[v] - Y[s]) < 5e-4:
                        ox, oy = (X[v] - X[s]) * kx[s], (Y[v] - Y[s]) * 111000; e = math.hypot(ox, oy)
                        if e < 45 and (dx * oy - dy * ox) * sg < 1 and (best is None or e < best[0]): best = (e, v)
                if best: p = best[1]; road["pole found"] += 1
            if p >= 0:
                p = canon.get(p, p); nm, ex = names[p], extra[p]
                if not nm and s >= 0: nm, ex = names[s], extra[s]
                out.append(stop(("p", p), X[p], Y[p], nm, ex, 0, flg[p])); road["pole"] += 1
            elif cls[s] == 2:
                ax = axis.setdefault(s, (dx, dy)); k = 1 if ax[0] * dx + ax[1] * dy >= 0 else -1; o = (2.8 if m == TRAM else 4.5) * sg * k; road["kerb guessed"] += 1
                out.append(stop(("s", s, k), X[s] + ax[1] * o / kx[s], Y[s] - ax[0] * o / 111000, names[s], extra[s], 0, flg[s]))
            else: out.append(stop(("p", s), X[s], Y[s], names[s], extra[s], 0, flg[s])); road["as mapped"] += 1
        hal[q] = out
    log("street stops", len(SX), dict(road))

    have = np.array([i for i, x in enumerate(SN) if x]); no = np.array([i for i, x in enumerate(SN) if not x]); ax, ay = np.array(SX) / 1e5, np.array(SY) / 1e5    # an unnamed pole borrows the name from across the street
    for i, d, j in zip(no.tolist(), *(v.tolist() for v in cKDTree(unit(ax[have], ay[have])).query(unit(ax[no], ay[no])))):
        if d < 80: SN[i], SE[i] = SN[have[j]], SE[have[j]]; road["name borrowed"] += 1
    log("names", road["name borrowed"], "of", len(no))

    # ---- stations: one stop per station and mode group
    st = np.flatnonzero(np.isin(cls[:nreal], (3, 4, 5)) & np.array([bool(x) for x in names[:nreal]])); stree = cKDTree(unit(X[st], Y[st]))
    member = defaultdict(dict)                                             # group -> stop index -> name
    for n, var, H, _ in pats:
        g = GROUP[mode[n]]
        if not g: continue
        for s, p in H:
            u = s if s >= 0 else p
            if u in member[g]: continue
            nm, ex = (names[u], extra[u]) if not blank(u) else (names[p], extra[p]) if p >= 0 and not blank(p) else ("", None)
            if not nm and g < 5:
                d, j = stree.query(unit(X[u], Y[u]))
                if d < 400: nm, ex = names[st[j]], extra[st[j]]
            member[g][u] = (TRACK.sub("", nm) if g < 5 else nm, ex)
    clus = {}
    for g, mem in member.items():
        us = np.array(list(mem)); tree = cKDTree(unit(X[us], Y[us])); D0 = (0, 230, 350, 60, 230, 130)[g]; par = list(range(len(us)))

        def find(i):
            while par[i] != i: par[i] = par[par[i]]; i = par[i]
            return i
        nn = [norm(mem[u][0]) for u in us.tolist()]; span = {}
        for i, j in sorted(tree.query_pairs(D0), key=lambda t: d2(us[t[0]], us[t[1]])):
            if nn[i] != nn[j] and (nn[i] and nn[j] or d2(us[i], us[j]) > 100) and d2(us[i], us[j]) > (12 if g < 5 else 0): continue
            i, j = find(i), find(j)
            if i == j: continue
            bi, bj = span.get(i, (us[i],)), span.get(j, (us[j],))
            if max(d2(p, q) for p in bi for q in bj) > D0 * 1.5: continue
            par[j] = i; span[i] = bi + bj
        groups = defaultdict(list)
        for i in range(len(us)): groups[find(i)].append(int(us[i]))
        for ms in groups.values():
            cx, cy = np.mean(X[ms]), np.mean(Y[ms]); c = min(ms, key=lambda u: math.hypot((X[u] - cx) * kx[u], (Y[u] - cy) * 111000))
            cnt = Counter(mem[u][0] for u in ms if mem[u][0]); nm = cnt.most_common(1)[0][0] if cnt else ""
            ex = max((mem[u][1] for u in ms if mem[u][0] == nm and mem[u][1]), key=len, default=None); f = 0
            for u in ms: f |= int(flg[u])
            if g < 3 and not f & 12:                                      # the station node often knows whether it is underground
                for j in stree.query_ball_point(unit(X[c], Y[c]), 250):
                    if names[st[j]] == nm: f |= int(flg[st[j]]) & 12
            i = stop(("c", g, c), X[c], Y[c], nm, ex, g, f)
            for u in ms: clus[g, u] = i
    for q, (n, var, H, _) in enumerate(pats):
        g = GROUP[mode[n]]
        if g: hal[q] = [clus[g, s if s >= 0 else p] for s, p in H]
    log("all stops", len(SX), {MODES[[0, 3, 4, 5, 6, 7][g]]: c for g, c in Counter(SG).items()}, "unnamed", sum(not x for x in SN))
    sx, sy = np.array(SX) / 1e5, np.array(SY) / 1e5; skx = np.cos(np.radians(sy)) * 111320
    sd = lambda i, j: math.hypot((sx[i] - sx[j]) * skx[i], (sy[i] - sy[j]) * 111000)
    twin = lambda i, j: SG[i] in (1, 2) and sd(i, j) < 350 and SN[i] and SN[j] and (norm(SN[i]).startswith(norm(SN[j])) or norm(SN[j]).startswith(norm(SN[i])))       # two halves of one large station
    for q, h in enumerate(hal): hal[q] = [s for j, s in enumerate(h) if j == 0 or s != h[j - 1] and not twin(s, h[j - 1])]

    # ---- lines: route_master, else same mode + number + network whose areas touch
    mast = {}
    for mid, t, ms in P["masters"]:
        for r in ms: mast.setdefault(r, (mid, t))
    keyof = lambda t, m: (int(m), norm(t.get("network") or t.get("operator") or ""), norm(t.get("ref") or line_name(t.get("name"), "") or t.get("name", "")))
    groups = defaultdict(list); loose = defaultdict(list); mkey = defaultdict(list)
    for q, (n, var, H, _) in enumerate(pats):
        if len(hal[q]) < 2: continue
        rid, t = meta[n]; mm = mast.get(rid)
        if mm and mm[1]["route_master"] in ROUTE_MODE and GROUP[ROUTE_MODE[mm[1]["route_master"]]] == GROUP[ROUTE_MODE[t["route"]]]:
            k = ("m", mm[0], int(mode[n])); groups[k].append(q)
            if len(groups[k]) == 1: mkey[keyof({**mm[1], **t}, mode[n])].append(k)
        else: loose[keyof(t, mode[n])].append(q)

    def box(q): h = hal[q]; return sx[h].min(), sy[h].min(), sx[h].max(), sy[h].max()

    def touch(a, b): return min(a[2], b[2]) - max(a[0], b[0]) > -0.03 and min(a[3], b[3]) - max(a[1], b[1]) > -0.02
    for key, qs in loose.items():
        cand = [(k, box(groups[k][0])) for k in mkey.get(key, ())] if key[2] else []
        for q in qs:
            b = box(q); k = next((k for k, c in cand if touch(b, c)), None) if key[2] else None
            if not k: k = ("r", meta[pats[q][0]][0], int(mode[pats[q][0]]) + 10 * pats[q][1] if meta[pats[q][0]][1]["route"] == "ferry" and pats[q][0] >= 0 and not key[2] else 0); cand.append((k, b))
            groups[k].append(q)
    log("lines", len(groups), "with route_master", sum(k[0] == "m" for k in groups))

    # ---- clean patterns, reverse directions
    pnames = defaultdict(list)
    for i in range(len(SX)):
        if SG[i] == 0 and SN[i]: pnames[SN[i]].append(i)
    L = []; cnt = Counter()
    for k, qs in groups.items():
        ts = [meta[pats[q][0]][1] for q in qs]; mt = mast[meta[pats[qs[0]][0]][0]][1] if k[0] == "m" else {}
        m = Counter(int(mode[pats[q][0]]) for q in qs).most_common(1)[0][0]; pick = lambda f: next((v for v in [f(mt)] + [f(t) for t in ts] if v), "")
        ref = pick(lambda t: (t.get("ref") or "").strip()); ref = re.sub(r"\s*;\s*", "/", ref)[:16].strip("/ ")
        nm = pick(lambda t: line_name(t.get("name"), t.get("ref", "")))
        if not ref:
            h = pick(lambda t: t.get("name", "").split(":")[0] if ":" in t.get("name", "") else ""); ref = h.strip() if 0 < len(h.strip()) <= 12 else ""
        col = next((c for c in [colour(mt.get("colour") or mt.get("color"))] + [colour(t.get("colour") or t.get("color")) for t in ts] if c >= 0), -1)
        kn = [x for x in [minutes(t.get("interval") or t.get("headway")) for t in [mt] + ts] if x]
        seqs = {}
        for q in sorted(qs, key=lambda q: (-len(hal[q]), pats[q][1], abs(meta[pats[q][0]][0]))):
            h = tuple(hal[q])
            if h in seqs: cnt["same"] += 1; continue
            if any(len(o) > len(h) and any(o[i:i + len(h)] == h for i, s in enumerate(o) if s == h[0]) for o in seqs): cnt["short turn"] += 1; continue
            to = (meta[pats[q][0]][1].get("to") or "").strip() if pats[q][1] == 0 and not (pats[q][3] and pats[q][1]) else ""
            seqs[h] = [meta[pats[q][0]][0], pats[q][1], "" if norm(to) == norm(SN[h[-1]]) else re.sub(r"\s+", " ", to)[:48], 0]
        for h, e in list(seqs.items()):
            if h[0] == h[-1] or meta[pats[qs[0]][0]][1].get("roundtrip") == "yes": continue
            pos = {s: i for i, s in enumerate(h)}
            if SG[h[0]]:                                                  # stations: the loader mirrors the pattern
                if not any(sum(pos[a] > pos[b] for a, b in zip(o, o[1:]) if a in pos and b in pos) >= 1 for o in seqs if o != h): e[3] = 1; cnt["mirrored"] += 1
            elif len(seqs) == 1 and len(h) > 2 and sd(h[0], h[-1]) > 500:   # street: cross the road to the opposite stop where there is one
                out = []
                for j in range(len(h) - 1, -1, -1):
                    s = h[j]; a, b = h[max(j - 1, 0)], h[min(j + 1, len(h) - 1)]; dx, dy = (sx[b] - sx[a]) * skx[a], (sy[b] - sy[a]) * 111000; sg = -1 if left[qs[0]] else 1; best = s; be = 90
                    if SN[s]:
                        for v in pnames[SN[s]]:
                            if v != s and abs(sy[v] - sy[s]) < 1e-3:
                                ox, oy = (sx[v] - sx[s]) * skx[s], (sy[v] - sy[s]) * 111000; e2 = math.hypot(ox, oy)
                                if e2 < be and (dx * oy - dy * ox) * sg > 0: be, best = e2, v
                    out.append(best)
                seqs[tuple(out)] = [e[0], 2, "", 0]; cnt["opposite direction added"] += 1
        L.append(dict(k=k, m=m, ref=ref, name=nm, col=col, op=pick(lambda t: t.get("operator", "").split(";")[0].strip())[:40], net=pick(lambda t: t.get("network:short") or t.get("network", "").split(";")[0].strip())[:40],
                      known=sum(kn) / len(kn) if kn else 0, pats=[(h, *e) for h, e in seqs.items()], cc=country[qs[0]], sv=pick(lambda t: t.get("service", ""))))
    log("patterns", sum(len(l["pats"]) for l in L), dict(cnt))

    # ---- lines per stop, city size, headways
    nl = Counter()
    for l in L:
        for s in {s for p in l["pats"] for s in p[0]}: nl[s] += 1
    big = C["big"]; big = big[np.argsort(-C["pop"][big])]; bx = unit(C["x"][big], C["y"][big]); bp = C["pop"][big].astype(float); btree = cKDTree(bx); R = 4000 + 11 * np.sqrt(bp)
    rows = []
    for l in L:
        h = max((p[0] for p in l["pats"]), key=len); ha = np.array(h); seg = np.hypot(np.diff(sx[ha]) * skx[ha[:-1]], np.diff(sy[ha]) * 111000); c = ha[len(ha) // 2]
        js = btree.query_ball_point(unit(sx[c], sy[c]), 60000); js = [j for j in js if np.linalg.norm(bx[j] - unit(sx[c], sy[c])) < R[j]]
        rows.append((max((bp[j] for j in js), default=5000), np.median([nl[s] for s in h]), np.median(seg), seg.sum(), len(h)))
    A = np.array(rows); km = np.array([l["known"] for l in L]); md = np.array([l["m"] for l in L])
    for l, h in zip(L, headways(A, md)): l["hw"] = min(max(round(l["known"]), 1), 1440) if l["known"] else h if l["m"] != RAIL else max(round(h / min(math.sqrt(max(len(l["pats"]) / 2, 1)), 2.5)), 4)      # S-Bahn, RER: many branches share the trunk
    pickle.dump(dict(L=L, A=A, SX=SX, SY=SY, SN=SN, SE=SE, SG=SG, SF=SF), open(f"{work}/lines.pkl", "wb"), 4)
    log("headway tags", int((km > 0).sum()))


# ---------------------------------------------------------------- output
def varints(v):
    """zigzag is up to the caller; LEB128 of non-negative integers"""
    out = bytearray()
    for x in v:
        while x > 127: out.append(x & 127 | 128); x >>= 7
        out.append(x)
    return bytes(out)


zz = lambda x: x * 2 if x >= 0 else -x * 2 - 1


class Strings:
    """String column: 0 = the next new string of the table, k = the string seen k new strings ago (1 = last). '' is always 1 + number of strings seen."""
    def __init__(self): self.t = []; self.at = {}

    def ref(self, s):
        if not s: return len(self.t) + 1
        i = self.at.get(s)
        if i is None: self.at[s] = len(self.t); self.t.append(s); return 0
        return len(self.t) - i


def encode(lines, S):
    """One shard. gzip( "TRN1", column count, then per column: byte length + bytes ); numbers are LEB128 varints. Columns:
    0 counts [stops, lines, patterns]           1 strings, utf-8 joined with \n, in order of first use by columns 4,6,9,10,11,14 (each has its own table: 1,5,8)
    Stops are numbered by first appearance in the patterns.
    2/3 lon/lat 1e-5 deg, zigzag delta to the previous stop    4 name ref   5 names in other languages: strings   6 triples stop delta, language, ref
    7 stop mode + 8 * (1 shelter, 2 bench, 4 underground)
    8 line strings  9 per line: id, mode, colour + 1, minutes * 2 + known, number of patterns, refs of ref, name, operator, network
    10 per pattern: delta (zigzag) of (id * 16 + variant) * 2 + isWay, flags (1 mirror me for the way back), number of stops, headsign ref (into 8)
    11 stop references: 0 = the stop that followed last time (at first: number + 1), else 1 + zigzag delta to the previous one"""
    seen = {}; order = []; refs = []; ls = []; ps = []; LS = Strings(); prev = 0; pid0 = 0; follow = {}
    for l, idx in lines:
        ls += [l["id"], l["m"], l["col"] + 1, l["hw"] * 2 + (l["known"] > 0), len(idx), LS.ref(l["ref"]), LS.ref(l["name"]), LS.ref(l["op"]), LS.ref(l["net"])]
        for j in idx:
            h, pid, var, sign, fl = l["pats"][j]; code = (abs(pid) * 16 + var) * 2 + (pid < 0)
            ps += [zz(code - pid0), fl, len(h), LS.ref(sign)]; pid0 = code; last = -1
            for s in h:
                i = seen.get(s)
                if i is None: i = seen[s] = len(order); order.append(s)
                refs.append(0 if follow.get(last, last + 1) == i else 1 + zz(i - last)); follow[last] = i; last = i
    NS, XS = Strings(), Strings(); cx = cy = 0; dx, dy, nm, fl, ex = [], [], [], [], []; le = 0
    for i, s in enumerate(order):
        x, y = S["SX"][s], S["SY"][s]; dx.append(zz(x - cx)); dy.append(zz(y - cy)); cx, cy = x, y
        nm.append(NS.ref(S["SN"][s])); fl.append(S["mode"][s] + 8 * S["flag"][s])
        for l, v in S["SE"][s] or ():
            ex += [i - le, l, XS.ref(v)]; le = i
    text = lambda t: "\n".join(x.replace("\n", " ") for x in t.t).encode()
    cols = [varints([len(order), len(lines), sum(len(i) for _, i in lines)]), text(NS), varints(dx), varints(dy), varints(nm), text(XS), varints(ex), varints(fl), text(LS), varints(ls), varints(ps), varints(refs)]
    raw = b"TRN1" + varints([len(cols)]) + b"".join(varints([len(c)]) + c for c in cols)
    return gzip.compress(raw, 9, mtime=0), [len(c) for c in cols], cols


RAIL_CLASS = ("subway", "light_rail", "monorail", "tram", "funicular", "other")


def rail_points(work):
    """rail.parquet -> a point every 20 m of track: position, in a tunnel?, class"""
    import pyarrow.compute as pc, pyarrow.parquet as pq, shapely
    t = pq.read_table(f"{work}/rail.parquet"); P, F, I = [], [], []
    cl = np.array([RAIL_CLASS.index(c) if c in RAIL_CLASS else 5 for c in t["class"].to_pylist()], np.int8)
    for g, fl in zip(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)), t["rail_flags"].to_pylist()):
        c = shapely.get_coordinates(g); s = np.insert(np.cumsum(np.hypot(np.diff(c[:, 0]) * math.cos(math.radians(c[0, 1])) * 111320, np.diff(c[:, 1]) * 111000)), 0, 0); n = max(int(s[-1] / 20), 1) + 1
        q = np.linspace(0, s[-1], n); tun = np.zeros(n, bool)
        for f in fl or ():
            if "is_tunnel" in (f["values"] or ()): a, b = f["between"] or (0, 1); tun |= (q >= a * s[-1] - 1) & (q <= b * s[-1] + 1)
        P.append(np.stack([np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])], 1)); F.append(tun); I.append(n)
    np.savez(f"{work}/rail.npz", P=np.concatenate(P), F=np.concatenate(F), cl=np.repeat(cl, I)); log("rail points", sum(I))


def track_level(work, x, y, mode):
    """1 the tracks at this stop run in a tunnel, 2 they do not, 0 unknown; and whether that beats the tags of the stop"""
    from scipy.spatial import cKDTree
    lev = np.zeros(len(x), np.int8); sure = np.zeros(len(x), bool)
    if not os.path.exists(f"{work}/rail.npz"): return lev, sure
    Z = np.load(f"{work}/rail.npz"); P, F, cl = Z["P"], Z["F"], Z["cl"]
    # of the metro-like classes all tracks are in the file, of the others only the tunnels: a miss proves nothing there
    for m, cs, near, reach, only in ((METRO, ("subway",), 30, 160, False), (METRO, ("light_rail", "monorail"), 30, 160, False), (MONO, ("monorail",), 30, 160, False), (RAIL, ("light_rail", "subway"), 20, 20, False), (RAIL, ("other",), 20, 20, True),
                                     (TRAM, ("light_rail",), 12, 12, False), (TRAM, ("tram",), 12, 12, True), (FUNI, ("funicular", "other"), 25, 60, True)):
        s = np.isin(cl, [RAIL_CLASS.index(c) for c in cs]); s &= F | (not only); u = np.flatnonzero((mode == m) & (lev == 0))
        if not s.any() or not len(u): continue
        tree = cKDTree(unit(P[s, 0], P[s, 1])); q = unit(x[u], y[u]); d, j = tree.query(q, distance_upper_bound=reach); ok = d <= reach
        tun = np.zeros(len(u), bool); tun[ok] = F[s][j[ok]]
        if m != FUNI and tun.any():                                                             # an underpass is no underground station: the tunnel must be as long as a platform
            Q = unit(P[s & F, 0], P[s & F, 1]); k = np.flatnonzero(tun)
            tun[k] = [bool(len(h)) and np.linalg.norm(np.ptp(Q[h], axis=0)) >= 55 for h in cKDTree(Q).query_ball_point(q[k], 60)]
        if only: ok &= tun
        u = u[ok]; lev[u] = np.where(tun[ok], 1, 2); sure[u] = (d[ok] <= near) & (not only)      # a tunnel below a surface station proves nothing against its tags
    return lev, sure


def stage_pack(work, out, limit=300_000):
    P = pickle.load(open(f"{work}/lines.pkl", "rb")); L = P["L"]; ns = len(P["SX"]); G = [0, 3, 4, 5, 6, 7]
    mode = [G[g] for g in P["SG"]]; under = [(f >> 2) & 3 for f in P["SF"]]
    for l in L:                                                                                # a pole shared by tram and bus counts as tram stop
        if l["m"] in (TRAM, TROLLEY):
            for p in l["pats"]:
                for s in p[0]: mode[s] = max(mode[s], l["m"])
    lev, sure = track_level(work, np.array(P["SX"]) / 1e5, np.array(P["SY"]) / 1e5, np.array(mode)); was = Counter()
    for i in np.flatnonzero(lev).tolist():
        if sure[i] or not under[i]: was[MODES[mode[i]], under[i], int(lev[i])] += 1; under[i] = int(lev[i])
    log("level from tracks (mode, tag, track)", dict(was))
    guess = {}
    for l in L:                                                                                # unknown metro stations: like the neighbours, else like the line, else underground
        if l["m"] != METRO: continue
        al = {s for p in l["pats"] for s in p[0]}; yes = sum(under[s] == 1 for s in al); no = sum(under[s] == 2 for s in al)
        for p in l["pats"]:
            for i, s in enumerate(p[0]):
                if under[s] in (1, 2) or s in guess: continue
                near = [under[p[0][j]] for d in (1, 2) for j in (i - d, i + d) if 0 <= j < len(p[0]) and under[p[0][j]] in (1, 2)]
                guess[s] = near[0] == 1 if near else yes >= no
    S = dict(P, mode=mode, flag=[(f & 3) | 4 * bool(u == 1 or guess.get(i)) for i, (f, u) in enumerate(zip(P["SF"], under))])
    for l in L:
        k = l["k"]; l["id"] = (k[1] * 16 + (k[2] if k[0] == "m" else 0)) * 2 + 1 if k[0] == "m" else (abs(k[1]) * 128 + (k[2] if k[1] >= 0 else 127)) * 2
    L.sort(key=lambda l: (l["m"], l["net"], len(l["ref"]), l["ref"], l["id"]))
    latin = np.array([not re.search(r"[^\u0000-\u024f\u1e00-\u1eff\W\d_]", n) for n in P["SN"]])
    # other languages: everything for rail, tram and ferry; for bus stops all where the local script is not Latin, else only a different English name
    SE = P["SE"]
    for i, e in enumerate(SE):
        if not e: continue
        if mode[i] <= 1 and latin[i]: e = tuple(x for x in e if x[0] == 1)
        SE[i] = tuple((l, v[:60]) for l, v in e) or None
    P["SN"] = S["SN"] = [n[:60] for n in P["SN"]]
    sx, sy = np.array(P["SX"]) / 1e5, np.array(P["SY"]) / 1e5
    pp = [np.array(p[0]) for l in L for p in l["pats"]]; pl = [(i, j) for i, l in enumerate(L) for j in range(len(l["pats"]))]
    final, out = out, f"{work}/shards"; shutil.rmtree(out, ignore_errors=True); os.makedirs(out)      # OUT is only replaced by a complete set
    index = []; colsum = np.zeros(12); shards = []

    def split(items, z, x, y):
        w, h = 360 / 2 ** z, 180 / 2 ** z; x0, y0 = -180 + x * w, -90 + y * h; use = set(); mine = []
        for i in items:
            a = pp[i]; ins = (sx[a] >= x0) & (sx[a] < x0 + w) & (sy[a] >= y0) & (sy[a] < y0 + h)
            if ins.any(): mine.append(i)                     # one stop is enough: a ferry may join two shards
        if not mine: return
        n = len(np.unique(np.concatenate([pp[i] for i in mine])))
        if n * 6 < limit * 1.6 or z >= 13:
            by = defaultdict(list)
            for i in mine: by[pl[i][0]].append(pl[i][1])
            data, lens, cols = encode([(L[l], js) for l, js in sorted(by.items())], S)
            if len(data) <= limit or z >= 13:
                name = f"{z}-{x}-{y}.bin"; open(f"{out}/{name}", "wb").write(data); index.append([name, round(x0, 5), round(y0, 5), round(x0 + w, 5), round(y0 + h, 5)])
                colsum[:] += [len(gzip.compress(c, 6)) for c in cols]; shards.append((len(data), n, len(mine), name)); return
        for k in range(4): split(mine, z + 1, 2 * x + k % 2, 2 * y + k // 2)
    split(range(len(pp)), 0, 0, 0)
    index.sort()
    json.dump(dict(version=1, source="OpenStreetMap contributors (ODbL), planet of 2026-12-24, stops via Overture Maps", modes=MODES, langs=LANGS, shards=index), open(f"{out}/index.json", "w"), separators=(",", ":"), ensure_ascii=False)
    shutil.rmtree(final, ignore_errors=True); shutil.copytree(out, final)
    tot = sum(s[0] for s in shards); log("shards", len(shards), f"{tot/1e6:.1f} MB, largest", max(shards)[0], "stops in shards", sum(s[1] for s in shards), "patterns", sum(s[2] for s in shards), "of", len(pp))
    log("bytes by column", dict(zip("counts names lon lat nameref xnames xref flags lstrings lines patterns refs".split(), (colsum / 1e6).round(2).tolist())))


STAGES = ("relations", "stops", "cities", "water", "rail", "lines", "group", "pack")
if __name__ == "__main__":
    work, rel, stops, div, out = sys.argv[1:6]; os.makedirs(work, exist_ok=True)
    args = dict(relations=(work, rel), stops=(work, stops), cities=(work, div), water=(work,), rail=(work,), lines=(work,), group=(work,), pack=(work, out))
    for st in sys.argv[6:] or STAGES: globals()["stage_" + st](*args[st])
