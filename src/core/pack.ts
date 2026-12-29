/** Reader for the .zpk container written by tools/citypack/common.py (gzip, or raw if a server already inflated it). */
export type TypedArray = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array;
export interface Zpk<M = Record<string, unknown>> { meta: M; a: Record<string, TypedArray>; buffer: ArrayBuffer }

const CTOR = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array } as const;

export async function inflate(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function parseZpk<M = Record<string, unknown>>(buffer: ArrayBuffer): Zpk<M> {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, false) !== 0x5a504b31) throw new Error('not a zpk file');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))) as { meta: M; arrays: { n: string; t: keyof typeof CTOR; o: number; c: number }[] };
  const base = 8 + n;
  const a: Record<string, TypedArray> = {};
  for (const e of head.arrays) a[e.n] = new CTOR[e.t](buffer, base + e.o, e.c);
  return { meta: head.meta, a, buffer };
}

/** Downloads with progress (bytes received so far, total if the server tells). */
export async function fetchBytes(url: string, onProgress?: (got: number, total: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length') ?? 0);
  if (!r.body || !onProgress) return r.arrayBuffer();
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length; onProgress(got, total);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}

export async function loadZpk<M = Record<string, unknown>>(url: string, onProgress?: (got: number, total: number) => void): Promise<Zpk<M>> {
  return parseZpk<M>(await inflate(await fetchBytes(url, onProgress)));
}
/** JSON that may be stored gzip-compressed. */
export async function loadJson<T>(url: string, onProgress?: (got: number, total: number) => void): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await inflate(await fetchBytes(url, onProgress)))) as T;
}
