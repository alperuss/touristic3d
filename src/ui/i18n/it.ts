import type { Dict } from './types';
export const it: Dict = {
  close: 'Chiudi', back: 'Indietro', cancel: 'Annulla', retry: 'Riprova', settings: 'Impostazioni', about: 'Informazioni e licenze', skip: 'Vai alla ricerca',
  north: 'N', south: 'S', east: 'E', west: 'O',

  tagline: 'Guarda la strada prima di partire', demoTitle: 'Oppure guarda un viaggio di esempio',

  landTitle: 'Guarda la strada prima di partire',
  landSub: 'Scegli una città e un luogo, poi guarda tutto il viaggio in un plastico 3D: a piedi, alla fermata, a bordo, fino all’ultimo angolo.',
  cityLabel: 'Città o paese', cityPh: 'Cerca una città o un paese', cityNone: 'Nessun luogo chiamato “{q}”.', cityErr: 'La ricerca delle città al momento non risponde.',
  packNote: 'Questa anteprima contiene {n} città. La versione completa funziona in tutto il mondo.',
  useLocation: 'Usa la mia posizione', locating: 'Cerco la tua posizione…', popular: 'Città più amate', backTo: 'Torna a {city}',
  settingUp: 'Preparazione di {city}', buildingHere: 'Preparazione dei dintorni',
  stData: 'Dati della mappa', stWorld: 'Strade ed edifici', stTransit: 'Fermate e linee', stFinish: 'Ultimi ritocchi', stReady: 'Pronto',
  buildNote: 'La città viene costruita sul tuo dispositivo con dati cartografici aperti. Le grandi città richiedono un po’ di più.',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: 'A piedi', sToStop: 'Alla fermata', sWait: 'Attesa', sBoard: 'Salita', sRide: 'Viaggio', sChange: 'Cambio', sArrive: 'Arrivo',
  tripSoon: 'Il viaggio è quasi pronto. Un attimo…', gpuPause: 'L’immagine torna tra un attimo…', problemGpuTitle: 'L’immagine si è fermata', problemGpu: 'La scheda grafica si è presa una pausa. Succede quando ha molto da fare. Non si è perso nulla: riparti con l’impostazione leggera e dovrebbe andare fluido.', retryLight: 'Riparti in modalità leggera', problemWebglTitle: 'Il 3D qui non parte',
  problemTitle: 'Caricamento non riuscito', problemOffline: 'Sembra che manchi la connessione a internet. I dati della mappa vengono caricati in tempo reale: senza connessione non è possibile.',
  problemWebgl: 'Questo browser non offre grafica 3D (WebGL 2). Prova una versione aggiornata di Chrome, Edge, Firefox o Safari, oppure attiva l’accelerazione hardware nelle impostazioni del browser.',
  problemLoad: 'Non è stato possibile caricare questa parte del mondo. Riprova tra un momento.', otherCity: 'Scegli un’altra città',

  changeCity: 'Cambia città', openCountry: 'Zona di campagna', fromLabel: 'Dove sei?', toLabel: 'Dove vuoi andare?',
  swap: 'Scambia partenza e arrivo', clear: 'Cancella', pickMap: 'Scegli sulla mappa', pickHint: 'Tocca un punto sulla mappa', myLocation: 'La mia posizione', mapPoint: 'Punto sulla mappa',
  noMatch: 'Qui vicino non c’è nulla chiamato “{q}”.', searchErr: 'La ricerca non ha risposto.', grpSights: 'Luoghi da vedere', grpStops: 'Fermate', grpStreets: 'Strade', suggestions: 'Suggerimenti',
  sightsIn: 'Da non perdere a {city}', sightsHere: 'Da non perdere qui intorno', noSights: 'Qui non sono registrati luoghi conosciuti. Puoi comunque cercare una strada o scegliere un punto sulla mappa.',
  noSightsCat: 'Qui non c’è niente di questo tipo.', showWays: 'Mostra i percorsi', panelMore: 'Espandi il pannello', panelLess: 'Riduci il pannello',
  takeMe: 'Portami lì', startHere: 'Parti da qui', lookAt: 'Guardalo da vicino', localSigns: 'Sui cartelli', rankIn: 'N. {n} a {city}', heightM: 'alto {n}', distFrom: 'A {d} dalla partenza',
  descLoading: 'Caricamento della descrizione', descNone: 'Al momento non c’è nessuna descrizione.', source: 'Fonte', linesHere: 'Linee a questa fermata',

  cAll: 'Tutti', gWorship: 'Culto', gHistory: 'Storia', gMuseum: 'Musei', gViews: 'Panorami', gNature: 'Natura', gCity: 'Vita in città', gTravel: 'Stazioni', gOther: 'Altro',
  mosque: 'Moschea', church: 'Chiesa', temple: 'Tempio', palace: 'Palazzo', castle: 'Castello', museum: 'Museo', tower: 'Torre', monument: 'Monumento', market: 'Mercato', square: 'Piazza',
  bridge: 'Ponte', park: 'Parco', viewpoint: 'Belvedere', beach: 'Spiaggia', street: 'Via', stadium: 'Stadio', theatre: 'Teatro', zoo: 'Zoo', ruins: 'Sito antico', station: 'Stazione',
  airport: 'Aeroporto', pier: 'Molo', hotel: 'Hotel', building: 'Edificio', nature: 'Natura', other: 'Luogo da vedere',

  waysTitle: 'Come arrivarci', searching: 'Cerco i percorsi migliori…', noRoutes: 'Nessun percorso trovato tra questi due punti. Prova una partenza più vicina a una strada.',
  noTransit: 'Per questa zona non ci sono ancora dati aperti sui trasporti pubblici: vedi quindi il percorso a piedi e in taxi.',
  fewTransit: 'I dati sui trasporti di questa città sono ancora incompleti. Sul posto potresti trovare più linee di quelle mostrate qui.', goneTaxi: 'Abbiamo tolto il taxi dalla lista: sulla nostra mappa nessuna strada unisce questi due luoghi. Forse c’è di mezzo l’acqua, o mancano dei dati.', goneTrip: 'Abbiamo tolto questo viaggio dalla lista: sulla nostra mappa manca una parte del percorso. Prova un’altra opzione o un’altra partenza.', stopPlain: 'Fermata',
  fastest: 'Il più veloce', fastestPublic: 'Il più veloce coi mezzi', orderTaxi: 'Prima il più comodo, taxi in fondo', orderEasy: 'Prima il più comodo', lessWalking: 'Poco a piedi', fewestTransfers: 'Meno cambi', scenic: 'Panoramico', walkOnly: 'A piedi', rail: 'In treno o metro', busTag: 'In autobus', ferryTag: 'In battello', taxiTag: 'Taxi', lastByCable: 'poi in funivia, {d}',
  onFoot: '{d} a piedi', uphill: '{n} in salita', transfersN: { one: '{n} cambio', other: '{n} cambi' }, direct: 'Diretto',
  playTrip: 'Avvia il viaggio', details: 'Dettagli', wait: 'attesa {t}', approx: 'circa', circa: 'circa', towards: 'direzione {h}', walkTo: 'A piedi fino a {n}', getOn: 'Sali a {n}', getOff: 'Scendi a {n}', stopsN: { one: '{n} fermata', other: '{n} fermate' },
  via: 'per {s}', estimate: 'Tempi e frequenze sono stime, non orari in tempo reale.', start: 'Partenza', destination: 'Arrivo',
  mWalk: 'A piedi', mBus: 'Autobus', mTrolleybus: 'Filobus', mTram: 'Tram', mMetro: 'Metro', mRail: 'Treno', mFunicular: 'Funicolare', mMonorail: 'Monorotaia', mFerry: 'Traghetto', mTaxi: 'Taxi',

  goStart: 'Si parte', goStraight: 'Prosegui dritto', goLeft: 'Gira a sinistra', goRight: 'Gira a destra', goSlightLeft: 'Leggermente a sinistra', goSlightRight: 'Leggermente a destra', goCross: 'Attraversa la strada',
  goStairsUp: 'Sali le scale', goStairsDown: 'Scendi le scale', goBridge: 'Attraversa il ponte', goUnderpass: 'Prendi il sottopasso', goArrive: 'Sei arrivato', goStop: 'Vai alla fermata',
  inD: 'tra {d}', onStreet: 'in {s}', waitFor: 'Aspetta qui', arrivesIn: 'arriva tra {t}', arrivesAbout: 'arriva tra circa {t}', boardNow: 'Sali', alightNow: 'Scendi qui', rideUntil: 'Scendi a {n}', nextIsYours: 'Scendi alla prossima fermata',
  gate: 'Appoggia la carta al tornello', descend: 'Scendi al binario', ascend: 'Risali in strada', taxiWait: 'Il tuo taxi sta arrivando', nextStop: 'Prossima fermata', yourStop: 'La tua fermata', stopsLeft: { one: 'fermata rimasta', other: 'fermate rimaste' },

  play: 'Riproduci', pause: 'Pausa', prevLeg: 'Tratto precedente', nextLeg: 'Tratto successivo', speed: 'Velocità', timeline: 'Linea del tempo del viaggio', camera: 'Visuale', camTps: 'Da dietro', camFps: 'Prima persona', camBird: 'Dall’alto', camCinema: 'Cinema', camFree: 'Libera',
  dayTime: 'Ora del giorno', soundOn: 'Audio attivo', soundOff: 'Audio spento', exit: 'Termina il viaggio', recenter: 'Torna al viaggiatore', ofTotal: '{a} di {b}', legN: 'Tratto {n} di {m}', tip: 'Buono a sapersi',

  tipPayRide: 'Prepara la carta o qualche moneta, la fermata è vicina.', tipPayRail: 'Compra o ricarica il biglietto prima del tornello. Le biglietterie automatiche di solito sono anche in inglese.',
  tipSideRight: 'Qui si guida a destra. Il tuo {m} arriva da sinistra.', tipSideLeft: 'Qui si guida a sinistra. Il tuo {m} arriva da destra.', tipWave: 'Alza la mano quando arriva l’autobus, così si ferma.',
  tipLookLeft: 'Guarda prima a sinistra, poi a destra.', tipLookRight: 'Guarda prima a destra: qui si guida a sinistra.', tipSignal: 'Aspetta il verde e guarda da entrambi i lati.',
  tipFrontDoor: 'Sali davanti e appoggia lì la carta.', tipLetOut: 'Prima lascia scendere, poi sali.', tipGateKeep: 'Conserva il biglietto, può servire all’uscita.',
  tipEscRight: 'Sulle scale mobili stai a destra, la sinistra è per chi cammina.', tipEscLeft: 'Qui sulle scale mobili si sta a sinistra, la destra è per chi cammina.',
  tipHold: 'Tieniti, la partenza dà uno scossone.', tipPress: 'La prossima fermata è la tua: premi ora il pulsante.', tipRearDoor: 'Scendi dalla porta centrale o posteriore.', tipDoorSide: 'Avvicinati alla porta, la tua fermata è la prossima.',
  tipFerry: 'La vista migliore è sul ponte esterno. Porta una giacca, c’è vento.', tipFunicular: 'La vista più ampia è in testa alla vettura.', tipWindow: 'Guarda dal finestrino, questo è il tratto più bello.', tipExitSigns: 'Segui l’uscita con il nome della tua strada.',
  tipTaxiMeter: 'Controlla che il tassametro sia acceso alla partenza.', tipTaxiShow: 'Mostra questo all’autista: {n}', tipWorship: 'È un luogo di culto: spalle e ginocchia coperte, voce bassa.', tipMosque: 'In moschea: senza scarpe, spalle e ginocchia coperte, un foulard per le donne.',

  arrived: 'Sei arrivato', recapTime: 'Durata', recapWalk: 'A piedi', recapClimb: 'Salita', recapStops: 'Fermate', wayBack: 'Ritorno', anotherPlace: 'Altro luogo', playAgain: 'Rivedi',

  language: 'Lingua', quality: 'Qualità dell’immagine', qAuto: 'Automatica', qLow: 'Leggera', qMedium: 'Media', qHigh: 'Alta', qUltra: 'Massima', qNote: 'La qualità automatica si adatta alla velocità del dispositivo.',
  labels: 'Nomi nella vista 3D', labelsNote: 'Luoghi, fermate e strade', sound: 'Audio', soundNote: 'Strada, veicoli, annunci', keys: 'Tastiera',
  kPlay: 'Riproduci o pausa', kSeek: '10 secondi indietro o avanti', kLeg: 'Tratto precedente o successivo', kCamera: 'Cambia visuale', kSound: 'Audio', kEsc: 'Chiudi o torna indietro', space: 'Spazio',

  abIntro: 'Con Touristic3D provi un viaggio in un modello 3D della città reale, ovunque nel mondo. Il modello viene creato in tempo reale sul tuo dispositivo da dati cartografici aperti.',
  abOwn: 'Tutte le forme, i veicoli, le persone, le icone e i suoni sono stati creati per questa app. Niente foto, niente immagini satellitari, niente livree di marca e niente loghi.',
  abEst: 'Tempi di viaggio, attese e frequenze sono stime, non dati in tempo reale. Verifica con il gestore prima di un viaggio importante.',
  abAff: 'Touristic3D è indipendente. Non è collegato a nessun gestore, città o luogo; nomi e numeri di linea servono solo a orientarti.',
  abPrivacyT: 'Privacy', abPrivacy: 'La posizione viene chiesta solo quando tocchi “Usa la mia posizione”; la posizione esatta resta sul tuo dispositivo.',
  abNoTrack: 'Niente cookie, niente account, niente pubblicità e nessun conteggio delle visite. Le impostazioni e le parti di mappa già caricate restano solo in questo browser.',
  abHosts: 'La pagina, la mappa e le descrizioni arrivano direttamente dai servizi qui sotto. Come ogni sito web, ricevono il tuo indirizzo IP e vedono che cosa viene caricato, quindi anche, all’incirca, quale zona stai guardando.',
  srcSite: 'Questo sito web', srcTiles: 'Mappa e altitudini della zona che guardi',
  abMap: 'Mappa', abHeights: 'Altitudini', abSights: 'Luoghi e descrizioni', abSoftware: 'Software', abFonts: 'Caratteri', abLicence: 'Licenza', abDates: 'Dati: {d}', abExtra: 'Altre fonti in questa zona',
  srcOsm: 'Strade, edifici, uso del suolo, linee e fermate', srcOverture: 'Mappa mondiale combinata: edifici, strade, acqua, luoghi', srcFootprints: 'Altri contorni di edifici, inclusi in Overture Maps', srcCover: 'Boschi, prati, campi e deserti fuori dalle aree mappate', srcTerrain: 'Altitudini raccolte da molti rilievi pubblici',
  srcWikidata: 'Nomi e notorietà dei luoghi', srcWikipedia: 'Descrizioni, caricate quando apri un luogo', srcFonts: 'I caratteri di questa app', srcLib: 'Librerie open source',
  srcWorld: 'La nostra raccolta di città, luoghi e linee, ricavata dalle fonti citate qui', srcPlaces: 'Negozi, bar e luoghi da visitare, inclusi in Overture Maps', srcBase: 'Altre strade, terre e acque, incluse in Overture Maps',

  hintDrag: 'Trascina per guardarti intorno', hintFree: 'Trascina per girare, due dita o la rotella per muoverti', hintLocation: 'La tua posizione non è disponibile. Scegli la partenza sulla mappa.', hintFar: 'Questi due punti sono molto lontani. Scegli una partenza nella stessa città.',
  hintSlow: 'La qualità dell’immagine è stata ridotta per mantenere fluido il movimento.', hintBuilding: 'Questa strada è ancora in preparazione…', hintPicked: 'Punto scelto',
};
