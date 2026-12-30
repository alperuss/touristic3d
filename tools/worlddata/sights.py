"""Which named things of the planet are a sight, of which kind, and how famous. Used by build_places.py.

Fame comes from the data itself: number of translations (minus the habit of local mappers who translate every school), an OSM
tourism / heritage / historic tag, a Wikidata and Wikipedia link. Institutions, embassies, plain companies are pushed down or dropped.
"""
import gzip, math, os, re
from collections import defaultdict
import numpy as np
import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

CATS = "mosque church temple palace castle museum tower monument market square bridge park viewpoint beach street stadium theatre zoo ruins station airport pier hotel building nature other".split()
HUB = {"station", "airport", "pier"}
EMBASSY = re.compile(r"büyükelçili|elçili|konsolos|embass|embaix|ambassa[dt]|botschaft|ambasciata|consul|konsulat|посольств|консульств|سفارت|سفارة|قنصلية|大使館|大使馆|領事館|领事馆|대사관|πρεσβεία|high commission|chanc[eo]ry", re.I)
DOOR = re.compile(r"\s*[(-–]\s*(main )?(exit|entrance|entry|çıkış|giriş|eingang|ausgang|entrée|sortie|entrada|salida|ingresso|uscita|вход|выход|入口|出口)\)?$", re.I)
NEVER = re.compile(r"\b(nice|superbe?) (view|vue|viewspot)\b|^hot air balloons?$|^(entry|exit|entrance|main entrance)( only)?$|^street art$|^(ingresso|eingang|giriş|çıkış|entrée|entrada|church|mosque|temple|museum|viewpoint|bridge|park|castle|chapel|kirche|cami|風景)$|^smotrova", re.I)
JUNK = re.compile(r"\bparking\b|otopark|駐車場|停车场|停車場|toilet|wc\b|playground|dog park|hundewiese|spielplatz|minimarket|supermarket|headquarters|kindergarten|\bschool\b|okulu\b|schule\b|公民館|hospital\b|hastanesi|lisesi|\bclinic\b|dormitor|yurdu\b|police station|fire station|consulting|insurance|sigorta|\bbank\b", re.I)
PALACE = re.compile(r"palace|palais|palast|palazzo|palacio|palácio|palau|saray|sarayı|дворец|палац|pałac|palác|palota|قصر|कोठी|महल|\bmahal\b|宫|宮殿|궁|παλάτι|ανάκτορ|schloss|residenz|keraton|istana", re.I)
BRIDGE = re.compile(r"bridge|köprü|\bpont\b|ponte\b|puente|brück|\bmost\b|мост|міст|міс[тц]|جسر|قنطرة|پل|橋|桥|大橋|대교|교$|สะพาน|γέφυρα|γεφύρι|\bhíd|\bbro\b|bron\b|bru\b|broen|silta|\btilt|\bpod\b|podul|\bbrug|\bjembatan|\bcầu\b|पुल|সেতু|setu\b|viadu|viadotto|acued|aqued|ura\b|хид|ხიდი|կամուրջ|גשר|pasarela|footbridge|walkway|high line", re.I)
STATUE = re.compile(r"statue|monument|memorial|anıt|heykel|denkmal|estatua|statua|статуя|памятник|монумент|تمثال|نصب|銅像|記念碑|纪念碑|紀念碑|obelis[ck]|dikilitaş|\bcolumn\b|colonna\b|sütun|triumph|arch of|\barco d", re.I)
WORSHIP = ((re.compile(r"mosqu|cami\b|camii|camisi|mescid|masjid|мечет|مسجد|جامع|moschee|xhami|džamija|清真寺|모스크", re.I), "mosque"), (re.compile(r"[寺院]$|神社|大社|神宮|稲荷|天満宮|八幡|[宮宫廟庙祠]$|templ|shrine|\bwat\b|mandir|pagod|วัด|मंदिर|मन्दिर|stupa|gurdwara|synagog|sinagog|jinja|taisha|chùa|đền|vihar|gompa|monastery of buddh|[사궁]$", re.I), "temple"))
WORDS = [(re.compile(r, re.I), c) for c, r in (
    ("museum", r"museum|museo|mus[ée]e|müze|музей|博物[館馆]|美[術术][館馆]|미술관|박물관|متحف|muze[ju]|gallery|galerie|galleria|galería"), ("bridge", r"\bbridge|köprüsü|\bpont\b|\bponte\b|puente|brücke|大橋|大桥|мост\b"), ("market", r"market\b|bazaar|bazar\b|çarşı|pazarı|mercado|mercat|marché|markthalle|рынок|市場|souk|سوق"),
    ("castle", r"castle|kalesi|hisar|\bkale\b|burg\b|château|chateau|castell|castillo|castelo|zamek|\bhrad\b|крепость|замок|\bfort\b|fortress|fortezza|fortaleza|قلعة|قلعه|城$|城跡|kasbah|citadel"), ("palace", PALACE.pattern), ("mosque", r"mosque|camii|camisi|мечеть|مسجد"), ("temple", r"temple|templo|tempel|tapınağı|寺$|神社|วัด|मंदिर|मन्दिर|shrine|pagoda|monastery|stupa"), ("church", r"church|kirche|chapel|kapelle|cathedral|basilica|iglesia|chiesa|église|kilise|igreja|capilla|cappella|церковь|собор|часовня|manastır|monaster|kloster|abbey|abbaye"),
    ("theatre", r"theat|teatr|tiyatro|opera\b|театр"), ("monument", STATUE.pattern + r"|mausole|türbe|\btombs?\b|\bgrave|mezar|\bgrab|fountain|brunnen|çeşme|fontana|fontaine|fuente|\bgate\b|kapısı|\bporta\b|puerta|\bcross\b|kreuz|\bcruz\b|säule|碑$|фонтан|могила|ворота|ضريح|قبر|\bmural"), ("ruins", r"ruin|archaeolog|archeolog|arqueol|arkeoloji|antik kent|ancient|yacimiento|scavi|遺跡|遗址|آثار|ören ?yeri|pyramid|pirámide|petroglyph|dolmen|menhir|forum romanum"),
    ("viewpoint", r"view ?point|\bmirador|seyir|aussicht|lookout|skywalk|смотров|展望|observation deck|cable car|teleferi|seilbahn|glass bridge"), ("tower", r"tower\b|kulesi|turm\b|\btorre\b|\btour\b|wieża|\bvěž|башня|برج|塔$|lighthouse|windmill|mühle|değirmen|molino|moulin"), ("zoo", r"\bzoo\b|aquarium|akvaryum|safari|wildlife|animal|reptil|petting"),
    ("nature", r"waterfall|cascad|cascata|cachoeira|catarata|\bsalto\b|laguna|lagoon|\bplaya\b|\bpraia\b|\bdunas?\b|sinkhole|камень|\bcaves?\b|mağara|grott|gruta|cueva|canyon|gorge\b|valley|vadisi|\bfalls\b|şelale|island|\brocks?\b|\blake\b|gölü|hot spring|温泉|滝|\bspring\b|\btree\b|\boak\b|eiche|linde\b|водопад|пещера|родник|crater|dune|cliff|beach"), ("park", r"\bpark|garden|garten|jard[ií]n|giardin|bahçe|парк|公園|庭園|\bsad\b|campground|playland|\bmaze\b|labyrinth"), ("square", r"square\b|\bplaza\b|\bpiazza|\bplace d|meydanı|platz\b|площадь"), ("building", r"\bhouse\b|\bhaus\b|\bcasa\b|maison|konağı|hamam|sarnıc|cistern|\bhall\b|rathaus|\bvilla\b|дом\b|usadba|усадьба|mansion|\bmill\b|brewery|winery|factory|studio"))]
# visitors' notes instead of names, animals and rides inside a park, chains and companies: no sight, and no business names in the data
NOTE = re.compile(r"^(the |a |very |really |most |super |free )*(nice|good|great|best|beautiful|amazing|awesome|cool|lovely|pretty|secret|perfect|my|our|free|hidden|swimming|picnic|snorkell?ing|photo|selfie|güzel|harika|en iyi|bonita|hermosa|linda|bella|schöner?|belle|jolie)\b.*\b(views?|wiew|veiw|spots?|places?|points?|sunsets?|sunrise|trail|photos?|panorama|lookout|viewpoints?|viewspots?|manzara|vista|vue|aussicht|wifi|area|snorkell?ing)\b|\b(wiew|veiw|selfie|wi-?fi|spotting|spotters?|spotterska|road damage|geocach|graffiti|street art|lol|casino|haha|test)\b|^\W*$|:\)", re.I)
# places that sell a brand: the search finds them, but nothing in the app points at them (see build_places.promote)
AD = re.compile(r"tussaud|\bsea life\b|ripley'?s|legoland|hard rock|coca-?cola|heineken|guinness|carlsberg|\bikea\b|disney(?!.*(concert|hall))|universal (studios|orlando)|islands of adventure|six flags|sea ?world|busch gardens|knott.?s berry|ferrari|warner|wizarding|harry potter|europa-?park|phantasialand|efteling|port ?aventura|gardaland|mirabilandia|"
                r"everland|lotte|ocean park|fuji-?q|hersheypark|cedar point|dollywood|alton towers|thorpe park|heide.?park|movie park|ast[ée]rix|futuroscope|puy du fou|allianz|emirates (stadium|air)|etihad|signal iduna|veltins|mercedes|volkswagen|red ?bull|rheinenergie|"
                r"commerzbank|deutsche bank|mhp ?arena|barclays|t-mobile|at&t|sofi stadium|crypto\.com|staples center|metlife|citi field|oracle park|chase center|gillette|td garden|scotiabank|rogers (centre|arena|place)|\bbmo\b|optus|suncorp|marvel stadium|accor|vodafone|"
                r"türk telekom|rams park|ülker|pepsi|\bo2\b|uber (arena|eats)|spotify|wanda|movistar|wizink|porsche|\bbmw\b|\baudi\b|autostadt|samsung|toyota|nissan|\bhonda\b|jameson|johnnie walker|louis vuitton|gucci|prada|ferragamo|swarovski|lindt|cadbury|nestl[ée]|"
                r"\bnike\b|adidas|google|microsoft|intel museum|santander|\bbbva\b|\bhsbc\b|banco (?!central)|ghibli|ジブリ|yves saint laurent|christian dior|ディズニー|ユニバーサル|サンリオ|トヨタ|日産|三星|롯데월드|에버랜드|迪士尼|环球影城|環球影城|欢乐谷|万达", re.I)
BRAND = re.compile(r"\bwild life sydney|starbucks|mcdonald|ice cream|escape (room|game)|paintball|laser ?(tag|game)|bowling|trampolin|\bkart(ing)?\b|night ?club|\b(inc|llc|ltd|gmbh|corp|s\.?r\.?l|s\.?p\.?a|a\.ş|co\.,? ?ltd|co\.)(\W|$)|& (associates|sons|co)\b|shopping (mall|cent|plaza)|outlet|einkaufs|centre commercial|centro commercial|centro comercial|alışveriş|\bavm\b|торговый|ショッピング|购物|購物", re.I)
TKEYS = ("tourism", "historic", "heritage", "building", "amenity", "man_made", "leisure", "place", "museum", "castle_type", "religion", "tower:type", "height", "office", "shop", "natural", "wikipedia", "wikimedia_commons", "fee", "iata", "railway", "station", "memorial", "attraction", "military", "landuse", "waterway", "highway", "ele", "bridge", "disused", "abandoned", "status", "tunnel", "government", "highspeed", "usage", "tomb", "website", "opening_hours", "boundary", "denomination", "aeroway", "artwork_type", "train", "subway", "alt_name", "loc_name", "short_name", "official_name")
SEE = {"attraction", "museum", "gallery", "theme_park", "zoo", "aquarium"}
REL = {"muslim": "mosque", "christian": "church", "jewish": "temple", "buddhist": "temple", "shinto": "temple", "hindu": "temple", "taoist": "temple", "sikh": "temple", "jain": "temple", "chinese_folk": "temple", "confucian": "temple"}
BLD = {"mosque": "mosque", "church": "church", "cathedral": "church", "chapel": "church", "basilica": "church", "monastery": "church", "temple": "temple", "shrine": "temple", "synagogue": "temple", "pagoda": "temple", "palace": "palace", "castle": "castle", "museum": "museum", "stadium": "stadium", "theatre": "theatre", "tower": "tower", "lighthouse": "tower", "train_station": "station"}
RUIN = {"archaeological_site", "ruins", "tomb_field", "roman_road", "roman_villa", "megalith", "city", "settlement", "temple", "amphitheatre"}


def kind(typ, sub, cls, T, L, wd, name):
    """(category, extra fame) or None"""
    g = T.get; to, hi, bu, am, ma, le = g("tourism"), g("historic"), g("building"), g("amenity"), g("man_made"), g("leisure"); see = to in SEE
    if EMBASSY.search(name) or NEVER.search(name) or g("office") == "diplomatic" or am == "embassy" or g("disused") == "yes" and not hi: return None
    if BRAND.search(name) or not wd and L < 3 and NOTE.search(name): return None
    if g("attraction") and g("attraction") not in ("yes", "maze", "summer_toboggan", "historic", "winery", "museum", "train") and not wd: return None   # animals and rides
    if to in ("hotel", "hostel", "guest_house", "motel", "apartment", "camp_site", "information", "chalet", "caravan_site", "picnic_site", "alpine_hut", "wilderness_hut"): return None   # businesses
    # where trips start
    if typ == "infrastructure":
        if cls in ("railway_station", "subway_station", "railway_halt"): return None if g("abandoned") or cls == "railway_halt" and not (L or wd) else ("station", 0)
        if cls == "bus_station": return ("station", -8)
        if cls == "ferry_terminal": return ("pier", 0)
        if "airport" in cls: return ("airport", 0) if cls != "military_airport" and (cls == "international_airport" or g("iata") or cls == "regional_airport" and (L or wd)) else None
        if cls == "pier": return ("pier", 0) if L or wd or to else None
    if am in ("school", "hospital", "clinic", "kindergarten", "police", "fire_station", "fuel", "bank", "parking", "prison", "grave_yard", "doctors", "college", "restaurant", "cafe", "fast_food", "bar", "pharmacy", "post_office", "courthouse", "driving_school", "nursing_home") and not (see or hi): return None
    if g("military") and not (see or hi): return None
    if to == "gallery" and not wd and L < 2: return None   # mostly shops
    if g("office") in ("company", "insurance", "estate_agent", "lawyer", "it", "financial", "telecommunication", "coworking") and not (see or hi or g("heritage")): return None
    # what the mappers say it is
    c = None; x = 0
    if re.search("taj mahal|ताज महल", name, re.I): c = "monument"
    elif hi in ("castle", "palace", "manor", "fort", "fortress", "citadel", "kremlin", "castle_wall"): c = "palace" if hi == "palace" or g("castle_type") in ("palace", "stately") or PALACE.search(name) and g("castle_type") not in ("defensive", "fortress") else "castle"
    elif PALACE.search(name) and (see or hi) and am != "place_of_worship" and hi not in ("tomb", "monument", "memorial", "mausoleum", "archaeological_site"): c = "palace"
    elif am in ("place_of_worship", "monastery") or bu in ("mosque", "church", "cathedral", "chapel", "basilica", "temple", "shrine", "synagogue", "monastery", "pagoda") or hi in ("church", "mosque", "monastery", "cathedral", "chapel", "wayside_shrine", "wayside_cross"):
        if hi in ("wayside_shrine", "wayside_cross") and not (wd or L > 1): return None
        c = REL.get(g("religion")) or BLD.get(bu) or BLD.get(hi) or BLD.get(cls) or next((v for r, v in WORSHIP if r.search(name)), "church"); x = -4 if to == "museum" else -5 if not (see or hi or g("heritage")) and L < 8 else 0
    elif to in ("museum", "gallery"): c = "museum" if hi not in RUIN else "ruins"
    elif to in ("zoo", "aquarium"): c = "zoo"
    elif to == "theme_park": c = "park"
    elif hi in RUIN: c = "ruins"
    elif hi in ("monument", "memorial", "tomb", "city_gate", "citywalls", "city_wall", "aqueduct", "triumphal_arch", "statue", "mausoleum", "obelisk", "boundary_stone", "milestone", "rune_stone", "stone", "battlefield", "cannon", "ship", "column", "clock_tower"):
        c = "tower" if ma == "tower" else "monument"
        if hi == "memorial" and not see and (g("memorial") in ("plaque", "bench", "stolperstein", "blue_plaque", "ghost_bike", "stone", "bust") or not (wd or L)): return None
    elif am in ("theatre", "arts_centre", "concert_hall") or bu == "theatre": c = "theatre"
    elif am == "marketplace" or g("shop") in ("mall", "department_store", "market"):
        if am != "marketplace" and not WORDS[2][0].search(name) and not (g("shop") == "mall" and (hi or g("heritage"))): return None
        c = "market"; x = -6 if g("shop") and not see else 0
    elif le == "stadium" or bu == "stadium": c = "stadium"
    elif g("place") == "square" or cls == "plaza": c = "square"
    elif ma in ("tower", "lighthouse", "communications_tower", "obelisk", "windmill", "watermill", "water_tower", "campanile", "observatory") or bu == "tower": c = "tower"; x = 0 if see or ma not in ("water_tower", "communications_tower") else -4
    elif to == "viewpoint": c = "viewpoint"
    elif to == "artwork":
        if not (wd or L >= 2): return None
        c = "monument"; x = -14
    elif am == "fountain": c = "monument"
    if c is None:
        see2 = see or hi or g("heritage")
        if typ == "land_use":
            if cls in ("school", "kindergarten", "hospital", "clinic", "doctors", "cemetery", "grave_yard", "industrial", "commercial", "residential", "farmyard", "farmland", "allotments", "construction", "military", "base", "airfield", "pitch", "works", "railway", "institutional", "education", "college", "university", "garages", "quarry", "landfill", "retail", "resort", "brownfield", "track", "playground", "golf_course", "marina", "camp_site", "vineyard", "orchard", "meadow", "grass"):
                if not see2 and not (cls in ("cemetery", "grave_yard") and wd and L >= 4 or cls == "university" and wd and L >= 25): return None
                c = {"cemetery": "monument", "grave_yard": "monument", "university": "building", "college": "building", "school": "building", "education": "building", "marina": "pier", "retail": "market", "resort": "park", "grass": "park", "orchard": "park", "vineyard": "park", "meadow": "nature"}.get(cls, "other"); x = -20 if cls in ("university", "college", "school", "hospital") and not see else -2
            elif sub == "park" or cls == "garden": c = "park"
            elif cls in ("theme_park", "water_park"): c = "park"
            elif cls == "zoo": c = "zoo"
            elif cls == "stadium": c = "stadium"
            elif cls == "religious": c = next((v for r, v in WORSHIP if r.search(name)), "church"); x = -6
            elif cls == "castle": c = "castle"
            elif cls == "pedestrian": c = "square"
            elif sub == "protected": c = "nature"; x = -6 if cls == "national_park" else -10
            else: c = "other" if see2 else None
        elif typ == "infrastructure":
            if sub == "bridge":
                if g("railway") and not (see2 or wd and L >= 4): return None
                if not (see or ma == "bridge" or cls == "aqueduct" or BRIDGE.search(name)): return None   # the name of a road that happens to cross something
                c = "bridge" if wd or see2 or L >= 8 else None; x = 0 if see2 else -6
            elif sub == "tower" or cls in ("communication_tower", "lighthouse", "water_tower"): c = "tower"; x = -4 if cls == "communication_tower" and not see else 0
            elif cls in ("sally_port", "city_wall"): c = "monument" if wd or see2 or L >= 4 else None
            elif cls == "dam": c = "other" if see or wd and L >= 5 else None; x = -10
            elif sub == "aerialway": c = "viewpoint" if (see or L >= 3 or wd) and cls != "aerialway_station" else None
            elif cls in ("monument", "memorial"): c = "monument"
            elif cls in ("viewpoint",): c = "viewpoint"
            elif cls == "attraction": c = "other"
            elif see2: c = "other"
        elif typ == "land":
            if cls in ("beach",): c = "beach"
            elif cls in ("peak", "volcano"): c = "nature" if see2 or L >= (4 if cls == "volcano" else 7) else None; x = -14 if not see else 0
            elif cls in ("island", "islet"): c = "nature" if see or wd and 6 <= L < 60 else None; x = -14
            elif cls == "cave_entrance": c = "nature" if see or wd or L >= 2 else None
            elif cls in ("valley", "glacier", "cliff", "rock", "bare_rock", "stone", "arch", "canyon", "dune", "meteor_crater", "tree", "gorge"): c = "nature" if see or wd and L >= 4 else None; x = 0 if see else -12
            elif see2: c = "nature"
        elif typ == "water":
            if cls in ("waterfall", "geyser", "hot_spring", "blowhole"): c = "nature" if L or wd or see else None
            elif cls == "fountain": c = "monument"
            elif cls in ("lake", "lagoon", "reservoir"): c = "nature" if see or wd and L >= 12 else None; x = -12
            elif see: c = "nature"
        elif typ == "building":
            c = BLD.get(cls) if cls != "train_station" else None
            if c is None: c = "building" if see2 or wd and L >= 3 else None; x = (-10 if not see2 else 0) - (26 if cls == "train_station" else 0)
            if c and (am in ("university", "townhall", "courthouse", "library", "public_building", "conference_centre") or bu in ("university", "government", "office", "commercial", "public", "school", "hospital", "apartments", "residential", "house", "retail", "hotel", "industrial") or g("office") or am == "townhall"): x -= 5 if see2 else 8
        elif typ == "segment":
            if not (see2 or wd and L >= 3 or L >= 9 and cls in ("pedestrian", "living_street")): return None
            c = "street"; x = (0 if cls in ("pedestrian", "living_street", "footway") else -14) - (0 if see2 or wd else 10)
        elif typ == "outline": c = "nature" if g("natural") or g("boundary") in ("protected_area", "national_park") else "pier" if hi == "ship" else "bridge" if ma == "bridge" or g("bridge") else "tower" if hi == "tower" else "other" if see2 else None; x = 0 if see else -4
    if c is None: return None
    if c == "building" and STATUE.search(name) or c == "other" and ma in ("monument", "statue", "cross", "column", "arch"): c = "monument"
    if c == "building" and re.search(r"\btower$|kulesi$|turm$", name, re.I) and bu not in ("office", "commercial", "apartments", "residential", "hotel"): c = "tower"
    if c in ("monument", "tower") and WORDS[1][0].search(name) and not re.search(r"tower\b.*gate|tor\b", name, re.I): c = "bridge"
    if c == "other": c = next((v for r, v in WORDS if r.search(name)), "other")
    if JUNK.search(name) and not see: return None
    return c, x


def raw_rows(raw, typ, tag_of, batch=60000):
    """rows as (name struct, sub, cls, tags, wikidata, bbox, height) without loading the whole table"""
    f = pq.ParquetFile(f"{raw}/{typ}.parquet"); cols = set(f.schema_arrow.names)
    for b in f.iter_batches(batch, columns=[c for c in ("names", "subtype", "class", "wikidata", "bbox", "source_tags", "height", "sources") if c in cols]):
        L = np.diff(np.asarray(pc.struct_field(b["names"], "common").offsets)); sub, cls = b["subtype"].to_pylist(), b["class"].to_pylist(); wd = b["wikidata"].to_pylist() if "wikidata" in cols else [None] * len(L)
        if "sources" in cols: tags = [tag_of(s) for s in b["sources"].to_pylist()]
        else: tags = [{k: v for k, v in t or [] if k in TKEYS} for t in b["source_tags"].to_pylist()]
        prim = pc.struct_field(b["names"], "primary").to_pylist(); h = b["height"].to_pylist() if "height" in cols else [None] * len(L); keep = []
        for i in range(len(L)):
            T = tags[i]; w = wd[i] or T.get("wikidata"); w = w.split(";")[0].strip() if w else None
            if w and not re.fullmatch(r"Q\d{1,10}", w): w = None
            if not (L[i] or w or T.get("tourism") or T.get("historic") or cls[i] in OPEN): continue
            k = kind(typ, sub[i], cls[i], T, int(L[i]), w, prim[i])
            if k: keep.append((i, k, w))
        if not keep: continue
        ix = pa.array([i for i, _, _ in keep]); com = pc.struct_field(b["names"], "common").take(ix).to_pylist(); box = b["bbox"].take(ix).to_pylist()
        for (i, k, w), c, x in zip(keep, com, box): yield prim[i], dict(c) if c else {}, int(L[i]), k, w, tags[i], x, h[i], cls[i]


def outline_rows(raw):
    """the same from fetch_outlines.py: OSM areas that Overture leaves out"""
    for l in (l for f in ("outlines", "points") if os.path.exists(f"{raw}/{f}.txt.gz") for l in gzip.open(f"{raw}/{f}.txt.gz", "rt", encoding="utf8", errors="replace")):
        i, lon, lat, size, *t = l.rstrip("\n").split("\t"); A = {k: v for k, _, v in (x.partition("=") for x in t)}; T = {k: v for k, v in A.items() if k in TKEYS}
        com = {k[5:]: v for k, v in A.items() if re.fullmatch(r"name:[a-z]{2,3}(-[A-Z][a-z]{3})?", k)}; w = A.get("wikidata", "").split(";")[0].strip(); w = w if re.fullmatch(r"Q\d{1,10}", w) else None
        if not A.get("name") or A.get("type") == "route": continue
        k = kind("outline", None, None, T, len(com), w, A["name"])
        if k: h = float(size) / 111320 / 2; lo, la = float(lon), float(lat); c = max(0.05, math.cos(math.radians(la))); yield A["name"], com, len(com), k, w, T, {"xmin": lo - h / c, "xmax": lo + h / c, "ymin": la - h, "ymax": la + h}, None, None


OPEN = {"plaza", "stadium", "zoo", "theme_park", "national_park", "natural_monument", "castle", "railway_station", "subway_station", "ferry_terminal", "bus_station", "international_airport", "airport", "beach", "volcano", "waterfall", "viewpoint", "lighthouse", "museum", "palace", "cathedral", "monastery", "basilica", "water_park", "clock_tower", "minaret", "observation"}


def aliases(T, name, names):
    """other names people search for: Big Ben for the Elizabeth Tower. The title of the Wikipedia article is part of the OSM tag."""
    w = T.get("wikipedia", ""); w = w.split(":", 1)[1] if re.match(r"[a-z-]{2,12}:", w) else ""; have = {name, *names.values()}; out = []
    for v in [re.sub(r"\s*\(.*\)$|#.*", "", w).replace("_", " ")] + [x for k in ("alt_name", "loc_name", "short_name", "official_name") for x in T.get(k, "").split(";")[:2]]:
        v = re.sub(r"\s+", " ", v).strip()
        if 2 < len(v) < 60 and v not in have: have.add(v); out.append(v)
    return out[:4]


def score(L, noise, T, wd, extra, size, cat, cls, name=""):
    """(fame, the part of it that comes from the number of translations)"""
    e = max(0, L - noise); to, hi, he = T.get("tourism"), T.get("historic"), str(T.get("heritage", ""))
    t = 13 * math.log2(1 + e); f = t + extra + (5 if wd else 0) + (3 if "wikipedia" in T else 0) + (2 if "wikimedia_commons" in T else 0)
    f += 9 if to in ("attraction", "theme_park", "zoo", "aquarium") else 7 if to == "museum" else 4 if to in ("viewpoint", "gallery") else 0
    f += 10 if he == "1" else 3 if he else 0
    f += (4 if hi not in ("memorial", "yes", "wayside_cross", "building") else 2) if hi else 0
    if T.get("fee") == "yes": f += 3
    if cat in ("park", "square", "museum", "stadium", "zoo", "palace", "castle", "ruins"): f += min(5, max(0, 2.2 * math.log10(max(1, size) / 40)))
    if cat == "other" and not wd: f -= 7
    if cat in ("other", "viewpoint") and not wd and name[:1].islower(): f -= 12
    return f, t
