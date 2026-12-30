"""Names of towns as people say and type them, not as registers and old maps write them. Used by build_places.py (town_table).

tidy()     cuts what belongs to an administration or to an encyclopedia: 'Sintra (Santa Maria e São Miguel, ...)', 'Phường Cẩm Phả', 'Batna, Cezayir', 'Gemeinde Grottkau'
turkish()  the Turkish names in the raw data are often those of the 16th century ('Belensiye' for Valencia, 'Akhis' for Aix-en-Provence) or plain mistakes ('Böğürtlen', the berry,
           for Podgorica): abroad only names stay that are used today; the others are still found by the search, but not shown
aliases()  other spellings for the search: abbreviations, old names, other scripts
"""
import difflib, re, unicodedata

LATIN = ("tr", "en", "de", "fr", "es", "it")
# the same place, but the raw data has the name (or the population) of an office
BY_ID = {"Q15905280": ("Porto", 231800), "Q944042": ("Santiago de Compostela", None)}
HEAD = {"VN": r"(Phường|Xã|Đặc khu|Thị trấn|Thị xã|Thành phố) (?!\d)", "TH": r"(เทศบาลนคร|เทศบาลเมือง|เทศบาลตำบล|แขวง|ตำบล)", "CM": r"Communaut[ée] [Uu]rbaine d(e |')", "GB": r"(Metropolitan |London |Royal )*Borough of "}
TAIL = {"EE": r" linn"}
# in the translations: (countries or None for all, language, pattern)
CUT = [(None, "tr", r"^İçindekiler tablosunu değiştir | şehri$| kasabası$"), ("VN", "en", r" (Commune|Ward|Township|Town|Special Administrati(ve|on) Region)$"), ("VN PL", "de", r"^(Stadtviertel|Gemeinde|Stadtgemeinde) "), ("TH", "en", r" ((City|Town|Subdistrict) Municipality|Subdistrict)$"),
       ("TM UZ MY KG YE", "en", r" City$"), ("MX EG", "en", r"(?<!Mexico)(?<!New Cairo) City$"), ("LA", "en", r" Capital$"), ("GB SM", "en", r"^City of (?!London|Westminster)"), ("PL", "ru", r"^[Гг]мина "), ("GB", "de", r"^(Metropolitan |London |Royal )*Borough of "), ("GB", "en", r"^(Metropolitan |London |Royal )*Borough of "), ("GB", "fr", r"^(Borough royal de |District métropolitain de |Borough londonien de )"), ("GB", "it", r"^Borgo (metropolitano|reale|londinese) di "), ("PH", "en", r"^City of (?=\w+$)")]
CUT = [(c and set(c.split()), l, re.compile(p)) for c, l, p in CUT]
OFFICE = re.compile(r"(городское|сельское) поселение|сельсовет|(сельский|городской|поселковый) совет|громада$|[Сс]авет$", re.I)   # rural and town councils of eastern Europe: the town itself is in the data as well


def fold(s): return re.sub(r"[\W_]+", " ", "".join(c for c in unicodedata.normalize("NFKD", s.lower().replace("ı", "i")) if not unicodedata.combining(c))).strip()
def foreign(s): return any(c.isalpha() and not (ord(c) < 0x250 or 0x1e00 <= ord(c) < 0x1f00) for c in s)


NOTOWN = re.compile(r"\b(Zone|Division|Camp|Corps|Park|Base|Committee|Council|University|Centre|Center|Islands|Area|District|Quarter|Growth Drivers.*|Neighbou?rhood)$|sovkhoza$", re.I)
COMARCA = set("Barcelonès|Tarragonès|Vallès Oriental|Vallès Occidental|Alt Empordà|Baix Empordà|Segrià|Gironès|Alt Camp|Baix Camp|Baix Llobregat|Garraf|Garrotxa|Alt Penedès|Baix Ebre|Bages|Anoia|Osona|Baix Penedès|Comarca de València|Maresme|Montsià|Área Metropolitana de Murcia".split("|"))   # Spanish counties filed as towns: 'Barcelonès' sat on Barcelona and was larger
def register(cc, name, names):
    """a business park, a camp, a regiment: long official titles that nobody would look for; the next real town is the better answer to 'where am I'"""
    v = names.get("en", name); return cc == "ES" and name in COMARCA or cc == "CN" and bool(re.search(r"XPCC|regiment|兵团", name + v, re.I)) or "Area Metropol" in v or v.endswith("Metropolitan Area") or len(v) > 30 and bool(NOTOWN.search(v))


def tidy(cc, wd, name, names):
    """(name, names, population or None)"""
    if wd in BY_ID: name, pop = BY_ID[wd]
    else: pop = None
    if cc in HEAD: name = re.sub("^" + HEAD[cc], "", name) or name
    if cc in TAIL: name = re.sub(TAIL[cc] + "$", "", name)
    if re.search(r"[,،]", name) or cc == "PT" and "(" in name:   # a list of parishes, or a town with its parishes behind it
        if name.count(",") > 1 and "(" not in name and names.get("en"): name = names["en"]
        name = re.split(r"\s*[,،]\s*|\s*\(", name)[0].strip(" ()") or name
    if len(name) > 25: name = re.split(r"\s+[-/]\s+", name)[0]   # three languages in one name
    out = {}
    for l, v in names.items():
        v = re.split(r"\s*[,،、]\s*|\s+\(|（", v)[0].strip() or v   # 'Batna, Cezayir'
        for c, k, rx in CUT:
            if k == l and (c is None or cc in c): v = rx.sub("", v) or v
        if l in LATIN and foreign(v): continue
        if v != name: out[l] = v
    return name, out, pop


# --------------------------------------------------------------------------------------------- Turkish
# here a Turkish name that differs from the local, English and Italian one is a name of the past, unless it is in KEEP
PAST = set("AD AL AM AR AT AU BA BE BG BR BY CA CH CO CL CZ DE DK DZ EE ES FI FR GB GR HR HU IE IN IS IT KH LK LT LU LV MA MC MD ME MK MT MX NL NO NZ PE PH PL PT RO RS RU SE SI SK TD TN UA US VA XK ZA".split())
KEEP = set("""Moskova,Bükreş,Kopenhag,Selanik,Atina,Üsküp,Saraybosna,Filibe,Köstence,Erivan,Gümrü,Şikago,Kalküta,Yeni Delhi,Kazablanka,Tanca,Marakeş,Cezayir,Vatikan,Lahey,Venedik,Floransa,Cenova,Cenevre,Lozan,Rodos,Korfu,Midilli,Sakız,İstanköy,Sisam,Semadirek,Gümülcine,
İskeçe,Dedeağaç,Dimetoka,Sofulu,Kavala,Ohri,Manastır,Kalkandelen,Gevgili,Kırcaali,Hasköy,Rusçuk,Yanbolu,Şumnu,Silistre,Belgrad,Yeni Pazar,Priştine,Prizren,Yakova,İpek,İşkodra,Dıraç,Avlonya,Ergiri,Budapeşte,Varşova,Krakov,Grodno,Akmescit,Kefe,Azak,Yalta,Strazburg,
Marsilya,Lizbon,Münih,Londra,Edinburg,Brüksel,Viyana,Prag,Stokholm,Meksika Şehri,Vestmann Adaları,Brest Kalesi,Moskova Devlet Üniversitesi,Mercan Denizi,Tunus,Sfaks,Kayrevan,Bizerte,Mehdiye,Münestir""".replace("\n", "").split(","))
# (country, name in the raw data): the name to show, '' = none; a name with ! is not even kept for the search
FIX = {("VE", "Brazilya"): "Karakas!", ("BR", "Brezilya"): "Brasília", ("SS", "Cuba"): "Juba!", ("CO", "Ermenistan"): "!", ("IT", "Ceneviz"): "Cenova", ("GR", "Körfüz"): "Korfu", ("EG", "Uksur"): "Luksor", ("EG", "Azize Catherine"): "", ("ME", "Böğürtlen"): "!", ("IR", "Kudüs"): "Kuds!",
       ("SY", "Taş"): "!", ("UZ", "Şehri"): "!", ("TM", "dehnov"): "", ("IL", "Nâsıra"): "Nasıra", ("XW", "Halîl"): "El Halil", ("LB", "Sûr"): "Sur", ("DZ", "Ağustos"): "!", ("GR", "Ağustos"): "", ("ID", "Batam City"): "Batam", ("SM", "San Marino şehri"): "San Marino", ("SY", "Arappınarı"): "Kobani",
       ("US", "Vaşington"): "Washington", ("US", "Filadelfiya"): "Philadelphia", ("MA", "Merakeş"): "Marakeş", ("IS", "Reykavik"): "Reykjavik", ("CN", "Şanhay"): "Şanghay", ("UA", "Dinipro"): "Dnipro", ("TN", "Safakes"): "Sfaks"}


def key(s):
    s = fold(s)
    for a, b in (("sh", "s"), ("ch", "c"), ("kh", "h"), ("zh", "j"), ("w", "v"), ("ph", "f"), ("y", "i"), ("x", "ks"), ("q", "k"), ("ou", "u"), ("th", "t"), (" ", "")): s = s.replace(a, b)
    return re.sub(r"(.)\1", r"\1", s)


def like(a, b): return difflib.SequenceMatcher(None, key(a), key(b)).ratio()


def turkish(cc, name, names, latin):
    """changes names; the old Turkish name for the search, or None"""
    t = names.get("tr")
    if not t or cc == "TR": return None
    new = FIX.get((cc, t))
    if new is None and t.endswith(" Nehri") and cc in ("US", "CA"): new = "!"   # the river, not the town
    if new is None and cc in PAST and re.search("[İı]", t) and fold(t) == fold(name): new = "!"   # 'İnnsbruck'
    if new is None and cc in PAST and t not in KEEP:
        own = [v for v in (name if not foreign(name) else latin(name), names.get("en"), names.get("it"), names.get("de")) if v and not foreign(v)]
        if own and max(like(t, v) for v in own) < 0.79: new = ""
    if new is None: return None
    del names["tr"]
    if new.strip("!") and new.strip("!") != name: names["tr"] = new.strip("!")
    return None if new.endswith("!") else t


def borrowed(towns):
    """a village that carries the translated name of the big town next door by mistake: Arabic 'Trabzon' for a district of it"""
    best, n = {}, 0
    for c in towns:
        if foreign(c["name"]): continue
        for l, v in c["names"].items():
            b = best.get((c["cc"], l, v))
            if b is None or b["w"] < c["w"]: best[(c["cc"], l, v)] = c
    for c in towns:
        if foreign(c["name"]): continue
        for l, v in list(c["names"].items()):
            b = best[(c["cc"], l, v)]
            if b["w"] > c["w"] + 12 and like(b["name"], c["name"]) < 0.6 and (l not in LATIN or like(v, c["name"]) < 0.6): del c["names"][l]; n += 1
    return n


# --------------------------------------------------------------------------------------------- search
MORE = {("US", "New York"): "NYC;New York City;Nev York;Newyork;Niuyork", ("US", "Los Angeles"): "LA;L.A.;Los Ancelis", ("US", "San Francisco"): "SF;San Fran;San Fransisko;San Fransisco", ("US", "Las Vegas"): "Vegas", ("US", "Washington"): "DC;Washington DC;Washington D.C.;Vaşington", ("US", "Philadelphia"): "Philly;Filadelfiya",
        ("US", "New Orleans"): "NOLA;La Nouvelle-Orléans;Nueva Orleans", ("MY", "Kuala Lumpur"): "KL", ("HK", "Hong Kong"): "HK;Hongkong", ("MX", "Mexico City"): "CDMX;Meksiko;Mexiko-Stadt;Mexico DF", ("VN", "Ho Chi Minh City"): "Saigon;Sài Gòn;HCMC;Ho Chi Minh;Saygon", ("VN", "Da Nang"): "Danang", ("VN", "Hoi An"): "Hoian", ("VN", "Hanoi"): "Ha Noi",
        ("IN", "Mumbai"): "Bombay;मुंबई;Bombai", ("IN", "Chennai"): "Madras", ("IN", "Kolkata"): "Calcutta;Kalkutta;কলকাতা", ("IN", "Varanasi"): "Benares;Banaras", ("IN", "Delhi"): "दिल्ली;Dehli", ("IN", "Bengaluru"): "Bangalore;Bangalor", ("IN", "Jaipur"): "Jaypur;जयपुर", ("IN", "Agra"): "आगरा",
        ("TR", "İstanbul"): "Constantinople;Konstantinopolis;Byzantium;Stambul;Stamboul;Istambul", ("TR", "İzmir"): "Smyrna", ("TR", "Trabzon"): "Trebizond", ("RU", "Saint Petersburg"): "Leningrad;Petrograd;Питер;Петербург;СПб;Petersburg", ("RU", "Volgograd"): "Stalingrad", ("MM", "Yangon"): "Rangoon;Rangun", ("ID", "Yogyakarta"): "Jogja;Jogjakarta;Yogya",
        ("ES", "Valencia"): "Valensiya", ("ES", "Córdoba"): "Kordoba;Kurtuba;Cordova", ("ES", "Granada"): "Grenada", ("CN", "Beijing"): "Peking;Pekin", ("CN", "Guangzhou"): "Canton;Kanton", ("CN", "Xi'an"): "Xian;Sian", ("TW", "Taipei"): "臺北;台北;Taipeh", ("UA", "Kyiv"): "Kiev;Kiew;Kief", ("UA", "Lviv"): "Lemberg;Lvov;Lwow", ("GE", "Tbilisi"): "Tiflis",
        ("PL", "Gdańsk"): "Danzig", ("PL", "Wrocław"): "Breslau", ("PL", "Kraków"): "Cracow;Krakow", ("EG", "Sharm el-Sheikh"): "Sharm;Şarm;Şarm El Şeyh;Sharm el Sheik;Шарм-эль-Шейх;Шарм", ("EG", "Hurghada"): "Hurgada", ("EG", "Luxor"): "Luksor;Louxor", ("PE", "Cusco"): "Cuzco;Kusko;Qosqo", ("CZ", "Prague"): "Praha", ("DK", "Copenhagen"): "Kobenhavn;Koebenhavn",
        ("SE", "Gothenburg"): "Goteborg", ("MA", "Marrakesh"): "Marrakech;Marakesh;Marakech;Marrakesch", ("MA", "Fez"): "Fes;Fas", ("IL", "Tel Aviv"): "Tel Aviv-Yafo;Tel-Aviv", ("SY", "Tadmur"): "Palmyra;Palmira", ("SA", "Mecca"): "Makkah;Mekka;Mekke-i Mükerreme", ("SA", "Medina"): "Madinah;Medine-i Münevvere", ("KH", "Siem Reap"): "Siem Reab;Siemreap",
        ("GR", "Heraklion"): "Iraklio;Kandiye", ("DE", "Rothenburg ob der Tauber"): "Rothenburg", ("GR", "Fira"): "Thira;Santorini", ("JP", "Tokyo"): "Tokio;Tokyo City", ("CH", "Zurich"): "Zuerich", ("AE", "Dubai"): "Dubay", ("MX", "Cancún"): "Cancun;Kankun", ("FR", "Nice"): "Nis;Nizza", ("FR", "Saint-Tropez"): "St Tropez"}
MINE = {None, "tr", "en", "de", "fr", "es", "it", "ru", "ar", "ja", "zh", "zh-Hans", "zh-Hant"}
WIDE = ("ko", "pt", "nl", "pl", "el", "he", "hi", "th", "uk", "fa")   # visitors of these languages have no interface of their own, but their names lead to the big towns


NICK = re.compile(r"(the|la|el|il|le|die|der|das|city of|ciudad|cidade|citt[àa]) ", re.I)


def aliases(c, common, rules, known):
    """other spellings, the most useful first"""
    w, has = c["w"], {fold(v) for v in [c["name"], *c["names"].values()]}; out = []
    def add(v, longest=28):
        v = re.sub(r"\s*\([^)]*\)", "", (v or "")).strip(" :;"); f = fold(v)
        if f and f not in has and 1 < len(v) <= longest and not re.search(r"[\t\n;,/]", v) and not re.search(r"\d", v): has.add(f); out.append(v)
    for n in dict.fromkeys([c["name"], c["names"].get("en", "")]):
        for v in MORE.get((c["cc"], n), "").split(";"): add(v)
    for v in c.get("alt", []): add(v, 60)
    most = len(out) + (22 if w >= 78 else 9 if w >= 60 else 4 if w >= 45 else 1 if w >= 33 else 0)
    said = [(q["variant"], q["language"], q["value"]) for q in rules or []]
    for kind in ("short", "alternate", "official"):
        for k, l, v in said:
            if k == kind and (l in (None, "en", "tr") or w >= 42 and l in MINE) and (len(v or "") > 2 or w >= 78) and len(out) < most:
                if kind == "official" and not v.startswith(c["name"] + " ") or NICK.match(v) and v.count(" ") > 1 and not NICK.match(c["name"]) or foreign(v) and any("A" <= x <= "z" for x in v): continue   # 'The City of Brotherly Love', two scripts in one name
                if fold(v) not in known: add(v)
    if w >= 60:
        for l in WIDE:
            if len(out) < most: add(common.get(l))
    return out
