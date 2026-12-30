import type { Dict } from './types';
export const tr: Dict = {
  close: 'Kapat', back: 'Geri', cancel: 'Vazgeç', retry: 'Yeniden dene', settings: 'Ayarlar', about: 'Hakkında ve lisanslar', skip: 'Aramaya geç',
  north: 'K', south: 'G', east: 'D', west: 'B',

  tagline: 'Yola çıkmadan önce yolu gör', demoTitle: 'Ya da hemen bir yolculuk izle',

  landTitle: 'Nereye gidiyorsun?',
  landSub: 'Bir şehir seç, bir yer seç; yola çıkmadan bütün yolu 3D olarak yürü: kaldırım, durak, yolculuk, son köşe.',
  cityLabel: 'Şehir veya kasaba', cityPh: 'Şehir veya kasaba ara', cityNone: '“{q}” adında bir yer bulunamadı.', cityErr: 'Şehir araması şu anda yanıt vermiyor.',
  packNote: 'Bu önizlemede {n} şehir var. Tam sürüm dünyanın her yerinde çalışır.',
  useLocation: 'Konumumu kullan', locating: 'Konumun bulunuyor…', popular: 'Sık gidilenler', backTo: '{city} haritasına dön',
  settingUp: '{city} hazırlanıyor', buildingHere: 'Çevren hazırlanıyor',
  stData: 'Harita verisi', stWorld: 'Sokaklar ve binalar', stTransit: 'Duraklar ve hatlar', stFinish: 'Son dokunuşlar', stReady: 'Hazır',
  buildNote: 'Şehir, açık harita verisinden doğrudan senin cihazında kuruluyor. Büyük şehirler biraz daha uzun sürer.',
  problemTitle: 'Oraya ulaşamadık', problemOffline: 'İnternet bağlantısı yok gibi görünüyor. Harita verisi canlı yüklendiği için bağlantı gerekiyor.',
  problemWebgl: 'Bu tarayıcı 3D grafik (WebGL 2) gösteremiyor. Chrome, Edge, Firefox veya Safari’nin güncel bir sürümünü dene.',
  problemLoad: 'Dünyanın bu bölümü yüklenemedi. Birazdan yeniden dene.', otherCity: 'Başka şehir seç',

  changeCity: 'Şehri değiştir', openCountry: 'Kırsal alan', fromLabel: 'Neredesin?', toLabel: 'Nereye gitmek istersin?',
  swap: 'Başlangıç ile varışı değiştir', clear: 'Temizle', pickMap: 'Haritadan seç', pickHint: 'Haritada bir yere dokun', myLocation: 'Konumum', mapPoint: 'Haritadaki nokta',
  noMatch: 'Yakında “{q}” adında bir yer yok.', searchErr: 'Arama yanıt vermedi.', grpSights: 'Gezilecek yerler', grpStops: 'Duraklar', grpStreets: 'Sokaklar', suggestions: 'Öneriler',
  sightsIn: '{city}: görmeden dönme', sightsHere: 'Buralarda görmeden dönme', noSights: 'Burada kayıtlı, bilinen bir gezi yeri yok. Yine de sokak arayabilir ya da haritadan nokta seçebilirsin.',
  noSightsCat: 'Burada bu türden bir yer yok.', showWays: 'Yolları göster', panelMore: 'Paneli büyüt', panelLess: 'Paneli küçült',
  takeMe: 'Beni götür', startHere: 'Buradan başla', lookAt: 'Yakından bak', localSigns: 'Tabelalarda', rankIn: '{city}: {n}. sırada', heightM: 'Yüksekliği {n}', distFrom: 'Başlangıç noktana {d}',
  descLoading: 'Açıklama yükleniyor', descNone: 'Şu anda gösterilecek bir açıklama yok.', source: 'Kaynak', linesHere: 'Bu duraktan geçen hatlar',

  cAll: 'Hepsi', gWorship: 'İbadet', gHistory: 'Tarih', gMuseum: 'Müze', gViews: 'Manzara', gNature: 'Doğa', gCity: 'Şehir hayatı', gTravel: 'İstasyon', gOther: 'Diğer',
  mosque: 'Cami', church: 'Kilise', temple: 'Tapınak', palace: 'Saray', castle: 'Kale', museum: 'Müze', tower: 'Kule', monument: 'Anıt', market: 'Çarşı', square: 'Meydan',
  bridge: 'Köprü', park: 'Park', viewpoint: 'Seyir noktası', beach: 'Plaj', street: 'Cadde', stadium: 'Stadyum', theatre: 'Tiyatro', zoo: 'Hayvanat bahçesi', ruins: 'Antik alan', station: 'İstasyon',
  airport: 'Havalimanı', pier: 'İskele', hotel: 'Otel', building: 'Bina', nature: 'Doğa', other: 'Gezi yeri',

  waysTitle: 'Gidiş yolları', searching: 'En iyi yollar aranıyor…', noRoutes: 'Bu iki nokta arasında yol bulunamadı. Sokağa daha yakın bir başlangıç noktası dene.',
  noTransit: 'Bu bölge için henüz açık toplu taşıma verisi yok; o yüzden yürüyüşü ve taksiyi gösteriyoruz.',
  fewTransit: 'Bu şehrin toplu taşıma verisi henüz eksik. Yerinde buradakinden daha çok hat bulabilirsin.', goneTaxi: 'Taksiyi listeden çıkardık: haritamızda bu iki yeri birbirine bağlayan bir yol yok. Arada deniz olabilir ya da harita verisi eksik olabilir.', goneTrip: 'Bu yolculuğu listeden çıkardık: yolun bir bölümü haritamızda eksik. Listedeki başka bir yolu ya da başka bir başlangıç noktasını dene.', stopPlain: 'Durak',
  fastest: 'En hızlı', fastestPublic: 'Toplu taşımayla en hızlı', orderTaxi: 'En rahat yol başta, taksi en sonda', orderEasy: 'En rahat yol başta', lessWalking: 'Az yürüyüş', fewestTransfers: 'En az aktarma', scenic: 'Manzaralı', walkOnly: 'Yürüyerek', rail: 'Raylı sistemle', busTag: 'Otobüsle', ferryTag: 'Vapurla', taxiTag: 'Taksi', lastByCable: 'son bölüm teleferikle, {d}',
  onFoot: '{d} yürüyüş', uphill: '{n} tırmanış', transfersN: { other: '{n} aktarma' }, direct: 'Aktarmasız',
  playTrip: 'Yolculuğu oynat', details: 'Ayrıntılar', wait: '{t} bekleme', approx: 'yaklaşık', circa: 'yaklaşık', towards: '{h} yönü', walkTo: 'Şuraya yürü: {n}', getOn: 'Biniş: {n}', getOff: 'İniş: {n}', stopsN: { other: '{n} durak' },
  via: '{s} üzerinden', estimate: 'Süreler ve sefer aralıkları tahminidir, canlı tarife değildir.', start: 'Başlangıç', destination: 'Varış',
  mWalk: 'Yürüyüş', mBus: 'Otobüs', mTrolleybus: 'Troleybüs', mTram: 'Tramvay', mMetro: 'Metro', mRail: 'Tren', mFunicular: 'Füniküler', mMonorail: 'Monoray', mFerry: 'Vapur', mTaxi: 'Taksi',

  goStart: 'Yola çık', goStraight: 'Düz devam et', goLeft: 'Sola dön', goRight: 'Sağa dön', goSlightLeft: 'Soldan devam et', goSlightRight: 'Sağdan devam et', goCross: 'Karşıya geç',
  goStairsUp: 'Merdivenden çık', goStairsDown: 'Merdivenden in', goBridge: 'Köprüden geç', goUnderpass: 'Alt geçitten geç', goArrive: 'Geldin', goStop: 'Durağa yürü',
  inD: '{d} sonra', onStreet: '{s}', waitFor: 'Burada bekle', arrivesIn: '{t} içinde geliyor', arrivesAbout: 'yaklaşık {t} içinde geliyor', boardNow: 'Bin', alightNow: 'Burada in', rideUntil: 'İneceğin durak: {n}', nextIsYours: 'Sonraki durakta in',
  gate: 'Turnikede kartını okut', descend: 'Perona in', ascend: 'Sokağa çık', taxiWait: 'Taksin geliyor', nextStop: 'Sıradaki durak', yourStop: 'Senin durağın', stopsLeft: { other: 'durak kaldı' },

  play: 'Oynat', pause: 'Duraklat', prevLeg: 'Önceki bölüm', nextLeg: 'Sonraki bölüm', speed: 'Hız', timeline: 'Yolculuğun zaman çizgisi', camera: 'Kamera', camTps: '3. şahıs', camFps: '1. şahıs', camBird: 'Kuş bakışı', camCinema: 'Sinema', camFree: 'Serbest',
  dayTime: 'Günün saati', soundOn: 'Ses açık', soundOff: 'Ses kapalı', exit: 'Yolculuğu bitir', recenter: 'Yolcuya dön', ofTotal: '{a} / {b}', legN: 'Bölüm {n} / {m}', tip: 'Bilmekte fayda var',

  tipPayRide: 'Kartını ya da bozuk parayı hazırla, durağa az kaldı.', tipPayRail: 'Biletini turnikeye gelmeden al ya da kartına yükleme yap.',
  tipSideRight: 'Burada trafik sağdan akar. {m} solundan gelecek.', tipSideLeft: 'Burada trafik soldan akar. {m} sağından gelecek.', tipWave: 'Otobüs yaklaşınca el kaldır ki şoför dursun.',
  tipLookLeft: 'Önce sola, sonra sağa bak.', tipLookRight: 'Önce sağa bak: burada trafik soldan akar.', tipSignal: 'Yeşili bekle, yine de iki yana bak.',
  tipFrontDoor: 'Ön kapıdan bin, kartını orada okut.', tipLetOut: 'Önce inenleri bekle, sonra bin.', tipGateKeep: 'Biletini atma, çıkışta yeniden gerekebilir.',
  tipEscRight: 'Yürüyen merdivende sağda dur, sol taraf yürüyenlerin.', tipEscLeft: 'Burada yürüyen merdivende solda durulur, sağ taraf yürüyenlerin.',
  tipHold: 'Bir yere tutun, kalkarken sarsar.', tipPress: 'Sonraki durak senin: şimdi düğmeye bas.', tipRearDoor: 'Orta ya da arka kapıdan in.', tipDoorSide: 'Kapıya yaklaş, sonraki durak senin.',
  tipFerry: 'En güzel manzara açık güvertede. Rüzgâra karşı bir hırka al.', tipFunicular: 'En geniş manzara vagonun ucunda.', tipWindow: 'Pencereden dışarı bak, yolun en güzel yeri burası.', tipExitSigns: 'Gideceğin sokağın adını taşıyan çıkış tabelasını izle.',
  tipTaxiMeter: 'Yola çıkarken taksimetrenin açık olduğuna bak.', tipTaxiShow: 'Şoföre bunu göster: {n}', tipWorship: 'Burası bir ibadet yeri: omuz ve dizler kapalı olsun, sessiz ol.', tipMosque: 'Camiye girerken ayakkabını çıkar; omuz ve dizler kapalı olsun, kadınlar başörtüsü takar.',

  arrived: 'Vardın', stamp: 'VARDIN', recapTime: 'Yol süresi', recapWalk: 'Yürüyüş', recapClimb: 'Yokuş', recapStops: 'Geçilen durak', wayBack: 'Dönüş yolu', anotherPlace: 'Başka yer', playAgain: 'Yeniden oynat',

  language: 'Dil', quality: 'Görüntü kalitesi', qAuto: 'Otomatik', qLow: 'Düşük', qMedium: 'Orta', qHigh: 'Yüksek', qUltra: 'En yüksek', qNote: 'Otomatik, cihazının hızına göre ayarlar.',
  labels: '3D görünümde adlar', labelsNote: 'Gezi yerleri, duraklar ve sokaklar', sound: 'Ses', soundNote: 'Sokak, araçlar, anonslar', keys: 'Klavye',
  kPlay: 'Oynat veya duraklat', kSeek: '10 saniye geri veya ileri', kLeg: 'Önceki veya sonraki bölüm', kCamera: 'Kamerayı değiştir', kSound: 'Ses', kEsc: 'Kapat veya geri dön', space: 'Boşluk',

  abIntro: 'Touristic3D, dünyanın herhangi bir yerinde, gerçek şehrin 3D modelinde bir yolculuğun provasını yapar. Model, açık harita verisinden canlı olarak senin cihazında kurulur.',
  abOwn: 'Bütün şekiller, araçlar, insanlar, dokular, simgeler ve sesler bu uygulama için üretildi. Fotoğraf, uydu görüntüsü, marka renkleri veya logo kullanılmaz.',
  abEst: 'Yol süreleri, bekleme süreleri ve sefer aralıkları tahminidir; canlı değildir. Önemli bir yolculuktan önce işletmeciye danış.',
  abAff: 'Touristic3D bağımsızdır. Hiçbir ulaşım işletmesi, belediye veya gezi yeriyle bağlantısı yoktur; adlar ve hat numaraları yalnızca yolunu bulman içindir.',
  abPrivacy: 'Konumun yalnızca “Konumumu kullan” düğmesine dokunduğunda sorulur.',
  abMap: 'Harita', abHeights: 'Yükseklikler', abSights: 'Gezi yerleri ve açıklamalar', abSoftware: 'Yazılım', abFonts: 'Yazı tipleri', abLicence: 'Lisans', abDates: 'Veri tarihi: {d}', abExtra: 'Bu bölgedeki ek kaynaklar',
  srcOsm: 'Sokaklar, binalar, arazi kullanımı, toplu taşıma hatları ve duraklar', srcOverture: 'Birleştirilmiş dünya haritası: binalar, sokaklar, su, yerler', srcFootprints: 'Ek bina çizimleri, Overture Maps içinde', srcCover: 'Haritalanmış alanların dışındaki orman, çayır, tarla ve çöl', srcTerrain: 'Birçok kamu ölçümünden derlenen yükseklik verisi',
  srcWikidata: 'Gezi yerlerinin adları ve bilinirliği', srcWikipedia: 'Açıklamalar, bir yeri açtığında yüklenir', srcFonts: 'Bu uygulamanın yazıları', srcLib: 'Açık kaynak kütüphaneler',

  hintDrag: 'Etrafa bakmak için sürükle', hintFree: 'Dönmek için sürükle, ilerlemek için iki parmak ya da tekerlek', hintLocation: 'Konumun alınamadı. Başlangıcı haritadan seçebilirsin.', hintFar: 'Bu iki nokta birbirinden çok uzak. Aynı şehirde bir başlangıç seç.',
  hintSlow: 'Hareket akıcı kalsın diye görüntü kalitesi düşürüldü.', hintBuilding: 'Bu sokak hâlâ kuruluyor…', hintPicked: 'Nokta seçildi',
};
