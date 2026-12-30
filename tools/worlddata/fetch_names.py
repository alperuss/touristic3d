"""Wikidata (CC0) for the better known sights: number of Wikipedia languages and the names in our interface languages.

Usage: python fetch_names.py IDS.txt OUT.json [MINUTES]       optional input of build_places.py, most important ids first
OUT.json = {"Q243": [number of sitelinks, {"en": "Eiffel Tower", ...}, "tower on the Champ de Mars in Paris, France"], ...}
One request at a time, 50 ids each, pauses as long as the server asks (Retry-After); gives up when it keeps saying no. Resumes.
"""
import gzip, json, os, sys, time, urllib.error, urllib.request

PAUSE = 6   # seconds between requests
LANGS = "tr en de fr es it ru ar ja zh zh-hans zh-cn mul".split()
ids = list(dict.fromkeys(open(sys.argv[1]).read().split())); out = sys.argv[2]; end = time.time() + 60 * float((sys.argv[3:] or [30])[0]); got = json.load(open(out)) if os.path.exists(out) else {}
todo = [q for q in ids if q not in got]; no = n = 0; t0 = time.time()


def save():
    with open(out + ".tmp", "w") as f: json.dump(got, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(out + ".tmp", out)


while todo and time.time() < end and no < 20:
    q = todo[:50]; u = "https://www.wikidata.org/w/api.php?action=wbgetentities&props=labels%7Csitelinks%7Cdescriptions&format=json&formatversion=2&maxlag=5&languages=" + "%7C".join(LANGS) + "&ids=" + "%7C".join(q)
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Touristic3D-dev/0.1 (open source map viewer; build script)", "Accept-Encoding": "gzip"}), timeout=60) as f: b = f.read()
        d = json.loads(gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b); e = d.get("error")
        if e and e.get("code") == "no-such-entity" and e.get("id") in todo: got[e["id"]] = [0, {}, ""]; todo.remove(e["id"]); continue
        if e: raise urllib.error.HTTPError("", 429, "", {"Retry-After": "10"}, None)
        got.update({x: [0, {}, ""] for x in q})
        for x, v in d["entities"].items():   # a merged item answers under its new id
            r = [len(v.get("sitelinks", {})), {k: l["value"] for k, l in v.get("labels", {}).items()}, v.get("descriptions", {}).get("en", {}).get("value", "")]; got[x] = r; o = v.get("redirects", {}).get("from")
            if o: got[o] = r
        todo = todo[50:]; no = 0; n += 1; time.sleep(PAUSE); save()
        if n % 10 == 0: print(len(got), "known,", len(todo), "to go,", round(time.time() - t0), "s", flush=True)
    except urllib.error.HTTPError as e: no += 1; w = min(120, int(e.headers.get("Retry-After") or 30) + 1); print("asked to wait", w, "s", flush=True); time.sleep(w)
    except OSError: no += 1; time.sleep(20)
save(); print("done", len(got), "refusals in a row", no)
