import type { Dict } from './types';
export const es: Dict = {
  close: 'Cerrar', back: 'Atrás', cancel: 'Cancelar', retry: 'Reintentar', settings: 'Ajustes', about: 'Información y licencias', skip: 'Ir a la búsqueda',
  north: 'N', south: 'S', east: 'E', west: 'O',

  tagline: 'Mira el camino antes de salir', demoTitle: 'O mira un viaje de ejemplo',

  landTitle: 'Mira el camino antes de salir',
  landSub: 'Elige una ciudad y un lugar y mira el viaje completo en una maqueta 3D: el paseo, la parada, el trayecto, hasta la última esquina.',
  cityLabel: 'Ciudad o pueblo', cityPh: 'Busca una ciudad', cityNone: 'No hay ningún lugar llamado «{q}».', cityErr: 'La búsqueda de ciudades no responde ahora mismo.',
  packNote: 'Esta vista previa incluye {n} ciudades. La versión completa funciona en todo el mundo.',
  useLocation: 'Usar mi ubicación', locating: 'Buscando tu ubicación…', popular: 'Ciudades populares', backTo: 'Volver a {city}',
  settingUp: 'Preparando {city}', buildingHere: 'Preparando tus alrededores',
  stData: 'Datos del mapa', stWorld: 'Calles y edificios', stTransit: 'Paradas y líneas', stFinish: 'Últimos toques', stReady: 'Listo',
  buildNote: 'La ciudad se construye en tu dispositivo con datos de mapas abiertos. Las ciudades grandes tardan un poco más.',
  // --- steps of a trip, and a graphics card that stopped
  sWalk: 'A pie', sToStop: 'A la parada', sWait: 'Espera', sBoard: 'Subida', sRide: 'Viaje', sChange: 'Transbordo', sArrive: 'Llegada',
  tripSoon: 'Preparando el viaje. Un momento…', gpuPause: 'La imagen vuelve en un momento…', problemGpuTitle: 'La imagen se ha parado', problemGpu: 'Tu tarjeta gráfica se ha tomado un descanso. Pasa cuando tiene mucho trabajo. No se ha perdido nada: empieza de nuevo con el ajuste ligero y debería ir fluido.', retryLight: 'Empezar en ajuste ligero', problemWebglTitle: 'El 3D no arranca aquí',
  problemTitle: 'No se ha podido cargar', problemOffline: 'Parece que no hay conexión a internet. Los datos del mapa se cargan en directo y sin conexión no es posible.',
  problemWebgl: 'Este navegador no ofrece gráficos 3D (WebGL 2). Prueba una versión actual de Chrome, Edge, Firefox o Safari, o activa la aceleración por hardware en los ajustes del navegador.',
  problemLoad: 'No se ha podido cargar esta parte del mundo. Inténtalo de nuevo en un momento.', otherCity: 'Elegir otra ciudad',

  changeCity: 'Cambiar de ciudad', openCountry: 'Zona rural', fromLabel: '¿Dónde estás?', toLabel: '¿Adónde quieres ir?',
  swap: 'Intercambiar origen y destino', clear: 'Borrar', pickMap: 'Elegir en el mapa', pickHint: 'Toca un lugar en el mapa', myLocation: 'Mi ubicación', mapPoint: 'Punto en el mapa',
  noMatch: 'No hay nada cerca llamado «{q}».', searchErr: 'La búsqueda no ha respondido.', grpSights: 'Lugares de interés', grpStops: 'Paradas', grpStreets: 'Calles', suggestions: 'Sugerencias',
  sightsIn: 'Imprescindible en {city}', sightsHere: 'Imprescindible por aquí', noSights: 'Aquí no constan lugares conocidos. Aun así puedes buscar una calle o elegir un punto en el mapa.',
  noSightsCat: 'Aquí no hay nada de este tipo.', showWays: 'Ver cómo llegar', panelMore: 'Ampliar el panel', panelLess: 'Reducir el panel',
  takeMe: 'Llévame allí', startHere: 'Salir de aquí', lookAt: 'Verlo de cerca', localSigns: 'En los carteles', rankIn: 'N.º {n} en {city}', heightM: '{n} de altura', distFrom: 'A {d} de tu punto de salida',
  descLoading: 'Cargando la descripción', descNone: 'Ahora mismo no hay ninguna descripción.', source: 'Fuente', linesHere: 'Líneas en esta parada',

  cAll: 'Todo', gWorship: 'Culto', gHistory: 'Historia', gMuseum: 'Museos', gViews: 'Vistas', gNature: 'Naturaleza', gCity: 'Vida urbana', gTravel: 'Estaciones', gOther: 'Otros',
  mosque: 'Mezquita', church: 'Iglesia', temple: 'Templo', palace: 'Palacio', castle: 'Castillo', museum: 'Museo', tower: 'Torre', monument: 'Monumento', market: 'Mercado', square: 'Plaza',
  bridge: 'Puente', park: 'Parque', viewpoint: 'Mirador', beach: 'Playa', street: 'Calle', stadium: 'Estadio', theatre: 'Teatro', zoo: 'Zoo', ruins: 'Yacimiento antiguo', station: 'Estación',
  airport: 'Aeropuerto', pier: 'Muelle', hotel: 'Hotel', building: 'Edificio', nature: 'Naturaleza', other: 'Lugar de interés',

  waysTitle: 'Cómo llegar', searching: 'Buscando los mejores caminos…', noRoutes: 'No se ha encontrado un camino entre estos dos puntos. Prueba una salida más cerca de una calle.',
  noTransit: 'Todavía no hay datos abiertos de transporte público en esta zona, así que ves el camino a pie y en taxi.',
  fewTransit: 'Los datos de transporte de esta ciudad aún están incompletos. Allí puede haber más líneas de las que ves aquí.', goneTaxi: 'Hemos quitado el taxi de la lista: en nuestro mapa ninguna carretera une estos dos lugares. Puede que haya agua en medio o que falten datos.', goneTrip: 'Hemos quitado ese viaje de la lista: falta parte del camino en nuestro mapa. Prueba otra opción u otro punto de partida.', stopPlain: 'Parada',
  fastest: 'Más rápido', fastestPublic: 'Lo más rápido en transporte público', orderTaxi: 'Primero lo más cómodo, el taxi al final', orderEasy: 'Primero lo más cómodo', lessWalking: 'Poco a pie', fewestTransfers: 'Menos transbordos', scenic: 'Con vistas', walkOnly: 'A pie', rail: 'En tren o metro', busTag: 'En autobús', ferryTag: 'En barco', taxiTag: 'Taxi', lastByCable: 'al final en teleférico, {d}',
  onFoot: '{d} a pie', uphill: '{n} de subida', transfersN: { one: '{n} transbordo', other: '{n} transbordos' }, direct: 'Directo',
  playTrip: 'Reproducir el viaje', details: 'Detalles', wait: 'espera {t}', approx: 'aprox.', circa: 'unos', towards: 'dirección {h}', walkTo: 'A pie hasta {n}', getOn: 'Sube en {n}', getOff: 'Baja en {n}', stopsN: { one: '{n} parada', other: '{n} paradas' },
  via: 'por {s}', estimate: 'Los tiempos y frecuencias son estimaciones, no horarios en directo.', start: 'Salida', destination: 'Llegada',
  mWalk: 'A pie', mBus: 'Autobús', mTrolleybus: 'Trolebús', mTram: 'Tranvía', mMetro: 'Metro', mRail: 'Tren', mFunicular: 'Funicular', mMonorail: 'Monorraíl', mFerry: 'Ferry', mTaxi: 'Taxi',

  goStart: 'En marcha', goStraight: 'Sigue recto', goLeft: 'Gira a la izquierda', goRight: 'Gira a la derecha', goSlightLeft: 'Gira un poco a la izquierda', goSlightRight: 'Gira un poco a la derecha', goCross: 'Cruza la calle',
  goStairsUp: 'Sube las escaleras', goStairsDown: 'Baja las escaleras', goBridge: 'Cruza el puente', goUnderpass: 'Toma el paso subterráneo', goArrive: 'Has llegado', goStop: 'Ve a la parada',
  inD: 'en {d}', onStreet: 'por {s}', waitFor: 'Espera aquí', arrivesIn: 'llega en {t}', arrivesAbout: 'llega en unos {t}', boardNow: 'Sube', alightNow: 'Baja aquí', rideUntil: 'Baja en {n}', nextIsYours: 'Baja en la próxima parada',
  gate: 'Pasa la tarjeta por el torno', descend: 'Baja al andén', ascend: 'Sube a la calle', taxiWait: 'Tu taxi está llegando', nextStop: 'Próxima parada', yourStop: 'Tu parada', stopsLeft: { one: 'parada más', other: 'paradas más' },

  play: 'Reproducir', pause: 'Pausa', prevLeg: 'Tramo anterior', nextLeg: 'Tramo siguiente', speed: 'Velocidad', timeline: 'Línea de tiempo del viaje', camera: 'Cámara', camTps: 'Desde atrás', camFps: 'Primera persona', camBird: 'Desde arriba', camCinema: 'Cine', camFree: 'Libre',
  dayTime: 'Hora del día', soundOn: 'Sonido activado', soundOff: 'Sonido desactivado', exit: 'Terminar el viaje', recenter: 'Volver al viajero', ofTotal: '{a} de {b}', legN: 'Tramo {n} de {m}', tip: 'Conviene saber',

  tipPayRide: 'Ten a mano la tarjeta o monedas, la parada está cerca.', tipPayRail: 'Compra o recarga el billete antes del torno. Las máquinas suelen tener varios idiomas.',
  tipSideRight: 'Aquí se circula por la derecha. Tu {m} llega por la izquierda.', tipSideLeft: 'Aquí se circula por la izquierda. Tu {m} llega por la derecha.', tipWave: 'Levanta la mano cuando venga el autobús para que pare.',
  tipLookLeft: 'Mira primero a la izquierda y luego a la derecha.', tipLookRight: 'Mira primero a la derecha: aquí se circula por la izquierda.', tipSignal: 'Espera el verde y mira a ambos lados.',
  tipFrontDoor: 'Sube por delante y pasa allí la tarjeta.', tipLetOut: 'Deja salir antes de entrar.', tipGateKeep: 'Guarda el billete, puede hacer falta a la salida.',
  tipEscRight: 'En las escaleras mecánicas ponte a la derecha; la izquierda es para quien camina.', tipEscLeft: 'Aquí, en las escaleras mecánicas, uno se pone a la izquierda; la derecha es para quien camina.',
  tipHold: 'Agárrate, el arranque da un tirón.', tipPress: 'La próxima parada es la tuya: pulsa el botón ahora.', tipRearDoor: 'Baja por la puerta del centro o la de atrás.', tipDoorSide: 'Acércate a la puerta, tu parada es la próxima.',
  tipFerry: 'La mejor vista está en la cubierta exterior. Lleva una chaqueta, hace viento.', tipFunicular: 'La vista más amplia está en el extremo del vagón.', tipWindow: 'Mira por la ventana, esta es la parte bonita.', tipExitSigns: 'Sigue la salida que lleva el nombre de tu calle.',
  tipTaxiMeter: 'Comprueba que el taxímetro esté en marcha al salir.', tipTaxiShow: 'Enséñale esto al conductor: {n}', tipWorship: 'Es un lugar de culto: hombros y rodillas cubiertos, voz baja.', tipMosque: 'En una mezquita: sin zapatos, hombros y rodillas cubiertos, pañuelo para las mujeres.',

  arrived: 'Has llegado', recapTime: 'Duración', recapWalk: 'A pie', recapClimb: 'Subida', recapStops: 'Paradas', wayBack: 'Camino de vuelta', anotherPlace: 'Otro lugar', playAgain: 'Ver otra vez',

  language: 'Idioma', quality: 'Calidad de imagen', qAuto: 'Automática', qLow: 'Ligera', qMedium: 'Media', qHigh: 'Alta', qUltra: 'Máxima', qNote: 'La automática se adapta a la velocidad de tu dispositivo.',
  labels: 'Nombres en la vista 3D', labelsNote: 'Lugares, paradas y calles', sound: 'Sonido', soundNote: 'Calle, vehículos, avisos', keys: 'Teclado',
  kPlay: 'Reproducir o pausar', kSeek: '10 segundos atrás o adelante', kLeg: 'Tramo anterior o siguiente', kCamera: 'Cambiar de cámara', kSound: 'Sonido', kEsc: 'Cerrar o volver', space: 'Espacio',

  abIntro: 'Con Touristic3D ensayas un viaje en un modelo 3D de la ciudad real, en cualquier parte del mundo. El modelo se crea en directo en tu dispositivo con datos de mapas abiertos.',
  abOwn: 'Todas las formas, vehículos, personas, iconos y sonidos se han hecho para esta aplicación. No se usan fotos, imágenes de satélite, colores de marca ni logotipos.',
  abEst: 'Los tiempos de viaje, las esperas y las frecuencias son estimaciones, no datos en directo. Consulta al operador antes de un viaje importante.',
  abAff: 'Touristic3D es independiente. No tiene relación con ningún operador de transporte, ciudad o lugar; los nombres y números de línea solo sirven para orientarte.',
  abPrivacyT: 'Privacidad', abPrivacy: 'Solo se pide tu ubicación cuando tocas «Usar mi ubicación»; la posición exacta se queda en tu dispositivo.',
  abNoTrack: 'No hay cookies, cuentas, publicidad ni recuento de visitas. Tus ajustes y las partes del mapa ya cargadas se guardan solo en este navegador.',
  abHosts: 'La página, el mapa y las descripciones llegan directamente de los servicios siguientes. Como cualquier sitio web, reciben tu dirección IP y ven qué se carga y, por tanto, qué zona miras aproximadamente.',
  srcSite: 'Este sitio web', srcTiles: 'Mapa y relieve de la zona que miras',
  abMap: 'Mapa', abHeights: 'Relieve', abSights: 'Lugares y descripciones', abSoftware: 'Software', abFonts: 'Tipografías', abLicence: 'Licencia', abDates: 'Datos: {d}', abExtra: 'Otras fuentes en esta zona',
  srcOsm: 'Calles, edificios, usos del suelo, líneas y paradas', srcOverture: 'Mapa mundial combinado: edificios, calles, agua, lugares', srcFootprints: 'Más contornos de edificios, incluidos en Overture Maps', srcCover: 'Bosques, prados, campos y desiertos fuera de las zonas cartografiadas', srcTerrain: 'Alturas reunidas de muchas mediciones públicas',
  srcWikidata: 'Nombres y fama de los lugares', srcWikipedia: 'Descripciones, se cargan al abrir un lugar', srcFonts: 'Tipografías de esta aplicación', srcLib: 'Bibliotecas de código abierto',
  srcWorld: 'Nuestra propia colección de ciudades, lugares y líneas, hecha con las fuentes citadas aquí', srcPlaces: 'Tiendas, cafés y lugares de interés, incluidos en Overture Maps', srcBase: 'Más calles, tierra y agua, incluidas en Overture Maps',

  hintDrag: 'Arrastra para mirar alrededor', hintFree: 'Arrastra para girar, dos dedos o la rueda para moverte', hintLocation: 'Tu ubicación no está disponible. Elige la salida en el mapa.', hintFar: 'Estos dos puntos están muy lejos. Elige una salida en la misma ciudad.',
  hintSlow: 'Se ha bajado la calidad de imagen para que el movimiento sea fluido.', hintBuilding: 'Esta calle aún se está preparando…', hintPicked: 'Punto elegido',
};
