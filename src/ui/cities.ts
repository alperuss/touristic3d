import type { City, Lang, Mode } from '../contracts';
/** Shortcuts on the landing page. Everything else is found through AppActions.searchCities. */
const c = (name: string, country: string, lon: number, lat: number, pop: number, names: Partial<Record<Lang, string>> = {}): City => ({ name, country, lon, lat, pop, names });
export const POPULAR: City[] = [
  c('İstanbul', 'TR', 28.9767, 41.0082, 15655000, { tr: 'İstanbul', en: 'Istanbul', de: 'Istanbul', fr: 'Istanbul', es: 'Estambul', it: 'Istanbul', ru: 'Стамбул', ar: 'إسطنبول', ja: 'イスタンブール', zh: '伊斯坦布尔' }),
  c('Paris', 'FR', 2.3364, 48.8606, 2103000, { es: 'París', it: 'Parigi', ru: 'Париж', ar: 'باريس', ja: 'パリ', zh: '巴黎' }),
  c('東京', 'JP', 139.7671, 35.6812, 14094000, { tr: 'Tokyo', en: 'Tokyo', de: 'Tokio', fr: 'Tokyo', es: 'Tokio', it: 'Tokyo', ru: 'Токио', ar: 'طوكيو', ja: '東京', zh: '东京' }),
  c('New York', 'US', -73.9857, 40.7580, 8336000, { es: 'Nueva York', ru: 'Нью-Йорк', ar: 'نيويورك', ja: 'ニューヨーク', zh: '纽约' }),
  c('Roma', 'IT', 12.4830, 41.8955, 2749000, { tr: 'Roma', en: 'Rome', de: 'Rom', fr: 'Rome', es: 'Roma', it: 'Roma', ru: 'Рим', ar: 'روما', ja: 'ローマ', zh: '罗马' }),
  c('London', 'GB', -0.1276, 51.5072, 8866000, { tr: 'Londra', fr: 'Londres', es: 'Londres', it: 'Londra', ru: 'Лондон', ar: 'لندن', ja: 'ロンドン', zh: '伦敦' }),
  c('القاهرة', 'EG', 31.2357, 30.0444, 10100000, { tr: 'Kahire', en: 'Cairo', de: 'Kairo', fr: 'Le Caire', es: 'El Cairo', it: 'Il Cairo', ru: 'Каир', ar: 'القاهرة', ja: 'カイロ', zh: '开罗' }),
  c('Barcelona', 'ES', 2.1700, 41.3870, 1660000, { tr: 'Barselona', fr: 'Barcelone', it: 'Barcellona', ru: 'Барселона', ar: 'برشلونة', ja: 'バルセロナ', zh: '巴塞罗那' }),
  c('กรุงเทพมหานคร', 'TH', 100.4930, 13.7510, 9031000, { tr: 'Bangkok', en: 'Bangkok', de: 'Bangkok', fr: 'Bangkok', es: 'Bangkok', it: 'Bangkok', ru: 'Бангкок', ar: 'بانكوك', ja: 'バンコク', zh: '曼谷' }),
  c('Rio de Janeiro', 'BR', -43.1800, -22.9680, 6211000, { es: 'Río de Janeiro', ru: 'Рио-де-Жанейро', ar: 'ريو دي جانيرو', ja: 'リオデジャネイロ', zh: '里约热内卢' }),
  c('Amsterdam', 'NL', 4.8936, 52.3728, 931000, { fr: 'Amsterdam', es: 'Ámsterdam', ru: 'Амстердам', ar: 'أمستردام', ja: 'アムステルダム', zh: '阿姆斯特丹' }),
  c('Sydney', 'AU', 151.2100, -33.8610, 5451000, { tr: 'Sidney', es: 'Sídney', ru: 'Сидней', ar: 'سيدني', ja: 'シドニー', zh: '悉尼' }),
];

type Names = Partial<Record<Lang, string>>;
/** One tap on the first page plays such a trip. Ids are Wikidata items, the same as the ids of the sights. */
export interface Demo { city: City; mode: Mode; from: { id: string; name: string; names: Names }; to: { id: string; name: string; names: Names } }
const sight = (id: string, name: string, names: Names = {}) => ({ id, name, names });
export const DEMOS: Demo[] = [
  { city: POPULAR[0], mode: 'tram', from: sight('Q80541', 'Blue Mosque', { tr: 'Sultanahmet Camii', de: 'Blaue Moschee', fr: 'Mosquée bleue', es: 'Mezquita Azul', it: 'Moschea Blu', ru: 'Голубая мечеть', ar: 'جامع السلطان أحمد', ja: 'ブルーモスク', zh: '蓝色清真寺' }), to: sight('Q91274', 'Galata Tower', { tr: 'Galata Kulesi', de: 'Galataturm', fr: 'Tour de Galata', es: 'Torre de Gálata', it: 'Torre di Galata', ru: 'Галатская башня', ar: 'برج غلطة', ja: 'ガラタ塔', zh: '加拉太塔' }) },
  { city: POPULAR[1], mode: 'metro', from: sight('Q1075988', 'Louvre', { ru: 'Лувр', ar: 'متحف اللوفر', ja: 'ルーヴル美術館', zh: '卢浮宫' }), to: sight('Q243', 'Eiffel Tower', { tr: 'Eyfel Kulesi', de: 'Eiffelturm', fr: 'Tour Eiffel', es: 'Torre Eiffel', it: 'Torre Eiffel', ru: 'Эйфелева башня', ar: 'برج إيفل', ja: 'エッフェル塔', zh: '埃菲尔铁塔' }) },
  { city: POPULAR[2], mode: 'metro', from: sight('Q615183', 'Sensō-ji', { ru: 'Сэнсо-дзи', ar: 'معبد سينسوجي', ja: '浅草寺', zh: '浅草寺' }), to: sight('Q183536', 'Tokyo Tower', { tr: 'Tokyo Kulesi', de: 'Tokyo Tower', fr: 'Tour de Tokyo', es: 'Torre de Tokio', it: 'Torre di Tokyo', ru: 'Токийская башня', ar: 'برج طوكيو', ja: '東京タワー', zh: '东京塔' }) },
];
