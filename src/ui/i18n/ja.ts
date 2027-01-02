import type { Dict } from './types';
export const ja: Dict = {
  close: '閉じる', back: '戻る', cancel: 'キャンセル', retry: 'もう一度試す', settings: '設定', about: 'このアプリとライセンス', skip: '検索へ移動',
  north: '北', south: '南', east: '東', west: '西',

  tagline: '出かける前に、道を見よう', demoTitle: 'または旅の例を見る',

  landTitle: '出かける前に、道を見よう',
  landSub: '街、出発地、行き先を選ぶと、道のり全体を上空から約30秒で見られます。通り、停留所、乗り物、最後の曲がり角まで。',
  cityLabel: '都市・町', cityPh: '世界の都市や町を検索', cityNone: '「{q}」という場所は見つかりませんでした。', cityErr: '現在、都市の検索に接続できません。',
  packNote: 'このプレビューでは{n}都市を試せます。完全版は世界中で使えます。',
  useLocation: '現在地を使う', locating: '現在地を確認しています…', popular: '人気の都市', backTo: '{city}に戻る',
  settingUp: '{city}を準備しています', buildingHere: '周辺を準備しています',
  stData: '地図データ', stWorld: '道路と建物', stTransit: '停留所と路線', stFinish: '仕上げ', stReady: '準備完了',
  buildNote: '街はオープンな地図データから、お使いの端末の中で組み立てられます。大都市は少し時間がかかります。',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: '歩く', sToStop: '停留所へ', sToStation: '駅へ', sToPier: '桟橋へ', sWait: '待つ', sBoard: '乗る', sRide: '移動', sChange: '乗り換え', sArrive: '到着',
  tripSoon: '旅の準備をしています。少しお待ちください…', gpuPause: 'まもなく表示が戻ります…', problemGpuTitle: '画面が止まりました', problemGpu: 'グラフィックカードが一時停止しました。負荷が高いと起こることがあります。失われたものはありません。軽い設定でもう一度始めると、なめらかに動くはずです。', retryLight: '軽い設定で再開', problemWebglTitle: 'ここでは3Dを表示できません',
  problemTitle: '読み込めませんでした', problemOffline: 'インターネットに接続されていないようです。地図データはその場で読み込むため、接続が必要です。',
  problemWebgl: 'このブラウザーは3Dグラフィックス（WebGL 2）に対応していません。Chrome、Edge、Firefox、Safariの最新版を試すか、ブラウザーの設定でハードウェアアクセラレーションを有効にしてください。',
  problemLoad: 'この地域を読み込めませんでした。少し待ってからもう一度お試しください。', otherCity: '別の都市を選ぶ',

  changeCity: '都市を変更', openCountry: '郊外', fromLabel: '出発地は？', toLabel: '行きたい場所は？',
  swap: '出発地と目的地を入れ替える', clear: '消去', pickMap: '地図から選ぶ', pickHint: '地図上の場所をタップしてください', myLocation: '現在地', mapPoint: '地図上の地点',
  noMatch: '近くに「{q}」は見つかりません。', searchErr: '検索の応答がありません。', grpSights: '見どころ', grpStops: '停留所・駅', grpStreets: '通り', suggestions: '候補',
  sightsIn: '{city}の必見スポット', sightsHere: '周辺の必見スポット', noSights: 'この辺りには有名な見どころの登録がありません。通りを検索するか、地図から地点を選べます。',
  showWays: '行き方を見る', panelMore: 'パネルを広げる',
  takeMe: 'ここへ行く', startHere: 'ここから出発', lookAt: '近くで見る', localSigns: '現地の表記', rankIn: '{city}で{n}番目に有名', heightM: '高さ{n}', distFrom: '出発地から{d}',
  descLoading: '説明を読み込んでいます', descNone: '今は表示できる説明がありません。', source: '出典', linesHere: 'この停留所の路線',

  cAll: 'すべて', gWorship: '寺社・教会', gHistory: '歴史', gMuseum: '博物館', gViews: '眺望', gNature: '自然', gCity: '街歩き', gTravel: '駅', gOther: 'その他',
  mosque: 'モスク', church: '教会', temple: '寺院', palace: '宮殿', castle: '城', museum: '博物館', tower: 'タワー', monument: '記念碑', market: '市場', square: '広場',
  bridge: '橋', park: '公園', viewpoint: '展望地', beach: 'ビーチ', street: '通り', stadium: 'スタジアム', theatre: '劇場', zoo: '動物園', ruins: '遺跡', station: '駅',
  airport: '空港', pier: '桟橋', hotel: 'ホテル', building: '建物', nature: '自然', other: '見どころ',

  // --- the film from above: one sentence for every step
  fOpen: '{n}まで合計{t}', fWalk: '{n}まで{d}歩く', fWalkStop: '「{n}」の乗り場まで{d}歩く', fWalkStation: '{n}駅まで{d}歩く', fWalkRail: '{n}駅まで{d}歩く', fWalkPier: '{n}桟橋まで{d}歩く', fWalkTaxi: 'タクシーまで{d}歩く', fTake: '{l}の{h}方面に乗る', fTakeLine: '{l}に乗る', fTaxi: 'タクシーに乗る', fRide: { other: '{n}区間乗車、{t}' }, fRidePier: { other: '船で桟橋{n}つ先まで、{t}' }, fCross: 'フェリーで渡る、{t}', fDrive: '{d}乗車、{t}', fEvery: '{t}間隔', fWait: '待ち時間 約{t}', fDone: '到着です。合計{t}', stepsTitle: '行き方の手順', closer: '近くで見る', backToWay: '道のりに戻る', seeking: '検索中…', print: '手順を印刷',

  waysTitle: '行き方', searching: '最適な行き方を探しています…', noRoutes: 'この2地点を結ぶ道が見つかりません。通りに近い出発地をお試しください。',
  noTransit: 'この地域には公共交通のオープンデータがまだないため、徒歩とタクシーを表示しています。',
  fewTransit: 'この街の公共交通データはまだ不完全です。現地にはここに出ていない路線もあるかもしれません。', goneTaxi: 'タクシーを一覧から外しました。この地図では二つの場所を結ぶ道路が見つかりません。間に水面があるか、データが欠けている可能性があります。', goneTrip: 'この行き方を一覧から外しました。途中の道が地図にありません。ほかの行き方か、別の出発地をお試しください。', stopPlain: '停留所',
  fastest: '最速', fastestPublic: '公共交通で最速', lessWalking: '歩きが少ない', fewestTransfers: '乗り換えが少ない', scenic: '景色がよい', walkOnly: '徒歩', rail: '鉄道', busTag: 'バス', ferryTag: '船', taxiTag: 'タクシー', lastByCable: '最後はロープウェイ、{d}',
  onFoot: '徒歩{d}', uphill: '上り{n}', transfersN: { other: '乗り換え{n}回' }, direct: '直通',
  details: '詳細', wait: '待ち時間 {t}', approx: '目安', towards: '{h}方面', getOff: '{n}で下車', stopsN: { other: '{n}駅' }, piersN: { other: '桟橋{n}か所' },
  via: '{s}経由', estimate: '所要時間と運行間隔は目安です。リアルタイムの時刻表ではありません。', start: '出発地', destination: '目的地',
  mWalk: '徒歩', mBus: 'バス', mTrolleybus: 'トロリーバス', mTram: '路面電車', mMetro: '地下鉄', mRail: '電車', mFunicular: 'ケーブルカー', mMonorail: 'モノレール', mFerry: 'フェリー', mTaxi: 'タクシー',

  goStart: '出発', goStraight: '直進', goLeft: '左に曲がる', goRight: '右に曲がる', goSlightLeft: '左方向へ', goSlightRight: '右方向へ', goCross: '道路を渡る',
  goStairsUp: '階段を上る', goStairsDown: '階段を下りる', goBridge: '橋を渡る', goUnderpass: '地下道を通る', goArrive: '到着です', goStop: '停留所へ', goStation: '駅へ', goPier: '桟橋へ',
  waitFor: 'ここで待つ', boardNow: '乗車', alightNow: 'ここで下車', nextIsYours: '次で下車',
  gate: '改札にカードをタッチ', descend: 'ホームへ下りる', ascend: '地上へ出る', taxiWait: 'タクシーが向かっています', nextStop: '次は', yourStop: '降りる場所', stopsLeft: { other: '駅先' }, nextPier: '次の桟橋', yourPier: '降りる桟橋', nextPierIsYours: '次の桟橋で下船', piersLeft: { other: 'つ先の桟橋' },

  play: '再生', pause: '一時停止', prevLeg: '前の区間', nextLeg: '次の区間', speed: '速度', timeline: '旅のタイムライン', camera: 'カメラ', camTps: '後ろから', camFps: '自分の目線', camBird: '上空から', camCinema: '映画風', camFree: '自由',
  dayTime: '時刻', soundOn: '音声オン', soundOff: '音声オフ', exit: '旅を終える', recenter: '旅行者に戻る', ofTotal: '{a} / {b}', tip: '知っておくと便利',

  tipPayRide: '停留所はすぐそこです。ICカードか小銭を用意しましょう。', tipPayRail: '改札の前で切符の購入かチャージを済ませましょう。',
  tipSideRight: 'ここは右側通行です。{m}は左から来ます。', tipSideLeft: 'ここは左側通行です。{m}は右から来ます。', tipWave: 'バスが来たら手を上げて合図しましょう。',
  tipLookLeft: 'まず左、次に右を見ましょう。', tipLookRight: 'まず右を見ましょう。ここは左側通行です。', tipSignal: '青信号を待ち、左右も確認しましょう。',
  tipFrontDoor: '前のドアから乗って、そこでカードをタッチします。', tipLetOut: '降りる人が先です。', tipGateKeep: '切符は出口でも必要なことがあります。なくさないように。',
  tipEscRight: 'エスカレーターでは右側に立ちます。', tipEscLeft: 'エスカレーターでは左側に立ちます。',
  tipHold: '発車時は揺れます。手すりにつかまりましょう。', tipPress: '次で降ります。今、降車ボタンを押しましょう。', tipRearDoor: '中央か後ろのドアから降ります。', tipDoorSide: '次で降ります。ドアの近くへ移動しましょう。',
  tipFerry: '景色は外のデッキがいちばん。風が強いので上着があると安心です。', tipFunicular: '車両の端がいちばん見晴らしのよい場所です。', tipWindow: '窓の外をどうぞ。ここが景色のよい区間です。', tipExitSigns: '通りの名前が書かれた出口案内に従いましょう。',
  tipTaxiMeter: '出発時にメーターが動いているか確認しましょう。', tipTaxiShow: '運転手にこれを見せましょう：{n}', tipWorship: '祈りの場所です。肩と膝を覆い、静かにしましょう。', tipMosque: 'モスクでは靴を脱ぎ、肩と膝を覆います。女性はスカーフも用意しましょう。',

  wayBack: '帰り道', anotherPlace: '別の場所', playAgain: 'もう一度見る',

  language: '言語', quality: '画質', qAuto: '自動', qLow: '軽い', qMedium: '中', qHigh: '高', qUltra: '最高', qNote: '自動は端末の性能に合わせます。',
  labels: '地図上の名前', labelsNote: '見どころ、停留所、通り', sound: '音', soundNote: '通りで：街の音、乗り物、案内放送', keys: 'キーボード',
  kPlay: '再生・一時停止', kSeek: '少し戻る・進む', kLeg: '前・次の手順', kCamera: 'カメラを切り替える（通りで）', kSound: '音', kEsc: '閉じる・戻る', space: 'スペース',

  abIntro: 'Touristic3Dは、世界中どこでも、見どころまでの行き方を、実在の街の3Dモデルを上空から見る短い映像で案内します。通りの名前、停留所、路線番号もわかります。「近くで見る」を押すと、通りに降りて歩けます。モデルはオープンな地図データから端末内でその場で作られます。',
  abOwn: '形、乗り物、人、アイコン、音はすべてこのアプリのために作られました。写真、衛星画像、企業の塗装、ロゴは使用していません。',
  abEst: '所要時間、待ち時間、運行間隔は目安で、リアルタイムではありません。大切な移動の前には交通事業者にご確認ください。',
  abAff: 'Touristic3Dは独立したアプリで、交通事業者、都市、観光施設とは関係ありません。名称と路線番号は道案内のためにだけ使っています。',
  abPrivacyT: 'プライバシー', abPrivacy: '現在地は「現在地を使う」をタップしたときだけお尋ねします。正確な位置は端末の外に出ません。',
  abNoTrack: 'Cookie、アカウント、広告、アクセス解析はありません。設定と読み込み済みの地図は、このブラウザーの中にだけ保存されます。',
  abHosts: 'ページ、地図、説明文は、下記のサービスから直接届きます。どのウェブサイトでも同じですが、各サービスにはIPアドレスと読み込んだ内容が伝わるため、見ているおおよその地域も分かります。',
  srcSite: 'このウェブサイト', srcTiles: '見ている地域の地図と標高',
  abMap: '地図', abHeights: '標高', abSights: '見どころと説明', abSoftware: 'ソフトウェア', abFonts: 'フォント', abLicence: 'ライセンス', abDates: 'データの日付：{d}', abExtra: 'この地域のその他の出典',
  srcOsm: '道路、建物、土地利用、路線と停留所', srcOverture: '統合された世界地図：建物、道路、水域、場所', srcFootprints: 'Overture Mapsに含まれる追加の建物輪郭', srcCover: '地図にない範囲の森林・草地・農地・砂漠', srcTerrain: '多くの公的測量をまとめた標高データ',
  srcWikidata: '見どころの名称と知名度', srcWikipedia: '説明文。見どころを開いたときに読み込みます', srcFonts: 'このアプリのフォント', srcLib: 'オープンソースライブラリ',
  srcWorld: 'ここに挙げた出典から作った、都市・見どころ・路線の独自データ集', srcPlaces: 'Overture Mapsに含まれる店舗、カフェ、見どころ', srcBase: 'Overture Mapsに含まれる追加の道路、陸地、水域',

  hintFree: 'ドラッグで回転、2本指かホイールで移動', hintLocation: '現在地を取得できません。地図から出発地を選んでください。',

};
