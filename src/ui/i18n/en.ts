/** English is the reference: its keys define the dictionary type. {x} are parameters; plural texts are objects by CLDR plural rule. */
export const en = {
  // --- general
  close: 'Close', back: 'Back', cancel: 'Cancel', retry: 'Try again', settings: 'Settings', about: 'About and licences', skip: 'Skip to the search',
  north: 'N', south: 'S', east: 'E', west: 'W',

  // --- landing
  tagline: 'See the way before you go', demoTitle: 'Or watch a trip',
  landTitle: 'See the way before you go',
  landSub: 'Choose a city, your start and a sight. The whole way then plays from above in half a minute: the streets, the stop, the ride, the last corner.',
  cityLabel: 'City or town', cityPh: 'Search any city or town', cityNone: 'No town called “{q}” was found.', cityErr: 'City search is not reachable right now.',
  packNote: 'This preview holds {n} cities. The full version works all over the world.',
  useLocation: 'Use my location', locating: 'Finding you…', popular: 'Popular cities', backTo: 'Back to {city}',
  settingUp: 'Setting up {city}', buildingHere: 'Setting up your surroundings',
  stData: 'Map data', stWorld: 'Streets and buildings', stTransit: 'Stops and lines', stFinish: 'Last touches', stReady: 'Ready',
  buildNote: 'The city is being built on your device from open map data. Large cities take a little longer.',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: 'Walk', sToStop: 'To the stop', sToStation: 'To the station', sToPier: 'To the pier', sWait: 'Wait', sBoard: 'Board', sRide: 'Ride', sChange: 'Change', sArrive: 'Arrive',
  tripSoon: 'Getting your trip ready. Just a moment…', gpuPause: 'The picture will be back in a moment…', problemGpuTitle: 'The picture has stopped', problemGpu: 'Your graphics card took a break. That happens when it has a lot to do. Nothing is lost: start again in the light setting and it should run smoothly.', retryLight: 'Start again, light setting', problemWebglTitle: '3D does not start here',
  problemTitle: 'We could not get there', problemOffline: 'There seems to be no internet connection. The map data is loaded live, so it is needed here.',
  problemWebgl: 'This browser does not offer 3D graphics (WebGL 2). Please try a current Chrome, Edge, Firefox or Safari, or turn on hardware acceleration in the browser settings.',
  problemLoad: 'This part of the world could not be loaded. Please try again in a moment.', otherCity: 'Choose another city',

  // --- explore
  changeCity: 'Change city', openCountry: 'Open country', fromLabel: 'Where are you?', toLabel: 'Where do you want to go?',
  swap: 'Swap start and destination', clear: 'Clear', pickMap: 'Choose on the map', pickHint: 'Tap a place on the map', myLocation: 'My location', mapPoint: 'Point on the map',
  noMatch: 'Nothing nearby is called “{q}”.', searchErr: 'The search did not answer.', grpSights: 'Sights', grpStops: 'Stops', grpStreets: 'Streets', suggestions: 'Suggestions',
  sightsIn: 'Must-see in {city}', sightsHere: 'Must-see around here', noSights: 'No well-known sights are recorded here. You can still search a street or choose a point on the map.',
  showWays: 'Show the ways', panelMore: 'Expand panel',
  takeMe: 'Take me there', startHere: 'Start here', lookAt: 'Look at it', localSigns: 'On local signs', rankIn: 'No. {n} in {city}', heightM: '{n} high', distFrom: '{d} from your start',
  descLoading: 'Loading the description', descNone: 'There is no description to show right now.', source: 'Source', linesHere: 'Lines at this stop',

  // --- category filter and categories
  cAll: 'All', gWorship: 'Worship', gHistory: 'History', gMuseum: 'Museums', gViews: 'Views', gNature: 'Nature', gCity: 'City life', gTravel: 'Stations', gOther: 'Other',
  mosque: 'Mosque', church: 'Church', temple: 'Temple', palace: 'Palace', castle: 'Castle', museum: 'Museum', tower: 'Tower', monument: 'Monument', market: 'Market', square: 'Square',
  bridge: 'Bridge', park: 'Park', viewpoint: 'Viewpoint', beach: 'Beach', street: 'Street', stadium: 'Stadium', theatre: 'Theatre', zoo: 'Zoo', ruins: 'Ancient site', station: 'Station',
  airport: 'Airport', pier: 'Pier', hotel: 'Hotel', building: 'Building', nature: 'Nature', other: 'Sight',

  // --- the film from above: one sentence for every step
  fOpen: '{n}: {t} in all', fWalk: 'Walk {d} to {n}', fWalkStop: 'Walk {d} to the {n} stop', fWalkStation: 'Walk {d} to {n} station', fWalkRail: 'Walk {d} to {n} station', fWalkPier: 'Walk {d} to {n} pier', fWalkTaxi: 'Walk {d} to the taxi', fTake: 'Take the {l} towards {h}', fTakeLine: 'Take the {l}', fTaxi: 'Take a taxi', fRide: { one: 'Ride {n} stop, {t}', other: 'Ride {n} stops, {t}' }, fRidePier: { one: 'Stay on for {n} pier, {t}', other: 'Stay on for {n} piers, {t}' }, fCross: 'Cross by ferry, {t}', fDrive: 'Ride {d}, {t}', fEvery: 'every {t}', fWait: 'wait about {t}', fDone: 'You are there: {t} in all', stepsTitle: 'Step by step', closer: 'Look closer', backToWay: 'Back to the way', seeking: 'Searching…', print: 'Print the steps',

  // --- routes
  waysTitle: 'Ways to get there', searching: 'Looking for the best ways…', noRoutes: 'No way was found between these two points. Try a start closer to a street.',
  noTransit: 'There is no open public transport data for this area yet, so you see the walk and a taxi ride.',
  fewTransit: 'The public transport data for this city is still incomplete. You may find more lines on the spot than are shown here.', goneTaxi: 'We took the taxi off the list: on our map no road joins these two places. There may be water in between, or a gap in the data.', goneTrip: 'We took that trip off the list: part of its way is missing on our map. Please try one of the others or another start.', stopPlain: 'Stop',
  fastest: 'Fastest', fastestPublic: 'Fastest public transport', lessWalking: 'Little walking', fewestTransfers: 'Fewest changes', scenic: 'Scenic', walkOnly: 'On foot', rail: 'By rail', busTag: 'By bus', ferryTag: 'By boat', taxiTag: 'Taxi', lastByCable: 'then by cable car, {d}',
  onFoot: '{d} on foot', uphill: '{n} uphill', transfersN: { one: '{n} change', other: '{n} changes' }, direct: 'Direct',
  details: 'Details', wait: 'wait {t}', approx: 'approx.', towards: 'towards {h}', getOff: 'Get off at {n}', stopsN: { one: '{n} stop', other: '{n} stops' }, piersN: { one: '{n} pier', other: '{n} piers' },
  via: 'via {s}', estimate: 'Times and intervals are estimates, not a live timetable.', start: 'Start', destination: 'Destination',
  mWalk: 'Walk', mBus: 'Bus', mTrolleybus: 'Trolleybus', mTram: 'Tram', mMetro: 'Metro', mRail: 'Train', mFunicular: 'Funicular', mMonorail: 'Monorail', mFerry: 'Ferry', mTaxi: 'Taxi',

  // --- journey: instructions
  goStart: 'Set off', goStraight: 'Go straight on', goLeft: 'Turn left', goRight: 'Turn right', goSlightLeft: 'Keep left', goSlightRight: 'Keep right', goCross: 'Cross the street',
  goStairsUp: 'Up the stairs', goStairsDown: 'Down the stairs', goBridge: 'Over the bridge', goUnderpass: 'Through the underpass', goArrive: 'You are there', goStop: 'To the stop', goStation: 'To the station', goPier: 'To the pier',
  waitFor: 'Wait here', boardNow: 'Get on', alightNow: 'Get off here', nextIsYours: 'Get off at the next stop',
  gate: 'Tap your card at the gate', descend: 'Down to the platform', ascend: 'Up to the street', taxiWait: 'Your taxi is coming', nextStop: 'Next stop', yourStop: 'Your stop', stopsLeft: { one: 'stop left', other: 'stops left' }, nextPier: 'Next pier', yourPier: 'Your pier', nextPierIsYours: 'Get off at the next pier', piersLeft: { one: 'pier left', other: 'piers left' },

  // --- journey: controls
  play: 'Play', pause: 'Pause', prevLeg: 'Previous part', nextLeg: 'Next part', speed: 'Speed', timeline: 'Timeline of the trip', camera: 'Camera', camTps: 'Follow', camFps: 'My eyes', camBird: 'From above', camCinema: 'Film', camFree: 'Free',
  dayTime: 'Time of day', soundOn: 'Sound on', soundOff: 'Sound off', exit: 'End the trip', recenter: 'Back to the traveller', ofTotal: '{a} of {b}', tip: 'Good to know',

  // --- journey: tips
  tipPayRide: 'Have your card or some coins ready. The stop is close.', tipPayRail: 'Buy or top up your ticket before the gate. Machines usually speak English.',
  tipSideRight: 'Traffic keeps right here. Your {m} comes from the left.', tipSideLeft: 'Traffic keeps left here. Your {m} comes from the right.', tipWave: 'Raise your hand when the bus comes, so the driver stops.',
  tipLookLeft: 'Look left first, then right.', tipLookRight: 'Look right first: traffic keeps left here.', tipSignal: 'Wait for green and look both ways.',
  tipFrontDoor: 'Get on at the front and tap your card there.', tipLetOut: 'Let people get off first, then step in.', tipGateKeep: 'Keep the ticket. You may need it again at the exit.',
  tipEscRight: 'Stand on the right on escalators, the left side is for walking.', tipEscLeft: 'Stand on the left on escalators here, the right side is for walking.',
  tipHold: 'Hold on, the ride starts with a jolt.', tipPress: 'Yours is the next stop: press the stop button now.', tipRearDoor: 'Leave by the middle or rear door.', tipDoorSide: 'Move towards the door, your stop is next.',
  tipFerry: 'The outer deck has the best view. Take a jacket, it gets windy.', tipFunicular: 'The front end has the widest view.', tipWindow: 'Look out of the window, this is the scenic part.', tipExitSigns: 'Follow the exit signs with your street name.',
  tipTaxiMeter: 'Check that the meter is running when you set off.', tipTaxiShow: 'Show this to the driver: {n}', tipWorship: 'A place of worship: cover shoulders and knees, keep your voice low.', tipMosque: 'Visiting a mosque: shoes off, shoulders and knees covered, a scarf for women.',

  // --- arrival
  wayBack: 'Way back', anotherPlace: 'Another sight', playAgain: 'Watch again',

  // --- settings
  language: 'Language', quality: 'Picture quality', qAuto: 'Automatic', qLow: 'Light', qMedium: 'Medium', qHigh: 'High', qUltra: 'Ultra', qNote: 'Automatic follows the speed of your device.',
  labels: 'Names on the map', labelsNote: 'Sights, stops and streets', sound: 'Sound', soundNote: 'In the street: traffic, vehicles, announcements', keys: 'Keyboard',
  kPlay: 'Play or pause', kSeek: 'A little back or forward', kLeg: 'Previous or next step', kCamera: 'Change camera (in the street)', kSound: 'Sound', kEsc: 'Close or go back', space: 'Space',

  // --- about
  abIntro: 'Touristic3D shows you the way to a sight as a short film from above, in a 3D model of the real city, anywhere in the world: street names, stops, line numbers. “Look closer” takes you down into the street. The model is made on your device, live, from open map data.',
  abOwn: 'All shapes, vehicles, people, icons and sounds were made for this app. No photos, no satellite pictures, no brand liveries and no logos are used.',
  abEst: 'Travel times, waiting times and intervals are estimates. They are not live. Check with the operator before an important trip.',
  abAff: 'Touristic3D is independent. It is not connected with any transport operator, city or sight; names and line numbers only help you to find your way.',
  abPrivacyT: 'Privacy', abPrivacy: 'Your location is asked for only when you tap “Use my location”; the exact position stays on your device.',
  abNoTrack: 'There are no cookies, no accounts, no advertising and no visitor counting. Your settings and the parts of the map you have already loaded are kept in this browser only.',
  abHosts: 'The page, the map and the descriptions come straight from the services below. As with every website, they receive your IP address and see what is loaded, and so roughly which area you are looking at.',
  srcSite: 'This website', srcTiles: 'Map and heights of the area you look at',
  abMap: 'Map', abHeights: 'Heights', abSights: 'Sights and descriptions', abSoftware: 'Software', abFonts: 'Typefaces', abLicence: 'Licence', abDates: 'Data from {d}', abExtra: 'Further sources in this area',
  srcOsm: 'Streets, buildings, land use, public transport lines and stops', srcOverture: 'Combined world map: buildings, streets, water, places', srcFootprints: 'Extra building outlines, part of Overture Maps', srcCover: 'Forest, grassland, fields and desert beyond the mapped areas', srcTerrain: 'Elevation tiles, compiled from many public surveys',
  srcWikidata: 'Names and fame of the sights', srcWikipedia: 'Descriptions, loaded when you open a sight', srcFonts: 'Lettering of this app', srcLib: 'Open source libraries',
  srcWorld: 'Our own collection of towns, sights and public transport lines, made from the sources named here', srcPlaces: 'Shops, cafés and sights, part of Overture Maps', srcBase: 'More streets, land and water, part of Overture Maps',

  // --- hints from the app
  hintFree: 'Drag to turn, two fingers or the wheel to move', hintLocation: 'Your location is not available. Choose the start on the map instead.',

} as const;
