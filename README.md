# Touristic3D

**Aç ve dene / Try it: https://alperuss.github.io/touristic3d/**

[Türkçe](#türkçe) · [English](#english)

![Sultanahmet'ten Galata Kulesi'ne giden yol, 3D İstanbul maketinde kuş bakışı: numaralı duraklar ve sokak adları / The way from the Blue Mosque to Galata Tower seen from above in a 3D model of Istanbul, with numbered stops and street names](public/og.jpg)

<sub>Uygulamadan bir görüntü / A picture from the app. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.</sub>

## Türkçe

Bir turistin gezi yerine nasıl gideceğini, gerçek şehrin 3 boyutlu maketinde **kuş bakışı kısa bir filmle** gösteren web uygulaması.
Dünyanın her yerinde çalışır: bulunduğun yeri ve gideceğin yeri seçersin, yolun tamamı yarım dakikada yukarıdan önünden geçer. Sokak adları haritada yazar,
binilecek ve inilecek yerler numaralıdır, her adım bir cümleyle söylenir: şu durağa yürü, şu hatta bin, şurada in. “Yakından gör” seni sokağa indirir ve aynı yolu yürüyerek gezdirir.
Uygulama sokakları, binaları, araziyi ve suyu açık harita verisinden doğrudan tarayıcında, sade ve açık renkli bir maket olarak kurar.

- **Yollar:** yürüyüş, otobüs, troleybüs, tramvay, metro, monoray, tren, füniküler, vapur ve taksi. En hızlı, az yürüyüş, en az aktarma, manzaralı ve yalnız yürüyüş seçenekleri.
- **Film:** yol seçilince kendiliğinden başlar; duraklat, bir adıma dokunup oraya atla, haritayı elinle gez, sonra yola dön. Filmdeki numaralar, haritadaki iğneler ve adım adım tarif aynıdır; tarif yazdırılabilir.
- **Yakından gör:** aynı yolculuk sokakta: durağa yürü, bekle, bin, in. 3. şahıs, 1. şahıs, sinema kamerası ve serbest gezinme, 0,5–8 kat hız.
- **Herkes için:** klavyeyle kullanılır, ekran okuyucu her adımı söyler, cihazında hareket azaltılmışsa film durgun resimler halinde ilerler.
- **Diller:** Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, İtalyanca, Rusça, Arapça, Japonca, Çince.

Sunucu ve API anahtarı gerekmez; derlenmiş klasör herhangi bir statik barındırmada, alt klasörde de çalışır.

### Bilinen sınırlar

- Hatlar OpenStreetMap'ten gelir. Bazı şehirlerde eksik ya da eskidir; orada yürüyüş ve taksi önerilir.
- Süreler ve bekleme süreleri **tahmindir**; canlı sefer bilgisi, ücret ve kapanış saati içermez. Önemli bir yolculuktan önce işletmeciye danış.
- Binaların yerleşimi ve yüksekliği veriden, renkleri, çatıları ve pencereleri ülkeye göre kurallardan gelir; görüntü bir makettir, fotoğraf değildir.
- WebGL 2 destekleyen güncel bir tarayıcı ve internet bağlantısı gerekir. Harita canlı indirilir: mobil hatta veri harcar, zayıf cihazda büyük şehirler yavaş açılır.

### Gizlilik

Çerez, üyelik, reklam, ziyaretçi sayacı ve izleme yoktur. Ayarlar ve yüklenmiş harita parçaları yalnızca tarayıcında saklanır.
Konumun yalnızca “Konumumu kullan” düğmesine dokunduğunda sorulur; tam konumun cihazında kalır ve paylaşılan adrese yalnızca yaklaşık olarak (1 km) yazılır.
Tarayıcın şu sunuculara bağlanır; bunlar her internet sitesinde olduğu gibi IP adresini ve neyin istendiğini görür:

| Sunucu | Neden |
|---|---|
| `alperuss.github.io` (GitHub Pages) | uygulamanın kendisi, hat ve gezi yeri verisi |
| `overturemaps-extras-us-west-2.s3.amazonaws.com` (AWS) | baktığın bölgenin haritası |
| `s3.amazonaws.com` (AWS) | baktığın bölgenin yükseklikleri |
| `www.wikidata.org`, `<dil>.wikipedia.org` | bir gezi yerini açtığında kısa açıklaması |

### Çalıştırma

Node.js 22.12 veya daha yenisi gerekir.

```bash
npm install
npm run dev
```

`http://127.0.0.1:5173/#41.0086,28.9802` gibi bir adres doğrudan o noktayı açar. `npm run build` yayınlanacak klasörü (`dist/`) üretir, `tools/publish-pages.sh` onu GitHub Pages'e koyar.

| Komut | Ne yapar |
|---|---|
| `npm run typecheck` | TypeScript denetimi |
| `npm test` | birim testleri |
| `npx tsx tools/check-trips.mts [şehir]` | gerçek şehirlerdeki yolculukları tarayıcısız oynatır; sıçrama, havada yürüme, açık kapıyla hareket gibi hataları arar |
| `npx tsx tools/check-routes.mts [ad]` | önerilen yolları, orada yaşayan birinin seçeceği yolla karşılaştırır |
| `npx tsx tools/check-search.mts [metin]` | yazılan adın doğru şehre götürüp götürmediğine bakar |
| `node tools/app-shot.mjs <çıktı> "<adres>"` | uygulamayı başsız tarayıcıda açar, ekran görüntüsü alır (Playwright ayrıca kurulmalıdır) |

Mimari (İngilizce): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

### Kod ve lisans

**Kod okunmak üzere herkese açıktır, ancak yeniden kullanım lisansı verilmemiştir:** kopyalamak, değiştirmek, dağıtmak veya başka bir üründe kullanmak için hak sahibinin izni gerekir (GitHub'ın kendi koşullarının tanıdığı görüntüleme ve çatallama hakkı saklıdır). Şunlar bunun dışındadır:

- `public/world/` altındaki veri [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) ile sunulur; kaynaklar, tarihler ve koşullar [public/world/LICENSE.txt](public/world/LICENSE.txt) dosyasındadır.
- Kütüphaneler ve yazı tipleri kendi lisanslarıyla gelir: [public/licences.txt](public/licences.txt).

Bütün 3B modeller, simgeler ve sesler bu depodaki kodla üretilir; logo, marka rengi ve gerçek dükkân adı kullanılmaz. Durak, hat ve yer adları harita verisinden gelen bilgilerdir.
Touristic3D bağımsızdır; hiçbir ulaşım işletmesi, belediye veya gezi yeriyle bağlantısı yoktur. Kaynakların tablosu: [Data sources](#data-sources).

## English

A web app that shows a tourist how to get to a sight as **a short film from above, in a 3D model of the real city**, anywhere in the world.
Pick where you are and where you want to go, and the whole way passes below you in half a minute. Street names are written on the map, the places to get on and off carry numbers,
and every step is one sentence: walk to this stop, take this line, get off there. "Look closer" takes you down into the street to walk the same way.
The app builds the streets, buildings, hills and water in your browser from open map data, as a clean, light site model.

- **Ways:** on foot, bus, trolleybus, tram, metro, monorail, train, funicular, ferry and taxi; fastest, less walking, fewest changes, scenic, walking only.
- **The film:** starts by itself once a way is chosen; pause it, tap a step to jump there, move the map by hand and go back to the way. The numbers in the film, the pins on the map and the written steps are the same; the steps can be printed.
- **Look closer:** the same trip in the street: walk to the stop, wait, get on, get off. Cameras: Follow, My eyes, Film (automatic) and Free; 0.5 to 8 times the speed.
- **For everyone:** works with the keyboard, a screen reader says every step, and with reduced motion the film is a row of still pictures.
- **Languages:** Turkish, English, German, French, Spanish, Italian, Russian, Arabic, Japanese, Chinese.

**Known limits.** Lines come from OpenStreetMap and are incomplete or out of date in some cities; there you get the walk and a taxi.
Travel and waiting times are **estimates**: no live departures, fares or closing times. Position and height of buildings come from the data,
their colours, roofs and windows from rules per country: it is a model, not a photograph. You need a current browser with WebGL 2 and a connection; the map is downloaded live.

**Privacy.** No cookies, accounts, advertising, visitor counting or tracking. Settings and loaded map parts stay in your browser. Your location is
asked for only when you tap "Use my location"; the exact position stays on your device, and an address you share holds it only roughly (1 km).
The browser contacts the servers in the [table above](#gizlilik), and they see your IP address and what is requested: GitHub Pages (the app, lines and sights),
two public buckets on Amazon S3 (map and heights) and, when you open a sight, Wikidata and Wikipedia (its description).

**Run it.** Node.js 22.12 or newer, then `npm install` and `npm run dev`. `npm run build` writes the static site to `dist/`; it works from any folder of any web server.
How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Licence.** The code is public to read, but **no licence to reuse it is given**: copying, changing, distributing or using it in another product needs the
permission of the owner (apart from viewing and forking on GitHub, which GitHub's own terms allow). Two parts are different: the data in `public/world/` is offered under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
(see [public/world/LICENSE.txt](public/world/LICENSE.txt)), and libraries and fonts keep their own licences ([public/licences.txt](public/licences.txt)).
All 3D models, icons and sounds are made by the code in this repository, without logos, brand liveries or real shop names.
Names of stops, lines and places are facts from the map data. Touristic3D is not connected with any transport operator, city or sight.

### Data sources

| Source | Used for | Licence |
|---|---|---|
| [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | streets, buildings, stops, lines | ODbL 1.0 |
| [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) | tiles of the world map, towns, sights | ODbL 1.0; places: CDLA Permissive 2.0, Apache 2.0 (Foursquare), CC0 1.0 |
| Microsoft, Google, Esri Community Maps, East Asian Buildings (doi:10.5281/zenodo.8174931), IGN España, City of Vancouver | more building outlines (in Overture Maps) | ODbL 1.0, CC BY 4.0, Open Government Licence – Vancouver |
| © ESA WorldCover project 2020 / Contains modified Copernicus Sentinel data (2020) processed by ESA WorldCover consortium | land cover (in Overture Maps) | CC BY 4.0 |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, AWS Open Data) | heights | [credits per country](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), in full in the app |
| [Wikidata](https://www.wikidata.org/) | names and fame of sights | CC0 1.0 |
| [Wikipedia](https://www.wikipedia.org/) | descriptions, loaded when a sight is opened | CC BY-SA 4.0 |

The complete list is in the app under "About and licences".
