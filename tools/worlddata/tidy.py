"""The last look at the names and ranks of the sights, once every sight knows its country. Used by build_places.py.

Rules first: labels of list articles and events go, "Jama Masjid, Delhi" loses its town, "T. C. ..." its state, notes that visitors left on the map in a script nobody reads there and names
that only say "view point" leave the lists (fame 9 or less: the search still finds them, no list and no map shows them), a thing drawn twice counts once, stadiums are no sights unless a guidebook
names them. Then the hand-made table FIX, then the Turkish names of turkish.py.
"""
import json, os, re
import pyarrow.parquet as pq
import turkish

HIDE = 8      # places.ts and explore.ts show nothing below 9 on a first page
HUB = {"station", "airport", "pier"}
HOME = {"cyr": "RU UA BY BG RS MK KZ KG MN TJ UZ TM MD BA ME XK AM GE AZ", "arab": "AE SA QA KW BH OM YE IQ SY JO LB PS IL EG SD LY TN DZ MA EH MR IR AF PK IN SO DJ TD KM ER", "greek": "GR CY", "cjk": "CN JP TW HK MO SG MY KR KP", "geor": "GE", "armn": "AM"}
HOME = {k: set(v.split()) for k, v in HOME.items()}
LIST = re.compile(r"^(list of|liste (der|des|von|de|d')|lista (de|dei|delle)|elenco|список|قائمة)\b|\blistesi$|(一覧|列表|の一覧)$", re.I)
EVENT = re.compile(r"^(the )?(\w+ )?(battle|siege|fall|sack|treaty|council|massacre|bombing|assassination|crossing|landing|defen[cs]e) (of|at|on)\b|\b(bombings?|attacks?|massacre|earthquake|expedition|campaign)$|\b(savaşı|muharebesi|konsili|kuşatması|antlaşması)$", re.I)
SOLID = re.compile(r"müze|museum|anıt|memorial|monument|şehit|alan|park|site|saha|kale|castle|church|kilise|abbey", re.I)
HOUSE = re.compile(r"\b(condo|condominio|condominium|residenc\w*|apartments?|villas?|hotel|resort|estate|office|factory|offices|rezidans|konutları|sitesi|ofisi)\b|^(antenna|path|gate|wall|villa)$", re.I)
WC = re.compile(r"toilet|tuvalet|latrin", re.I)
LOOKOUT = re.compile(r"yangın gözetleme|fire (lookout|watch)|\bdzot\b|antenna", re.I)
PLAIN = set("""view views viewpoint viewpoints point beach cave caves lake sea city mountain mountains photo spot spots park museum old bridge theater theatre waterfall sculpture sculptures statue fountain monument tower castle church chapel mosque temple square garden market ruins ruiny path way road
antenna panorama rest area picnic place lookout nice beautiful great good best public sunset sunrise rock rocks sign swing playground river spring canyon valley hill island bay harbour harbor port lighthouse watchtower tree trees stone stones house building wall gate graffiti mural windmill water sea ocean coast
plyazh vid na ozero more gory gorod obzornaya ploshchadka smotrovaya smotrovoy krasivyy krasivaya krasivoe mesto vidovaya skala skaly vodopad pamyatnik i s so iz v the of to and on from with at a an in by over point mirador vista playa praia plage strand strandbad spiaggia aussicht aussichtspunkt
manzara manzarası noktası seyir terası yeri fotoğraf genel plaj halk plajı plajları şelale mağara köprü kule tepe park parkı heykel anıt çeşme kale kalesi cami müze doğal güzel liman sahil sahili meydan kaya kayalık 1 2 3 4 5 6 7 8 9 10""".split())
TRFIX = [(re.compile(r"\b" + a + r"\b"), b) for a, b in (x.split("=") for x in """[Mm]uzesi=Müzesi;[Mm]uze=Müze;[Mm]ağaras[ıi]=Mağarası;[Mm]agarasi=Mağarası;[Tt]apinagi=Tapınağı;[Hh]amami=Hamamı;[CÇcç]arsisi=Çarşısı;[Çç]arşisi=Çarşısı;[Kk]apali=Kapalı;[Ss]ehri=Şehri;[Yy]eralt[iı]=Yeraltı;[Dd]agi=Dağı;[Kk]oprusu=Köprüsü;[Ss]arayi=Sarayı;[Pp]arki=Parkı;[Kk]apisi=Kapısı;
[Tt]urbesi=Türbesi;[SsŞş]elalesi=Şelalesi;[Gg][oö]lu=Gölü;[Aa]taturk=Atatürk;[Pp]laji=Plajı;[Aa]dasi=Adası;[Aa]niti=Anıtı;[Cc]esmesi=Çeşmesi;[Dd]oga=Doğa;[Hh][oö]yu[kğ]=Höyük;[Hh]oyugu=Höyüğü;[Kk]utuphanesi=Kütüphanesi;[Kk]onagi=Konağı;[Kk]osku=Köşkü;[Bb]uyuk=Büyük;[Kk]ucuk=Küçük;[Bb]akircilar=Bakırcılar;[Mm]ezari=Mezarı;[Mm]ezarlari=Mezarları;
[Cc]amisi=Camii;Antic City=Antik Kent""".replace("\n", "").split(";"))]
# airports that visitors of the world fly to: their codes are found without knowing the town
FLY = set("""IST SAW AYT ESB ADB DLM BJV TZX GZT ADA COV KYA ASR NAV SZF DIY VAN ERZ GZP EDO MQM HTY GNY RZV EZS DNZ KSY LHR LGW STN LTN MAN EDI DUB CDG ORY BVA NCE LYS MRS AMS BRU CRL FRA MUC BER HAM DUS CGN STR VIE SZG ZRH GVA BSL FCO CIA MXP LIN BGY VCE TSF NAP BLQ PSA FLR CTA PMO MAD BCN
AGP PMI IBZ SVQ VLC TFS LPA LIS OPO FAO ATH SKG HER RHO JTR JMK CFU KGS PRG BUD WAW KRK CPH ARN OSL BGO HEL KEF TLL RIX VNO SOF OTP BEG ZAG DBV SPU LJU SJJ SKP TIA PRN TGD TIV OHD ECN LCA PFO SVO DME VKO LED KZN AER KBP TBS BUS GYD EVN TAS SKD ALA NQZ DXB DWC AUH SHJ DOH BAH KWI MCT RUH JED MED AMM BEY
TLV IKA CAI HRG SSH LXR CMN RAK TUN ALG CPT JNB NBO ZNZ ADD MRU SEZ LOS DEL BOM GOI JAI KTM CMB MLE DAC BKK DMK HKT CNX KBV USM SIN KUL PEN CGK DPS SUB JOG HAN SGN DAD PNH REP SAI VTE RGN MNL CEB PEK PKX PVG SHA CAN SZX XIY CTU KMG HKG MFM TPE TSA NRT HND KIX ITM CTS FUK OKA ICN GMP PUS CJU ULN JFK EWR
LGA BOS IAD DCA PHL MIA FLL MCO TPA ATL ORD MDW DEN LAS LAX SAN SFO SJC SEA PDX HNL OGG IAH DFW MSY YYZ YVR YUL YYC YQB MEX CUN SJD HAV PUJ SJU PTY SJO BOG CTG MDE UIO GYE LIM CUZ SCL EZE AEP IGR GIG SDU GRU CGH SSA FOR BSB MVD LPB ASU SYD MEL BNE PER CNS OOL ADL AKL CHC ZQN WLG NAN PPT""".split())
# short names where the official one is a person or a sentence: code=English name (Turkish: the same with "Havalimanı")
AIR = dict(x.split("=") for x in """STR=Stuttgart;AMS=Amsterdam Schiphol;TIA=Tirana;ATH=Athens|Atina;ALG=Algiers|Cezayir;PRG=Prague|Prag;BER=Berlin Brandenburg;AEP=Buenos Aires Jorge Newbery;SKG=Thessaloniki|Selanik;KRK=Kraków|Krakov;RHO=Rhodes|Rodos;IGR=Iguazú;HER=Heraklion|Kandiye (Heraklion);\
CFU=Corfu|Korfu;KGS=Kos|İstanköy (Kos);BVA=Paris Beauvais;BCN=Barcelona El Prat|Barselona El Prat;IAH=Houston George Bush;GRU=São Paulo Guarulhos;BGO=Bergen;JMK=Mykonos|Mikonos;OSL=Oslo Gardermoen;MVD=Montevideo Carrasco;OPO=Porto;PPT=Tahiti;CDG=Paris Charles de Gaulle;ORY=Paris Orly;\
LHR=London Heathrow|Londra Heathrow;LGW=London Gatwick|Londra Gatwick;JFK=New York JFK (John F. Kennedy);EWR=Newark Liberty;LGA=New York LaGuardia;FCO=Rome Fiumicino|Roma Fiumicino;CIA=Rome Ciampino|Roma Ciampino""".replace("\\\n", "").split(";"))
# countries whose own names are hard to read for most visitors, as HARD in src/geo/places.ts
HARD = set("VN HU CZ SK PL HR SI RS ME BA MK AL XK LV LT EE FI RO MT UZ TM IS ID MY KE TZ".split())
LAST = [l.split("|") for l in """
64.143 -21.916|hallolog|tr=İzlanda Falloloji Müzesi
46.5613 7.8953|Mürren|name=Mürren
-6.1862 39.1627|Ischez|en=Nakupenda Sandbank|tr=Nakupenda Kum Adası
39.8567 -4.0279|Palacio de fue|name=Palacio de Fuensalida
""".strip().split("\n") if l]


def upper(w, tr): return ("İ" if tr and w[0] == "i" else w[0].upper()) + w[1:]


def shorter(s, near, long=34):
    """one name of several, without its town, its owner and its brackets"""
    s = re.sub(r"\s+", " ", s).strip(" ,;"); s = re.sub(r"^T\.? ?C\.? +(?=\w{3})|^T\. ?R\. (?=\w{3})", "", s)
    s = s.split(";")[0].strip(); a = re.split(r"\s+/\s+|(?<=\w{4})/(?=\w{4})", s); s = a[0] if len(a) > 1 and len(a[0]) > 5 else s
    b = re.sub(r"\s*[(（\[][^()（）\[\]]*[)）\]]?\s*$", "", s).strip(); s = b if len(b) > 3 and b != s and turkish.fold(b) not in PLAIN else s
    h, c, t = s.rpartition(", ")
    if c and len(h) > 4 and (turkish.fold(t) in near or turkish.fold(t) in turkish.LAND or re.fullmatch(r"[A-Z]{2,3}", t)): s = h
    s = re.sub(r"(\w{3,}) (Büyükşehir )?Belediyesi (?=\w+ )", r"\1 ", s)
    if len(s) > long: a = re.split(r"\s+[-–—]\s+", s); s = a[0] if len(a) > 1 and len(a[0]) > 7 and a[0].count('"') % 2 == 0 else s
    return s


def common(W, c):
    """English words, from what is written small somewhere (descriptions of Wikidata, names): 'Cheese' in 'Cheese Museum' is no name and must not stay in a Turkish one (see also PLAIN in turkish.py)"""
    low, up = {}, {}
    for v in W.values():
        if len(v) > 2 and v[2]:
            for w in set(re.findall(r"\b[a-z]{3,}\b", v[2])): low[w] = low.get(w, 0) + 2
    for p in c:
        for w in re.findall(r"[A-Za-z]{3,}", p["names"].get("en", "")): d = low if w.islower() else up; k = w.lower(); d[k] = d.get(k, 0) + 1
    return {w for w, n in low.items() if n >= 2 and n > .01 * up.get(w, 0)}


def scripts_of(s, scripts): return scripts(re.sub(r"[^\w]", "", s))


def airports(raw, c, km, Near):
    """'SAW', 'JFK': the codes on tickets, from the tags of OpenStreetMap, as a name to search for; and names without them"""
    t = pq.read_table(f"{raw}/infrastructure.parquet", columns=["class", "bbox", "source_tags"], filters=[("class", "in", ["international_airport", "airport", "regional_airport", "municipal_airport", "military_airport"])]).to_pylist(); q = [p for p in c if p["cat"] == "airport"]; g = Near([p["lon"] for p in q], [p["lat"] for p in q], 0.1); got = {}
    for x in t:
        code = dict(x["source_tags"] or []).get("iata") or ""
        if not re.fullmatch(r"[A-Z]{3}", code): continue
        b = x["bbox"]; j, d = g.at((b["xmin"] + b["xmax"]) / 2, (b["ymin"] + b["ymax"]) / 2, 5)
        if len(j): p = q[min(zip(j, d), key=lambda a: a[1] - .05 * q[a[0]]["f"])[0]]; got.setdefault(code, []).append((-p["f"], id(p), p))
    for code, v in got.items(): min(v)[2].setdefault("code", code)
    for p in q:
        cut = lambda s: re.sub(r"\s*\([A-Z]{3}\)$", "", s); p["name"] = cut(p["name"]); N = p["names"] = {l: s for l, v in p["names"].items() if (s := cut(v)) != p["name"]}; en = N.get("en") or p["name"]
        p["fly"] = p.get("code") in FLY; short = lambda s: re.sub(r" (?:Uluslararası )?(?:Havalimanı|Havaalanı)$", " Havalimanı", s)      # nobody says "Uluslararası"
        if p["cc"] == "TR": p["name"] = short(p["name"])
        if "tr" in N: N["tr"] = short(N["tr"])
        elif p["cc"] != "TR" and (p["f"] >= 24 or p["fly"]) and (m := re.fullmatch(r"(.{3,}?) (?:International |Regional |Municipal )?Airport", en)): N["tr"] = f"{m[1]} Havalimanı"
        if p["fly"] and p["code"] in AIR:
            en, _, tr = AIR[p["code"]].partition("|"); p["alt"] += [v for v in (N.get("en"), N.get("tr")) if v]; N["en"] = f"{en} Airport"; N["tr"] = f"{tr or en} Havalimanı"
        if N.get("tr") == p["name"]: N.pop("tr")
    print("airports with a code:", sum("code" in p for p in q), "of", len(q), flush=True)


def final(c, towns, raw, km, Near, scripts):
    n = {}; f = f"{raw}/wikidata.json"; W = json.load(open(f)) if os.path.exists(f) else {}
    def note(k): n[k] = n.get(k, 0) + 1
    def hide(p, why):
        if p["f"] > HIDE and not p.get("hand"): p["f"] = HIDE; note(why)
    g = Near([t["lon"] for t in towns], [t["lat"] for t in towns], 0.25); fold = turkish.fold; called = [{fold(v) for v in (t["name"], t["names"].get("en", ""), t["names"].get("tr", ""), (t["region"] or [""])[0]) if v} for t in towns]; big = [(fold(t["names"].get("en") or t["name"]), v) if (v := t["names"].get("tr") or t["names"].get("en") and t["name"]) and t["pop"] != 1 and not re.search("[^\0-\u017f]", v) else None for t in towns]; memo = {}
    def near(p):
        k = (round(p["lon"] * 5), round(p["lat"] * 5)); r = memo.get(k)
        if r is None:
            j, d = g.at(p["lon"], p["lat"], 45); r = memo[k] = (set().union(*(called[i] for i in j)) if len(j) else set(), dict(b for i in sorted(j, key=lambda i: towns[i]["w"]) if (b := big[i])))
        return r
    # --- names
    for p in c:
        N = p["names"]; here = near(p)[0]; T = p["cc"] == "TR"
        for l in [l for l, v in N.items() if LIST.search(v)]: N.pop(l); note("list articles")
        if LIST.search(p["name"]): hide(p, "lists")
        if p["cat"] in HUB: continue
        ev = [l for l, v in N.items() if l in ("tr", "en") and EVENT.search(v)]
        if ev and not SOLID.search(" ".join(N[l] for l in ev)):
            if SOLID.search(p["name"]) or p.get("hand"): [N.pop(l) for l in ev]
            else: hide(p, "events")
        if not p.get("hand"):
            s = shorter(p["name"], here)
            if s != p["name"]: note("shorter"); p["name"] = s
        for l, v in list(N.items()):
            if l == "en" and p.get("hand"): continue
            s = shorter(v, here)
            if s != v: note("shorter"); N[l] = s
            if N[l] == p["name"]: N.pop(l)
        for l, v in [("", p["name"]), *N.items()]:      # demirci şelalesi, HIROSHIMA ART MUSEUM
            tr = l == "tr" or not l and T; s = v
            if l in ("", "tr", "en", "de", "es", "it", "fr") and v[:1].islower() and not re.match(r"(al|el|ad|as|ash|an|at|az)-|[a-z][A-Z]|de |d'", v): s = upper(v, tr)
            if tr: s = " ".join(upper(w, True) if len(w) > 3 and w.islower() and w not in ("olan", "için", "adlı") else w for w in s.split(" "))
            if len(v) > 12 and v.isupper() and " " in v and v.isascii(): s = v.title()
            if not l and T:
                for a, b in TRFIX: s = a.sub(b, s)
            if s != v: note("spelling"); (N.__setitem__(l, s) if l else p.__setitem__("name", s))
    # --- ranks
    for p in c:
        if p["cat"] in HUB or p.get("hand"): continue
        N = p["names"]; en = N.get("en") or p["name"]; own = scripts_of(p["name"], scripts) - {"latin"}; words = fold(re.sub(r"[^\w\s]", " ", en)).split(); known = p["wd"] or p["L"] >= 4
        if own and not known and any(p["cc"] not in HOME.get(s, {p["cc"]}) for s in own): hide(p, "foreign notes")
        elif not known and all(w in PLAIN for w in words) and all(w in PLAIN for w in fold(re.sub(r"[^\w\s]", " ", p["name"])).split() if w.isascii()): hide(p, "plain words")
        elif LOOKOUT.search(en) or LOOKOUT.search(p["name"]) or p["cat"] in ("other", "building", "viewpoint", "palace") and not p["wd"] and HOUSE.search(en): hide(p, "lookouts, houses")
        elif WC.search(en): p["f"] = min(p["f"], 16)
        elif all(w in PLAIN for w in words): p["f"] = min(p["f"], 34)
        elif own and not re.search(r"[A-Za-z]", en): p["f"] -= 7
        elif p["cat"] == "stadium": p["f"] -= 18
    # --- by hand
    for at, rx, *kv in LAST:
        la, lo = map(float, at.split()); r = re.compile(rx); hit = [p for p in c if abs(p["lat"] - la) < .02 and abs(p["lon"] - lo) < .03 and p["cat"] not in HUB and km(lo, la, p["lon"], p["lat"]) < 1.2 and any(r.search(v) for v in (p["name"], p["names"].get("en", ""), p["names"].get("tr", "")))]
        if not hit: print("tidy: nothing at", at, rx); continue
        p = max(hit, key=lambda p: p["f"]); p["hand"] = True
        for x in kv:
            k, v = x.split("=", 1)
            if k == "f": p["f"] = float(v)
            elif k == "cat": p["cat"] = v
            elif k == "name": p["alt"].insert(0, p["name"]); p["name"] = v
            else:
                if p["names"].get(k) and k in ("tr", "en"): p["alt"].insert(0, p["names"][k])
                p["names"].pop(k, None)
                if v != p["name"]: p["names"][k] = v
    # --- Turkish and English
    T = turkish.Turkish(common(W, c), lambda lon, lat: near(dict(lon=lon, lat=lat))[1])
    for p in c:
        N = p["names"]
        if p["cat"] in HUB: continue
        if p["cc"] == "TR" and "en" not in N and p["f"] >= 9 and (e := turkish.english(p["name"])): N["en"] = e; note("English in Turkey")
        en = N.get("en") or (p["name"] if p["name"].isascii() else None)
        if not en: continue
        hand = next((v for s in (en, re.sub("^The ", "", en), p["name"]) for k in (f"{s}@{p['cc']}", s) if (v := turkish.NAMES.get(fold(k)))), None)      # "Palace Museum@CN": only there
        if p["cc"] == "TR" and p["name"] != en and not re.search(r"[^\W\d_a-zA-ZçğıöşüâîûÇĞİÖŞÜÂÎÛ]", p["name"]):      # the local name is the Turkish one
            if p.get("hand"): N.pop("tr", None)
            continue
        if hand and p["f"] >= 25: p["names"].pop("tr", None); note("Turkish by hand"); t = hand
        elif "tr" in N or p.get("tr") and p["cc"] not in HARD or p["f"] < 24: continue
        else: t = T.of(en, p["cat"], p["lon"], p["lat"]); note("Turkish by rule" if t else "no Turkish")
        if t and t != p["name"]: N["tr"] = t
        elif not t and p.get("hand") and N.get("en"): N["tr"] = en; note("English for Turks")      # guidebooks say "Trinity College", not "Old Library"
    # --- the same thing twice
    s = sorted((p for p in c if p["cat"] not in HUB and p["f"] > HIDE), key=lambda p: (-bool(p.get("hand")), -p["f"])); g = Near([p["lon"] for p in s], [p["lat"] for p in s], 0.02); keys = [{fold(v) for v in (p["names"].get("en") or p["name"], p["names"].get("tr") or p["name"], p["name"])} for p in s]
    for a, p in enumerate(s):
        if p["f"] <= HIDE: continue
        for b, d in zip(*g.at(p["lon"], p["lat"], 8 if p["f"] > 60 and p["cat"] in ("street", "nature", "other", "monument") else 2.2)):
            q = s[b]
            if b > a and q["f"] > HIDE and keys[a] & keys[b] and (d < 1.2 or q["cat"] == p["cat"] or q["cat"] in ("street", "nature", "other")) and not q.get("hand"): q["f"] = HIDE; note("twice")
    print("tidy:", ", ".join(f"{k} {v}" for k, v in sorted(n.items(), key=lambda x: -x[1])), flush=True)
