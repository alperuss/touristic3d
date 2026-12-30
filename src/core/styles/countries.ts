/** Every ISO 3166-1 country -> look + words, then the districts that look unlike the rest of their country. */
import type { StyleProfile } from '../style';
import { cols, trees, type LookId } from './looks';
import type { WordsId } from './words';

export type Patch = Partial<Omit<StyleProfile, 'id' | 'lang' | 'script'>>;
export interface CountryStyle { look: LookId; words: WordsId; set?: Patch }
const taxi = (body: number, accent: number) => ({ taxi: { body, accent } });
const YELLOW = taxi(0xf2b91d, 0x1b1b1b), WHITE = taxi(0xf4f4f1, 0x1b1b1b);

/** "code look words" */
const TABLE = `
TR turkey tr|GR greece el|CY greece el|IT italy it|SM italy it|VA italy it|MT malta mt|ES iberia es|AD iberia ca|GI iberia gb|PT portugal pt|FR france fr|MC provence fr
NL benelux nl|BE benelux vls|LU benelux lb|GB britain gb|IM britain gb|JE britain gb|GG britain gb|IE ireland ie|DE germany de|AT alpine at|CH alpine ch|LI alpine ch
SE nordic sv|NO nordic nb|SJ nordic nb|FI nordic fi|AX nordic sv|DK copenhagen da|IS northatlantic is|FO northatlantic da|GL northatlantic da
PL central pl|CZ central cs|SK central sk|HU central hu|SI central sl|EE baltic et|LV baltic lv|LT baltic lt
HR balkan hr|BA balkan bs|RS balkan sr|ME balkan bs|MK balkan mk|AL balkan sq|XK balkan sq|BG balkan bg|RO balkan ro|MD balkan ro
RU russia ru|UA russia uk|BY russia be|GE caucasus ka|AM caucasus hy|AZ caucasus az
MA maghreb mag|DZ maghreb mag|TN maghreb mag|LY maghreb ar|EH maghreb mag|EG egypt eg|SD egypt ar|JO levant ar|LB levant ar|SY levant ar|PS levant ar|IL telaviv he|IQ iran ar
AE gulf gulf|SA gulf gulf|QA gulf gulf|KW gulf gulf|BH gulf gulf|OM gulf gulf|YE sanaa ar|IR iran fa|AF mudbrick prs
KZ centralasia kk|UZ centralasia uz|TM centralasia tk|KG centralasia ky|TJ centralasia tg
IN india hi|PK pakistan ur|BD bengal bn|NP himalaya ne|BT bhutan bt|LK lanka si|MV lanka bt|IO pacific pac
TH indochina th|LA laokhmer lo|KH laokhmer km|MM myanmar my|VN vietnam vi|MY malay ms|SG malay sg|BN malay ms|ID indonesia id|TL indonesia pt|PH philippines fil
CN china zh|JP japan ja|KR korea ko|KP korea ko|TW taiwan tw|HK hongkong hk|MO hongkong mo|MN mongolia mn
AU australia au|NZ newzealand nz|CX australia au|CC australia au|NF australia au|FJ pacific pac|PG pacific pac|SB pacific pac|VU pacific pac|WS pacific pac|TO pacific pac|TV pacific pac|KI pacific pac|NR pacific pac|FM pacific pac|MH pacific pac|PW pacific pac|CK pacific pac|NU pacific pac|TK pacific pac|AS pacific pac|GU pacific us|MP pacific us|UM pacific us|PN pacific pac|NC pacific frIsl|PF pacific frIsl|WF pacific frIsl
US usa us|CA canada caen|PM northatlantic fr|BM caribbean car
MX mexico mx|GT centralamerica cam|BZ caribbean car|SV centralamerica cam|HN centralamerica cam|NI centralamerica cam|CR centralamerica cam|PA centralamerica cam
CU cuba carEs|DO caribbean carEs|PR caribbean carEs|JM caribbean car|HT caribbean frIsl|BS caribbean car|TC caribbean car|KY caribbean car|VG caribbean car|VI caribbean car|AI caribbean car|AG caribbean car|KN caribbean car|MS caribbean car|DM caribbean car|LC caribbean car|VC caribbean car|GD caribbean car|BB caribbean car|TT caribbean car|GP caribbean frIsl|MQ caribbean frIsl|MF caribbean frIsl|BL caribbean frIsl|SX caribbean nl|CW caribbean nl|AW caribbean nl|BQ caribbean nl|GY caribbean car|SR caribbean nl|GF caribbean frIsl
BR brazil br|CO andes colo|VE andes colo|EC andes colo|PE andes and|BO andes and|AR southerncone sur|UY southerncone sur|PY southerncone sur|CL southerncone cl|FK northatlantic gb|GS northatlantic gb
SN westafrica frAf|GM westafrica enAf|GN westafrica frAf|GW westafrica ptAf|SL westafrica enAf|LR westafrica enAf|CI westafrica frAf|GH westafrica enAf|TG westafrica frAf|BJ westafrica frAf|NG westafrica enAf|CM westafrica frAf|GQ westafrica es|GA westafrica frAf|CG westafrica frAf|CD westafrica frAf|CF westafrica frAf|AO westafrica ptAf|ST westafrica ptAf|CV portugal ptAf
ML sahel frAf|BF sahel frAf|NE sahel frAf|TD sahel frAf|MR sahel mag
KE eastafrica enAf|TZ eastafrica sw|UG eastafrica enAf|RW eastafrica enAf|BI eastafrica frAf|ET eastafrica am|ER eastafrica er|DJ eastafrica frAf|SO swahili so|SS eastafrica enAf|MW eastafrica enAf|ZM eastafrica enAf
ZA southernafrica za|NA southernafrica za|BW southernafrica za|LS southernafrica za|SZ southernafrica za|ZW southernafrica enAf|MZ southernafrica ptAf
MU indianocean frIsl|RE indianocean frIsl|SC indianocean pac|KM swahili frAf|YT indianocean frIsl|MG indianocean mg|SH northatlantic gb
AQ northatlantic gb|TF northatlantic fr|HM northatlantic gb|BV northatlantic nb`;

/** what differs from the shared look, mostly taxi colours, plates and local habits */
const SET: Record<string, Patch> = {
  CY: { ...taxi(0xd4d7da, 0x1b1b1b), roofTanks: 0.95, plate: 'eu', pitched: 0.5 }, GI: { plate: 'eu', ...taxi(0xf4f4f1, 0x2f6fae) }, AD: { ...WHITE, material: { plaster: 0.3, brick: 0.02, stone: 0.62, concrete: 0.02, glass: 0.02, timber: 0.02, tile: 0 }, roofs: cols('4f5359:5 5f5a52:2'), roofKind: 'slate', trees: trees('conifer:4 broad:3 birch:1') },
  BE: { ...taxi(0x1c1d20, 0xf0c22c), stepGables: 0.55, brickPaving: 0.35, bikes: 0.6, bus: [{ body: 0xe9e7df, accent: 0xe0b12f }] }, LU: { material: { plaster: 0.7, brick: 0.05, stone: 0.17, concrete: 0.02, glass: 0.06, timber: 0, tile: 0 }, walls: cols('efe4cb:4 e6cfa0:3 dcb79a:1.5 d9d4c6:2'), roofs: cols('474b51:6 5b5f66:2'), roofKind: 'slate', stepGables: 0.02, brickPaving: 0, bikes: 0.25 },
  SI: { shutters: 0.3, balconies: 0.45, flowerBoxes: 0.5 }, HU: { ...YELLOW, walls: cols('d9c49a:4 cdb48c:3 e6d6b4:3 c9a07c:1.5 b8b0a0:2 e0b48a:1.5'), ornament: 0.8 }, CZ: { ...YELLOW }, SK: { ...WHITE },
  LT: { material: { plaster: 0.62, timber: 0.16, brick: 0.12, concrete: 0.08, glass: 0.02, stone: 0, tile: 0 } }, LV: { ornament: 0.65 },
  HR: { ...WHITE, awnings: 0.45, acUnits: 0.35 }, RS: { ...WHITE }, BA: { ...WHITE, walls: cols('f1eadb:5 e6d2a8:3 dcb48c:2 cfc6b4:2 c98f70:1') }, ME: { ...WHITE }, AL: { walls: cols('f1eadb:4 e8b25f:2 d9774f:1.5 a9c49a:1.5 8fb8c9:1.5 e3a08f:1.5 dcd3c0:2') }, RO: { ornament: 0.45 }, BG: { ...YELLOW },
  UA: { ...WHITE, plate: 'eu' }, BY: { ...YELLOW }, GE: { carvedWood: 0.45, laundry: 0.5 },
  AM: { ...YELLOW, walls: cols('c9917a:5 b97a66:3 d9aa90:3 a8705f:2 c4a98f:2 d9c9b0:1'), material: { stone: 0.62, plaster: 0.12, brick: 0.02, concrete: 0.2, glass: 0.03, timber: 0.01, tile: 0 }, carvedWood: 0.1, plate: 'plain' },
  AZ: { ...taxi(0x5f3f7a, 0xf4f4f0), walls: cols('e0cfa6:5 d6c094:4 eadfc4:3 c9b080:2'), material: { stone: 0.66, plaster: 0.14, brick: 0.02, concrete: 0.12, glass: 0.06, timber: 0, tile: 0 }, carvedWood: 0.1, plate: 'plain' },
  TN: { ...YELLOW, walls: cols('faf8f1:8 f1ead9:2 e6d6b4:1'), trim: cols('2f74b8:8 3f7a5a:1') }, DZ: { ...YELLOW, walls: cols('f5f2e8:6 ecdfc4:3 dcc59c:1.5'), ironBalconies: 0.85, floors: { house: 2, street: 5, centre: 6 } }, LY: { ...WHITE },
  SD: { ...YELLOW, floors: { house: 1, street: 2, centre: 5 }, walls: cols('c9a97c:5 b8946a:4 dcc8a0:3') }, LB: { ...WHITE, ironBalconies: 0.6, pitched: 0.25, balconies: 0.95 }, SY: { ...YELLOW }, PS: { ...YELLOW }, JO: { ...YELLOW, material: { stone: 0.78, plaster: 0.08, brick: 0, concrete: 0.12, glass: 0.02, timber: 0, tile: 0 } },
  IQ: { ...YELLOW, plate: 'plain', people: { skin: [0xd6a078, 0xc68e66, 0xc68e66, 0xb17a52], hair: [0x15110f, 0x231a15, 0x35241a, 0x8f8c88], headscarf: 0.55, sunhat: 0.02, bright: 0.25 }, dress: [{ kind: 'abaya', w: 0.15 }, { kind: 'thobe', w: 0.12 }], trees: trees('palm:6 broad:3 acacia:1') },
  SA: { ...taxi(0x2f8f5c, 0xf4f4f0), people: { skin: [0xd6a078, 0xc68e66, 0xb17a52, 0x94623f, 0x744830], hair: [0x15110f, 0x15110f, 0x231a15, 0x8f8c88], headscarf: 0.5, sunhat: 0.02, bright: 0.2 }, dress: [{ kind: 'thobe', w: 0.36 }, { kind: 'abaya', w: 0.24 }], plate: 'us' }, QA: { ...taxi(0x4fb8b0, 0xf4f4f0) }, KW: { ...taxi(0xf4f4f1, 0xe08a2e) }, BH: { ...taxi(0xf4f4f1, 0xe08a2e) }, OM: { ...taxi(0xe8872e, 0xf4f4f1), walls: cols('f7f3e8:6 ece2cc:3 dccba4:2'), floors: { house: 2, street: 3, centre: 5 } },
  KZ: { ...WHITE, plate: 'eu', trees: trees('broad:5 conifer:2 birch:2 linden:1') }, KG: { ...WHITE, trees: trees('broad:5 conifer:2 birch:1 plane:1') }, TM: { ...YELLOW, walls: cols('f6f5f0:7 ece8dc:3'), material: { plaster: 0.2, brick: 0.05, stone: 0.6, concrete: 0.1, glass: 0.05, timber: 0, tile: 0 } },
  MV: { ...WHITE, walls: cols('f3efe2:3 8fd0d8:2 f2d58a:2 a9d8b4:1.5 f0a99a:1.5'), floors: { house: 2, street: 4, centre: 7 }, pitched: 0.2, trees: trees('palm:9 broad:2'), people: { skin: [0xb17a52, 0x94623f, 0x744830], hair: [0x15110f, 0x231a15], headscarf: 0.55, sunhat: 0.12, bright: 0.6 }, dress: [] },
  SG: { ...taxi(0x2659b8, 0xf4f4f0), floors: { house: 2, street: 4, centre: 14 }, overheadWires: 0, laundry: 0.4, scooters: 0.12, bikes: 0.15, material: { plaster: 0.5, concrete: 0.2, glass: 0.22, tile: 0.05, brick: 0.02, timber: 0, stone: 0.01 }, people: { skin: [0xf0cfb0, 0xf0cfb0, 0xdcae82, 0xdcae82, 0xb98058, 0x94623f, 0x744830], hair: [0x15110f, 0x15110f, 0x231a15, 0x35241a, 0x8f8c88], headscarf: 0.1, sunhat: 0.04, bright: 0.35 }, satDishes: 0 }, BN: { ...WHITE },
  TL: { ...YELLOW }, LA: { ...taxi(0xf0c22c, 0x3f8f5c) }, KP: { ...YELLOW, verticalSigns: 0.02, acUnits: 0.05, overheadWires: 0.1, walls: cols('b8ccc0:3 e3c4b0:3 dcd6c4:3 c4d0d6:2 e6d6a8:1.5'), plate: 'plain' },
  MO: { ...taxi(0x1b1c1e, 0xe6dcc0), walls: cols('ecca72:3 e6a89a:2.5 dcd6c9:3 a9c4b0:1.5 c9c0b0:2 f1ead9:2'), mosaicPavement: 0.8, ornament: 0.4, crossing: 'zebra' },
  NC: { plate: 'eu' }, PF: { plate: 'eu' }, WF: { plate: 'eu' }, GU: { plate: 'us' }, MP: { plate: 'us' }, AS: { plate: 'us' }, PG: { ...YELLOW },
  BM: { ...WHITE, walls: cols('f3b8a4:3 f6d79a:2 a9d8d4:2 f0c4d0:2 c9e0b8:1.5 f8f4e8:3'), roofs: cols('fbfaf5:8'), plate: 'eu', chimneys: 0.5 }, BZ: { ...WHITE },
  CR: { ...taxi(0xc9302c, 0xf0c22c), plate: 'us' }, PA: { ...YELLOW, floors: { house: 1, street: 3, centre: 10 } }, SV: { ...YELLOW }, GT: { cobbles: 0.6 },
  DO: { ...WHITE, verandas: 0.4, material: { plaster: 0.66, timber: 0.12, concrete: 0.21, brick: 0, stone: 0, glass: 0.01, tile: 0 } }, PR: { ...WHITE, material: { plaster: 0.8, timber: 0.02, concrete: 0.15, brick: 0, stone: 0.02, glass: 0.01, tile: 0 }, pitched: 0.15, ironBalconies: 0.8, cobbles: 0.35, floors: { house: 1, street: 3, centre: 6 } }, HT: { ...YELLOW }, GP: { plate: 'eu' }, MQ: { plate: 'eu' }, MF: { plate: 'eu' }, BL: { plate: 'eu' }, GF: { plate: 'eu' }, CW: { ...WHITE, walls: cols('ecb83f:3 d9713f:2 5f9fc4:2 c9553f:1.5 a9d0a0:1.5 f1e8d2:2'), stepGables: 0.6, roofs: cols('c0603c:6'), roofKind: 'tile', corrugated: 0.1 }, SR: { ...WHITE, walls: cols('f8f6ee:8 dfe3dc:2'), material: { timber: 0.75, plaster: 0.12, concrete: 0.08, brick: 0.05, glass: 0, stone: 0, tile: 0 } },
  VE: { ...WHITE, acUnits: 0.4, floors: { house: 1, street: 4, centre: 8 } }, EC: { ...YELLOW }, PE: { ...WHITE }, BO: { ...WHITE, material: { brick: 0.6, plaster: 0.3, concrete: 0.08, stone: 0.01, glass: 0.01, timber: 0, tile: 0 } }, UY: { ...taxi(0xf4f4f1, 0xf0c22c) }, PY: { ...YELLOW }, CL: { acUnits: 0.15, plate: 'eu', roofTanks: 0.02 },
  SN: { ...taxi(0xf0c22c, 0x1b1b1b) }, CI: { ...taxi(0xe0562a, 0xf4f4f0) }, GH: { ...taxi(0xd4d7da, 0xe8872e) }, CM: { ...YELLOW }, CG: { ...taxi(0x2f8f5c, 0xf4f4f0) }, AO: { ...taxi(0x5fa8dc, 0xf4f4f0) }, BF: { ...taxi(0x3f8f5c, 0xf4f4f0) }, NE: { ...WHITE }, CV: { ...WHITE, walls: cols('f1ead9:3 ecc65f:2 8fbccf:2 e8a08a:2 a9cfa0:1.5 dcd3c0:2'), people: { skin: [0xb17a52, 0x94623f, 0x744830, 0x573524], hair: [0x15110f, 0x231a15, 0x35241a], headscarf: 0.05, sunhat: 0.1, bright: 0.65 }, trees: trees('palm:4 acacia:4 shrub:2 broad:1'), material: { plaster: 0.86, tile: 0.02, stone: 0.05, concrete: 0.07, brick: 0, glass: 0, timber: 0 } },
  KE: { ...taxi(0xf4f4f1, 0xe0b12f) }, ET: { ...taxi(0x2f6fb5, 0xf4f4f0), people: { skin: [0xb17a52, 0x94623f, 0x94623f, 0x744830, 0x573524], hair: [0x15110f, 0x15110f, 0x231a15, 0x8f8c88], headscarf: 0.25, sunhat: 0.02, bright: 0.45 }, dress: [{ kind: 'netela', w: 0.18 }] }, ER: { ...YELLOW, walls: cols('ecd59a:4 e3b98a:3 d99a7a:2 e6e0ce:3 b8c4b0:1.5'), ornament: 0.5 }, UG: { ...WHITE }, RW: { ...WHITE, cobbles: 0.05 }, ZM: { ...taxi(0x4f9fd0, 0xf4f4f0) },
  MZ: { ...taxi(0x3f8f5c, 0xf0c22c), acUnits: 0.55, mosaicPavement: 0.3 }, ZW: { ...WHITE }, NA: { ...WHITE, trees: trees('acacia:6 palm:3 shrub:3') }, MG: { ...taxi(0xe8dcb8, 0x1b1b1b), walls: cols('c98a62:4 b8704c:3 e6c79a:3 f1e8d2:2'), material: { brick: 0.5, plaster: 0.36, timber: 0.1, concrete: 0.04, stone: 0, glass: 0, tile: 0 }, roofs: cols('a5573b:4 8c8f90:3'), carvedWood: 0.4, plate: 'plain' }, RE: { ...WHITE }, YT: { ...WHITE }, MU: { ...WHITE },
};

export const COUNTRY: Record<string, CountryStyle> = {};
for (const e of TABLE.trim().split(/[|\n]/)) { const [c, look, words] = e.trim().split(' '); COUNTRY[c] = { look: look as LookId, words: words as WordsId, set: SET[c] }; }

/** lat/lon box that overrides its country. First match wins. `lon` may be missing in a call, then only boxes without lon apply. */
export interface District { c: string; id: string; lat: [number, number]; lon?: [number, number]; look?: LookId; words?: WordsId; people?: LookId /* street crowd of another profile */; set?: Patch }
const d = (c: string, id: string, lat0: number, lat1: number, lon0: number | null, lon1: number | null, o: Omit<District, 'c' | 'id' | 'lat' | 'lon'>): District => ({ c, id, lat: [lat0, lat1], lon: lon0 === null || lon1 === null ? undefined : [lon0, lon1], ...o });
const m = (o: Partial<StyleProfile['material']>): StyleProfile['material'] => ({ plaster: 0, brick: 0, stone: 0, concrete: 0, glass: 0, timber: 0, tile: 0, ...o });

export const DISTRICTS: District[] = [
  // Turkey: tuff villages of Cappadocia, white cubes of Bodrum, limestone Mardin, Ottoman timber towns
  d('TR', 'cappadocia', 38.35, 38.9, 34.55, 35.15, { set: { walls: cols('dcc8a4:6 cfb890:4 e6d6b8:3 c4a884:2'), material: m({ stone: 0.82, plaster: 0.14, concrete: 0.04 }), floors: { house: 2, street: 2, centre: 4 }, pitched: 0.2, arches: 0.6, flatRoofs: cols('cdb894:4 bca680:2'), trees: trees('broad:3 blossom:1.5 cypress:1 shrub:3') } }),
  d('TR', 'bodrum', 36.85, 37.2, 27.1, 27.6, { look: 'cyclades', people: 'turkey', set: { ...YELLOW, trees: trees('palm:4 olive:3 pine:2 shrub:3 cypress:1') } }),
  d('TR', 'mardin', 37.2, 37.5, 40.6, 40.9, { look: 'levant', set: { ...YELLOW, plate: 'eu' } }),
  d('TR', 'timber', 40.1, 41.4, 32.6, 32.8, { set: { walls: cols('f5f0e4:7 ecdcc0:2'), material: m({ plaster: 0.62, timber: 0.32, stone: 0.06 }), pitched: 0.98, floors: { house: 3, street: 3, centre: 4 }, halfTimber: 0.4, carvedWood: 0.6, shutters: 0.4 } }),
  // Greece
  d('GR', 'cyclades', 36.3, 37.97, 24.25, 26.65, { look: 'cyclades' }),
  d('GR', 'rhodes', 35.9, 36.5, 27.6, 28.3, { set: { walls: cols('dcc49a:4 e6d6b4:3 f3eee1:3 cfb488:2'), material: m({ stone: 0.42, plaster: 0.55, concrete: 0.03 }), trees: trees('palm:4 olive:2 cypress:2 pine:1'), cobbles: 0.8 } }),
  d('GR', 'crete', 34.8, 35.7, 23.4, 26.4, { set: { trees: trees('palm:3 olive:4 plane:2 cypress:1 pine:1'), roofTanks: 0.8 } }),
  // Italy
  d('IT', 'venice', 45.36, 45.52, 12.25, 12.46, { set: { walls: cols('c9704f:4 d98a5f:3 e0b38a:3 b85f48:2 e6d2ae:2 d9a59a:1.5'), arches: 0.6, cobbles: 1, scooters: 0, bikes: 0, chimneys: 0.9, laundry: 0.35, material: m({ plaster: 0.7, brick: 0.22, stone: 0.08 }), trees: trees('broad:2 pine:1 shrub:1'), floors: { house: 3, street: 4, centre: 4 } } }),
  d('IT', 'amalfi', 40.5, 40.72, 14.15, 14.85, { set: { walls: cols('f8f4e8:5 f1d9b8:3 e9b49a:2 ecc978:1.5 e3a08a:1'), pitched: 0.25, flatRoofs: cols('e9e2d2:4 cfc4b0:2'), arches: 0.6, trees: trees('olive:2 pine:3 palm:2 cypress:2 shrub:2') } }),
  d('IT', 'apulia', 39.8, 41.2, 16.85, 18.6, { set: { walls: cols('fbf8ef:7 f0e4c8:3 e3cfa0:2'), material: m({ plaster: 0.66, stone: 0.34 }), pitched: 0.12, flatRoofs: cols('ece4d2:4 d3c6ac:2'), trees: trees('olive:5 palm:2 pine:2 cypress:1') } }),
  d('IT', 'tyrol', 46.2, 47.1, 10.35, 12.5, { look: 'alpine', words: 'de', set: { ...WHITE } }),
  // Iberia
  d('ES', 'barcelona', 41.2, 41.6, 1.9, 2.4, { words: 'ca', set: { ...taxi(0x1b1c1e, 0xf2b81f), ornament: 0.55, trees: trees('plane:7 palm:2 broad:3 pine:1') } }),
  d('ES', 'canary', 27.5, 29.5, -18.3, -13.3, { look: 'andalusia', set: { ...WHITE, carvedWood: 0.5, acUnits: 0.2, trees: trees('palm:7 broad:3 shrub:2 pine:1'), walls: cols('f8f5ea:6 ecc65f:1.5 e8a07a:1.5 a9c4cf:1 dcb48a:1') } }),
  d('ES', 'ibiza', 38.6, 39.15, 1.1, 1.75, { look: 'andalusia', words: 'ca', set: { ...WHITE, pitched: 0.1, flatRoofs: cols('f0ebdf:4'), trees: trees('pine:4 palm:3 olive:2') } }),
  d('ES', 'balearic', 39.1, 40.15, 2.2, 4.4, { words: 'ca', set: { ...WHITE, walls: cols('e6cf9f:4 dcbf8c:3 ecdcb8:3'), material: m({ stone: 0.5, plaster: 0.5 }), shutters: 0.95, trim: cols('3f6a4f:7 5e4632:2'), trees: trees('palm:3 pine:3 olive:3 plane:2') } }),
  d('ES', 'catalonia', 40.5, 42.9, 0.25, 3.4, { words: 'ca', set: { ...WHITE } }),
  d('ES', 'basque', 42.85, 43.5, -3.3, -1.7, { words: 'eu', set: { ...WHITE, enclosedBalconies: 0.7, material: m({ stone: 0.34, plaster: 0.5, brick: 0.12, glass: 0.04 }), acUnits: 0.05, trees: trees('plane:4 broad:4 linden:1') } }),
  d('ES', 'galicia', 41.8, 43.8, -9.4, -7, { set: { ...WHITE, enclosedBalconies: 0.8, material: m({ stone: 0.62, plaster: 0.35, concrete: 0.03 }), walls: cols('b8ab94:4 a89a84:3 f0ebdf:3 dcd0b8:2'), acUnits: 0.03, trees: trees('broad:5 plane:2 pine:1') } }),
  d('ES', 'andalusia', 35.8, 38.75, -7.6, -1.6, { look: 'andalusia' }),
  d('PT', 'algarve', 36.9, 38.8, -9, -6.9, { set: { walls: cols('faf7ee:8 f1e6c9:1.5'), material: m({ plaster: 0.96, tile: 0.02, stone: 0.02 }), trim: cols('2f5f9e:3 d9a83f:3 3f6b52:1'), trees: trees('olive:3 pine:3 palm:3 blossom:1') } }),
  // France
  d('FR', 'paris', 48.6, 49.05, 1.95, 2.75, { look: 'paris' }),
  d('FR', 'alsace', 47.45, 49.05, 7, 8.25, { look: 'halftimber', words: 'fr', set: { ...taxi(0x25272b, 0xf2f2ee), walls: cols('ecc878:3 e3a07a:2 f0e6cc:3 9fc0cf:1.5 b8cfa8:1.5 e6b0a8:1.5 efe9dc:2'), flowerBoxes: 0.9 } }),
  d('FR', 'toulouse', 43.4, 44.1, 1.1, 2.2, { set: { walls: cols('c97a5a:5 d9936f:4 b8664a:2 ecdcc0:2'), material: m({ brick: 0.68, plaster: 0.26, stone: 0.06 }), roofs: cols('b8704f:5 a85f45:3'), roofKind: 'tile', trim: cols('8fa6ad:4 f1ede2:3') } }),
  d('FR', 'provence', 42.4, 44.45, 2.6, 7.8, { look: 'provence' }),
  d('FR', 'corsica', 41.3, 43.1, 8.5, 9.6, { look: 'provence' }),
  d('FR', 'alps', 45.0, 46.45, 5.95, 7.15, { look: 'alpine', words: 'fr', set: { ...taxi(0x25272b, 0xf2f2ee) } }),
  d('FR', 'brittany', 47.25, 48.95, -5.3, -1.35, { set: { walls: cols('a8a294:4 b8b0a0:3 f3efe4:4 948e82:2'), material: m({ stone: 0.56, plaster: 0.4, timber: 0.03, glass: 0.01 }), roofs: cols('454a51:7 555a61:2'), chimneys: 1, trim: cols('4f7f9e:3 f1ede2:4 8a3a34:1'), trees: trees('broad:5 pine:2 linden:1') } }),
  d('FR', 'bordeaux', 44.7, 45.1, -0.8, -0.3, { set: { walls: cols('e3d2a8:6 d6c294:4 ecdfc0:2'), material: m({ stone: 0.86, plaster: 0.12, glass: 0.02 }), ornament: 0.5 } }),
  d('FR', 'flanders', 50, 51.1, 1.5, 4.25, { look: 'benelux', words: 'fr', set: { ...taxi(0x25272b, 0xf2f2ee), brickPaving: 0.05, bikes: 0.3, stepGables: 0.5 } }),
  // Low countries
  d('NL', 'amsterdam', 51.97, 52.5, 4.25, 5.2, { look: 'amsterdam' }),
  d('BE', 'brussels', 50.75, 50.93, 4.22, 4.52, { words: 'bru', set: { material: m({ brick: 0.5, plaster: 0.34, stone: 0.1, glass: 0.06 }), walls: cols('e9dfc8:4 d9cbb0:3 9a5642:3 b0765c:2 cfc4ae:2'), ornament: 0.6, stepGables: 0.35 } }),
  d('BE', 'bruges', 51.15, 51.27, 3.15, 3.3, { set: { stepGables: 0.9, cobbles: 0.98, walls: cols('9a5642:4 b8785c:3 e6d9b8:3 7a4032:2 dcb79a:1.5') } }),
  d('BE', 'wallonia', 49.4, 50.75, null, null, { words: 'frBe', set: { bikes: 0.2, material: m({ brick: 0.62, stone: 0.24, plaster: 0.13, glass: 0.01 }) } }),
  // British Isles
  d('GB', 'london', 51.25, 51.72, -0.56, 0.35, { look: 'london' }),
  d('GB', 'ulster', 53.9, 55.35, -8.3, -5.4, { look: 'ireland', words: 'gb', set: { ...taxi(0x17181a, 0xf0b429) } }),
  d('GB', 'scotland', 54.98, 61, -5.4, -2.4, { look: 'scotland' }), d('GB', 'scotland', 55.4, 61, -8.8, -1.95, { look: 'scotland' }), d('GB', 'scotland', 57, 61, -8.8, -0.6, { look: 'scotland' }),
  d('GB', 'cotswolds', 51.3, 52.12, -2.45, -1.15, { set: { walls: cols('d9bf8a:6 cdb07a:4 e6d4aa:3 bfa06c:2'), material: m({ stone: 0.82, plaster: 0.1, brick: 0.08 }) } }),
  d('GB', 'wales', 51.35, 53.5, -5.4, -3.05, { set: { walls: cols('8f8a80:4 a39c8e:3 f0ebdf:4 b8ab94:2 9a5a46:1'), material: m({ stone: 0.5, plaster: 0.38, brick: 0.12 }), roofs: cols('454a54:8 55596a:2') } }),
  // Germany, Austria, Switzerland
  d('DE', 'romantic', 48.75, 49.6, 9.95, 10.5, { look: 'halftimber' }), d('DE', 'harz', 51.6, 52, 10.25, 11.3, { look: 'halftimber' }), d('DE', 'celle', 52.55, 52.7, 9.95, 10.2, { look: 'halftimber' }),
  d('DE', 'berlin', 52.3, 52.7, 13, 13.8, { set: { walls: cols('e6dcc4:4 dcc8a0:3 cfc4b0:3 c9a98a:1.5 b8b0a4:2 e3d3a8:2'), floors: { house: 2, street: 5, centre: 6 }, balconies: 0.6, mansard: 0.2, halfTimber: 0, trees: trees('linden:6 plane:3 broad:3'), ornament: 0.5 } }),
  d('DE', 'bavarianalps', 47.2, 47.92, 9.6, 13.2, { look: 'alpine', words: 'de', set: { ...taxi(0xe9dcbc, 0x1b1b1b) } }),
  d('DE', 'hanse', 53, 55.2, null, null, { look: 'hanse' }),
  d('AT', 'vienna', 48.05, 48.35, 16.1, 16.65, { look: 'central', set: { floors: { house: 2, street: 5, centre: 6 }, ornament: 0.95, walls: cols('ece0c4:4 e3cf9f:4 d9c6a4:3 f0e9da:3 dcb894:1.5 c9c0b0:1.5'), bus: [{ body: 0xc9302c, accent: 0xf4f4f0 }] } }),
  d('CH', 'romandy', 45.8, 47.45, 5.9, 7.08, { words: 'frCh' }), d('CH', 'romandy', 45.85, 46.35, 7.08, 7.65, { words: 'frCh' }), d('CH', 'ticino', 45.8, 46.6, 8.4, 9.25, { words: 'it', set: { shutters: 0.9, trees: trees('palm:2 plane:3 broad:4 cypress:1 conifer:2') } }),
  // Nordics, Poland, Balkans
  d('SE', 'stockholm', 59.2, 59.45, 17.8, 18.3, { set: { walls: cols('e0a84f:3 d98f4a:2.5 c9774a:2 ecd39f:3 e6c0a0:1.5 b85a40:1'), material: m({ plaster: 0.86, brick: 0.09, glass: 0.03, stone: 0.02 }) } }),
  d('NO', 'fjord', 58, 72, null, null, { set: { material: m({ timber: 0.66, plaster: 0.12, brick: 0.12, glass: 0.06, concrete: 0.04 }), walls: cols('f4f1e8:4 a5342a:2.5 d9a83f:2 b8c4b8:1.5 5f7a84:1 e6d2a8:2 8a4a34:1') } }),
  d('PL', 'gdansk', 54.2, 54.55, 18.3, 18.95, { look: 'hanse', set: { ...WHITE, stepGables: 0.85, walls: cols('9a4a36:3 dcb27a:2 c98a6a:2 a9b8a8:1.5 e6d6b4:2.5 b86a50:2 8fa3ad:1'), ornament: 0.8 } }),
  d('PL', 'tatra', 49.15, 49.45, 19.7, 20.3, { look: 'alpine', set: { material: m({ timber: 0.72, plaster: 0.2, stone: 0.08 }), walls: cols('8a5a38:5 a5744a:3 6b452c:2 efe6d2:2'), carvedWood: 0.8 } }),
  d('HR', 'dalmatia', 42.3, 45.35, 13.4, 16.2, { look: 'dalmatia' }), d('HR', 'dalmatia', 42.3, 43.65, 16.2, 18.6, { look: 'dalmatia' }), d('ME', 'coast', 41.8, 42.56, 18.4, 19.45, { look: 'dalmatia' }), d('SI', 'piran', 45.4, 45.62, 13.5, 13.85, { look: 'dalmatia' }),
  d('RO', 'transylvania', 45.4, 47.4, 22.6, 26.3, { look: 'central', set: { walls: cols('ecc97a:3 e0a07a:2 a9c49a:2 9fb8c9:1.5 f0e6cc:3 d98f7a:1.5'), ...YELLOW } }),
  d('BG', 'plovdiv', 42.05, 42.25, 24.6, 24.9, { set: { walls: cols('4f7f9e:2 c9553f:2 ecc65f:2 e6dcc4:3 b86a50:2 8fb08a:1'), carvedWood: 0.5, cobbles: 0.8 } }),
  d('UA', 'galicia', 48.5, 50.2, 22.1, 25.8, { look: 'central', set: { ...WHITE, ornament: 0.85 } }),
  d('RU', 'petersburg', 59.6, 60.2, 29.6, 30.8, { look: 'petersburg' }),
  // Israel, Egypt, Morocco
  d('IL', 'jerusalem', 31.6, 31.95, 35, 35.4, { look: 'levant', set: { ...taxi(0xf5f5f2, 0xe8c33a), plate: 'eu', material: m({ stone: 0.96, concrete: 0.02, glass: 0.02 }), arches: 0.6, people: { skin: [0xecc0a0, 0xe2b28c, 0xd6a078, 0xc68e66, 0xb17a52, 0x744830], hair: [0x231a15, 0x35241a, 0x4e3524, 0x15110f, 0x8f8c88], headscarf: 0.35, sunhat: 0.12, bright: 0.25 }, dress: [{ kind: 'abaya', w: 0.05 }] } }),
  d('EG', 'nubia', 23.4, 24.4, 32.5, 33.2, { set: { walls: cols('5f9fd0:2.5 ecc65f:2.5 e8a07a:2 f3efe2:3 cdb48c:3'), floors: { house: 1, street: 3, centre: 5 }, arches: 0.6, trees: trees('palm:8 acacia:2 broad:1') } }),
  d('EG', 'redsea', 26.5, 29.7, 33.4, 34.9, { set: { walls: cols('f3ead2:5 e6cfa0:3 dca97a:2 f7f3e8:3'), material: m({ plaster: 0.94, stone: 0.04, glass: 0.02 }), floors: { house: 2, street: 3, centre: 4 }, exposedFrame: 0.05, trees: trees('palm:9 shrub:2'), laundry: 0.15 } }),
  d('MA', 'chefchaouen', 35.1, 35.25, -5.36, -5.18, { look: 'chefchaouen' }), d('MA', 'marrakesh', 31.4, 31.85, -8.3, -7.7, { look: 'marrakesh' }), d('MA', 'south', 29.5, 31.9, -7.7, -3.8, { look: 'marrakesh', set: { ...taxi(0xf4f4f1, 0xc26a3a) } }),
  d('MA', 'rabat', 33.85, 34.1, -6.95, -6.65, { set: { ...taxi(0x2f6fd0, 0xf4f4f0) } }), d('MA', 'tangier', 35.6, 35.95, -6, -5.6, { set: { ...taxi(0x4fb0a8, 0xf0c22c) } }), d('MA', 'fes', 33.8, 34.15, -5.75, -4.85, { set: { walls: cols('e0c9a0:5 d3b88c:4 ecdcb8:3 c9a87c:2') } }),
  // South Asia
  d('IN', 'jodhpur', 26.2, 26.4, 72.92, 73.12, { look: 'rajasthan', set: { walls: cols('6f97c9:5 8fb0dc:4 b8cfe6:2 d9b08a:3 ecdcc0:2') } }), d('IN', 'rajasthan', 23.9, 28.2, 70, 77.2, { look: 'rajasthan' }),
  d('IN', 'mumbai', 18.85, 19.35, 72.7, 73.15, { words: 'mr', set: { ...taxi(0x1b1c1e, 0xf0c22c), floors: { house: 2, street: 5, centre: 10 }, ironBalconies: 0.4, bus: [{ body: 0xc9302c, accent: 0xf4f4f0 }], trees: trees('palm:4 broad:7') } }),
  d('IN', 'maharashtra', 15.9, 20.6, 72.6, 77.6, { words: 'mr' }),
  d('IN', 'bengal', 21.5, 26.6, 86.9, 89.2, { look: 'bengal', words: 'bn', set: { ...taxi(0xf0c22c, 0x2f4f9e), ironBalconies: 0.6 } }),
  d('IN', 'himalaya', 30.2, 35.6, 75.4, 80.5, { look: 'himalaya', words: 'hi' }), d('IN', 'sikkim', 26.6, 28.2, 88, 88.95, { look: 'himalaya', words: 'ne' }),
  d('IN', 'punjab', 29.6, 32.6, 73.8, 76.9, { look: 'pakistan', words: 'inen', set: { ...WHITE, dress: [{ kind: 'kurta', w: 0.35 }, { kind: 'sari', w: 0.06 }], people: { skin: [0xd6a078, 0xc68e66, 0xb17a52, 0x94623f], hair: [0x15110f, 0x231a15, 0x8f8c88], headscarf: 0.18, sunhat: 0.02, bright: 0.75 } } }),
  d('IN', 'tamilnadu', 8, 13.6, 77.9, 80.4, { look: 'southindia', words: 'ta' }), d('IN', 'tamilnadu', 10.7, 11.4, 76.88, 77.9, { look: 'southindia', words: 'ta' }), d('IN', 'south', 6, 20.8, null, null, { look: 'southindia', words: 'inen' }),
  d('IN', 'gujarat', 20.8, 24.6, 68, 73.9, { words: 'inen' }),
  d('LK', 'jaffna', 9.2, 9.9, 79.6, 80.9, { words: 'ta' }),
  // Southeast and East Asia
  d('VN', 'hoian', 15.8, 15.95, 108.25, 108.42, { set: { walls: cols('ecc64f:8 e6b03f:3 f1e3b8:1.5'), floors: { house: 2, street: 2, centre: 3 }, pitched: 0.95, roofs: cols('8a4a36:5 a5593f:3'), carvedWood: 0.7, trees: trees('broad:5 blossom:3 palm:3') } }),
  d('ID', 'bali', -8.95, -8, 114.4, 115.75, { look: 'bali' }),
  d('CN', 'shanghai', 30.9, 31.5, 121.1, 121.95, { set: { walls: cols('b0705a:3 dcd3c2:4 c9bda8:3 8f8c86:2 c4cbcf:2.5 a5604a:2'), trees: trees('plane:9 broad:3 blossom:1'), ...taxi(0x2f8f8a, 0xf4f4f0), laundry: 0.65, material: m({ brick: 0.26, concrete: 0.22, plaster: 0.22, glass: 0.2, tile: 0.08, stone: 0.02 }) } }),
  d('CN', 'beijing', 39.6, 40.35, 115.9, 116.95, { look: 'hutong' }),
  d('CN', 'jiangnan', 29.4, 32.7, 117.9, 122.3, { look: 'jiangnan' }),
  d('CN', 'harbin', 45.5, 46, 126.3, 126.95, { look: 'petersburg', words: 'zh', people: 'china' }),
  d('CN', 'tibet', 27.4, 32.5, 84, 95.5, { set: { walls: cols('f3efe4:7 e3d3b4:2 7a2f2a:1.5 c9b08c:1.5'), material: m({ plaster: 0.62, stone: 0.34, brick: 0.04 }), pitched: 0.05, floors: { house: 2, street: 3, centre: 4 }, trim: cols('1f1d1c:5 c98a2b:2 8a2f25:3'), acUnits: 0.02, enclosedBalconies: 0.05, trees: trees('broad:3 shrub:3 birch:1'), carvedWood: 0.7 } }),
  d('CN', 'xinjiang', 35.5, 48, 73.5, 91, { look: 'centralasia', words: 'zh', set: { ...taxi(0x3f8f5c, 0xf4f4f0) } }),
  d('CN', 'south', 18, 25.2, null, null, { set: { trees: trees('broad:7 palm:4 blossom:1.5'), arcades: 0.45, material: m({ tile: 0.34, concrete: 0.24, plaster: 0.26, glass: 0.13, brick: 0.03 }), roofTanks: 0.3 } }),
  d('JP', 'kyoto', 34.88, 35.1, 135.65, 135.87, { look: 'kyoto' }), d('JP', 'nara', 34.6, 34.73, 135.76, 135.88, { look: 'kyoto' }), d('JP', 'kanazawa', 36.5, 36.63, 136.58, 136.72, { look: 'kyoto' }), d('JP', 'takayama', 36.08, 36.3, 137.15, 137.32, { look: 'kyoto' }),
  d('JP', 'hokkaido', 41.3, 45.6, null, null, { set: { roofs: cols('4f6a7a:3 5f6468:3 8a3f34:2 3f5a4a:1'), roofKind: 'metal', acUnits: 0.35, trees: trees('birch:3 conifer:3 broad:4 blossom:1'), laundry: 0.05, chimneys: 0.3 } }),
  d('JP', 'okinawa', 24, 27.6, null, null, { set: { pitched: 0.15, roofs: cols('b5573a:6'), roofTanks: 0.8, walls: cols('ece6d8:5 d3c9b4:3 c4b8a4:2'), material: m({ concrete: 0.72, plaster: 0.16, tile: 0.06, stone: 0.04, glass: 0.02 }), trees: trees('palm:7 broad:5 blossom:2') } }),
  d('KR', 'jeju', 33, 33.75, 126, 127.1, { set: { trees: trees('palm:4 broad:4 blossom:3 pine:2'), material: m({ stone: 0.34, plaster: 0.3, concrete: 0.26, glass: 0.06, brick: 0.04 }), floors: { house: 1, street: 2, centre: 5 } } }),
  // Australia
  d('AU', 'tropics', -29, -9, null, null, { set: { material: m({ timber: 0.44, plaster: 0.2, brick: 0.18, glass: 0.12, concrete: 0.06 }), verandas: 0.85, trees: trees('palm:6 broad:6 acacia:1 blossom:2'), acUnits: 0.55 } }),
  // USA
  d('US', 'newyork', 40.54, 40.92, -74.1, -73.68, { look: 'newyork' }),
  d('US', 'boston', 42.2, 42.45, -71.25, -70.95, { look: 'newyork', set: { waterTowers: 0.05, fireEscapes: 0.4, floors: { house: 3, street: 4, centre: 9 }, bayWindows: 0.7, chimneys: 0.9, material: m({ brick: 0.7, stone: 0.12, timber: 0.06, glass: 0.1, concrete: 0.02 }), ...WHITE } }),
  d('US', 'chicago', 41.6, 42.1, -87.95, -87.5, { look: 'newyork', set: { waterTowers: 0.35, fireEscapes: 0.35, outsideStairs: 0.5, floors: { house: 2, street: 4, centre: 18 }, trees: trees('broad:7 linden:3 plane:2') } }),
  d('US', 'midatlantic', 38.7, 40.15, -77.25, -74.9, { set: { material: m({ brick: 0.68, stone: 0.12, glass: 0.1, timber: 0.05, concrete: 0.05 }), chimneys: 0.8, floors: { house: 3, street: 3, centre: 8 }, bayWindows: 0.4, trees: trees('broad:7 linden:2 blossom:3 plane:2') } }),
  d('US', 'sanfrancisco', 37.69, 37.84, -122.53, -122.34, { look: 'sanfrancisco' }),
  d('US', 'neworleans', 29.8, 30.1, -90.3, -89.8, { look: 'creole' }), d('US', 'lowcountry', 31.9, 33, -81.3, -79.7, { look: 'creole', set: { ironBalconies: 0.5 } }),
  d('US', 'santafe', 34.9, 36.7, -107, -105.2, { look: 'adobe' }),
  d('US', 'hawaii', 18.5, 22.6, -160.6, -154.5, { look: 'sunbelt', set: { trees: trees('palm:9 broad:5 blossom:2'), people: { skin: [0xf0cfb0, 0xdcae82, 0xb98058, 0xecc0a0, 0xb17a52, 0xd6a078], hair: [0x15110f, 0x231a15, 0x35241a, 0x4e3524, 0x93714a], headscarf: 0, sunhat: 0.25, bright: 0.65 } } }),
  d('US', 'florida', 24, 30.7, -83.5, -79.5, { look: 'sunbelt' }), d('US', 'southcal', 32.4, 34.8, -121, -116.3, { look: 'sunbelt' }), d('US', 'desert', 31, 36.6, -116.3, -109.5, { look: 'sunbelt', set: { trees: trees('palm:5 acacia:4 shrub:4') } }), d('US', 'gulf', 25.8, 30.6, -100, -93.5, { look: 'sunbelt', set: { trees: trees('broad:7 palm:3 acacia:1') } }),
  d('US', 'alaska', 54, 72, null, null, { look: 'northatlantic', set: { plate: 'us', crossing: 'ladder', ...YELLOW } }),
  // Canada
  d('CA', 'quebec', 44.99, 50, -74.65, -67.4, { look: 'quebec', words: 'frCa' }),
  d('CA', 'vancouver', 49, 49.5, -123.4, -122.4, { set: { material: m({ glass: 0.42, concrete: 0.16, timber: 0.26, brick: 0.12, stone: 0.02, plaster: 0.02 }), floors: { house: 2, street: 3, centre: 14 }, trees: trees('conifer:5 broad:5 blossom:3'), ...YELLOW } }),
  d('CA', 'newfoundland', 46.6, 51.7, -59.5, -52.5, { look: 'northatlantic', words: 'caen', set: { plate: 'us', crossing: 'ladder', walls: cols('b8433a:2.5 e0b23f:2 3f7a9e:2 5f8f5a:2 f3efe4:3 d98a5a:1.5 6b4a7a:1') } }),
  // Latin America
  d('MX', 'cdmx', 19.1, 19.65, -99.4, -98.9, { set: { trees: trees('broad:7 blossom:4 cypress:1 palm:1') } }), d('MX', 'yucatan', 17.8, 21.8, -92.5, -86.6, { set: { ...WHITE, floors: { house: 1, street: 2, centre: 4 }, acUnits: 0.4, trees: trees('palm:5 broad:6 blossom:1.5'), walls: cols('ecc65f:3 f6f1e2:3 e8a07a:2 9fc4cf:2 a9cfa0:1.5 e6b0b8:1.5') } }), d('MX', 'rest', 14, 33, null, null, { set: { ...taxi(0xf4f4f1, 0xb8322c) } }),
  d('CO', 'cartagena', 10.3, 10.55, -75.65, -75.4, { look: 'cartagena' }), d('CO', 'highland', 4, 6.6, -76, -73.4, { set: { material: m({ brick: 0.64, plaster: 0.24, concrete: 0.08, glass: 0.04 }), floors: { house: 2, street: 4, centre: 8 }, roofTanks: 0.3 } }), d('CO', 'coast', 7.5, 12.6, null, null, { set: { trees: trees('palm:7 broad:5 acacia:1'), acUnits: 0.55, material: m({ plaster: 0.68, concrete: 0.24, brick: 0.06, glass: 0.02 }) } }),
  d('EC', 'quito', -0.45, 0.1, -78.7, -78.3, { look: 'cusco', set: { ...YELLOW, walls: cols('f6f1e4:6 e6cf9f:2 9fb8cf:1.5 dca98a:1.5'), material: m({ plaster: 0.92, stone: 0.08 }), floors: { house: 2, street: 3, centre: 5 } } }),
  d('PE', 'cusco', -14, -12.9, -72.7, -71.4, { look: 'cusco' }), d('PE', 'arequipa', -16.6, -16.2, -71.75, -71.4, { look: 'cusco', set: { walls: cols('f3efe6:7 e6e0d2:3 c9553f:1 5f8fb8:1'), material: m({ stone: 0.72, plaster: 0.28 }), pitched: 0.1, arches: 0.6 } }),
  d('PE', 'lima', -12.4, -11.7, -77.25, -76.7, { set: { walls: cols('e6c25f:2.5 e3d3b4:4 c9836a:2 a9b8bc:2 d9a97a:2 f0ead9:2'), material: m({ plaster: 0.78, concrete: 0.14, brick: 0.05, glass: 0.03 }), pitched: 0.03, carvedWood: 0.4, trees: trees('palm:4 broad:6 acacia:1') } }),
  d('CL', 'valparaiso', -33.2, -32.9, -71.75, -71.35, { look: 'valparaiso' }), d('CL', 'patagonia', -56, -39, null, null, { look: 'valparaiso', set: { material: m({ timber: 0.7, plaster: 0.12, concrete: 0.14, brick: 0.04 }), trees: trees('conifer:4 broad:4 birch:1 shrub:2'), chimneys: 0.9 } }),
  d('AR', 'patagonia', -56, -38.5, null, null, { look: 'alpine', words: 'sur', set: { ...taxi(0x1b1c1e, 0xf0b81f) } }), d('AR', 'northwest', -28.5, -21.5, -68.5, -64, { look: 'andes', words: 'sur', set: { plate: 'eu', ...WHITE } }), d('AR', 'buenosaires', -34.8, -34.4, -58.8, -58.2, { set: { mansard: 0.25, floors: { house: 2, street: 6, centre: 10 }, ornament: 0.7 } }),
  d('BR', 'salvador', -13.1, -12.8, -38.65, -38.3, { look: 'brazilcolonial' }), d('BR', 'minas', -21.3, -20.3, -44.4, -43.3, { look: 'brazilcolonial' }), d('BR', 'paraty', -23.35, -23.1, -44.85, -44.6, { look: 'brazilcolonial' }), d('BR', 'olinda', -8.12, -7.9, -35, -34.8, { look: 'brazilcolonial' }), d('BR', 'saoluis', -2.65, -2.4, -44.4, -44.15, { look: 'brazilcolonial', set: { tilePattern: cols('2f5f9e:4 ecc65f:1'), material: m({ tile: 0.45, plaster: 0.52, stone: 0.03 }) } }),
  d('BR', 'rio', -23.1, -22.7, -43.8, -43, { set: { mosaicPavement: 0.95, floors: { house: 2, street: 8, centre: 12 } } }), d('BR', 'saopaulo', -23.85, -23.3, -46.95, -46.3, { set: { ...WHITE, floors: { house: 2, street: 8, centre: 16 }, mosaicPavement: 0.4 } }),
  d('BR', 'south', -34, -25, null, null, { set: { ...taxi(0xe8872e, 0xf4f4f0), pitched: 0.7, trees: trees('conifer:2 broad:6 plane:2 palm:1 blossom:2'), people: { skin: [0xecc0a0, 0xe2b28c, 0xe2b28c, 0xd6a078, 0xb17a52, 0x744830], hair: [0x35241a, 0x4e3524, 0x6b4428, 0x93714a, 0x231a15, 0x8f8c88], headscarf: 0, sunhat: 0.08, bright: 0.5 } } }),
  // Africa
  d('ZA', 'capetown', -34.45, -33.65, 18.2, 19.1, { look: 'capetown' }),
  d('KE', 'coast', -4.8, -1.8, 39.2, 41.7, { look: 'swahili', words: 'sw' }), d('TZ', 'zanzibar', -7.3, -4.8, 38.8, 39.95, { look: 'swahili' }),
];
