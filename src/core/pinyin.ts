/**
 * Chinese names in Latin letters, the way the signs of the metros write them: 左家庄 Zuojiazhuang, 人民医院 Renmin Yiyuan. The readings come from a file (tools/worlddata/build_pinyin.py),
 * loaded only for cities where the map has no English names for many stops.
 */
const HAN = /\p{Script=Han}+/gu, REST = /(?!\p{Script=Latin})\p{L}/u;
/** what a place is, written as a word of its own */
const KIND = /(?=(?:医院|大学|中学|小学|学院|学校|公园|广场|路口|小区|大厦|市场|商场|商城|酒店|宾馆|银行|花园|公司|车站|客运站|地铁站|火车站|高铁站|总站|东站|西站|南站|北站|机场|新村|大桥|东路|西路|南路|北路|中路|大道|大街|东街|西街|南街|北街|体育馆|体育场|博物馆|图书馆|政府|派出所|幼儿园|中心|工业园|开发区|村委会|居委会|加油站|收费站)(?!\p{Script=Han}{3}))|(?<=[桥门站])(?=[东西南北]$)/u;
export type Pinyin = (name: string) => string | null;

export function pinyin(file: string): Pinyin {
  const [chars = '', words = ''] = file.split('\n'), one = new Map<string, string>(), many = new Map<string, string[]>();
  for (const t of chars.split(' ')) { const s = /^[a-z]+/.exec(t)?.[0] ?? ''; for (const c of t.slice(s.length)) one.set(c, s); }
  for (const t of words.split(' ')) { const m = /^(\p{Script=Han}+)([a-z']+)$/u.exec(t); if (m) many.set(m[1]!, m[2]!.split("'")); }
  const spell = (w: string) => {
    let o = ''; const c = [...w];
    for (let i = 0; i < c.length;) {
      let k = Math.min(4, c.length - i), r: string[] | undefined; for (; k > 1 && !(r = many.get(c.slice(i, i + k).join(''))); k--); r ??= [one.get(c[i]!) ?? c[i]!];
      for (const s of r) o += o && /^[aeo]/.test(s) ? `'${s}` : s; i += k;
    }
    return o.charAt(0).toUpperCase() + o.slice(1);
  };
  return (name) => {
    const o = name.replace(HAN, (r) => ` ${(r.length > 3 ? r.split(KIND) : [r]).map(spell).join(' ')} `).replace(/[（(]\s*/g, ' (').replace(/\s*[）)]/g, ')').replace(/[·・]/g, ' ').replace(/\s*([-–—/、,])\s*/g, (_, c: string) => (c === '、' ? ', ' : /[-–—]/.test(c) ? ` ${c} ` : c)).replace(/\s+/g, ' ').trim();
    return REST.test(o) || o === name ? null : o;
  };
}
