/** Settings, and "about and licences". Native <dialog>: focus trap, Esc and inert background come with it. */
import type { Quality } from '../contracts';
import type { Ctx } from './ctx';
import { fillEl, h } from './dom';
import type { TextKey } from './i18n';
import { icon } from './icons';
import { brand, langSelect } from './landing';

const QUALITY: [Quality | 'auto', TextKey][] = [['auto', 'qAuto'], ['low', 'qLow'], ['medium', 'qMedium'], ['high', 'qHigh'], ['ultra', 'qUltra']];
interface Source { name: string; text: TextKey; url: string; licence: string; licenceUrl: string }
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/', CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/', BYSA = 'https://creativecommons.org/licenses/by-sa/4.0/', OVERTURE = 'https://docs.overturemaps.org/attribution/';
const MAP: Source[] = [
  { name: '© OpenStreetMap contributors', text: 'srcOsm', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL 1.0', licenceUrl: ODBL },
  { name: 'Overture Maps Foundation, overturemaps.org', text: 'srcOverture', url: OVERTURE, licence: 'ODbL 1.0', licenceUrl: ODBL },
  // the sources behind each layer, as its attribution page lists them
  { name: 'Microsoft Global ML Building Footprints, Google Open Buildings, Esri Community Maps contributors, East Asian Buildings (Shi et al., doi:10.5281/zenodo.8174931), Instituto Geográfico Nacional (España), work derived from BTN 2024, USGS 3D Elevation Program, City of Vancouver (contains information licensed under the Open Government Licence – Vancouver)', text: 'srcFootprints', url: OVERTURE, licence: 'ODbL 1.0, CC BY 4.0, Open Government Licence – Vancouver', licenceUrl: OVERTURE },
  { name: 'Daylight Map Distribution, TomTom, ETOPO1 (NOAA), GLOBathy', text: 'srcBase', url: OVERTURE, licence: 'ODbL 1.0, PDDL 1.0, CC0 1.0', licenceUrl: OVERTURE },
  { name: 'Meta, Microsoft, Foursquare (Copyright 2024 Foursquare Labs, Inc. All rights reserved.), PinMeTo, Krick, RenderSEO, DAC, BrightQuery, Birdeye, Uberall, OpenTravel Alliance, AllThePlaces', text: 'srcPlaces', url: OVERTURE, licence: 'CDLA Permissive 2.0, Apache 2.0 (Foursquare), CC0 1.0', licenceUrl: OVERTURE },
  { name: '© ESA WorldCover project 2020 / Contains modified Copernicus Sentinel data (2020) processed by ESA WorldCover consortium', text: 'srcCover', url: 'https://esa-worldcover.org/', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' },
];
const SIGHTS: Source[] = [
  // public/world is a database made from open data: whoever gets it must learn its licence and where it comes from
  { name: 'Touristic3D world data', text: 'srcWorld', url: 'world/LICENSE.txt', licence: 'ODbL 1.0', licenceUrl: ODBL },
  { name: 'Wikidata', text: 'srcWikidata', url: 'https://www.wikidata.org/', licence: 'CC0 1.0', licenceUrl: CC0 },
  { name: 'Wikipedia', text: 'srcWikipedia', url: 'https://www.wikipedia.org/', licence: 'CC BY-SA 4.0', licenceUrl: BYSA },
];
/** Credit texts that the terrain tile providers ask for, word for word (https://github.com/tilezen/joerd/blob/master/docs/attribution.md). */
const TERRAIN = ['ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736', 'Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017', 'Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich', 'Canada terrain data contains information licensed under the Open Government Licence – Canada', 'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers', 'Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration', 'Mexico terrain data source: INEGI, Continental relief, 2016', 'New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved)', 'Norway terrain data © Kartverket', 'United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved', 'United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey'];
const LIBS: [string, string, string][] = [['three.js', 'MIT', 'https://github.com/mrdoob/three.js/blob/dev/LICENSE'], ['pmtiles', 'BSD-3-Clause', 'https://github.com/protomaps/PMTiles/blob/main/LICENSE'], ['@mapbox/vector-tile', 'BSD-3-Clause', 'https://github.com/mapbox/vector-tile-js/blob/main/LICENSE.txt'], ['pbf', 'BSD-3-Clause', 'https://github.com/mapbox/pbf/blob/main/LICENSE'], ['@mapbox/point-geometry', 'ISC', 'https://github.com/mapbox/point-geometry/blob/main/LICENSE'], ['earcut', 'ISC', 'https://github.com/mapbox/earcut/blob/main/LICENSE'], ['clipper2-ts', 'BSL-1.0', 'https://github.com/countertype/clipper2-ts/blob/main/LICENSE'], ['fflate', 'MIT', 'https://github.com/101arrowz/fflate/blob/master/LICENSE']];
const FONTS: [string, string, string][] = [['Alumni Sans', 'https://github.com/googlefonts/alumni', 'fonts/OFL-alumni-sans.txt'], ['Overpass', 'https://github.com/RedHatOfficial/Overpass', 'fonts/OFL-overpass.txt']];

/** Every server the browser talks to (fetches in src/geo and src/core, all without cookies). */
const HOSTS: [string, TextKey, string][] = [['Amazon Web Services (S3)', 'srcTiles', 'https://aws.amazon.com/privacy/'], ['Wikipedia, Wikidata (Wikimedia Foundation)', 'srcWikipedia', 'https://foundation.wikimedia.org/wiki/Policy:Privacy_policy']];
if (typeof location !== 'undefined' && /\.github\.io$/.test(location.hostname)) HOSTS.unshift(['GitHub Pages', 'srcSite', 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement']);

export class Dialogs {
  readonly el = h('dialog', { class: 'dlg' }); private kind: 'settings' | 'about' | null = null;
  constructor(private readonly c: Ctx, private readonly set: { quality(q: Quality | 'auto'): void; labels(on: boolean): void; mute(on: boolean): void }) {
    c.on.on('settings', () => this.open('settings')).on('about', () => this.open('about')).on('dlgClose', () => this.el.close());
    this.el.addEventListener('close', () => { this.kind = null; }); this.el.addEventListener('click', (e) => { if (e.target === this.el) this.el.close(); });
    this.el.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.dataset.c === 'quality') this.set.quality(t.value as Quality); else if (t.dataset.c === 'labels') this.set.labels(t.checked); else if (t.dataset.c === 'sound') this.set.mute(!t.checked); });
  }
  get isOpen() { return this.el.open; }
  open(k: 'settings' | 'about') { this.kind = k; this.render(); if (!this.el.open) this.el.showModal(); this.el.querySelector('.dlg-b')!.scrollTop = 0; }
  render() {
    const { i } = this.c, k = this.kind; if (!k) return; const title = i.t(k); this.el.setAttribute('aria-label', title);
    fillEl(this.el, h('div', 'plate dlg-h', h('h2', null, title), h('button', { class: 'sq', a: 'dlgClose', 'aria-label': i.t('close') }, icon('close', 20))), h('div', { class: 'dlg-b', tabindex: 0 }, k === 'settings' ? this.settings() : this.about()));
  }
  private settings() {
    const { c } = this, { i, s } = c, toggle = (key: 'labels' | 'sound', on: boolean, label: TextKey, note: TextKey) => h('label', 'set-row', h('span', null, h('b', null, i.t(label)), h('small', null, i.t(note))), h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'data-c': key, checked: on }));
    const kbd = (keys: string[], t: TextKey) => h('div', null, h('dt', null, keys.map((x) => h('kbd', null, x))), h('dd', null, i.t(t)));
    return [h('div', 'set-row', h('span', null, h('b', null, i.t('language'))), langSelect(c)),
      h('fieldset', 'set-q', h('legend', null, i.t('quality')), h('div', 'seg', QUALITY.map(([q, t]) => h('label', null, h('input', { type: 'radio', name: 't3q', value: q, 'data-c': 'quality', checked: s.quality === q }), h('span', null, i.t(t))))), h('small', null, i.t('qNote'))),
      toggle('labels', s.labels, 'labels', 'labelsNote'), toggle('sound', !s.muted, 'sound', 'soundNote'),
      h('div', 'keys', h('h3', null, i.t('keys')), h('dl', null, kbd([i.t('space')], 'kPlay'), kbd(['←', '→'], 'kSeek'), kbd(['⇧ ←', '⇧ →'], 'kLeg'), kbd(['C'], 'kCamera'), kbd(['M'], 'kSound'), kbd(['Esc'], 'kEsc'))),
      h('button', { class: 'btn', a: 'about' }, icon('info', 20), i.t('about'))];
  }
  private about() {
    const { c } = this, { i } = c, link = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t), own = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'license noopener' }, t);
    const src = (list: Source[]) => h('ul', 'src-l', list.map((x) => h('li', null, h('b', { dir: 'ltr' }, link(x.name, x.url)), h('span', null, i.t(x.text)), h('small', null, `${i.t('abLicence')}: `, own(x.licence, x.licenceUrl)))));
    const { overture, osm } = c.init.dataDate, extra = c.init.attribution ?? [];
    return [h('div', 'ab-top', brand(), h('p', null, i.t('abIntro'))), h('p', null, i.t('abOwn')), h('p', 'ab-est', i.t('abEst')), h('p', null, i.t('abAff')),
      h('h3', null, i.t('abPrivacyT')), h('p', null, i.t('abPrivacy')), h('p', null, i.t('abNoTrack')), h('p', null, i.t('abHosts')), h('ul', 'plain', HOSTS.map(([n, t, u]) => h('li', null, h('b', { dir: 'ltr' }, link(n, u)), h('br'), i.t(t)))),
      h('h3', null, i.t('abMap')), src(MAP), h('p', 'fine', i.t('abDates', { d: `OpenStreetMap ${osm}, Overture Maps ${overture}` })), extra.length > 0 && [h('h4', null, i.t('abExtra')), h('ul', 'plain', extra.map((x) => h('li', { dir: 'auto' }, x)))],
      h('h3', null, i.t('abHeights')), h('p', null, h('b', { dir: 'ltr' }, link('Terrain Tiles (Mapzen / Tilezen, Amazon Web Services Open Data)', 'https://registry.opendata.aws/terrain-tiles/')), h('br'), i.t('srcTerrain')), h('details', null, h('summary', null, icon('chevron', 16), i.t('details')), h('ul', { class: 'plain', dir: 'ltr', lang: 'en' }, TERRAIN.map((x) => h('li', null, x)))),
      h('h3', null, i.t('abSights')), src(SIGHTS),
      h('h3', null, i.t('abSoftware')), h('p', null, i.t('srcLib')), h('ul', { class: 'libs', dir: 'ltr' }, LIBS.map(([n, l, u]) => h('li', null, link(n, u), h('small', null, l)))), h('p', null, own(`${i.t('abLicence')} (licences.txt)`, 'licences.txt')),
      h('h3', null, i.t('abFonts')), h('p', null, i.t('srcFonts')), h('ul', { class: 'libs', dir: 'ltr' }, FONTS.map(([n, u, lic]) => h('li', null, link(n, u), h('small', null, own('SIL Open Font License 1.1', lic)))))];
  }
}
