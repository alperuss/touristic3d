import type { Dict } from './types';
export const de: Dict = {
  close: 'Schließen', back: 'Zurück', cancel: 'Abbrechen', retry: 'Noch einmal versuchen', settings: 'Einstellungen', about: 'Über die App und Lizenzen', skip: 'Zur Suche springen',
  north: 'N', south: 'S', east: 'O', west: 'W',

  tagline: 'Den Weg sehen, bevor du losgehst', demoTitle: 'Oder eine Beispielfahrt ansehen',

  landTitle: 'Den Weg sehen, bevor du losgehst',
  landSub: 'Wähle Stadt, Start und Ziel. Dann siehst du den ganzen Weg in einer halben Minute von oben: die Straßen, die Haltestelle, die Fahrt, die letzte Ecke.',
  cityLabel: 'Stadt oder Ort', cityPh: 'Stadt oder Ort suchen', cityNone: 'Kein Ort namens „{q}“ gefunden.', cityErr: 'Die Ortssuche ist gerade nicht erreichbar.',
  packNote: 'Diese Vorschau enthält {n} Städte. Die Vollversion funktioniert weltweit.',
  useLocation: 'Meinen Standort verwenden', locating: 'Standort wird bestimmt…', popular: 'Beliebte Städte', backTo: 'Zurück nach {city}',
  settingUp: '{city} wird aufgebaut', buildingHere: 'Deine Umgebung wird aufgebaut',
  stData: 'Kartendaten', stWorld: 'Straßen und Gebäude', stTransit: 'Haltestellen und Linien', stFinish: 'Letzter Schliff', stReady: 'Fertig',
  buildNote: 'Die Stadt entsteht auf deinem Gerät aus offenen Kartendaten. Große Städte brauchen etwas länger.',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: 'Gehen', sToStop: 'Zur Haltestelle', sToStation: 'Zur Station', sToPier: 'Zum Anleger', sWait: 'Warten', sBoard: 'Einsteigen', sRide: 'Fahren', sChange: 'Umsteigen', sArrive: 'Ankunft',
  tripSoon: 'Die Reise wird vorbereitet. Einen Moment…', gpuPause: 'Das Bild ist gleich wieder da…', problemGpuTitle: 'Das Bild ist stehen geblieben', problemGpu: 'Deine Grafikkarte macht eine Pause. Das passiert, wenn sie sehr viel zu tun hat. Es ist nichts verloren: Starte in der leichten Einstellung neu, dann sollte alles flüssig laufen.', retryLight: 'Neu starten, leichte Einstellung', problemWebglTitle: '3D startet hier nicht',
  problemTitle: 'Das hat nicht geklappt', problemOffline: 'Offenbar gibt es keine Internetverbindung. Die Kartendaten werden live geladen, ohne Verbindung geht es nicht.',
  problemWebgl: 'Dieser Browser bietet keine 3D-Grafik (WebGL 2). Nimm bitte eine aktuelle Version von Chrome, Edge, Firefox oder Safari oder schalte in den Browser-Einstellungen die Hardwarebeschleunigung ein.',
  problemLoad: 'Dieser Teil der Welt konnte nicht geladen werden. Bitte versuch es gleich noch einmal.', otherCity: 'Andere Stadt wählen',

  changeCity: 'Stadt wechseln', openCountry: 'Ländliche Gegend', fromLabel: 'Wo bist du?', toLabel: 'Wohin möchtest du?',
  swap: 'Start und Ziel tauschen', clear: 'Leeren', pickMap: 'Auf der Karte wählen', pickHint: 'Tippe auf einen Ort auf der Karte', myLocation: 'Mein Standort', mapPoint: 'Punkt auf der Karte',
  noMatch: 'In der Nähe heißt nichts „{q}“.', searchErr: 'Die Suche hat nicht geantwortet.', grpSights: 'Sehenswürdigkeiten', grpStops: 'Haltestellen', grpStreets: 'Straßen', suggestions: 'Vorschläge',
  sightsIn: 'Sehenswert in {city}', sightsHere: 'Sehenswert in der Nähe', noSights: 'Hier sind keine bekannten Sehenswürdigkeiten verzeichnet. Du kannst trotzdem eine Straße suchen oder einen Punkt auf der Karte wählen.',
  showWays: 'Wege anzeigen', panelMore: 'Bereich vergrößern',
  takeMe: 'Bring mich hin', startHere: 'Hier starten', lookAt: 'Ansehen', localSigns: 'Auf Schildern vor Ort', rankIn: 'Nr. {n} in {city}', heightM: '{n} hoch', distFrom: '{d} von deinem Start',
  descLoading: 'Beschreibung wird geladen', descNone: 'Im Moment gibt es keine Beschreibung.', source: 'Quelle', linesHere: 'Linien an dieser Haltestelle',

  cAll: 'Alle', gWorship: 'Gotteshäuser', gHistory: 'Geschichte', gMuseum: 'Museen', gViews: 'Aussicht', gNature: 'Natur', gCity: 'Stadtleben', gTravel: 'Bahnhöfe', gOther: 'Weiteres',
  mosque: 'Moschee', church: 'Kirche', temple: 'Tempel', palace: 'Palast', castle: 'Burg', museum: 'Museum', tower: 'Turm', monument: 'Denkmal', market: 'Markt', square: 'Platz',
  bridge: 'Brücke', park: 'Park', viewpoint: 'Aussichtspunkt', beach: 'Strand', street: 'Straße', stadium: 'Stadion', theatre: 'Theater', zoo: 'Zoo', ruins: 'Antike Stätte', station: 'Bahnhof',
  airport: 'Flughafen', pier: 'Anleger', hotel: 'Hotel', building: 'Gebäude', nature: 'Natur', other: 'Sehenswürdigkeit',

  // --- the film from above: one sentence for every step
  fOpen: '{n}: insgesamt {t}', fWalk: 'Geh {d} bis {n}', fWalkStop: 'Geh {d} zur Haltestelle {n}', fWalkStation: 'Geh {d} zur Station {n}', fWalkRail: 'Geh {d} zum Bahnhof {n}', fWalkPier: 'Geh {d} zum Anleger {n}', fWalkTaxi: 'Geh {d} bis zum Taxi', fTake: 'Nimm die {l} Richtung {h}', fTakeLine: 'Nimm die {l}', fTaxi: 'Nimm ein Taxi', fRide: { one: 'Fahr {n} Station, {t}', other: 'Fahr {n} Stationen, {t}' }, fRidePier: { one: 'Fahr {n} Anleger, {t}', other: 'Fahr {n} Anleger, {t}' }, fCross: 'Mit der Fähre übersetzen, {t}', fDrive: 'Fahr {d}, {t}', fEvery: 'alle {t}', fWait: 'etwa {t} warten', fDone: 'Du bist da: insgesamt {t}', stepsTitle: 'Schritt für Schritt', closer: 'Genauer ansehen', backToWay: 'Zurück zum Weg', seeking: 'Suche läuft…', print: 'Schritte drucken',

  waysTitle: 'So kommst du hin', searching: 'Die besten Wege werden gesucht…', noRoutes: 'Zwischen diesen Punkten wurde kein Weg gefunden. Wähle einen Start näher an einer Straße.',
  noTransit: 'Für diese Gegend gibt es noch keine offenen Daten zum Nahverkehr. Deshalb siehst du den Fußweg und eine Taxifahrt.',
  fewTransit: 'Die Daten zum Nahverkehr dieser Stadt sind noch unvollständig. Vor Ort gibt es vielleicht mehr Linien als hier.', goneTaxi: 'Das Taxi haben wir aus der Liste genommen: Auf unserer Karte verbindet keine Straße diese beiden Orte. Vielleicht liegt Wasser dazwischen, oder die Daten haben eine Lücke.', goneTrip: 'Diese Fahrt haben wir aus der Liste genommen: Ein Teil des Weges fehlt auf unserer Karte. Versuch eine andere Verbindung oder einen anderen Start.', stopPlain: 'Haltestelle',
  fastest: 'Am schnellsten', fastestPublic: 'Schnellster Nahverkehr', lessWalking: 'Kurze Fußwege', fewestTransfers: 'Wenige Umstiege', scenic: 'Schöne Strecke', walkOnly: 'Zu Fuß', rail: 'Mit der Bahn', busTag: 'Mit dem Bus', ferryTag: 'Mit dem Schiff', taxiTag: 'Taxi', lastByCable: 'zuletzt mit der Seilbahn, {d}',
  onFoot: '{d} zu Fuß', uphill: '{n} bergauf', transfersN: { one: '{n} Umstieg', other: '{n} Umstiege' }, direct: 'Ohne Umstieg',
  details: 'Details', wait: '{t} warten', approx: 'ungefähr', towards: 'Richtung {h}', getOff: 'Steig aus: {n}', stopsN: { one: '{n} Station', other: '{n} Stationen' }, piersN: { one: '{n} Anleger', other: '{n} Anleger' },
  via: 'über {s}', estimate: 'Zeiten und Takte sind Schätzungen, kein Live-Fahrplan.', start: 'Start', destination: 'Ziel',
  mWalk: 'Fußweg', mBus: 'Bus', mTrolleybus: 'Oberleitungsbus', mTram: 'Straßenbahn', mMetro: 'U-Bahn', mRail: 'Zug', mFunicular: 'Standseilbahn', mMonorail: 'Einschienenbahn', mFerry: 'Fähre', mTaxi: 'Taxi',

  goStart: 'Los geht’s', goStraight: 'Geradeaus weiter', goLeft: 'Links abbiegen', goRight: 'Rechts abbiegen', goSlightLeft: 'Links halten', goSlightRight: 'Rechts halten', goCross: 'Straße überqueren',
  goStairsUp: 'Treppe hinauf', goStairsDown: 'Treppe hinunter', goBridge: 'Über die Brücke', goUnderpass: 'Durch die Unterführung', goArrive: 'Du bist da', goStop: 'Zur Haltestelle', goStation: 'Zur Station', goPier: 'Zum Anleger',
  waitFor: 'Hier warten', boardNow: 'Einsteigen', alightNow: 'Hier aussteigen', nextIsYours: 'Am nächsten Halt aussteigen',
  gate: 'Karte an die Sperre halten', descend: 'Hinunter zum Bahnsteig', ascend: 'Hinauf zur Straße', taxiWait: 'Dein Taxi kommt', nextStop: 'Nächster Halt', yourStop: 'Dein Halt', stopsLeft: { one: 'Halt noch', other: 'Halte noch' }, nextPier: 'Nächster Anleger', yourPier: 'Dein Anleger', nextPierIsYours: 'Am nächsten Anleger aussteigen', piersLeft: { one: 'Anleger noch', other: 'Anleger noch' },

  play: 'Abspielen', pause: 'Pause', prevLeg: 'Voriger Abschnitt', nextLeg: 'Nächster Abschnitt', speed: 'Tempo', timeline: 'Zeitleiste der Reise', camera: 'Kamera', camTps: 'Von hinten', camFps: 'Ich-Sicht', camBird: 'Von oben', camCinema: 'Film', camFree: 'Frei',
  dayTime: 'Tageszeit', soundOn: 'Ton an', soundOff: 'Ton aus', exit: 'Reise beenden', recenter: 'Zurück zur Figur', ofTotal: '{a} von {b}', tip: 'Gut zu wissen',

  tipPayRide: 'Halte Karte oder Kleingeld bereit, die Haltestelle ist gleich da.', tipPayRail: 'Kaufe oder lade dein Ticket vor der Sperre. Die Automaten haben meist auch ein englisches Menü.',
  tipSideRight: 'Hier herrscht Rechtsverkehr. {m} kommt von links.', tipSideLeft: 'Hier herrscht Linksverkehr. {m} kommt von rechts.', tipWave: 'Heb die Hand, wenn der Bus kommt, damit er hält.',
  tipLookLeft: 'Erst nach links schauen, dann nach rechts.', tipLookRight: 'Erst nach rechts schauen: Hier herrscht Linksverkehr.', tipSignal: 'Auf Grün warten und trotzdem in beide Richtungen schauen.',
  tipFrontDoor: 'Vorn einsteigen und dort die Karte ans Lesegerät halten.', tipLetOut: 'Erst aussteigen lassen, dann einsteigen.', tipGateKeep: 'Ticket behalten, am Ausgang wird es vielleicht noch einmal gebraucht.',
  tipEscRight: 'Auf Rolltreppen rechts stehen, links wird gegangen.', tipEscLeft: 'Auf Rolltreppen steht man hier links, rechts wird gegangen.',
  tipHold: 'Halt dich fest, das Anfahren ruckelt.', tipPress: 'Der nächste Halt ist deiner: jetzt den Halteknopf drücken.', tipRearDoor: 'Durch die mittlere oder hintere Tür aussteigen.', tipDoorSide: 'Geh schon zur Tür, dein Halt ist der nächste.',
  tipFerry: 'Draußen auf dem Deck ist die Aussicht am besten. Nimm eine Jacke mit, es ist windig.', tipFunicular: 'Ganz vorn im Wagen ist die Aussicht am weitesten.', tipWindow: 'Schau aus dem Fenster, jetzt kommt der schöne Teil.', tipExitSigns: 'Folge den Ausgangsschildern mit dem Namen deiner Straße.',
  tipTaxiMeter: 'Achte beim Losfahren darauf, dass das Taxameter läuft.', tipTaxiShow: 'Zeig das dem Fahrer: {n}', tipWorship: 'Ein Gotteshaus: Schultern und Knie bedecken, leise sprechen.', tipMosque: 'In der Moschee: Schuhe aus, Schultern und Knie bedeckt, für Frauen ein Kopftuch.',

  wayBack: 'Rückweg', anotherPlace: 'Anderes Ziel', playAgain: 'Noch einmal',

  language: 'Sprache', quality: 'Bildqualität', qAuto: 'Automatisch', qLow: 'Leicht', qMedium: 'Mittel', qHigh: 'Hoch', qUltra: 'Sehr hoch', qNote: 'Automatisch passt sich der Geschwindigkeit deines Geräts an.',
  labels: 'Namen auf der Karte', labelsNote: 'Sehenswürdigkeiten, Haltestellen und Straßen', sound: 'Ton', soundNote: 'Auf der Straße: Verkehr, Fahrzeuge, Durchsagen', keys: 'Tastatur',
  kPlay: 'Abspielen oder Pause', kSeek: 'Ein Stück zurück oder vor', kLeg: 'Voriger oder nächster Schritt', kCamera: 'Kamera wechseln (auf der Straße)', kSound: 'Ton', kEsc: 'Schließen oder zurück', space: 'Leertaste',

  abIntro: 'Touristic3D zeigt dir den Weg zu einem Ziel als kurzen Film von oben, in einem 3D-Modell der echten Stadt, überall auf der Welt: Straßennamen, Haltestellen, Liniennummern. „Genauer ansehen“ bringt dich hinunter auf die Straße. Das Modell entsteht live auf deinem Gerät aus offenen Kartendaten.',
  abOwn: 'Alle Formen, Fahrzeuge, Menschen, Symbole und Klänge wurden für diese App gemacht. Es gibt keine Fotos, keine Satellitenbilder, keine Firmenlackierungen und keine Logos.',
  abEst: 'Fahrzeiten, Wartezeiten und Takte sind Schätzungen und nicht live. Frag vor einer wichtigen Fahrt beim Verkehrsbetrieb nach.',
  abAff: 'Touristic3D ist unabhängig und mit keinem Verkehrsbetrieb, keiner Stadt und keiner Sehenswürdigkeit verbunden. Namen und Liniennummern dienen nur der Orientierung.',
  abPrivacyT: 'Datenschutz', abPrivacy: 'Nach deinem Standort wird nur gefragt, wenn du auf „Meinen Standort verwenden“ tippst; die genaue Position bleibt auf deinem Gerät.',
  abNoTrack: 'Es gibt keine Cookies, keine Anmeldung, keine Werbung und keine Besucherzählung. Deine Einstellungen und die schon geladenen Kartenteile liegen nur in diesem Browser.',
  abHosts: 'Seite, Karte und Beschreibungen kommen direkt von den folgenden Diensten. Wie bei jeder Website erhalten sie deine IP-Adresse und sehen, was geladen wird, also auch ungefähr, welche Gegend du dir ansiehst.',
  srcSite: 'Diese Website', srcTiles: 'Karte und Höhen der Gegend, die du dir ansiehst',
  abMap: 'Karte', abHeights: 'Höhen', abSights: 'Sehenswürdigkeiten und Beschreibungen', abSoftware: 'Software', abFonts: 'Schriften', abLicence: 'Lizenz', abDates: 'Datenstand: {d}', abExtra: 'Weitere Quellen in dieser Gegend',
  srcOsm: 'Straßen, Gebäude, Landnutzung, Linien und Haltestellen', srcOverture: 'Zusammengeführte Weltkarte: Gebäude, Straßen, Wasser, Orte', srcFootprints: 'Weitere Gebäudeumrisse, Teil von Overture Maps', srcCover: 'Wald, Wiesen, Felder und Wüste außerhalb der kartierten Flächen', srcTerrain: 'Höhendaten aus vielen öffentlichen Vermessungen',
  srcWikidata: 'Namen und Bekanntheit der Sehenswürdigkeiten', srcWikipedia: 'Beschreibungen, geladen beim Öffnen eines Ortes', srcFonts: 'Die Schrift dieser App', srcLib: 'Quelloffene Bibliotheken',
  srcWorld: 'Unsere eigene Sammlung von Städten, Sehenswürdigkeiten und Linien, erstellt aus den hier genannten Quellen', srcPlaces: 'Läden, Cafés und Sehenswürdigkeiten, Teil von Overture Maps', srcBase: 'Weitere Straßen, Land- und Wasserflächen, Teil von Overture Maps',

  hintFree: 'Ziehen zum Drehen, zwei Finger oder Mausrad zum Bewegen', hintLocation: 'Dein Standort ist nicht verfügbar. Wähle den Start auf der Karte.',

};
