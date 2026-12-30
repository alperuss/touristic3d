/** Rewrites a vector tile without the properties this app never reads and with shorter ids; the geometry stays byte for byte. */
import { PbfReader, PbfWriter } from 'pbf';
import type { Theme } from '../src/geo/tiles';

const DROP: Partial<Record<Theme, string[]>> = {
  buildings: ['sources', '@height_source', 'version'], transportation: ['version', 'destinations', 'prohibited_transitions'], base: ['sources', 'version', 'cartography', '@height_source'],
};
/** 36 characters like the original (some code compares that many), but only ten of them carry entropy */
const short = (id: string) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id) ? `${id.replace(/-/g, '').slice(-12)}000000000000000000000000` : id), IDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
type Val = string | number | boolean;
export function slim(tile: Uint8Array, theme: Theme, layers?: string[] /* all when missing */): Uint8Array {
  const out = new PbfWriter(), drop = new Set(DROP[theme] ?? []);
  const change = (layer: string, k: string, v: Val): Val | undefined => {
    if (theme === 'places') return k === 'basic_category' ? v : undefined; if (drop.has(k)) return undefined;
    if (k === 'sources') { if (layer !== 'segment') return undefined; const s = (JSON.parse(String(v)) as { record_id?: string }[]).map((q) => (q.record_id ?? '').split('@')[0]).filter((q) => /^[nwr]\d/.test(q)); return s.length ? JSON.stringify(s.map((q) => ({ record_id: q }))) : undefined; }
    if (k === 'id' || k === 'building_id') return short(String(v)); return typeof v === 'string' && v.includes('-') ? v.replace(IDS, short) : v;
  };
  new PbfReader(tile).readFields((tag, _r, p) => {
    if (tag !== 3) return; const keys: string[] = [], vals: Val[] = [], raw: { type: number; tags: number[]; geo: Uint8Array }[] = []; let name = '', extent = 4096, version = 2;
    p.readMessage((t, _q, l) => {
      if (t === 1) name = l.readString(); else if (t === 3) keys.push(l.readString()); else if (t === 5) extent = l.readVarint(); else if (t === 15) version = l.readVarint();
      else if (t === 4) { let v: Val = ''; l.readMessage((k, _v, q) => { if (k === 1) v = q.readString(); else if (k === 2) v = q.readFloat(); else if (k === 3) v = q.readDouble(); else if (k === 4) v = q.readVarint(true); else if (k === 5) v = q.readVarint(); else if (k === 6) v = q.readSVarint(); else if (k === 7) v = q.readBoolean(); }, null); vals.push(v); }
      else if (t === 2) { const f = { type: 0, tags: [] as number[], geo: new Uint8Array() as Uint8Array }; l.readMessage((k, _v, q) => { if (k === 2) q.readPackedVarint(f.tags); else if (k === 3) f.type = q.readVarint(); else if (k === 4) f.geo = q.readBytes(); }, null); raw.push(f); }
    }, null);
    if (layers && !layers.includes(name)) return; const K = new Map<string, number>(), V = new Map<string, number>(), values: Val[] = [], memo = new Map<number, number>();
    out.writeMessage(3, (_o: null, w: PbfWriter) => {
      w.writeVarintField(15, version); w.writeStringField(1, name); w.writeVarintField(5, extent);
      for (const f of raw) {
        const tags: number[] = []; for (let i = 0; i < f.tags.length; i += 2) {
          const k = keys[f.tags[i]], m = f.tags[i] * 1e7 + f.tags[i + 1]; let vi = memo.get(m); if (vi === undefined) { const v = change(name, k, vals[f.tags[i + 1]]); if (v === undefined) vi = -1; else { const h = `${typeof v}${v}`; vi = V.get(h) ?? -2; if (vi === -2) { vi = values.push(v) - 1; V.set(h, vi); } } memo.set(m, vi); }
          if (vi < 0) continue; let ki = K.get(k); if (ki === undefined) K.set(k, (ki = K.size)); tags.push(ki, vi);
        }
        w.writeMessage(2, (_n: null, g: PbfWriter) => { if (tags.length) g.writePackedVarint(2, tags); g.writeVarintField(3, f.type); g.writeBytesField(4, f.geo); }, null);
      }
      for (const k of K.keys()) w.writeStringField(3, k);
      for (const v of values) w.writeMessage(4, (_n: null, g: PbfWriter) => { if (typeof v === 'string') g.writeStringField(1, v); else if (typeof v === 'boolean') g.writeBooleanField(7, v); else if (Number.isInteger(v)) g.writeSVarintField(6, v); else g.writeDoubleField(3, v); }, null);
    }, null);
  }, null);
  return out.finish();
}
