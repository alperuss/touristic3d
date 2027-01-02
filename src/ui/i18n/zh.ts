import type { Dict } from './types';
export const zh: Dict = {
  close: '关闭', back: '返回', cancel: '取消', retry: '重试', settings: '设置', about: '关于与许可', skip: '跳到搜索',
  north: '北', south: '南', east: '东', west: '西',

  tagline: '出发之前，先看看路', demoTitle: '或者看一段行程',

  landTitle: '出发之前，先看看路',
  landSub: '选好城市、起点和目的地，半分钟内从空中看完整段路线：街道、车站、乘车，直到最后一个街角。',
  cityLabel: '城市或城镇', cityPh: '搜索世界各地的城市', cityNone: '没有找到名为“{q}”的地方。', cityErr: '城市搜索暂时无法连接。',
  packNote: '此预览版包含 {n} 座城市。完整版适用于全世界。',
  useLocation: '使用我的位置', locating: '正在确定位置…', popular: '热门城市', backTo: '返回{city}',
  settingUp: '正在搭建{city}', buildingHere: '正在搭建你的周边',
  stData: '地图数据', stWorld: '街道和建筑', stTransit: '车站和线路', stFinish: '最后修饰', stReady: '就绪',
  buildNote: '城市由开放地图数据在你的设备上实时搭建。大城市需要稍长时间。',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: '步行', sToStop: '走到车站', sToStation: '走到车站', sToPier: '走到码头', sWait: '候车', sBoard: '上车', sRide: '乘车', sChange: '换乘', sArrive: '到达',
  tripSoon: '正在准备行程，请稍候…', gpuPause: '画面马上恢复…', problemGpuTitle: '画面停住了', problemGpu: '显卡暂时停止了工作，负载过高时可能会这样。没有任何内容丢失：用轻量设置重新开始，应该就能流畅运行。', retryLight: '用轻量设置重新开始', problemWebglTitle: '这里无法启动 3D',
  problemTitle: '加载失败', problemOffline: '似乎没有网络连接。地图数据是实时加载的，因此需要联网。',
  problemWebgl: '此浏览器不提供 3D 图形（WebGL 2）。请使用最新版的 Chrome、Edge、Firefox 或 Safari，或在浏览器设置中开启硬件加速。',
  problemLoad: '无法加载这一地区，请稍后重试。', otherCity: '选择其他城市',

  changeCity: '更换城市', openCountry: '乡村地区', fromLabel: '你在哪里？', toLabel: '你想去哪里？',
  swap: '交换起点和终点', clear: '清除', pickMap: '在地图上选择', pickHint: '点一下地图上的位置', myLocation: '我的位置', mapPoint: '地图上的点',
  noMatch: '附近没有名为“{q}”的地方。', searchErr: '搜索没有响应。', grpSights: '景点', grpStops: '车站', grpStreets: '街道', suggestions: '建议',
  sightsIn: '{city}必看', sightsHere: '附近必看', noSights: '这里没有收录知名景点。你仍可搜索街道，或在地图上选点。',
  showWays: '查看路线', panelMore: '展开面板',
  takeMe: '带我去', startHere: '从这里出发', lookAt: '近看', localSigns: '当地标牌写法', rankIn: '{city}第 {n} 名', heightM: '高 {n}', distFrom: '距起点 {d}',
  descLoading: '正在加载介绍', descNone: '暂时没有可显示的介绍。', source: '来源', linesHere: '本站线路',

  cAll: '全部', gWorship: '宗教场所', gHistory: '历史', gMuseum: '博物馆', gViews: '观景', gNature: '自然', gCity: '城市生活', gTravel: '车站', gOther: '其他',
  mosque: '清真寺', church: '教堂', temple: '寺庙', palace: '宫殿', castle: '城堡', museum: '博物馆', tower: '塔', monument: '纪念碑', market: '市场', square: '广场',
  bridge: '桥', park: '公园', viewpoint: '观景点', beach: '海滩', street: '街道', stadium: '体育场', theatre: '剧院', zoo: '动物园', ruins: '古迹', station: '车站',
  airport: '机场', pier: '码头', hotel: '酒店', building: '建筑', nature: '自然', other: '景点',

  // --- the film from above: one sentence for every step
  fOpen: '到{n}共{t}', fWalk: '步行{d}到{n}', fWalkStop: '步行{d}到{n}站', fWalkStation: '步行{d}到{n}站', fWalkRail: '步行{d}到{n}站', fWalkPier: '步行{d}到{n}码头', fWalkTaxi: '步行{d}到出租车', fTake: '乘坐{l}，开往{h}', fTakeLine: '乘坐{l}', fTaxi: '乘坐出租车', fRide: { other: '坐{n}站，{t}' }, fRidePier: { other: '乘船{n}站，{t}' }, fCross: '乘渡轮过去，{t}', fDrive: '行驶{d}，{t}', fEvery: '每{t}一班', fWait: '约等{t}', fDone: '到了，全程{t}', stepsTitle: '分步说明', closer: '走近看看', backToWay: '回到路线', seeking: '搜索中…', print: '打印步骤',

  waysTitle: '怎么去', searching: '正在寻找最佳路线…', noRoutes: '两点之间没有找到路线。请选择离街道更近的起点。',
  noTransit: '这一地区暂无开放的公共交通数据，因此只显示步行和出租车。',
  fewTransit: '这座城市的公共交通数据还不完整。当地的线路可能比这里显示的更多。', goneTaxi: '我们已从列表中去掉出租车：地图上没有道路连接这两个地点，中间可能隔着水，也可能是数据缺失。', goneTrip: '我们已从列表中去掉这条路线：地图上缺少其中一段。请试试其他方式或换一个起点。', stopPlain: '车站',
  fastest: '最快', fastestPublic: '公共交通最快', lessWalking: '少走路', fewestTransfers: '换乘最少', scenic: '风景好', walkOnly: '步行', rail: '轨道交通', busTag: '公交', ferryTag: '轮渡', taxiTag: '出租车', lastByCable: '最后乘缆车，{d}',
  onFoot: '步行 {d}', uphill: '上坡 {n}', transfersN: { other: '换乘 {n} 次' }, direct: '直达',
  details: '详情', wait: '等待 {t}', approx: '大约', towards: '开往{h}', getOff: '在{n}下车', stopsN: { other: '{n} 站' }, piersN: { other: '{n}个码头' },
  via: '经{s}', estimate: '时间和班次间隔均为估计值，并非实时时刻表。', start: '起点', destination: '终点',
  mWalk: '步行', mBus: '公交车', mTrolleybus: '无轨电车', mTram: '有轨电车', mMetro: '地铁', mRail: '火车', mFunicular: '缆索铁路', mMonorail: '单轨列车', mFerry: '渡轮', mTaxi: '出租车',

  goStart: '出发', goStraight: '直行', goLeft: '左转', goRight: '右转', goSlightLeft: '靠左走', goSlightRight: '靠右走', goCross: '过马路',
  goStairsUp: '上台阶', goStairsDown: '下台阶', goBridge: '过桥', goUnderpass: '走地下通道', goArrive: '到了', goStop: '走到车站', goStation: '走到车站', goPier: '走到码头',
  waitFor: '在这里等', boardNow: '上车', alightNow: '在这里下车', nextIsYours: '下一站下车',
  gate: '在闸机刷卡', descend: '下到站台', ascend: '上到街面', taxiWait: '出租车正在赶来', nextStop: '下一站', yourStop: '下车站', stopsLeft: { other: '站后下车' }, nextPier: '下一个码头', yourPier: '下船码头', nextPierIsYours: '下一个码头下船', piersLeft: { other: '个码头后下船' },

  play: '播放', pause: '暂停', prevLeg: '上一段', nextLeg: '下一段', speed: '速度', timeline: '行程时间轴', camera: '视角', camTps: '跟随', camFps: '第一人称', camBird: '俯瞰', camCinema: '电影', camFree: '自由',
  dayTime: '一天中的时间', soundOn: '声音已开', soundOff: '声音已关', exit: '结束行程', recenter: '回到旅行者', ofTotal: '{a} / {b}', tip: '小贴士',

  tipPayRide: '车站快到了，请准备好交通卡或零钱。', tipPayRail: '进闸前先买票或充值，售票机一般有英文界面。',
  tipSideRight: '这里靠右行驶，{m}从左边来。', tipSideLeft: '这里靠左行驶，{m}从右边来。', tipWave: '公交车来时请招手，司机才会停车。',
  tipLookLeft: '先看左边，再看右边。', tipLookRight: '先看右边：这里靠左行驶。', tipSignal: '等绿灯亮，并注意两边来车。',
  tipFrontDoor: '从前门上车，在那里刷卡。', tipLetOut: '先下后上。', tipGateKeep: '请保留车票，出站时可能还要用。',
  tipEscRight: '乘扶梯请靠右站，左侧留给行走的人。', tipEscLeft: '这里乘扶梯靠左站，右侧留给行走的人。',
  tipHold: '请扶稳，起步时会晃动。', tipPress: '下一站就到了，请现在按下车铃。', tipRearDoor: '请从中门或后门下车。', tipDoorSide: '下一站下车，请往车门移动。',
  tipFerry: '外侧甲板视野最好。风大，记得带外套。', tipFunicular: '车厢端头视野最开阔。', tipWindow: '看看窗外，这是风景最好的一段。', tipExitSigns: '跟随写有你要去的街道名的出口指示牌。',
  tipTaxiMeter: '出发时确认计价器已打开。', tipTaxiShow: '给司机看这个：{n}', tipWorship: '这里是宗教场所：请遮住肩膀和膝盖，保持安静。', tipMosque: '参观清真寺：脱鞋，遮住肩膀和膝盖，女士请戴头巾。',

  wayBack: '返程', anotherPlace: '其他地方', playAgain: '再看一次',

  language: '语言', quality: '画质', qAuto: '自动', qLow: '轻量', qMedium: '中', qHigh: '高', qUltra: '极高', qNote: '自动模式会适应设备速度。',
  labels: '地图上的名称', labelsNote: '景点、车站和街道', sound: '声音', soundNote: '街景中：车流、车辆、报站', keys: '键盘',
  kPlay: '播放或暂停', kSeek: '稍微后退或前进', kLeg: '上一步或下一步', kCamera: '切换视角（街景中）', kSound: '声音', kEsc: '关闭或返回', space: '空格',

  abIntro: 'Touristic3D 在真实城市的 3D 模型中，用一段从空中俯瞰的短片告诉你怎么去景点，世界各地都可以：街道名、车站、线路号一目了然。点“走近看看”就能下到街上。模型由开放地图数据在你的设备上实时生成。',
  abOwn: '所有形状、车辆、人物、图标和声音都是为本应用制作的。不使用照片、卫星图像、企业涂装或标志。',
  abEst: '行程时间、等待时间和班次间隔都是估计值，并非实时信息。重要出行前请向运营方确认。',
  abAff: 'Touristic3D 是独立应用，与任何交通运营方、城市或景点均无关联。名称和线路编号仅用于帮助你认路。',
  abPrivacyT: '隐私', abPrivacy: '只有当你点按“使用我的位置”时，才会询问你的位置；确切位置只留在你的设备上。',
  abNoTrack: '没有 Cookie，没有账户，没有广告，也不统计访客。你的设置和已加载的地图只保存在此浏览器中。',
  abHosts: '页面、地图和介绍文字直接来自下列服务。与任何网站一样，它们会收到你的 IP 地址，并看到加载了哪些内容，因此也大致知道你在看哪个地区。',
  srcSite: '本网站', srcTiles: '你所查看地区的地图与高程',
  abMap: '地图', abHeights: '高程', abSights: '景点与介绍', abSoftware: '软件', abFonts: '字体', abLicence: '许可协议', abDates: '数据日期：{d}', abExtra: '此地区的其他来源',
  srcOsm: '街道、建筑、土地利用、公交线路和车站', srcOverture: '整合的世界地图：建筑、街道、水域、地点', srcFootprints: 'Overture Maps 中包含的补充建筑轮廓', srcCover: '地图未标绘区域的森林、草地、农田和沙漠', srcTerrain: '由多项公共测绘汇编的高程数据',
  srcWikidata: '景点名称与知名度', srcWikipedia: '介绍文字，打开景点时加载', srcFonts: '本应用使用的字体', srcLib: '开源软件库',
  srcWorld: '我们根据此处所列来源整理的城市、景点和公共交通线路数据', srcPlaces: 'Overture Maps 中包含的商店、咖啡馆和景点', srcBase: 'Overture Maps 中包含的补充街道、陆地和水域',

  hintFree: '拖动旋转，双指或滚轮移动', hintLocation: '无法获取你的位置，请在地图上选择起点。',

};
