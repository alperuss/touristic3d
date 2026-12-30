"""What every guidebook has on its first pages, for towns where the open data alone gets the order wrong. Used by build_places.py.

One line each: lon lat, least fame (raw scale of sights.score), category, pattern of the local or English name within 500 m, then
optional names "en=...", "ja=..." and "wd=Q...". A line that matches nothing adds the place itself (needs name=...).
"""
import re
import numpy as np
import guidebook

ROWS = [l.split("|") for l in """
28.9767 41.0054|100|mosque|^Sultan ?ahmet Cam|en=Blue Mosque
28.9779 41.0084|86|building|Yerebatan|en=Basilica Cistern
28.9638 41.0162|88|mosque|Süleymaniye Cam|
29.0004 41.0392|86|palace|Dolmabahçe Saray|
29.0041 41.0211|82|tower|Kız Kulesi|en=Maiden's Tower
28.9711 41.0165|80|market|Mısır Çarşısı|en=Spice Bazaar
28.9795 41.0324|78|street|İstiklal|en=İstiklal Avenue
28.9731 41.0201|76|bridge|Galata Köprüsü|
28.9390 41.0312|76|mosque|Kariye|en=Chora Church (Kariye Mosque)
29.0268 41.0473|74|mosque|Mecidiye Cam|en=Ortaköy Mosque
34.8447 38.6400|78|museum|Göreme Açık Hava|en=Göreme Open Air Museum
34.8056 38.6303|64|castle|Uçhisar Kalesi|
35.4514 30.3221|88|monument|Khazneh|en=The Treasury (Al-Khazneh)
2.3352 48.8615|104|museum|Palais du Louvre|en=Louvre|de=Louvre|tr=Louvre|it=Louvre|es=Louvre|fr=Musée du Louvre|ru=Лувр|ar=متحف اللوفر|ja=ルーヴル美術館|zh=卢浮宫
2.2965 48.8733|84|street|Champs-Élysées|en=Champs-Élysées
2.3449 48.8554|84|church|Sainte-Chapelle|
2.3317 48.8720|82|theatre|Opéra Garnier|
12.4828 41.9061|84|other|Trinità dei Monti|en=Spanish Steps
12.4833 41.9009|94|monument|Fontana di Trevi|
-0.1246 51.5007|96|tower|Elizabeth Tower|en=Big Ben
-0.1286 51.5090|86|museum|^National Gallery|
-0.0994 51.5074|79|museum|^Tate Modern|
-0.1227 51.5120|78|market|Covent Garden|en=Covent Garden
-0.1196 51.5033|86|other|London Eye|
-74.0445 40.6892|100|monument|Statue of Liberty|
-74.0039 40.7480|80|park|High Line|en=The High Line
-74.0127 40.7115|84|museum|9/11 Memorial|
-73.9773 40.7526|80|building|Grand Central Terminal|
-73.9794 40.7590|78|viewpoint|Top of the Rock|
139.7964 35.7133|94|temple|浅草寺|en=Sensō-ji
139.6993 35.6764|90|temple|^明治神宮$|name=明治神宮|en=Meiji Shrine|wd=Q287165
139.7005 35.6595|86|square|渋谷スクランブル交差点|name=渋谷スクランブル交差点|en=Shibuya Crossing|tr=Shibuya Yaya Geçidi|de=Shibuya-Kreuzung|fr=Carrefour de Shibuya|es=Cruce de Shibuya|it=Incrocio di Shibuya|ru=Перекрёсток Сибуя|ar=تقاطع شيبويا|zh=涩谷十字路口
139.7705 35.6654|78|market|築地場外市場|en=Tsukiji Outer Market
139.7733 35.7153|82|park|上野.*公園|en=Ueno Park
139.7100 35.6852|78|park|新宿御苑|
139.7730 35.6995|74|street|^秋葉原電気街$|name=秋葉原電気街|en=Akihabara Electric Town|tr=Akihabara|de=Akihabara|fr=Akihabara|es=Akihabara|it=Akihabara|ru=Акихабара|ar=أكيهابارا|zh=秋叶原
31.2612 30.0478|80|market|خان الخليلي|en=Khan el-Khalili|tr=Han el-Halili|de=Chan el-Chalili|fr=Khan el-Khalili|es=Jan el-Jalili|it=Khan el-Khalili|ru=Хан эль-Халили|ja=ハーン・ハリーリ|zh=汗哈利利市场
31.2596 30.0291|80|mosque|محمد علي|
31.2496 30.0287|72|mosque|طولون|
31.1376 29.9753|92|monument|الهول|en=Great Sphinx of Giza
-43.2105 -22.9519|98|monument|Cristo Redentor|
-43.1810 -22.9757|84|beach|Praia de Copacabana|en=Copacabana Beach
-43.2051 -22.9873|78|beach|Praia de Ipanema|en=Ipanema Beach
-43.1796 -22.9155|78|monument|Escadaria Selar|en=Selarón Steps
-43.1562 -22.9495|90|nature|Pão de Açúcar|en=Sugarloaf Mountain
-43.1794 -22.8940|70|museum|Museu do Amanhã|
-43.2214 -22.9879|66|beach|Praia do Leblon|en=Leblon Beach
-43.2122 -22.9600|66|palace|Parque Lage|en=Parque Lage
151.2781 -33.8924|84|beach|Bondi Beach|
151.2087 -33.8599|78|other|^The Rocks$|name=The Rocks
151.2131 -33.8688|70|museum|^Art Gallery of|name=Art Gallery of New South Wales|zh=新南威尔士美术馆|ja=ニューサウスウェールズ州立美術館
151.2067 -33.8717|68|market|^Queen Victoria Building|name=Queen Victoria Building
151.2134 -33.8712|66|church|St Mary.s Cathedral|
151.2110 -33.8610|66|square|^Circular Quay$|name=Circular Quay
151.2089 -33.8705|66|tower|^Sydney Tower|
151.2164 -33.8642|72|park|Botanic Garden|
100.4930 13.7465|84|temple|พระเชตุพน|en=Wat Pho
100.4889 13.7437|86|temple|วัดอรุณ|en=Wat Arun
100.5067 13.7539|70|temple|บรมบรรพต|en=Golden Mount (Wat Saket)
100.5092 13.7400|74|street|^ถนนเยาวราช$|name=ถนนเยาวราช|en=Chinatown (Yaowarat Road)|tr=Çin Mahallesi (Yaowarat)|de=Chinatown (Yaowarat)|fr=Chinatown (Yaowarat)|es=Chinatown (Yaowarat)|it=Chinatown (Yaowarat)|ru=Чайнатаун (Яоварат)|ar=الحي الصيني (ياوارات)|ja=ヤワラート通り|zh=耀华力路（唐人街）
100.5104 13.7377|66|temple|วัดไตรมิตร|en=Wat Traimit (Golden Buddha)
100.5404 13.7443|66|temple|ท้าวมหาพรหม|en=Erawan Shrine
2.1744 41.4036|108|church|Sagrada|en=Sagrada Família
2.1763 41.3840|84|church|^Catedral de la Santa Creu|en=Barcelona Cathedral
2.1650 41.3917|88|building|Batlló|
2.1619 41.3954|86|building|Casa Milà|en=Casa Milà (La Pedrera)
2.1730 41.3810|84|street|^(La )?Rambla|en=La Rambla
2.1716 41.3817|78|market|Boqueria|en=La Boqueria Market
2.1745 41.3838|80|other|Gòtic|en=Gothic Quarter
14.4005 50.0905|92|castle|Pražský hrad|en=Prague Castle
14.4142 50.0754|72|building|Tančící dům|en=Dancing House
14.4173 50.0900|72|monument|židovský hřbitov|
-7.9863 31.6320|72|building|Ben Youssef|en=Ben Youssef Madrasa
-7.9890 31.6295|74|market|^Souks de Marrakech$|name=Souks de Marrakech|en=Souks of Marrakesh|tr=Marakeş Çarşıları|de=Souks von Marrakesch|es=Zocos de Marrakech|it=Suq di Marrakech|ru=Рынки Марракеша|ar=أسواق مراكش|ja=マラケシュのスーク|zh=马拉喀什露天市场
-7.9890 31.6310|60|park|Jardin Secret|name=Le Jardin Secret
-8.0033 31.6425|56|museum|Yves Saint Laurent|
-7.9793 31.6312|54|other|[Tt]anner|en=Tanneries
77.1854 28.5244|90|monument|Qut[au]?b Minar|en=Qutub Minar
77.2335 28.6507|82|mosque|Jama Masjid|
77.2774 28.6125|82|temple|Akshardham|en=Akshardham
77.2586 28.5534|84|temple|Lotus Temple|
77.2322 28.6560|78|market|Chandni Chowk|
77.2090 28.6264|66|temple|Bangla Sahib|en=Gurudwara Bangla Sahib
78.0421 27.1750|112|monument|Taj Mahal|en=Taj Mahal|tr=Tac Mahal
78.0420 27.1797|56|park|Mehtab Bagh|
77.9504 27.2204|60|monument|Akbar.s tomb|en=Akbar's Tomb
77.6656 27.0966|80|ruins|Fatehpur|en=Fatehpur Sikri
-99.1412 19.4352|88|theatre|^Palacio de Bellas Artes|en=Palacio de Bellas Artes
-99.1315 19.4349|84|ruins|^Templo Mayor|en=Templo Mayor
-99.1332 19.4326|84|square|Plaza de la Constituci|en=Zócalo
-99.1332 19.4345|86|church|^Catedral Metropolitana|en=Metropolitan Cathedral
-99.1624 19.3551|80|museum|Frida Kahlo|en=Frida Kahlo Museum
-99.1862 19.4260|94|museum|Nacional de Antropolog|en=National Museum of Anthropology
-99.1818 19.4205|82|castle|Castillo de Chapultepec|en=Chapultepec Castle
-99.2046 19.4408|68|museum|Museo Soumaya|
-99.1406 19.4339|66|tower|Torre Latinoamericana|name=Torre Latinoamericana
-99.0930 19.2690|78|nature|^Canales de Xochimilco$|name=Canales de Xochimilco|en=Canals of Xochimilco|tr=Xochimilco Kanalları|de=Kanäle von Xochimilco|fr=Canaux de Xochimilco|it=Canali di Xochimilco|ru=Каналы Сочимилько|ja=ソチミルコの運河|zh=霍奇米尔科运河
""".strip().split("\n")]
MUST = []
for pos, f, cat, rx, *names in ROWS:
    lon, lat = map(float, pos.split()); kv = dict(x.split("=", 1) for x in names if x); MUST.append((lon, lat, float(f), cat, re.compile(rx), kv.pop("name", None), kv.pop("wd", None), kv))


def match(c, km):
    """[(line, place or None)]"""
    out = []
    for m in MUST:
        near = [p for p in c if abs(p["lat"] - m[1]) < 0.01 and abs(p["lon"] - m[0]) < 0.01 and p["cat"] not in ("station", "airport", "pier") and km(m[0], m[1], p["lon"], p["lat"]) < 0.5 and (m[4].search(p["name"]) or m[4].search(p["names"].get("en", "")))]
        out.append((m, max(near, key=lambda p: p["f"], default=None)))
    return out


def towns():
    """[(town, lat, lon, [(raw fame, names to look for, category or None, (lat, lon) or None, Turkish name or None)], in Turkey)]"""
    out = []
    for l, home in [(l, False) for l in guidebook.TOWNS.strip().split("\n")] + [(l, True) for l in guidebook.TURKEY.strip().split("\n")]:
        head, top, items = l.split("|"); *name, lat, lon = head.split(); T = []
        for i, x in enumerate(items.split(";")):
            pos = re.search(r"@(-?[\d.]+),(-?[\d.]+)", x); x = re.sub(r"@-?[\d.]+,-?[\d.]+", "", x); x, _, cat = x.partition(":"); tr, eq, x = x.partition("=") if home else ("", "", x); tr = tr or None; names = x.split("/") if eq or not home else [tr]
            T.append((float(top) - 2.2 * i, names + ([tr] if eq and tr not in names else []), cat or None, (float(pos[1]), float(pos[2])) if pos else None, tr))
        out.append((" ".join(name), float(lat), float(lon), T, home))
    return out


NOSPACE = re.compile(r"[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u2e80-\u9fff]")          # scripts that do not separate words
ODD = re.compile(r"Bells of Happiness|Berlin Wall (segment|piece|section)|(segment|piece) of (the )?Berlin Wall|^(Feodor Chaliapin|Matteo Ricci)$|^(historic|old) cent(re|er) of\b|^centro hist[oó]rico\b", re.I)


def guide(c, fold, km, hubs, radius=18):
    """Gives the sights of guidebook.py their rank. Everything else in those towns stays behind the best of them: fame from translations alone is easily won by an odd modern monument."""
    lon, lat = np.array([p["lon"] for p in c]), np.array([p["lat"] for p in c]); found = lost = added = 0; keys = {}; taken = set()
    for town, la, lo, items, home in towns():
        near = np.flatnonzero((abs(lat - la) < .5) & (abs(lon - lo) < .5 / np.cos(np.radians(la)))); dist = km(lo, la, lon[near], lat[near]); mine = set(); miss = []
        for f, names, cat, pos, tr in items:
            q = [fold(n) for n in names]; best = None
            for i, d in zip(near.tolist(), (dist if not pos else km(pos[1], pos[0], lon[near], lat[near])).tolist()):
                if d > (1.5 if pos else radius) or i in taken: continue
                p = c[i]; K = keys.get(i)
                if K is None: K = keys[i] = {fold(v) for v in (p["name"], *p["names"].values(), *p["alt"])} - {""}
                s = max((40 - 2 * n if k == v else 22 - n if k.startswith(v + " ") or k.endswith(" " + v) else 0 if pos else 12 - n if len(v) > 4 and f" {v} " in f" {k} " else 10 - n if len(v) > 1 and NOSPACE.match(v) and v in k else 0 for n, v in enumerate(q) for k in K), default=0)
                if not s: continue
                sure = s > 15                                   # the name itself, not only a word of it
                s += .4 * min(p["f"], 90) - (6 if pos else .9) * d + (9 if p["cat"] == cat else 0) - (30 if p["cat"] in hubs else 0) - (14 if p["cat"] == "nature" and cat not in ("nature", None) else 0) - (30 if p["cat"] == "stadium" != cat else 0)      # the stadium of Ölüdeniz is not its beach
                if s > 6 and (best is None or s > best[0]): best = (s, i, sure)
            if best:
                p = c[best[1]]; p["f"] = f; p["hand"] = True; mine.add(best[1]); taken.add(best[1]); found += 1
                if cat: p["cat"] = cat
                elif p["cat"] in hubs or p["cat"] == "hotel": p["cat"] = "other"
                old = p["names"].get("en", "")
                if best[2] and (old or p["name"])[:1].islower(): p["names"]["en"] = old = names[0]                    # "gion"
                if best[2] and fold(old or p["name"]) != fold(names[0]) or not old and p["name"] != p["name"].encode("latin-1", "ignore").decode("latin-1"):
                    if old and old not in p["alt"]: p["alt"].insert(0, old)
                    if fold(names[0]) == fold(p["name"]): p["names"].pop("en", None)
                    else: p["names"]["en"] = names[0]
                if home:                                        # the Turkish name of the book instead of what mappers and Wikidata wrote
                    for v in (p["name"], p["names"].get("tr")):
                        if v and v != tr and v not in p["alt"]: p["alt"].insert(0, v)
                    p["name"] = tr; p["names"].pop("tr", None); p["names"].pop("en", None)
                    if names[0] != tr: p["names"]["en"] = names[0]
            elif pos: c.append(dict(name=tr or names[0], names={"en": names[0]} if tr and names[0] != tr else {}, L=0, cat=cat or "other", wd=None, lon=pos[1], lat=pos[0], size=0, h=0, f=f, t=0, see=True, src="m", cls=None, hand=True, alt=[n for n in names[1:] if n != tr])); added += 1
            else: miss.append(names[0]); lost += 1
        low = items[-1][0]
        for i, d in zip(near.tolist(), dist.tolist()):
            if d < 12 and i not in taken and c[i]["cat"] not in hubs and fold(town) in (fold(c[i]["name"]), fold(c[i]["names"].get("en", ""))): c[i]["f"] = min(c[i]["f"], 24)      # the town itself is no sight in the town
        for i, d in zip(near.tolist(), dist.tolist()):
            if i not in taken and d < 14 and c[i]["f"] > low and c[i]["cat"] not in hubs: c[i]["f"] = low + .35 * (c[i]["f"] - low)
        if miss: print(f"guidebook: {town}: not in the data:", "; ".join(miss))
    for p in c:
        if p["f"] > 24 and (ODD.search(p["name"]) or ODD.search(p["names"].get("en", ""))): p["f"] = 24          # curiosities with many translations
    print("guidebook: found", found, "added", added, "missing", lost)
