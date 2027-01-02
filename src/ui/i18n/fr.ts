import type { Dict } from './types';
export const fr: Dict = {
  close: 'Fermer', back: 'Retour', cancel: 'Annuler', retry: 'Réessayer', settings: 'Réglages', about: 'À propos et licences', skip: 'Aller à la recherche',
  north: 'N', south: 'S', east: 'E', west: 'O',

  tagline: 'Voyez le chemin avant de partir', demoTitle: 'Ou regardez un exemple de trajet',

  landTitle: 'Voyez le chemin avant de partir',
  landSub: 'Choisissez une ville, un départ et un lieu. Tout le trajet défile alors vu du ciel, en une demi-minute : les rues, l’arrêt, le voyage, le dernier coin de rue.',
  cityLabel: 'Ville ou village', cityPh: 'Chercher une ville', cityNone: 'Aucune ville nommée « {q} » n’a été trouvée.', cityErr: 'La recherche de villes ne répond pas pour le moment.',
  packNote: 'Cet aperçu contient {n} villes. La version complète fonctionne dans le monde entier.',
  useLocation: 'Utiliser ma position', locating: 'Recherche de votre position…', popular: 'Villes populaires', backTo: 'Revenir à {city}',
  settingUp: 'Préparation de {city}', buildingHere: 'Préparation des environs',
  stData: 'Données de la carte', stWorld: 'Rues et bâtiments', stTransit: 'Arrêts et lignes', stFinish: 'Dernières touches', stReady: 'Prêt',
  buildNote: 'La ville est construite sur votre appareil à partir de données cartographiques ouvertes. Les grandes villes prennent un peu plus de temps.',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: 'Marche', sToStop: 'Vers l’arrêt', sToStation: 'Vers la station', sToPier: 'Vers l’embarcadère', sWait: 'Attente', sBoard: 'Montée', sRide: 'Trajet', sChange: 'Changement', sArrive: 'Arrivée',
  tripSoon: 'Le trajet se prépare. Un instant…', gpuPause: 'L’image revient dans un instant…', problemGpuTitle: 'L’image s’est arrêtée', problemGpu: 'Votre carte graphique fait une pause. Cela arrive quand elle a beaucoup à faire. Rien n’est perdu : relancez en réglage léger et tout devrait être fluide.', retryLight: 'Relancer en réglage léger', problemWebglTitle: 'La 3D ne démarre pas ici',
  problemTitle: 'Le chargement a échoué', problemOffline: 'Il semble que vous soyez hors ligne. Les données de la carte sont chargées en direct, il faut donc une connexion.',
  problemWebgl: 'Ce navigateur ne propose pas de 3D (WebGL 2). Essayez une version récente de Chrome, Edge, Firefox ou Safari, ou activez l’accélération matérielle dans les réglages du navigateur.',
  problemLoad: 'Cette partie du monde n’a pas pu être chargée. Réessayez dans un instant.', otherCity: 'Choisir une autre ville',

  changeCity: 'Changer de ville', openCountry: 'Campagne', fromLabel: 'Où êtes-vous ?', toLabel: 'Où voulez-vous aller ?',
  swap: 'Inverser départ et arrivée', clear: 'Effacer', pickMap: 'Choisir sur la carte', pickHint: 'Touchez un endroit sur la carte', myLocation: 'Ma position', mapPoint: 'Point sur la carte',
  noMatch: 'Rien ne s’appelle « {q} » dans les environs.', searchErr: 'La recherche n’a pas répondu.', grpSights: 'Lieux à voir', grpStops: 'Arrêts', grpStreets: 'Rues', suggestions: 'Suggestions',
  sightsIn: '{city} : à ne pas manquer', sightsHere: 'À ne pas manquer par ici', noSights: 'Aucun lieu connu n’est répertorié ici. Vous pouvez quand même chercher une rue ou choisir un point sur la carte.',
  showWays: 'Voir les trajets', panelMore: 'Agrandir le panneau',
  takeMe: 'M’y emmener', startHere: 'Partir d’ici', lookAt: 'Voir de près', localSigns: 'Sur les panneaux', rankIn: '{city} : n° {n}', heightM: '{n} de haut', distFrom: 'À {d} de votre départ',
  descLoading: 'Chargement de la description', descNone: 'Aucune description à afficher pour le moment.', source: 'Source', linesHere: 'Lignes à cet arrêt',

  cAll: 'Tout', gWorship: 'Lieux de culte', gHistory: 'Histoire', gMuseum: 'Musées', gViews: 'Vues', gNature: 'Nature', gCity: 'Vie en ville', gTravel: 'Gares', gOther: 'Autres',
  mosque: 'Mosquée', church: 'Église', temple: 'Temple', palace: 'Palais', castle: 'Château', museum: 'Musée', tower: 'Tour', monument: 'Monument', market: 'Marché', square: 'Place',
  bridge: 'Pont', park: 'Parc', viewpoint: 'Point de vue', beach: 'Plage', street: 'Rue', stadium: 'Stade', theatre: 'Théâtre', zoo: 'Zoo', ruins: 'Site antique', station: 'Gare',
  airport: 'Aéroport', pier: 'Embarcadère', hotel: 'Hôtel', building: 'Bâtiment', nature: 'Nature', other: 'Lieu à voir',

  // --- the film from above: one sentence for every step
  fOpen: '{n} : {t} en tout', fWalk: 'Marchez {d} jusqu’à {n}', fWalkStop: 'Marchez {d} jusqu’à l’arrêt {n}', fWalkStation: 'Marchez {d} jusqu’à la station {n}', fWalkRail: 'Marchez {d} jusqu’à la gare {n}', fWalkPier: 'Marchez {d} jusqu’à l’embarcadère {n}', fWalkTaxi: 'Marchez {d} jusqu’au taxi', fTake: 'Prenez la ligne {l} direction {h}', fTakeLine: 'Prenez la ligne {l}', fTaxi: 'Prenez un taxi', fRide: { one: 'En route : {n} arrêt, {t}', other: 'En route : {n} arrêts, {t}' }, fRidePier: { one: 'En route : {n} escale, {t}', other: 'En route : {n} escales, {t}' }, fCross: 'Traversez en ferry, {t}', fDrive: 'En route : {d}, {t}', fEvery: 'toutes les {t}', fWait: 'environ {t} d’attente', fDone: 'Vous y êtes : {t} en tout', stepsTitle: 'Étape par étape', closer: 'Voir de plus près', backToWay: 'Revenir au trajet', seeking: 'Recherche…', print: 'Imprimer les étapes',

  waysTitle: 'Comment y aller', searching: 'Recherche des meilleurs trajets…', noRoutes: 'Aucun trajet trouvé entre ces deux points. Essayez un départ plus proche d’une rue.',
  noTransit: 'Il n’y a pas encore de données ouvertes sur les transports publics ici : vous voyez donc la marche et le taxi.',
  fewTransit: 'Les données de transport de cette ville sont encore incomplètes. Sur place, il y a peut-être plus de lignes qu’ici.', goneTaxi: 'Nous avons retiré le taxi de la liste : sur notre carte, aucune route ne relie ces deux lieux. Il y a peut-être de l’eau entre les deux, ou des données manquantes.', goneTrip: 'Nous avons retiré ce trajet de la liste : une partie du chemin manque sur notre carte. Essayez une autre option ou un autre départ.', stopPlain: 'Arrêt',
  fastest: 'Le plus rapide', fastestPublic: 'Le plus rapide en transports', lessWalking: 'Peu de marche', fewestTransfers: 'Peu de correspondances', scenic: 'Panoramique', walkOnly: 'À pied', rail: 'En train ou métro', busTag: 'En bus', ferryTag: 'En bateau', taxiTag: 'Taxi', lastByCable: 'puis en téléphérique, {d}',
  onFoot: '{d} à pied', uphill: '{n} de montée', transfersN: { one: '{n} correspondance', other: '{n} correspondances' }, direct: 'Direct',
  details: 'Détails', wait: '{t} d’attente', approx: 'environ', towards: 'direction {h}', getOff: 'Descendez à {n}', stopsN: { one: '{n} arrêt', other: '{n} arrêts' }, piersN: { one: '{n} escale', other: '{n} escales' },
  via: 'par {s}', estimate: 'Les durées et les fréquences sont des estimations, pas des horaires en direct.', start: 'Départ', destination: 'Arrivée',
  mWalk: 'Marche', mBus: 'Bus', mTrolleybus: 'Trolleybus', mTram: 'Tram', mMetro: 'Métro', mRail: 'Train', mFunicular: 'Funiculaire', mMonorail: 'Monorail', mFerry: 'Ferry', mTaxi: 'Taxi',

  goStart: 'En route', goStraight: 'Continuez tout droit', goLeft: 'Tournez à gauche', goRight: 'Tournez à droite', goSlightLeft: 'Légèrement à gauche', goSlightRight: 'Légèrement à droite', goCross: 'Traversez la rue',
  goStairsUp: 'Montez l’escalier', goStairsDown: 'Descendez l’escalier', goBridge: 'Passez le pont', goUnderpass: 'Prenez le passage souterrain', goArrive: 'Vous y êtes', goStop: 'Allez à l’arrêt', goStation: 'Allez à la station', goPier: 'Allez à l’embarcadère',
  waitFor: 'Attendez ici', boardNow: 'Montez', alightNow: 'Descendez ici', nextIsYours: 'Descendez au prochain arrêt',
  gate: 'Validez au portillon', descend: 'Descendez sur le quai', ascend: 'Remontez dans la rue', taxiWait: 'Votre taxi arrive', nextStop: 'Prochain arrêt', yourStop: 'Votre arrêt', stopsLeft: { one: 'arrêt restant', other: 'arrêts restants' }, nextPier: 'Prochaine escale', yourPier: 'Votre escale', nextPierIsYours: 'Descendez à la prochaine escale', piersLeft: { one: 'escale restante', other: 'escales restantes' },

  play: 'Lecture', pause: 'Pause', prevLeg: 'Étape précédente', nextLeg: 'Étape suivante', speed: 'Vitesse', timeline: 'Fil du voyage', camera: 'Caméra', camTps: 'De dos', camFps: 'Vue subjective', camBird: 'Vue aérienne', camCinema: 'Cinéma', camFree: 'Libre',
  dayTime: 'Heure du jour', soundOn: 'Son activé', soundOff: 'Son coupé', exit: 'Terminer le voyage', recenter: 'Revenir au voyageur', ofTotal: '{a} sur {b}', tip: 'Bon à savoir',

  tipPayRide: 'Préparez votre carte ou de la monnaie, l’arrêt est tout près.', tipPayRail: 'Achetez ou rechargez votre titre avant le portillon. Les automates proposent souvent l’anglais.',
  tipSideRight: 'Ici, on roule à droite. Votre {m} arrivera par la gauche.', tipSideLeft: 'Ici, on roule à gauche. Votre {m} arrivera par la droite.', tipWave: 'Faites signe au conducteur quand le bus approche.',
  tipLookLeft: 'Regardez d’abord à gauche, puis à droite.', tipLookRight: 'Regardez d’abord à droite : ici on roule à gauche.', tipSignal: 'Attendez le vert et regardez des deux côtés.',
  tipFrontDoor: 'Montez à l’avant et validez là.', tipLetOut: 'Laissez descendre avant de monter.', tipGateKeep: 'Gardez votre ticket, il peut servir à la sortie.',
  tipEscRight: 'Sur l’escalator, tenez-vous à droite ; la gauche est pour ceux qui marchent.', tipEscLeft: 'Ici, sur l’escalator, on se tient à gauche ; la droite est pour ceux qui marchent.',
  tipHold: 'Tenez-vous bien, le départ secoue un peu.', tipPress: 'Le prochain arrêt est le vôtre : appuyez sur le bouton maintenant.', tipRearDoor: 'Descendez par la porte du milieu ou de l’arrière.', tipDoorSide: 'Rapprochez-vous de la porte, votre arrêt est le prochain.',
  tipFerry: 'La plus belle vue est sur le pont extérieur. Prenez une veste, il y a du vent.', tipFunicular: 'La vue la plus large est à l’extrémité de la cabine.', tipWindow: 'Regardez par la fenêtre, voici la belle partie.', tipExitSigns: 'Suivez la sortie qui porte le nom de votre rue.',
  tipTaxiMeter: 'Vérifiez que le compteur tourne au départ.', tipTaxiShow: 'Montrez ceci au chauffeur : {n}', tipWorship: 'Un lieu de culte : épaules et genoux couverts, voix basse.', tipMosque: 'Dans une mosquée : sans chaussures, épaules et genoux couverts, un foulard pour les femmes.',

  wayBack: 'Trajet retour', anotherPlace: 'Autre lieu', playAgain: 'Revoir',

  language: 'Langue', quality: 'Qualité d’image', qAuto: 'Automatique', qLow: 'Légère', qMedium: 'Moyenne', qHigh: 'Haute', qUltra: 'Maximale', qNote: 'Le mode automatique suit la vitesse de votre appareil.',
  labels: 'Noms sur la carte', labelsNote: 'Lieux, arrêts et rues', sound: 'Son', soundNote: 'Dans la rue : circulation, véhicules, annonces', keys: 'Clavier',
  kPlay: 'Lecture ou pause', kSeek: 'Un peu en arrière ou en avant', kLeg: 'Étape précédente ou suivante', kCamera: 'Changer de caméra (dans la rue)', kSound: 'Son', kEsc: 'Fermer ou revenir', space: 'Espace',

  abIntro: 'Touristic3D vous montre le chemin vers un lieu dans un court film vu du ciel, dans un modèle 3D de la vraie ville, partout dans le monde : noms des rues, arrêts, numéros de ligne. « Voir de plus près » vous emmène dans la rue. Le modèle est créé en direct sur votre appareil à partir de données cartographiques ouvertes.',
  abOwn: 'Toutes les formes, véhicules, personnages, icônes et sons ont été créés pour cette application. Aucune photo, aucune image satellite, aucune livrée de marque et aucun logo.',
  abEst: 'Les durées, les attentes et les fréquences sont des estimations, pas des données en direct. Vérifiez auprès du transporteur avant un trajet important.',
  abAff: 'Touristic3D est indépendant et n’est lié à aucun transporteur, aucune ville ni aucun site. Les noms et numéros de ligne servent uniquement à vous orienter.',
  abPrivacyT: 'Confidentialité', abPrivacy: 'Votre position n’est demandée que si vous touchez « Utiliser ma position » ; la position exacte reste sur votre appareil.',
  abNoTrack: 'Pas de cookies, pas de compte, pas de publicité, pas de comptage des visiteurs. Vos réglages et les parties de carte déjà chargées restent uniquement dans ce navigateur.',
  abHosts: 'La page, la carte et les descriptions viennent directement des services ci-dessous. Comme tout site web, ils reçoivent votre adresse IP et voient ce qui est chargé, donc à peu près la zone que vous regardez.',
  srcSite: 'Ce site web', srcTiles: 'Carte et relief de la zone que vous regardez',
  abMap: 'Carte', abHeights: 'Relief', abSights: 'Lieux et descriptions', abSoftware: 'Logiciels', abFonts: 'Polices', abLicence: 'Licence', abDates: 'Données : {d}', abExtra: 'Autres sources pour cette zone',
  srcOsm: 'Rues, bâtiments, usage du sol, lignes et arrêts', srcOverture: 'Carte mondiale combinée : bâtiments, rues, eau, lieux', srcFootprints: 'Contours de bâtiments supplémentaires, inclus dans Overture Maps', srcCover: 'Forêts, prairies, champs et déserts hors des zones cartographiées', srcTerrain: 'Altitudes compilées à partir de nombreux relevés publics',
  srcWikidata: 'Noms et notoriété des lieux', srcWikipedia: 'Descriptions, chargées à l’ouverture d’un lieu', srcFonts: 'Les polices de cette application', srcLib: 'Bibliothèques libres',
  srcWorld: 'Notre propre collection de villes, de lieux et de lignes, tirée des sources citées ici', srcPlaces: 'Commerces, cafés et lieux à visiter, inclus dans Overture Maps', srcBase: 'Rues, terres et eaux supplémentaires, incluses dans Overture Maps',

  hintFree: 'Glissez pour tourner, deux doigts ou la molette pour avancer', hintLocation: 'Votre position n’est pas disponible. Choisissez le départ sur la carte.',

};
