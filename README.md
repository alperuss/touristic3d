# Touristic3D

Bir turistin gezi yerine nasıl gideceğini **3 boyutlu gerçek şehirde oynatarak** gösteren web uygulaması.
Dünyanın her yerinde çalışır: konumunu ve gideceğin yeri seçersin, uygulama sokakları, binaları, araziyi ve suyu açık
harita verisinden tarayıcında kurar; sonra yolculuğu baştan sona izlersin: durağa yürü, bekle, otobüse bin, in, yürümeye devam et.

- **Yollar:** yürüyüş, otobüs, tramvay, metro, tren, füniküler, vapur ve taksi. En hızlı, az yürüme, az aktarma, manzaralı ve yalnız yürüyüş seçenekleri.
- **Bakışlar:** üçüncü şahıs, birinci şahıs, kuş bakışı, otomatik film kamerası ve serbest gezinme.
- **Oynatma:** duraklat, ileri ve geri sar, 0,5–8 kat hız, adım adım yol tarifi.
- **Diller:** Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, İtalyanca, Rusça, Arapça, Japonca, Çince.

Sunucu ve API anahtarı gerekmez; derlenmiş klasör herhangi bir statik barındırmada çalışır.

## Çalıştırma

```bash
npm install
```
```bash
npm run dev
```

`http://127.0.0.1:5173/#41.0086,28.9802` gibi bir adres doğrudan o noktayı açar. `npm run build` yayınlanacak klasörü (`dist/`) üretir.

## Denetim

| Komut | Ne yapar |
|---|---|
| `npm run typecheck` | TypeScript denetimi |
| `npm test` | birim testleri |
| `npx tsx tools/check-trips.mts [şehir]` | gerçek şehirlerdeki yolculukları tarayıcısız oynatır; sıçrama, havada yürüme, açık kapıyla hareket gibi hataları arar |
| `node tools/app-shot.mjs <çıktı> "<adres>"` | uygulamayı başsız tarayıcıda açar, ekran görüntüsü alır |

## Bilinen sınırlar

- Hatlar OpenStreetMap'ten gelir. Bazı şehirlerde eksik ya da eskidir; orada yürüyüş ve taksi önerilir.
- Süreler ve bekleme süreleri **tahmindir**; canlı sefer bilgisi, ücret ve kapanış saati içermez.
- Binaların yerleşimi ve yüksekliği veriden, cepheleri ülkeye göre kurallardan gelir; fotoğraf gibi birebir değildir.

## Veri, lisanslar

| Kaynak | Kullanım | Lisans |
|---|---|---|
| © OpenStreetMap katkıcıları | sokaklar, binalar, duraklar, hatlar | ODbL 1.0 |
| Overture Maps Foundation | dünya haritası karoları | ODbL 1.0, CDLA Permissive 2.0, Apache 2.0, CC0 1.0 |
| Microsoft, Google, Esri, East Asian Buildings (doi:10.5281/zenodo.8174931), IGN España | ek bina çizimleri (Overture içinde) | ODbL 1.0, CC BY 4.0 |
| ESA WorldCover 2020 | arazi örtüsü (Overture içinde) | CC BY 4.0 |
| Terrain Tiles (AWS Open Data) | yükseklik | kaynak listesi uygulamadaki "Lisanslar" sayfasında |
| Wikidata | gezi yerlerinin adları ve bilinirliği | CC0 1.0 |
| Wikipedia | yer açıklamaları (açılınca yüklenir) | CC BY-SA 4.0 |

Bütün 3B modeller, dokular, simgeler ve sesler bu depodaki kodla üretilir. Marka, logo ve gerçek işletme adı kullanılmaz.
`public/world/` altındaki veri kümeleri OpenStreetMap'ten türetilmiştir ve ODbL 1.0 ile sunulur.
Kullanılan kütüphanelerin ve yazı tiplerinin lisans metinleri `public/licences.txt` dosyasındadır.

Mimari: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
