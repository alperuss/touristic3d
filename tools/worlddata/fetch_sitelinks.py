"""Number of Wikipedia languages (Wikidata page property wb-sitelinks, CC0) of sights whose names nobody translated in OSM.

Usage: python fetch_sitelinks.py IDS.txt OUT.json [MINUTES]       optional input of build_places.py, most important ids first
One request at a time, 50 ids each, pauses as long as the server asks (Retry-After); gives up when it keeps saying no. Resumes.
"""
import json, os, sys, time, urllib.error, urllib.request

ids = open(sys.argv[1]).read().split(); out = sys.argv[2]; end = time.time() + 60 * float((sys.argv[3:] or [30])[0]); got = json.load(open(out)) if os.path.exists(out) else {}
todo = [q for q in ids if q not in got]; no = n = 0
while todo and time.time() < end and no < 20:
    q = todo[:50]; r = urllib.request.Request("https://www.wikidata.org/w/api.php?action=query&prop=pageprops&ppprop=wb-sitelinks&format=json&formatversion=2&maxlag=5&titles=" + "%7C".join(q), headers={"User-Agent": "Touristic3D-dev/0.1 (open source map viewer; build script)"})
    try:
        with urllib.request.urlopen(r, timeout=30) as f: d = json.load(f)
        if "error" in d: raise urllib.error.HTTPError("", 429, "", {"Retry-After": "10"}, None)
        got.update({q: 0 for q in q}); got.update({p["title"]: int(p.get("pageprops", {}).get("wb-sitelinks", 0)) for p in d["query"]["pages"]}); todo = todo[50:]; no = 0; n += 1; time.sleep(1)
        if n % 10 == 0: json.dump(got, open(out + ".tmp", "w")); os.replace(out + ".tmp", out); print(len(got), "known,", len(todo), "to go", flush=True)
    except urllib.error.HTTPError as e: no += 1; time.sleep(min(120, int(e.headers.get("Retry-After") or 30) + 1))
    except OSError: no += 1; time.sleep(20)
json.dump(got, open(out, "w")); print("done", len(got), "refusals in a row", no)
