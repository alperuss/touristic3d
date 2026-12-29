"""Clean street network shared by every pack builder.

`load_edges(raw)` splits Overture segments at their connectors and at attribute changes, so each
edge has one class, level, bridge/tunnel state and width. Widths come from the class defaults and
are then squeezed to the real gap between the building fronts, which is what makes the narrow
streets of the old town come out right.

Edge dict:
  id, a, b          connector ids at both ends (may be synthetic "x:<seg>:<i>" where only attributes change)
  geom              LineString in world metres (x, z), a -> b
  cls, sub          Overture class / subclass ('' when absent) ; kind 'road' | 'rail' | 'water'
  name              street name or None ; osm: OSM way ids ("w123")
  bridge, tunnel    bool ; level int ; surface str|None
  oneway            1 only a->b, -1 only b->a, 0 both
  car, foot         who may use it
  hw                half width of the carriageway (or of the footpath) in metres
  sl, sr            sidewalk width on the left / right of a->b (0 = none). Left/right as seen when walking a->b.
  speed             km/h ; lanes: total
"""
import os, pickle, sys
import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree
from shapely.ops import substring
from common import project_geom, CITY

#            2-way width, 1-way width, sidewalk, speed
CAR = {
    "motorway": (15.0, 11.0, 0.0, 90), "trunk": (14.0, 10.0, 0.0, 70), "primary": (12.5, 7.6, 3.0, 50), "secondary": (9.6, 6.8, 2.6, 50),
    "tertiary": (7.4, 5.4, 2.0, 40), "residential": (5.6, 4.2, 1.5, 30), "living_street": (4.6, 4.0, 1.2, 20), "unclassified": (6.0, 4.6, 1.4, 40),
    "service": (4.0, 3.4, 0.0, 20), "unknown": (4.6, 4.0, 1.0, 30), "track": (3.0, 3.0, 0.0, 15),
}
LINK = {"motorway": 5.5, "trunk": 5.5, "primary": 5.2, "secondary": 5.0, "tertiary": 4.6}
FOOT = {"pedestrian": 6.0, "footway": 2.4, "steps": 2.6, "path": 1.6, "cycleway": 2.2, "bridleway": 2.0}


def _at(rules, m, key="value"):
    """Value of a linearly referenced rule list at relative position m."""
    for r in rules or []:
        b = r.get("between")
        if b is None or b[0] - 1e-9 <= m <= b[1] + 1e-9:
            return r.get(key)
    return None


def _flags(rules, m):
    out = set()
    for r in rules or []:
        b = r.get("between")
        if b is None or b[0] - 1e-9 <= m <= b[1] + 1e-9:
            out |= set(r.get("values") or [])
    return out


def _access(rules, m):
    """(oneway, car, foot) from Overture access restrictions (later rules win)."""
    fwd = bwd = car = foot = None
    for r in rules or []:
        b = r.get("between")
        if b is not None and not (b[0] <= m <= b[1]):
            continue
        ok = r["access_type"] in ("allowed", "designated")
        w = r.get("when") or {}
        if w.get("during") or w.get("using") or w.get("recognized") or w.get("vehicle"):
            continue
        modes, head = w.get("mode"), w.get("heading")
        if head and not ok and (modes is None or "vehicle" in modes or "motor_vehicle" in modes):
            if head == "backward": bwd = False
            if head == "forward": fwd = False
        elif not head:
            if modes is None: car = ok; foot = ok
            else:
                if any(k in modes for k in ("vehicle", "motor_vehicle", "car")): car = ok
                if "foot" in modes: foot = ok
    one = 1 if bwd is False else (-1 if fwd is False else 0)
    return one, car, foot


def load_buildings(raw):
    """[(row dict, polygon in world metres)] of real above-ground buildings (parts excluded)."""
    out = []
    for r in pq.read_table(f"{raw}/building.parquet").to_pylist():
        if r.get("is_underground"):
            continue
        g = project_geom(shapely.from_wkb(r.pop("geometry")))
        for poly in (g.geoms if g.geom_type == "MultiPolygon" else [g]):
            if poly.geom_type == "Polygon" and poly.area > 4:
                out.append((r, shapely.make_valid(poly) if not poly.is_valid else poly))
    return [(r, p) for r, p in out if p.geom_type == "Polygon"]


def load_edges(raw, use_cache=True):
    cache = f"{raw}/edges.pkl"
    if use_cache and os.path.exists(cache) and os.path.getmtime(cache) > os.path.getmtime(__file__):
        return pickle.load(open(cache, "rb"))
    edges = []
    for r in pq.read_table(f"{raw}/segment.parquet").to_pylist():
        g = project_geom(shapely.from_wkb(r["geometry"]))
        L = g.length
        if L < 0.05:
            continue
        cuts = {0.0: None, 1.0: None}
        for c in r["connectors"] or []:
            cuts[round(c["at"], 9)] = c["connector_id"]
        for key in ("level_rules", "road_flags", "rail_flags", "width_rules", "road_surface", "access_restrictions", "subclass_rules"):
            for rule in r[key] or []:
                for x in rule.get("between") or []:
                    if not any(abs(x - k) * L < 0.05 for k in cuts):
                        cuts[round(x, 9)] = None
        ks = sorted(cuts)
        ids = [cuts[k] or f"x:{r['id']}:{i}" for i, k in enumerate(ks)]
        osm = [(s["record_id"].split("@")[0], s.get("between")) for s in r["sources"] if (s.get("record_id") or "")[:1] == "w"]
        for i in range(len(ks) - 1):
            k0, k1 = ks[i], ks[i + 1]
            geom = substring(g, k0, k1, normalized=True)
            if geom.geom_type != "LineString" or geom.length < 0.02:
                continue
            m = (k0 + k1) / 2
            cls = r["class"] or ("ferry" if r["subtype"] == "water" else "unknown")
            sub = r["subclass"] or _at(r["subclass_rules"], m) or ""
            fl = _flags(r["road_flags"], m) | _flags(r["rail_flags"], m)
            one, car, foot = _access(r["access_restrictions"], m)
            isroad = r["subtype"] == "road"
            is_foot = cls in FOOT
            car_ok = isroad and not is_foot and car is not False
            foot_ok = isroad and cls not in ("motorway", "trunk") and foot is not False
            w = _at(r["width_rules"], m)
            two, onew, side, speed = CAR.get(cls, (3, 3, 0, 20))
            if w is None:
                w = FOOT[cls] if is_foot else (LINK[cls] if sub == "link" and cls in LINK else (onew if one else two))
            if sub in ("parking_aisle", "driveway", "alley"): w = min(w, 3.4)
            if sub == "link": side = min(side, 1.8)
            sp = _at(r["speed_limits"], m, "max_speed")
            speed = (sp or {}).get("value") or speed
            level = _at(r["level_rules"], m) or 0
            edges.append(dict(
                id=f"{r['id']}#{i}", a=ids[i], b=ids[i + 1], geom=geom, kind=r["subtype"], cls=cls, sub=sub,
                name=(r["names"] or {}).get("primary"), osm=[o for o, b in osm if b is None or (b[0] < m < b[1])],
                bridge="is_bridge" in fl, tunnel="is_tunnel" in fl or "is_covered" in fl and level < 0, level=int(level),
                surface=_at(r["road_surface"], m), oneway=one, car=car_ok, foot=foot_ok, hw=w / 2,
                sl=0.0 if (is_foot or not isroad) else side, sr=0.0 if (is_foot or not isroad) else side, speed=int(speed),
                lanes=max(1, int(round(w / 3.4))) if car_ok else 0))
    _squeeze(raw, edges)
    pickle.dump(edges, open(cache, "wb"))
    return edges


def _squeeze(raw, edges):
    """Limit carriageway and sidewalks to the free gap between building fronts, separately left and right."""
    B = [p for _, p in load_buildings(raw)]
    tree = STRtree(B)
    todo = [e for e in edges if e["kind"] == "road" and not e["tunnel"] and not e["bridge"]]
    P, own, side = [], [], []
    R = 14.0
    for i, e in enumerate(todo):
        g = e["geom"]; n = max(1, int(g.length // 6))
        for k in range(n):
            s = g.length * (k + 0.5) / n
            c = np.asarray(g.interpolate(s).coords[0]); q = np.asarray(g.interpolate(min(g.length, s + 0.3)).coords[0]) - np.asarray(g.interpolate(max(0, s - 0.3)).coords[0])
            q /= np.hypot(*q) or 1
            left = np.array([q[1], -q[0]])  # x east, z south: left of travel (dx,dz) is (dz,-dx)
            for sd, v in ((0, left), (1, -left)):
                P.append(((c[0], c[1]), (c[0] + v[0] * R, c[1] + v[1] * R))); own.append(i); side.append(sd)
    rays = shapely.linestrings(np.array(P))
    ri, bi = tree.query(rays, predicate="intersects")
    d = shapely.distance(shapely.points(np.array([p[0] for p in P]))[ri], shapely.intersection(rays[ri], np.array(B, dtype=object)[bi]))
    free = np.full(len(P), R); np.minimum.at(free, ri, d)
    own, side = np.array(own), np.array(side)
    order = np.argsort(own, kind="stable"); own, side, free = own[order], side[order], free[order]
    st = np.searchsorted(own, np.arange(len(todo) + 1))
    for i, e in enumerate(todo):
        f, sd = free[st[i]:st[i + 1]], side[st[i]:st[i + 1]]
        lr = []
        for k in (0, 1):
            v = f[sd == k]; v = v[v > 0.7]          # rays that start inside a building (arcades, bad data) say nothing
            lr.append(float(np.quantile(v, 0.25)) if len(v) else R)
        e["freeL"], e["freeR"] = lr
        m = min(lr)
        if e["cls"] == "pedestrian":
            e["hw"] = min(max(e["hw"], (lr[0] + lr[1]) / 2 - 0.4), 7.0)
        e["hw"] = max(0.8 if not e["car"] else 1.5, min(e["hw"], m - (0.25 if not e["car"] else 0.5)))
        for key, fr in (("sl", lr[0]), ("sr", lr[1])):
            if e[key]:
                w = min(e[key] * (1.6 if e["cls"] in ("primary", "secondary") else 1.3), fr - e["hw"])
                e[key] = float(w) if w >= 0.55 else 0.0


if __name__ == "__main__":
    import collections, time
    t = time.time(); E = load_edges(sys.argv[1], use_cache=False)
    print(len(E), "edges", f"{time.time()-t:.0f}s")
    for c in ("primary", "secondary", "tertiary", "residential", "living_street", "pedestrian", "footway", "steps"):
        v = [e for e in E if e["cls"] == c]
        print(c, len(v), "hw", np.round(np.quantile([e["hw"] for e in v], [.1, .5, .9]), 2), "sl", np.round(np.quantile([e["sl"] for e in v], [.1, .5, .9]), 2), "oneway", sum(e["oneway"] != 0 for e in v), "bridge", sum(e["bridge"] for e in v), "tunnel", sum(e["tunnel"] for e in v))
    print(collections.Counter((e["kind"], e["cls"], e["bridge"], e["tunnel"]) for e in E if e["kind"] != "road").most_common(30))
