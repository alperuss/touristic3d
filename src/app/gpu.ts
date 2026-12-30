/**
 * What this visit knows about the graphics card. A card that gave up once gets less to do from then on, also after the page was loaded again;
 * and a browser that refuses a new context after that is not a browser without 3D: Chrome blocks a page for two minutes when it lost the card.
 */
export interface Card { /** 3D has worked in this visit */ ok: boolean; /** when it was lost */ lost: number[] }
const KEY = 't3d.gpu', MEMORY = 30 * 60e3;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const session = (): Store | null => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
let here: Card = { ok: false, lost: [] }; // where nothing can be stored, it is known until the next reload at least
export function recall(s: Store | null = session(), now = Date.now()): Card {
  try { const c = JSON.parse(s?.getItem(KEY) ?? '') as Card; if (Array.isArray(c.lost)) here = { ok: !!c.ok, lost: c.lost.filter((t) => typeof t === 'number' && now - t < MEMORY && t <= now) }; } catch { /* the first page of the visit */ } return here;
}
function note(c: Card, s: Store | null) { here = c; try { s?.setItem(KEY, JSON.stringify(c)); } catch { /* full or forbidden */ } }
/** the first picture was drawn */
export function noteWorks(s = session()) { const c = recall(s); if (!c.ok) note({ ...c, ok: true }, s); }
export function noteLost(s = session(), now = Date.now()) { const c = recall(s, now); note({ ok: true, lost: [...c.lost, now].slice(-5) }, s); }
/** how careful to be: 0 = as usual, 1 = light, 2 = as little as possible */
export const strikes = (c = recall()) => Math.min(2, c.lost.length);
/** 'gpu': it can come back; 'webgl': 3D never worked here. `reason` = the browser's own words from webglcontextcreationerror */
export const verdict = (c: Card, reason = ''): 'gpu' | 'webgl' => (c.ok || c.lost.length || /blocked|context loss|context lost/i.test(reason) ? 'gpu' : 'webgl');

let words = '';
/** remembers why the browser refuses a context */
export function listen(canvas: HTMLCanvasElement) { canvas.addEventListener('webglcontextcreationerror', (e) => { words = (e as WebGLContextEvent).statusMessage || words; }); }
export const reason = () => words;
/** would the browser give us a context now? Tried on a small canvas of its own, which is given back at once */
export function available(): boolean {
  try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; const ok = !g.isContextLost(); g.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}
/** calls `then` as soon as 3D is possible again; asks rarely, and only while somebody looks. @returns stops asking */
export function whenBack(then: () => void, every = 15000): () => void { const t = setInterval(() => { if (!document.hidden && available()) { clearInterval(t); then(); } }, every); return () => clearInterval(t); }
