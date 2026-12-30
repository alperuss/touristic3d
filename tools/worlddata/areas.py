"""Places that visitors type first although they are no towns: islands, regions, natural and ancient sites, quarters. Used by build_places.py.

One line per place: English name | country | latitude longitude of the point where a visitor would start | weight (like the towns: Paris 97, Nice 67, a village 30) | the town there |
names that differ in tr= de= fr= es= it= | Russian | Arabic | Japanese | Chinese | other spellings people type, separated by ;
An empty last-but-n field means "not known": the English name is shown. The famous sights (Eiffel Tower, Petra, Angkor Wat ...) are found through places/top.bin; here stand only those
that need another start point, more languages or other spellings.
"""
TABLE = """
# --- Greece, Cyprus, Croatia, Adriatic
Santorini|GR|36.4166 25.4324|84|Fira|fr=Santorin;de=Santorin|Санторини|سانتوريني|サントリーニ島|圣托里尼|Santorin;Thira;Thera;Σαντορίνη;Θήρα;Oia;圣托里尼岛;サントリーニ
Mykonos|GR|37.4467 25.3289|76|Chora|tr=Mikonos;es=Miconos;it=Mykonos|Миконос|ميكونوس|ミコノス島|米科诺斯|Μύκονος;Miconos;Mikonos
Crete|GR|35.3387 25.1442|80|Heraklion|tr=Girit;de=Kreta;fr=Crète;es=Creta;it=Creta|Крит|كريت|クレタ島|克里特岛|Kriti;Κρήτη;Kreta
Rhodes|GR|36.4437 28.2265|66|Rhodes Old Town|tr=Rodos;de=Rhodos;es=Rodas;it=Rodi|Родос|رودس|ロードス島|罗得岛|Rhodos;Ρόδος
Corfu|GR|39.6243 19.9217|66|Corfu Town|tr=Korfu;de=Korfu;fr=Corfou;es=Corfú;it=Corfù|Корфу|كورفو|コルフ島|科孚岛|Kerkyra;Κέρκυρα;Korfu
Lesbos|GR|39.1050 26.5550|58|Mytilene|tr=Midilli;es=Lesbos;it=Lesbo|Лесбос|لسبوس|レスボス島|莱斯沃斯岛|Lesvos;Λέσβος
Kefalonia|GR|38.1754 20.4890|56|Argostoli|tr=Kefalonya;fr=Céphalonie;es=Cefalonia;it=Cefalonia|Кефалония|كيفالونيا|ケファロニア島|凯法利尼亚岛|Cephalonia;Κεφαλονιά
Zakynthos|GR|37.7870 20.8999|60|Zakynthos Town|tr=Zakintos;fr=Zante;es=Zante;it=Zante|Закинф|زاكينثوس|ザキントス島|扎金索斯岛|Zante;Ζάκυνθος
Paros|GR|37.0856 25.1500|58|Parikia|tr=Paros|Парос|باروس|パロス島|帕罗斯岛|Πάρος
Naxos|GR|37.1045 25.3760|58|Naxos Town|tr=Nakşa|Наксос|ناكسوس|ナクソス島|纳克索斯岛|Νάξος
Milos|GR|36.7440 24.4270|56|Plaka|es=Milo;it=Milo|Милос|ميلوس|ミロス島|米洛斯岛|Μήλος
Skiathos|GR|39.1626 23.4905|50|Skiathos Town||Скиатос|سكياثوس|スキアトス島|斯基亚索斯岛|Σκιάθος
Kastellorizo|GR|36.1500 29.5915|56|Megisti|tr=Meis;it=Castelrosso|Кастелоризо|كاستيلوريزو|カステロリゾ島|卡斯特洛里佐岛|Meis Adası;Kastelorizo;Megisti;Καστελλόριζο
Kos|GR|36.8938 27.2870|58|Kos Town|tr=İstanköy|Кос|كوس|コス島|科斯岛|Κως;İstanköy;Istankoy
Hydra|GR|37.3497 23.4660|50|Hydra Town|tr=Hydra;es=Hidra;it=Idra|Идра|هيدرا|イドラ島|伊兹拉岛|Ύδρα;Idra
Samos|GR|37.7547 26.9770|50|Vathy|tr=Sisam;it=Samo|Самос|ساموس|サモス島|萨摩斯岛|Σάμος
Chios|GR|38.3680 26.1359|50|Chios Town|tr=Sakız;es=Quíos;it=Chio|Хиос|خيوس|ヒオス島|希俄斯岛|Χίος;Sakız Adası
Meteora|GR|39.7217 21.6306|72|Kalabaka||Метеоры|ميتيورا|メテオラ|迈泰奥拉|Μετέωρα;Kalambaka;Météores
Delphi|GR|38.4801 22.4937|66|Delphi|tr=Delfi;fr=Delphes;es=Delfos;it=Delfi|Дельфы|دلفي|デルフィ|德尔斐|Δελφοί
Halkidiki|GR|40.2420 23.2870|54|Nea Moudania|tr=Halkidiki;de=Chalkidiki;fr=Chalcidique;es=Calcídica;it=Calcidica|Халкидики|خالكيذيكي|ハルキディキ|哈尔基季基|Chalkidiki;Χαλκιδική
Plitvice Lakes|HR|44.9040 15.6110|70|Plitvička Jezera|tr=Plitvice Gölleri;de=Plitvicer Seen;fr=Lacs de Plitvice;es=Lagos de Plitvice;it=Laghi di Plitvice|Плитвицкие озёра|بحيرات بليتفيتش|プリトヴィツェ湖群|十六湖|Plitvice;Plitvička jezera;Plitvicka jezera
Hvar|HR|43.1720 16.4410|56|Hvar Town|it=Lesina|Хвар|هفار|フヴァル島|赫瓦尔岛|
Istria|HR|45.0810 13.6380|52|Rovinj|tr=İstirya;de=Istrien;fr=Istrie|Истрия|إستريا|イストリア|伊斯特拉|Istra
Bay of Kotor|ME|42.4247 18.7712|58|Kotor|tr=Kotor Körfezi;de=Bucht von Kotor;fr=Bouches de Kotor;es=Bahía de Kotor;it=Bocche di Cattaro|Которский залив|خليج كوتور|コトル湾|科托尔湾|Boka Kotorska
Cyprus|CY|35.1740 33.3640|76|Nicosia|tr=Kıbrıs;de=Zypern;fr=Chypre;es=Chipre;it=Cipro|Кипр|قبرص|キプロス|塞浦路斯|Κύπρος;Kibris
# --- Türkiye
Cappadocia|TR|38.6431 34.8289|82|Göreme|tr=Kapadokya;de=Kappadokien;fr=Cappadoce;es=Capadocia|Каппадокия|كابادوكيا|カッパドキア|卡帕多奇亚|Kappadokia;Kapadokia;Capadokya
Pamukkale|TR|37.9187 29.1190|74|Pamukkale||Памуккале|باموق قلعة|パムッカレ|棉花堡|Hierapolis;Pamukale
Ephesus|TR|37.9410 27.3420|76|Selçuk|tr=Efes;fr=Éphèse;es=Éfeso;it=Efeso|Эфес|أفسس|エフェソス|以弗所|Efes Antik Kenti;Ephesos
Troy|TR|39.9570 26.2390|76|Çanakkale|tr=Troya;de=Troja;fr=Troie;es=Troya;it=Troia|Троя|طروادة|トロイ|特洛伊|Truva;Troia;Truva Atı
Göbekli Tepe|TR|37.2231 38.9225|72|Şanlıurfa||Гёбекли-Тепе|غوبكلي تبه|ギョベクリ・テペ|哥贝克力石阵|Göbeklitepe;Gobeklitepe
Mount Nemrut|TR|37.9808 38.7408|66|Kâhta|tr=Nemrut Dağı;de=Nemrut Dağı;fr=Mont Nemrut;es=Monte Nemrut;it=Monte Nemrut|Гора Немрут|جبل نمرود|ネムルト山|内姆鲁特山|Nemrut;Nemrud
Sumela Monastery|TR|40.6900 39.6583|64|Maçka|tr=Sümela Manastırı;de=Kloster Sumela;fr=Monastère de Sumela;es=Monasterio de Sumela;it=Monastero di Sumela|Монастырь Сумела|دير سوميلا|スメラ修道院|苏美拉修道院|Sümela;Sumela
Ani|TR|40.5120 43.5700|58|Ocaklı|tr=Ani Harabeleri|Ани|آني|アニ|阿尼|Ani
Aspendos|TR|36.9390 31.1720|56|Serik||Аспендос|أسبندوس|アスペンドス|阿斯潘多斯|
Olympos|TR|36.3960 30.4730|56|Çıralı|tr=Olimpos|Олимпос|أوليمبوس|オリンポス|奥林波斯|Olympus;Çıralı;Cirali
Lycian Way|TR|36.5520 29.1200|52|Ölüdeniz|tr=Likya Yolu;de=Lykischer Weg;fr=Voie lycienne;es=Camino Licio;it=Via Licia|Ликийская тропа|الطريق الليكي|リキアの道|利西亚之路|
Butterfly Valley|TR|36.5010 29.1290|48|Faralya|tr=Kelebekler Vadisi;de=Schmetterlingstal;fr=Vallée des Papillons;es=Valle de las Mariposas;it=Valle delle Farfalle|Долина бабочек|وادي الفراشات|バタフライ・バレー|蝴蝶谷|
Uludağ|TR|40.1050 29.1330|56|Uludağ Oteller||Улудаг|أولوداغ|ウルダー|乌鲁达山|
Kartalkaya|TR|40.6030 31.7990|44|Kartalkaya||Карталкая|كارتالكايا|||
Lake Abant|TR|40.6060 31.2830|48|Bolu|tr=Abant Gölü;de=Abant-See;fr=Lac d'Abant;es=Lago Abant;it=Lago Abant|Озеро Абант|بحيرة أبانت|アバント湖|阿班特湖|Abant
Lake Van|TR|38.3420 43.0370|52|Akdamar|tr=Van Gölü;de=Vansee;fr=Lac de Van;es=Lago Van;it=Lago di Van|Озеро Ван|بحيرة وان|ヴァン湖|凡湖|Akdamar;Akdamar Adası
Mount Ararat|TR|39.5500 44.0830|56|Doğubayazıt|tr=Ağrı Dağı;de=Ararat;fr=Mont Ararat;es=Monte Ararat;it=Monte Ararat|Арарат|جبل أرارات|アララト山|亚拉拉特山|Ağrı Dağı;Ararat
Ayder|TR|40.9530 41.1030|46|Çamlıhemşin|tr=Ayder Yaylası|Айдер|أيدر|||Ayder Yaylası
Büyükada|TR|40.8745 29.1290|54|Princes' Islands||Бююкада|بيوك أدا|ビュユク島|比于卡达岛|Prinkipo;Princes' Islands;Princes Islands;Prens Adaları;Adalar
Alaçatı|TR|38.2830 26.3750|56|Çeşme||Алачаты|ألاتشاتي|アラチャトゥ|阿拉恰特|Alacati
Şirince|TR|37.9430 27.4320|50|Selçuk||Шириндже|شيرينجه|シリンジェ|希林杰|Sirince
Taksim|TR|41.0370 28.9850|64|İstanbul||Таксим|تقسيم|タクスィム|塔克西姆|Beyoğlu Taksim;İstiklal
Sultanahmet|TR|41.0063 28.9768|66|İstanbul||Султанахмет|السلطان أحمد|スルタンアフメト|苏丹艾哈迈德|Sultan Ahmet
Gallipoli|TR|40.2360 26.2770|58|Eceabat|tr=Gelibolu Yarımadası;fr=Gallipoli|Галлиполи|غاليبولي|ガリポリ|加里波利|Anzac Cove;Çanakkale Şehitliği;Gelibolu Şehitliği
Turkish Riviera|TR|36.8841 30.7056|56|Antalya|tr=Türk Rivierası;de=Türkische Riviera;fr=Riviera turque;es=Riviera turca;it=Riviera turca|Турецкая Ривьера|الريفيرا التركية|トルコのリビエラ|土耳其里维埃拉|Turquoise Coast
# --- Italy
Sicily|IT|38.1157 13.3615|80|Palermo|tr=Sicilya;de=Sizilien;fr=Sicile;es=Sicilia;it=Sicilia|Сицилия|صقلية|シチリア|西西里岛|
Sardinia|IT|39.2160 9.1170|78|Cagliari|tr=Sardinya;de=Sardinien;fr=Sardaigne;es=Cerdeña;it=Sardegna|Сардиния|سردينيا|サルデーニャ|撒丁岛|
Capri|IT|40.5507 14.2429|72|Capri||Капри|كابري|カプリ島|卡普里岛|
Ischia|IT|40.7380 13.9490|58|Ischia||Искья|إسكيا|イスキア島|伊斯基亚岛|
Elba|IT|42.8130 10.3150|60|Portoferraio|fr=Île d'Elbe;it=Isola d'Elba|Эльба|إلبا|エルバ島|厄尔巴岛|
Amalfi Coast|IT|40.6340 14.6027|76|Amalfi|tr=Amalfi Kıyıları;de=Amalfiküste;fr=Côte amalfitaine;es=Costa Amalfitana;it=Costiera Amalfitana|Амальфитанское побережье|ساحل أمالفي|アマルフィ海岸|阿马尔菲海岸|Amalfi Sahili
Cinque Terre|IT|44.1467 9.6548|76|Monterosso al Mare||Чинкве-Терре|تشينكوي تيري|チンクエ・テッレ|五渔村|Monterosso;Vernazza;Manarola;5 Terre
Lake Como|IT|45.9870 9.2610|74|Bellagio|tr=Como Gölü;de=Comer See;fr=Lac de Côme;es=Lago de Como;it=Lago di Como|Озеро Комо|بحيرة كومو|コモ湖|科莫湖|Comersee;Como Lake
Lake Garda|IT|45.4930 10.6080|72|Sirmione|tr=Garda Gölü;de=Gardasee;fr=Lac de Garde;es=Lago de Garda;it=Lago di Garda|Озеро Гарда|بحيرة غاردا|ガルダ湖|加尔达湖|
Lake Maggiore|IT|45.8830 8.5370|62|Stresa|tr=Maggiore Gölü;fr=Lac Majeur;es=Lago Mayor;it=Lago Maggiore|Лаго-Маджоре|بحيرة ماجوري|マッジョーレ湖|马焦雷湖|
Dolomites|IT|46.5405 12.1357|72|Cortina d'Ampezzo|tr=Dolomitler;de=Dolomiten;es=Dolomitas;it=Dolomiti|Доломитовые Альпы|الدولوميت|ドロミーティ|多洛米蒂|Dolomiti;Dolomit Dağları
Tuscany|IT|43.7696 11.2558|76|Florence|tr=Toskana;de=Toskana;fr=Toscane;es=Toscana;it=Toscana|Тоскана|توسكانا|トスカーナ|托斯卡纳|
Apulia|IT|40.7850 17.2370|58|Alberobello|tr=Puglia;de=Apulien;fr=Pouilles;es=Apulia;it=Puglia|Апулия|بوليا|プーリア|普利亚|Puglia
Pompeii|IT|40.7490 14.4840|76|Pompei|tr=Pompei;de=Pompeji;fr=Pompéi;es=Pompeya;it=Pompei|Помпеи|بومبي|ポンペイ|庞贝|Pompey
Mount Etna|IT|37.7000 14.9990|64|Rifugio Sapienza|tr=Etna Yanardağı;de=Ätna;fr=Etna;es=Etna;it=Etna|Этна|جبل إتنا|エトナ火山|埃特纳火山|Etna
Mount Vesuvius|IT|40.8290 14.4290|62|Ercolano|tr=Vezüv;de=Vesuv;fr=Vésuve;es=Vesubio;it=Vesuvio|Везувий|جبل فيزوف|ヴェスヴィオ山|维苏威火山|Vesuvius;Vezüv Yanardağı
Trastevere|IT|41.8890 12.4700|60|Rome||Трастевере|تراستيفيري|トラステヴェレ|特拉斯提弗列|
# --- Spain, Portugal
Mallorca|ES|39.5696 2.6502|80|Palma|tr=Mayorka;fr=Majorque;it=Maiorca|Майорка|مايوركا|マヨルカ島|马略卡岛|Majorca;Palma de Mallorca;Malorca;Malle
Menorca|ES|40.0012 3.8372|62|Ciutadella|tr=Minorka;fr=Minorque;it=Minorca|Менорка|منورقة|メノルカ島|梅诺卡岛|Minorca
Ibiza|ES|38.9089 1.4327|76|Ibiza Town|tr=İbiza;it=Ibiza|Ибица|إيبيزا|イビサ島|伊维萨岛|Eivissa
Formentera|ES|38.7050 1.4280|56|Sant Francesc||Форментера|فورمينتيرا|フォルメンテーラ島|福门特拉岛|
Tenerife|ES|28.4137 -16.5485|76|Puerto de la Cruz|de=Teneriffa;fr=Tenerife|Тенерифе|تينيريفي|テネリフェ島|特内里费|Teneriffa;Ténérife
Gran Canaria|ES|28.1235 -15.4363|72|Las Palmas|fr=Grande Canarie|Гран-Канария|كناريا الكبرى|グラン・カナリア島|大加那利岛|Gran Kanarya
Lanzarote|ES|28.9630 -13.5470|66|Arrecife||Лансароте|لانزاروت|ランサローテ島|兰萨罗特岛|
Fuerteventura|ES|28.4990 -13.8620|62|Puerto del Rosario||Фуэртевентура|فويرتيفنتورا|フエルテベントゥラ島|富埃特文图拉岛|
La Palma|ES|28.6830 -17.7650|54|Santa Cruz de La Palma||Пальма|لا بالما|ラ・パルマ島|拉帕尔马岛|
Canary Islands|ES|28.1235 -15.4363|72|Las Palmas|tr=Kanarya Adaları;de=Kanarische Inseln;fr=Îles Canaries;es=Islas Canarias;it=Isole Canarie|Канарские острова|جزر الكناري|カナリア諸島|加那利群岛|Canaries;Kanaren;Canarias
Balearic Islands|ES|39.5696 2.6502|62|Palma|tr=Balear Adaları;de=Balearen;fr=Îles Baléares;es=Islas Baleares;it=Isole Baleari|Балеарские острова|جزر البليار|バレアレス諸島|巴利阿里群岛|Balearen;Baleares
Costa Brava|ES|41.6990 2.8480|62|Lloret de Mar||Коста-Брава|كوستا برافا|コスタ・ブラバ|布拉瓦海岸|
Costa del Sol|ES|36.5101 -4.8825|62|Marbella||Коста-дель-Соль|كوستا دل سول|コスタ・デル・ソル|太阳海岸|
Andalusia|ES|37.3886 -5.9823|72|Seville|tr=Endülüs;de=Andalusien;fr=Andalousie;es=Andalucía;it=Andalusia|Андалусия|الأندلس|アンダルシア|安达卢西亚|
Camino de Santiago|ES|42.8806 -8.5446|60|Santiago de Compostela|de=Jakobsweg;fr=Saint-Jacques-de-Compostelle;it=Cammino di Santiago|Путь Святого Иакова|طريق سانتياغو|サンティアゴ巡礼路|圣雅各之路|Way of St James;Jakobsweg;Compostelle
Madeira|PT|32.6480 -16.9088|72|Funchal|tr=Madeira;fr=Madère|Мадейра|ماديرا|マデイラ島|马德拉|Madère
Azores|PT|37.7394 -25.6687|66|Ponta Delgada|tr=Azorlar;de=Azoren;fr=Açores;it=Azzorre|Азорские острова|جزر الأزور|アゾレス諸島|亚速尔群岛|Açores;Azor Adaları
Algarve|PT|37.0890 -8.2500|66|Albufeira|tr=Algarve|Алгарви|الغرب|アルガルヴェ|阿尔加维|
# --- France, Monaco
French Riviera|FR|43.6961 7.2718|74|Nice|tr=Fransız Rivierası;de=Côte d'Azur;fr=Côte d'Azur;es=Costa Azul;it=Costa Azzurra|Лазурный Берег|الريفيرا الفرنسية|コート・ダジュール|蔚蓝海岸|Cote d'Azur;Riviera
Corsica|FR|41.9190 8.7386|74|Ajaccio|tr=Korsika;de=Korsika;fr=Corse;es=Córcega|Корсика|كورسيكا|コルシカ島|科西嘉岛|
Mont Saint-Michel|FR|48.6360 -1.5110|78|Normandy|es=Monte Saint-Michel|Мон-Сен-Мишель|جبل سان ميشيل|モン・サン＝ミシェル|圣米歇尔山|Mont St Michel;Mt St Michel;Le Mont-Saint-Michel;Saint Michel
Mont Blanc|FR|45.9237 6.8694|72|Chamonix|es=Mont Blanc;it=Monte Bianco|Монблан|مون بلان|モンブラン|勃朗峰|Mont-Blanc;Monte Bianco
Provence|FR|43.9493 4.8055|68|Avignon|es=Provenza;it=Provenza|Прованс|بروفانس|プロヴァンス|普罗旺斯|
Normandy|FR|49.2764 -0.7030|66|Bayeux|tr=Normandiya;de=Normandie;fr=Normandie;es=Normandía;it=Normandia|Нормандия|نورماندي|ノルマンディー|诺曼底|Omaha Beach;D-Day
Brittany|FR|48.6493 -2.0257|60|Saint-Malo|tr=Bretanya;de=Bretagne;fr=Bretagne;es=Bretaña;it=Bretagna|Бретань|بريتاني|ブルターニュ|布列塔尼|
Alsace|FR|48.5734 7.7521|60|Strasbourg|tr=Alsas;de=Elsass;es=Alsacia;it=Alsazia|Эльзас|الألزاس|アルザス|阿尔萨斯|
Loire Valley|FR|47.4132 0.9830|64|Amboise|tr=Loire Vadisi;de=Loiretal;fr=Vallée de la Loire;es=Valle del Loira;it=Valle della Loira|Долина Луары|وادي لوار|ロワール渓谷|卢瓦尔河谷|Châteaux de la Loire;Loire;Amboise
Disneyland Paris|FR|48.8710 2.7790|14|Marne-la-Vallée|fr=Disneyland Paris|Диснейленд Париж|ديزني لاند باريس|ディズニーランド・パリ|巴黎迪士尼乐园|Euro Disney;Eurodisney
Montmartre|FR|48.8867 2.3431|68|Paris||Монмартр|مونمارتر|モンマルトル|蒙马特|
# --- Germany, Austria, Switzerland, Slovenia
Black Forest|DE|47.9990 7.8421|68|Freiburg|tr=Kara Orman;de=Schwarzwald;fr=Forêt-Noire;es=Selva Negra;it=Foresta Nera|Шварцвальд|الغابة السوداء|シュヴァルツヴァルト|黑森林|Schwarzwald;Karaorman
Bavaria|DE|48.1374 11.5755|66|Munich|tr=Bavyera;de=Bayern;fr=Bavière;es=Baviera;it=Baviera|Бавария|بافاريا|バイエルン|巴伐利亚|
Lake Constance|DE|47.6630 9.1750|64|Konstanz|tr=Konstanz Gölü;de=Bodensee;fr=Lac de Constance;es=Lago de Constanza;it=Lago di Costanza|Боденское озеро|بحيرة كونستانس|ボーデン湖|博登湖|Bodensee
Rügen|DE|54.5150 13.6400|56|Sassnitz||Рюген|روغن|リューゲン島|吕根岛|Ruegen
Sylt|DE|54.9079 8.3040|58|Westerland||Зильт|زيلت|ズュルト島|叙尔特岛|
Neuschwanstein Castle|DE|47.5576 10.7498|78|Hohenschwangau|tr=Neuschwanstein Şatosu;de=Schloss Neuschwanstein;fr=Château de Neuschwanstein;es=Castillo de Neuschwanstein;it=Castello di Neuschwanstein|Нойшванштайн|قلعة نويشفانشتاين|ノイシュヴァンシュタイン城|新天鹅堡|Neuschwanstein
Berchtesgaden|DE|47.6310 13.0020|58|Königssee||Берхтесгаден|برشتسغادن|ベルヒテスガーデン|贝希特斯加登|Königssee;Koenigssee
Romantic Road|DE|49.3772 10.1790|50|Rothenburg ob der Tauber|tr=Romantik Yol;de=Romantische Straße;fr=Route romantique;es=Ruta Romántica;it=Strada Romantica|Романтическая дорога|الطريق الرومانسي|ロマンティック街道|浪漫之路|
Matterhorn|CH|46.0207 7.7491|74|Zermatt|fr=Cervin;es=Cervino;it=Cervino|Маттерхорн|ماترهورن|マッターホルン|马特洪峰|Cervino;Cervin
Jungfraujoch|CH|46.5474 7.9854|68|Top of Europe||Юнгфрауйох|يونغفراويوخ|ユングフラウヨッホ|少女峰|Jungfrau;Top of Europe
Lake Geneva|CH|46.2044 6.1432|60|Geneva|tr=Cenevre Gölü;de=Genfersee;fr=Lac Léman;es=Lago Lemán;it=Lago di Ginevra|Женевское озеро|بحيرة جنيف|レマン湖|日内瓦湖|Leman;Genfer See
Tyrol|AT|47.2682 11.3933|58|Innsbruck|tr=Tirol;de=Tirol;fr=Tyrol;es=Tirol;it=Tirolo|Тироль|تيرول|チロル|蒂罗尔|
Lake Bled|SI|46.3683 14.1146|62|Bled|tr=Bled Gölü;de=Bleder See;fr=Lac de Bled;es=Lago de Bled;it=Lago di Bled|Озеро Блед|بحيرة بليد|ブレッド湖|布莱德湖|Blejsko jezero
# --- Britain, Ireland
Isle of Skye|GB|57.4125 -6.1964|68|Portree|tr=Skye Adası;fr=Île de Skye;es=Isla de Skye;it=Isola di Skye|Скай|جزيرة سكاي|スカイ島|斯凯岛|Skye
Loch Ness|GB|57.3229 -4.4242|68|Urquhart Castle|tr=Loch Ness Gölü;es=Lago Ness|Лох-Несс|بحيرة لوخ نس|ネス湖|尼斯湖|Ness Gölü;Lake Ness
Scottish Highlands|GB|56.8198 -5.1052|64|Fort William|tr=İskoç Yaylaları;de=Schottische Highlands;fr=Highlands écossais;es=Tierras Altas de Escocia;it=Highlands scozzesi|Шотландское высокогорье|المرتفعات الاسكتلندية|スコットランド高地|苏格兰高地|Highlands
Lake District|GB|54.4287 -2.9613|66|Ambleside|tr=Göller Bölgesi (İngiltere);es=Distrito de los Lagos|Озёрный край|منطقة البحيرات|湖水地方|英格兰湖区|Windermere
Cotswolds|GB|51.8850 -1.7580|66|Bourton-on-the-Water||Котсуолдс|كوتسوولدز|コッツウォルズ|科茨沃尔德|Bibury;The Cotswolds
Cornwall|GB|50.2110 -5.4800|62|St Ives|fr=Cornouailles;es=Cornualles;it=Cornovaglia|Корнуолл|كورنوال|コーンウォール|康沃尔|
St Ives|GB|50.2110 -5.4800|56|Cornwall||Сент-Айвс|سانت آيفز|セント・アイヴス|圣艾夫斯|
Isle of Wight|GB|50.7270 -1.1590|58|Ryde|tr=Wight Adası;fr=Île de Wight;es=Isla de Wight;it=Isola di Wight|Остров Уайт|جزيرة وايت|ワイト島|怀特岛|
Giant's Causeway|GB|55.2330 -6.5180|70|Bushmills|tr=Devler Kaldırımı;fr=Chaussée des Géants;es=Calzada del Gigante;it=Selciato del gigante|Дорога гигантов|ممر العمالقة|ジャイアンツ・コーズウェー|巨人堤道|
Cliffs of Moher|IE|52.9715 -9.4265|70|Liscannor|tr=Moher Kayalıkları;de=Cliffs of Moher;fr=Falaises de Moher;es=Acantilados de Moher;it=Scogliere di Moher|Утёсы Мохер|منحدرات موهير|モハーの断崖|莫赫悬崖|
Wales|GB|51.4816 -3.1791|64|Cardiff|tr=Galler;fr=Pays de Galles;es=Gales;it=Galles|Уэльс|ويلز|ウェールズ|威尔士|
Scotland|GB|55.9533 -3.1883|74|Edinburgh|tr=İskoçya;de=Schottland;fr=Écosse;es=Escocia;it=Scozia|Шотландия|اسكتلندا|スコットランド|苏格兰|
England|GB|51.5074 -0.1278|80|London|tr=İngiltere;fr=Angleterre;es=Inglaterra;it=Inghilterra|Англия|إنجلترا|イングランド|英格兰|
Notting Hill|GB|51.5160 -0.2050|60|London||Ноттинг-Хилл|نوتينغ هيل|ノッティング・ヒル|诺丁山|Portobello
# --- North and east of Europe
Lofoten|NO|68.2342 14.5683|74|Svolvær|tr=Lofoten Adaları;de=Lofoten;es=Islas Lofoten;it=Isole Lofoten|Лофотенские острова|جزر لوفوتن|ロフォーテン諸島|罗弗敦群岛|Lofoten;Lofoten Islands;Reine
Geirangerfjord|NO|62.1015 7.2059|70|Geiranger|tr=Geiranger Fiyordu;es=Fiordo de Geiranger|Гейрангер-фьорд|مضيق غايرانغر|ガイランゲルフィヨルド|盖朗厄尔峡湾|Geiranger
Norwegian Fjords|NO|60.3913 5.3221|66|Bergen|tr=Norveç Fiyortları;de=Norwegische Fjorde;fr=Fjords norvégiens;es=Fiordos noruegos;it=Fiordi norvegesi|Норвежские фьорды|مضايق النرويج|ノルウェーのフィヨルド|挪威峡湾|Fjords;Fiyortlar
North Cape|NO|71.1690 25.7830|62|Nordkapp|tr=Nordkapp;de=Nordkap;fr=Cap Nord;es=Cabo Norte;it=Capo Nord|Нордкап|رأس الشمال|ノールカップ|北角|Nordkapp
Svalbard|SJ|78.2232 15.6267|66|Longyearbyen|tr=Svalbard;de=Spitzbergen;fr=Spitzberg|Шпицберген|سفالبارد|スヴァールバル諸島|斯瓦尔巴群岛|Spitsbergen;Spitzbergen
Lapland|FI|66.5039 25.7294|72|Rovaniemi|tr=Laponya;de=Lappland;fr=Laponie;es=Laponia;it=Lapponia|Лапландия|لابلاند|ラップランド|拉普兰|Santa Claus Village;Lappi;Lapponia
Blue Lagoon|IS|63.8804 -22.4495|66|Grindavík|tr=Mavi Lagün;de=Blaue Lagune;fr=Blue Lagoon;es=Laguna Azul;it=Laguna Blu|Голубая лагуна|البحيرة الزرقاء|ブルーラグーン|蓝湖|Bláa lónið
Iceland|IS|64.1466 -21.9426|78|Reykjavík|tr=İzlanda;de=Island;fr=Islande;es=Islandia;it=Islanda|Исландия|آيسلندا|アイスランド|冰岛|Island
Transylvania|RO|45.6427 25.5887|64|Brașov|tr=Transilvanya;de=Siebenbürgen;fr=Transylvanie;es=Transilvania;it=Transilvania|Трансильвания|ترانسيلفانيا|トランシルヴァニア|特兰西瓦尼亚|Erdel
Bran Castle|RO|45.5150 25.3672|66|Bran|tr=Bran Kalesi;de=Schloss Bran;fr=Château de Bran;es=Castillo de Bran;it=Castello di Bran|Замок Бран|قلعة بران|ブラン城|布朗城堡|Dracula Castle;Dracula's Castle;Drakula Şatosu;Drakula'nın Şatosu
Lake Baikal|RU|51.8510 104.8640|68|Listvyanka|tr=Baykal Gölü;de=Baikalsee;fr=Lac Baïkal;es=Lago Baikal;it=Lago Bajkal|Байкал|بحيرة بايكال|バイカル湖|贝加尔湖|Baikal;Baykal;озеро Байкал
# --- Near East, Arabia, Persia
Petra|JO|30.3216 35.4801|84|Wadi Musa||Петра|البتراء|ペトラ|佩特拉|البترا;Al Batra
Wadi Rum|JO|29.5760 35.4200|70|Rum Village|tr=Vadi Rum;es=Wadi Rum|Вади-Рам|وادي رم|ワディ・ラム|瓦迪拉姆|
Dead Sea|JO|31.7100 35.5880|72|Sweimeh|tr=Ölü Deniz (Lut Gölü);de=Totes Meer;fr=Mer Morte;es=Mar Muerto;it=Mar Morto|Мёртвое море|البحر الميت|死海|死海|Lut Gölü;Ölü Deniz
Giza|EG|29.9765 31.1313|82|Cairo|tr=Gize;de=Gizeh;fr=Gizeh;es=Guiza;it=Giza|Гиза|الجيزة|ギザ|吉萨|Gize;Gizeh;Pyramids;The Pyramids;Pyramids of Giza;Piramitler;Mısır Piramitleri;Gize Piramitleri;Pyramiden;Pyramiden von Gizeh;Pyramides;Pirámides;Piramidi;Пирамиды;الأهرام;الأهرامات;ピラミッド;金字塔
Sinai|EG|28.5550 33.9760|62|Saint Catherine|tr=Sina Yarımadası;de=Sinai;fr=Sinaï;es=Sinaí|Синай|سيناء|シナイ半島|西奈半岛|Mount Sinai;Sina;Sina Dağı
Siwa Oasis|EG|29.2032 25.5195|56|Siwa|tr=Siva Vahası;de=Oase Siwa;fr=Oasis de Siwa;es=Oasis de Siwa;it=Oasi di Siwa|Сива|واحة سيوة|シワ・オアシス|锡瓦绿洲|Siwa
Dubai Marina|AE|25.0780 55.1400|76|Dubai|fr=Dubai Marina|Дубай Марина|دبي مارينا|ドバイ・マリーナ|迪拜码头|JBR;مرسى دبي
Palm Jumeirah|AE|25.1120 55.1390|72|Dubai|tr=Palmiye Adası|Пальма Джумейра|نخلة جميرا|パーム・ジュメイラ|朱美拉棕榈岛|The Palm;Palmiye Jumeirah;Atlantis The Palm
Persepolis|IR|29.9350 52.8910|76|Marvdasht|fr=Persépolis;es=Persépolis;it=Persepoli|Персеполь|برسبوليس|ペルセポリス|波斯波利斯|Takht-e Jamshid;Perspolis;تخت جمشید
Socotra|YE|12.6500 54.0200|52|Hadibu|tr=Sokotra;de=Sokotra|Сокотра|سقطرى|ソコトラ島|索科特拉岛|
# --- Africa, Indian Ocean
Zanzibar|TZ|-6.1622 39.1921|76|Stone Town|tr=Zanzibar;de=Sansibar|Занзибар|زنجبار|ザンジバル|桑给巴尔|Stone Town;Sansibar
Kilimanjaro|TZ|-3.3480 37.3420|72|Moshi|tr=Kilimanjaro;de=Kilimandscharo;fr=Kilimandjaro;es=Kilimanjaro;it=Kilimangiaro|Килиманджаро|كليمنجارو|キリマンジャロ|乞力马扎罗山|Mount Kilimanjaro;Klimanjaro
Serengeti|TZ|-2.4350 34.8220|66|Seronera||Серенгети|سيرينجيتي|セレンゲティ|塞伦盖蒂|
Masai Mara|KE|-1.4060 35.0110|64|Talek|fr=Masai Mara|Масаи-Мара|ماساي مارا|マサイマラ|马赛马拉|Maasai Mara
Victoria Falls|ZW|-17.9257 25.8580|74|Victoria Falls|tr=Victoria Şelaleleri;de=Victoriafälle;fr=Chutes Victoria;es=Cataratas Victoria;it=Cascate Vittoria|Водопад Виктория|شلالات فيكتوريا|ヴィクトリアの滝|维多利亚瀑布|Mosi-oa-Tunya
Kruger National Park|ZA|-24.9950 31.5920|64|Skukuza|tr=Kruger Millî Parkı;de=Kruger-Nationalpark;fr=Parc national Kruger;es=Parque Nacional Kruger;it=Parco nazionale Kruger|Крюгер|منتزه كروغر الوطني|クルーガー国立公園|克鲁格国家公园|Kruger
Mauritius|MU|-20.1609 57.5012|76|Port Louis|tr=Mauritius;fr=Île Maurice;es=Mauricio;it=Mauritius|Маврикий|موريشيوس|モーリシャス|毛里求斯|Maurice;Ile Maurice;Morityus
Réunion|RE|-20.8789 55.4481|68|Saint-Denis|tr=Réunion;fr=La Réunion;es=Reunión;it=Riunione|Реюньон|ريونيون|レユニオン|留尼汪|La Reunion
Seychelles|SC|-4.6236 55.4544|74|Victoria|tr=Seyşeller;de=Seychellen|Сейшелы|سيشل|セーシェル|塞舌尔|Seyseller;Mahé;Mahe
Madagascar|MG|-18.9100 47.5250|60|Antananarivo|tr=Madagaskar;de=Madagaskar|Мадагаскар|مدغشقر|マダガスカル|马达加斯加|
# --- South and south-east Asia
Maldives|MV|4.1748 73.5089|82|Malé|tr=Maldivler;de=Malediven;es=Maldivas;it=Maldive|Мальдивы|المالديف|モルディブ|马尔代夫|جزر المالديف;Maldiv Adaları;Male
Goa|IN|15.4980 73.8280|74|Panaji||Гоа|غوا|ゴア|果阿|
Kerala|IN|9.9650 76.2420|66|Kochi||Керала|كيرالا|ケーララ|喀拉拉|
Kashmir|IN|34.0840 74.7970|64|Srinagar|tr=Keşmir;de=Kaschmir;fr=Cachemire;es=Cachemira|Кашмир|كشمير|カシミール|克什米尔|
Ladakh|IN|34.1640 77.5840|62|Leh|tr=Ladakh|Ладакх|لداخ|ラダック|拉达克|
Rajasthan|IN|26.9239 75.8267|66|Jaipur|tr=Racastan;fr=Rajasthan|Раджастхан|راجستان|ラージャスターン|拉贾斯坦|
Mount Everest|NP|27.8050 86.7100|74|Namche Bazaar|tr=Everest Dağı;fr=Everest;es=Everest;it=Everest|Эверест|جبل إفرست|エベレスト|珠穆朗玛峰|Everest;Everest Base Camp;EBC;Mt Everest;珠峰
Bali|ID|-8.7180 115.1690|86|Kuta||Бали|بالي|バリ島|巴厘岛|バリ;Pulau Bali;Bali Adası;Denpasar Bali
Lombok|ID|-8.4900 116.0420|66|Senggigi||Ломбок|لومبوك|ロンボク島|龙目岛|
Gili Islands|ID|-8.3510 116.0410|66|Gili Trawangan|tr=Gili Adaları;de=Gili-Inseln;fr=Îles Gili;es=Islas Gili;it=Isole Gili|Острова Гили|جزر جيلي|ギリ諸島|吉利群岛|Gili Trawangan;Gili T;Gili
Komodo|ID|-8.4960 119.8880|66|Labuan Bajo|tr=Komodo Adası|Комодо|كومودو|コモド島|科莫多岛|Komodo Island;Komodo National Park;Flores
Java|ID|-7.7972 110.3688|56|Yogyakarta|tr=Cava|Ява|جاوة|ジャワ島|爪哇岛|
Borneo|MY|5.9804 116.0735|58|Kota Kinabalu|fr=Bornéo|Борнео|بورنيو|ボルネオ島|婆罗洲|
Phuket|TH|7.8804 98.3923|80|Phuket Town||Пхукет|بوكيت|プーケット|普吉岛|普吉;Puket;ภูเก็ต
Koh Phi Phi|TH|7.7407 98.7784|72|Tonsai|tr=Phi Phi Adaları|Пхи-Пхи|جزر في في|ピピ島|皮皮岛|Ko Phi Phi;Phi Phi;Phi Phi Islands;Phi Phi Adası;Maya Bay
Koh Samui|TH|9.5120 100.0610|74|Bophut|tr=Koh Samui;de=Ko Samui|Самуи|كو ساموي|サムイ島|苏梅岛|Ko Samui;Samui;เกาะสมุย
Koh Phangan|TH|9.7110 99.9870|64|Thong Sala|de=Ko Pha-ngan|Панган|كو فانغان|パンガン島|帕岸岛|Ko Pha Ngan;Ko Phangan;Koh Pha Ngan;Koh Pangan
Koh Tao|TH|10.0890 99.8270|64|Mae Haad|de=Ko Tao|Ко Тао|كو تاو|タオ島|涛岛|Ko Tao
Koh Lanta|TH|7.6520 99.0370|58|Saladan|de=Ko Lanta|Ланта|كو لانتا|ランタ島|兰塔岛|Ko Lanta
Koh Chang|TH|12.0980 102.2700|56|White Sand Beach|de=Ko Chang|Ко Чанг|كو تشانغ|チャーン島|象岛|Ko Chang
Krabi|TH|8.0320 98.8230|70|Ao Nang||Краби|كرابي|クラビ|甲米|กระบี่
Ha Long Bay|VN|20.9530 107.0480|78|Hạ Long|tr=Ha Long Körfezi;de=Halong-Bucht;fr=Baie d'Halong;es=Bahía de Ha Long;it=Baia di Ha Long|Бухта Халонг|خليج هالونج|ハロン湾|下龙湾|Halong Bay;Halong;Ha Long;Vịnh Hạ Long;Halong Körfezi;Baie d'Along
Phu Quoc|VN|10.2170 103.9590|64|Dương Đông||Фукуок|فو كوك|フーコック島|富国岛|Phú Quốc
Mekong Delta|VN|10.0340 105.7880|58|Cần Thơ|tr=Mekong Deltası;de=Mekongdelta;fr=Delta du Mékong;es=Delta del Mekong;it=Delta del Mekong|Дельта Меконга|دلتا الميكونغ|メコンデルタ|湄公河三角洲|Mekong
Angkor|KH|13.4125 103.8600|82|Siem Reap||Ангкор|أنغكور|アンコール|吴哥|Ankor;Angkor Vat;Ankor Vat
Bagan|MM|21.1717 94.8600|72|Old Bagan|de=Bagan|Баган|باغان|バガン|蒲甘|Pagan
Borobudur|ID|-7.6079 110.2038|74|Magelang||Боробудур|بوروبودور|ボロブドゥール|婆罗浮屠|Borobodur
Langkawi|MY|6.2930 99.7280|66|Pantai Cenang||Лангкави|لنكاوي|ランカウイ島|兰卡威|Pulau Langkawi
Penang|MY|5.4164 100.3400|68|George Town||Пинанг|بينانغ|ペナン島|槟城|Pulau Pinang;Pinang
Sentosa|SG|1.2530 103.8190|66|Singapore||Сентоза|سنتوسا|セントーサ島|圣淘沙|
Boracay|PH|11.9600 121.9260|72|White Beach||Боракай|بوراكاي|ボラカイ島|长滩岛|
Palawan|PH|9.7410 118.7350|68|Puerto Princesa||Палаван|بالاوان|パラワン島|巴拉望|
Bohol|PH|9.5480 123.7720|60|Panglao||Бохоль|بوهول|ボホール島|薄荷岛|Panglao;Chocolate Hills
Siargao|PH|9.7870 126.1590|58|General Luna||Сиаргао|سيارغاو|シャルガオ島|锡亚高岛|
# --- East Asia
Mount Fuji|JP|35.5011 138.7670|80|Kawaguchiko|tr=Fuji Dağı;de=Fuji;fr=Mont Fuji;es=Monte Fuji;it=Monte Fuji|Фудзияма|جبل فوجي|富士山|富士山|Fuji;Mt Fuji;Fujisan;Fuji San;Fujiyama;Фудзи;Fudschijama;Kawaguchiko
Okinawa|JP|26.2145 127.6812|74|Naha|es=Okinawa|Окинава|أوكيناوا|沖縄|冲绳|沖縄本島
Hokkaido|JP|43.0621 141.3544|68|Sapporo|tr=Hokkaido|Хоккайдо|هوكايدو|北海道|北海道|
Jeju|KR|33.4996 126.5312|74|Jeju City|tr=Jeju Adası|Чеджу|جيجو|済州島|济州岛|Jeju Island;Jejudo;제주도;제주;Cheju
Great Wall of China|CN|40.4310 116.5680|86|Mutianyu|tr=Çin Seddi;de=Chinesische Mauer;fr=Grande Muraille;es=Gran Muralla China;it=Grande Muraglia cinese|Великая Китайская стена|سور الصين العظيم|万里の長城|长城|Great Wall;Mutianyu;Badaling;Muraglia Cinese;Gran Muralla;La Grande Muraille;Grosse Mauer;Çin Settı;万里长城;八达岭
Zhangjiajie|CN|29.3530 110.5450|70|Wulingyuan||Чжанцзяцзе|تشانغجياجيه|張家界|张家界|Avatar Mountains;Wulingyuan;Avatar Dağları
Huangshan|CN|30.1010 118.1740|68|Tangkou|tr=Huangshan (Sarı Dağ)|Хуаншань|هوانغشان|黄山|黄山|Yellow Mountain;Yellow Mountains;Huang Shan;Mount Huangshan
Jiuzhaigou|CN|33.2670 103.9180|66|Zhangzha||Цзючжайгоу|جيوتشايقو|九寨溝|九寨沟|Jiuzhai Valley
Tibet|CN|29.6520 91.1320|70|Lhasa|es=Tíbet|Тибет|التبت|チベット|西藏|Tíbet
Silk Road|UZ|39.6547 66.9750|52|Samarkand|tr=İpek Yolu;de=Seidenstraße;fr=Route de la soie;es=Ruta de la Seda;it=Via della seta|Шёлковый путь|طريق الحرير|シルクロード|丝绸之路|
# --- North America
Hawaii|US|21.2795 -157.8294|82|Waikiki|tr=Hawaii;es=Hawái|Гавайи|هاواي|ハワイ|夏威夷|Havai;Hawai;Havaí;Hawaï
Oahu|US|21.2795 -157.8294|66|Waikiki||Оаху|أواهو|オアフ島|欧胡岛|Waikiki Beach
Maui|US|20.8730 -156.6780|68|Lahaina||Мауи|ماوي|マウイ島|毛伊岛|
Kauai|US|21.9750 -159.3670|62|Lihue||Кауаи|كاواي|カウアイ島|考艾岛|
Big Island|US|19.6400 -155.9970|60|Kailua-Kona||Большой остров Гавайи|جزيرة هاواي الكبرى|ハワイ島|夏威夷岛|Kona;Hawaii Island
Grand Canyon|US|36.0594 -112.1383|84|South Rim|tr=Büyük Kanyon;es=Gran Cañón|Гранд-Каньон|الأخدود العظيم|グランド・キャニオン|大峡谷|Grand Kanyon;Gran Cañon;Grand Canyon National Park;Grand Canyon Village
Yosemite|US|37.7456 -119.5936|76|Yosemite Valley||Йосемити|يوسمايت|ヨセミテ|优胜美地|Yosemite National Park;Yosemite Valley
Yellowstone|US|44.4600 -110.8290|76|Old Faithful||Йеллоустон|يلوستون|イエローストーン|黄石公园|Yellowstone National Park;Old Faithful
Zion National Park|US|37.2010 -112.9870|68|Springdale|tr=Zion Millî Parkı;de=Zion-Nationalpark;fr=Parc national de Zion;es=Parque nacional Zion;it=Parco nazionale di Zion|Зайон|منتزه زيون الوطني|ザイオン国立公園|锡安国家公园|Zion
Bryce Canyon|US|37.6280 -112.1670|68|Sunset Point||Брайс-Каньон|وادي برايس|ブライスキャニオン|布莱斯峡谷|
Monument Valley|US|36.9820 -110.1120|72|Oljato|tr=Anıt Vadisi|Долина монументов|وادي النصب التذكارية|モニュメント・バレー|纪念碑谷|
Antelope Canyon|US|36.9147 -111.4558|70|Page|tr=Antilop Kanyonu;es=Cañón del Antílope|Каньон Антилопы|وادي الظباء|アンテロープキャニオン|羚羊峡谷|
Death Valley|US|36.4614 -116.8670|68|Furnace Creek|tr=Ölüm Vadisi;fr=Vallée de la Mort;es=Valle de la Muerte;it=Valle della Morte|Долина Смерти|وادي الموت|デスヴァレー|死亡谷|
Mount Rushmore|US|43.8780 -103.4570|74|Keystone|tr=Rushmore Dağı;fr=Mont Rushmore;es=Monte Rushmore;it=Monte Rushmore|Гора Рашмор|جبل راشمور|ラシュモア山|拉什莫尔山|Mt Rushmore
Lake Tahoe|US|38.9570 -119.9430|64|South Lake Tahoe|tr=Tahoe Gölü;fr=Lac Tahoe;es=Lago Tahoe;it=Lago Tahoe|Озеро Тахо|بحيرة تاهو|タホ湖|太浩湖|Tahoe
Napa Valley|US|38.2990 -122.2860|60|Napa|tr=Napa Vadisi;es=Valle de Napa;it=Valle di Napa|Долина Напа|وادي نابا|ナパ・ヴァレー|纳帕谷|
Florida|US|25.7743 -80.1937|74|Miami|fr=Floride;tr=Florida|Флорида|فلوريدا|フロリダ|佛罗里达|
California|US|34.0537 -118.2428|74|Los Angeles|tr=Kaliforniya;de=Kalifornien;fr=Californie|Калифорния|كاليفورنيا|カリフォルニア|加利福尼亚|加州
Disney World|US|28.4180 -81.5810|14|Orlando||Диснейуорлд|عالم ديزني|ウォルト・ディズニー・ワールド|迪士尼世界|Walt Disney World;Disneyworld;Magic Kingdom
Disneyland|US|33.8100 -117.9190|14|Anaheim||Диснейленд|ديزني لاند|ディズニーランド|迪士尼乐园|
Golden Gate Bridge|US|37.8078 -122.4750|74|San Francisco|tr=Golden Gate Köprüsü;es=Puente Golden Gate|Золотые Ворота|جسر البوابة الذهبية|ゴールデン・ゲート・ブリッジ|金门大桥|Golden Gate
Hollywood|US|34.1016 -118.3390|76|Los Angeles||Голливуд|هوليوود|ハリウッド|好莱坞|Holivud
Niagara Falls|CA|43.0790 -79.0780|84|Table Rock|tr=Niagara Şelalesi;de=Niagarafälle;fr=Chutes du Niagara;es=Cataratas del Niágara;it=Cascate del Niagara|Ниагарский водопад|شلالات نياجارا|ナイアガラの滝|尼亚加拉瀑布|Niagara;Niyagara;Niagara Şelaleleri;Niagara Fälle;尼亚加拉
Lake Louise|CA|51.4170 -116.2170|70|Banff|tr=Louise Gölü;fr=Lac Louise;es=Lago Louise;it=Lago Louise|Озеро Луиз|بحيرة لويز|レイク・ルイーズ|露易丝湖|
Vancouver Island|CA|48.4284 -123.3656|58|Victoria|tr=Vancouver Adası;fr=Île de Vancouver;es=Isla de Vancouver;it=Isola di Vancouver|Остров Ванкувер|جزيرة فانكوفر|バンクーバー島|温哥华岛|
Riviera Maya|MX|20.6296 -87.0739|66|Playa del Carmen||Ривьера-Майя|ريفييرا مايا|リビエラ・マヤ|里维埃拉玛雅|
Teotihuacan|MX|19.6890 -98.8440|74|San Juan Teotihuacán|es=Teotihuacán|Теотиуакан|تيوتيهواكان|テオティワカン|特奥蒂瓦坎|Teotihuacán
Tikal|GT|17.2220 -89.6237|72|Petén||Тикаль|تيكال|ティカル|蒂卡尔|
# --- Caribbean
Bahamas|BS|25.0780 -77.3410|70|Nassau|tr=Bahamalar|Багамы|جزر البهاما|バハマ|巴哈马|The Bahamas
Jamaica|JM|18.4762 -77.8939|70|Montego Bay|tr=Jamaika;de=Jamaika;fr=Jamaïque;it=Giamaica|Ямайка|جامايكا|ジャマイカ|牙买加|
Puerto Rico|PR|18.4655 -66.1057|72|San Juan|tr=Porto Riko;fr=Porto Rico;it=Porto Rico|Пуэрто-Рико|بورتوريكو|プエルトリコ|波多黎各|
# --- South America
Machu Picchu|PE|-13.1631 -72.5450|88|Aguas Calientes||Мачу-Пикчу|ماتشو بيتشو|マチュ・ピチュ|马丘比丘|Machu Pichu;Machupicchu;Maçu Piçu;Machu Pikchu;Matchu Pitchu;Macchu Picchu;マチュピチュ
Lake Titicaca|PE|-15.8402 -70.0219|66|Puno|tr=Titikaka Gölü;de=Titicacasee;fr=Lac Titicaca;es=Lago Titicaca;it=Lago Titicaca|Титикака|بحيرة تيتيكاكا|チチカカ湖|的的喀喀湖|Titicaca;Titikaka
Nazca Lines|PE|-14.8280 -74.9430|66|Nazca|tr=Nazca Çizgileri;de=Nazca-Linien;fr=Géoglyphes de Nazca;es=Líneas de Nazca;it=Linee di Nazca|Линии Наска|خطوط نازكا|ナスカの地上絵|纳斯卡线条|Nasca
Uyuni Salt Flat|BO|-20.4600 -66.8250|70|Uyuni|tr=Uyuni Tuz Gölü;de=Salar de Uyuni;fr=Salar d'Uyuni;es=Salar de Uyuni;it=Salar de Uyuni|Солончак Уюни|سالار دي أويوني|ウユニ塩湖|乌尤尼盐沼|Salar de Uyuni;Uyuni Salt Flats;天空之镜
Galápagos Islands|EC|-0.7430 -90.3130|74|Puerto Ayora|tr=Galapagos Adaları;de=Galapagosinseln;fr=Îles Galápagos;es=Islas Galápagos;it=Isole Galápagos|Галапагосские острова|جزر غالاباغوس|ガラパゴス諸島|加拉帕戈斯群岛|Galapagos;Galápagos;Galapagos Inseln
Iguazu Falls|AR|-25.6860 -54.4440|80|Puerto Iguazú|tr=Iguazu Şelalesi;de=Iguazú-Wasserfälle;fr=Chutes d'Iguazú;es=Cataratas del Iguazú;it=Cascate dell'Iguazú|Водопады Игуасу|شلالات إجوازو|イグアスの滝|伊瓜苏瀑布|Iguaçu;Iguassu;Foz do Iguaçu Falls;Cataratas do Iguaçu
Patagonia|AR|-50.3379 -72.2648|70|El Calafate|tr=Patagonya;de=Patagonien;fr=Patagonie|Патагония|باتاغونيا|パタゴニア|巴塔哥尼亚|Patagonien
Perito Moreno Glacier|AR|-50.4730 -73.0290|68|El Calafate|tr=Perito Moreno Buzulu;de=Perito-Moreno-Gletscher;fr=Glacier Perito Moreno;es=Glaciar Perito Moreno;it=Ghiacciaio Perito Moreno|Перито-Морено|نهر بيريتو مورينو الجليدي|ペリト・モレノ氷河|佩里托莫雷诺冰川|Perito Moreno
Torres del Paine|CL|-51.0550 -73.0870|68|Puerto Natales||Торрес-дель-Пайне|توريس ديل باين|トーレス・デル・パイネ|百内国家公园|
Atacama Desert|CL|-22.9110 -68.2000|66|San Pedro de Atacama|tr=Atacama Çölü;de=Atacama-Wüste;fr=Désert d'Atacama;es=Desierto de Atacama;it=Deserto di Atacama|Атакама|صحراء أتاكاما|アタカマ砂漠|阿塔卡马沙漠|Atacama
Easter Island|CL|-27.1500 -109.4310|76|Hanga Roa|tr=Paskalya Adası;de=Osterinsel;fr=Île de Pâques;es=Isla de Pascua;it=Isola di Pasqua|Остров Пасхи|جزيرة القيامة|イースター島|复活节岛|Rapa Nui
Fernando de Noronha|BR|-3.8410 -32.4110|58|Vila dos Remédios||Фернанду-ди-Норонья|فرناندو دي نورونيا|フェルナンド・デ・ノローニャ|费尔南多迪诺罗尼亚|
Copacabana|BR|-22.9710 -43.1840|78|Rio de Janeiro||Копакабана|كوباكابانا|コパカバーナ|科帕卡巴纳|Copacabana Beach;Copacabana Plajı
Ipanema|BR|-22.9850 -43.2030|66|Rio de Janeiro||Ипанема|إيبانيما|イパネマ|伊帕内玛|
Amazon Rainforest|BR|-3.1303 -60.0230|62|Manaus|tr=Amazon Yağmur Ormanları;de=Amazonas-Regenwald;fr=Forêt amazonienne;es=Selva amazónica;it=Foresta amazzonica|Амазония|غابات الأمازون|アマゾン熱帯雨林|亚马逊雨林|Amazon;Amazonas;Amazonia;Amazon Ormanları
# --- Australia, New Zealand, Pacific
Uluru|AU|-25.3520 131.0230|80|Yulara||Улуру|أولورو|ウルル|乌鲁鲁|Ayers Rock;Uluru Kata Tjuta;エアーズロック;艾尔斯岩
Great Barrier Reef|AU|-16.9190 145.7780|76|Cairns|tr=Büyük Set Resifi;fr=Grande Barrière de corail;es=Gran Barrera de Coral;it=Grande barriera corallina|Большой Барьерный риф|الحاجز المرجاني العظيم|グレート・バリア・リーフ|大堡礁|Büyük Bariyer Resifi;Büyük Mercan Resifi
Great Ocean Road|AU|-38.6650 143.1040|68|Twelve Apostles||Великая океанская дорога|طريق المحيط العظيم|グレート・オーシャン・ロード|大洋路|Twelve Apostles;12 Apostles;On İki Havari
Blue Mountains|AU|-33.7320 150.3120|68|Katoomba|tr=Mavi Dağlar;fr=Montagnes Bleues;es=Montañas Azules;it=Montagne Blu|Голубые горы|الجبال الزرقاء|ブルー・マウンテンズ|蓝山|Three Sisters;Katoomba
Tasmania|AU|-42.8826 147.3281|64|Hobart|tr=Tazmanya;de=Tasmanien;fr=Tasmanie|Тасмания|تسمانيا|タスマニア|塔斯马尼亚|
Bondi Beach|AU|-33.8910 151.2770|72|Sydney|tr=Bondi Plajı|Бондай-Бич|شاطئ بوندي|ボンダイビーチ|邦迪海滩|Bondi
Milford Sound|NZ|-44.6710 167.9260|70|Fiordland||Милфорд-Саунд|ميلفورد ساوند|ミルフォード・サウンド|米尔福德峡湾|Fiordland
Hobbiton|NZ|-37.8580 175.6800|14|Matamata|tr=Hobbiton (Hobbit Köyü)|Хоббитон|هوبيتون|ホビット村|霍比屯|Hobbit Köyü;Hobbiton Movie Set
Bora Bora|PF|-16.5060 -151.7510|76|Vaitape||Бора-Бора|بورا بورا|ボラボラ島|波拉波拉岛|
Tahiti|PF|-17.5380 -149.5680|72|Papeete||Таити|تاهيتي|タヒチ|大溪地|
Fiji|FJ|-17.7730 177.4400|72|Nadi|tr=Fiji;de=Fidschi;fr=Fidji;es=Fiyi;it=Figi|Фиджи|فيجي|フィジー|斐济|Fidji
"""


def rows():
    out = []
    for n, s in enumerate(TABLE.strip().split("\n")):
        if s.startswith("#"): continue
        f = [x.strip() for x in s.split("|")]
        if len(f) not in (10, 11): raise SystemExit(f"areas.py, line {n + 1} of the table has {len(f)} fields: {s[:60]}")
        en, cc, at, w, town, latin, ru, ar, ja, zh, more = (f + [""])[:11]; lat, lon = map(float, at.split())
        names = {"en": en, **{l: en for l in ("tr", "de", "fr", "es", "it")}, **dict(x.split("=") for x in latin.split(";") if x), **{k: v for k, v in (("ru", ru), ("ar", ar), ("ja", ja), ("zh", zh)) if v}}
        out.append(dict(name=en, names={k: v for k, v in names.items() if v != en}, alt=[v for v in more.split(";") if v], cc=cc, lon=lon, lat=lat, w=float(w) + 6, pop=0, region=(town, {})))
    return out
