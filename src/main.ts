import { App } from './app/app';
import { packIndex } from './geo/pack';
import type { SourceDef } from './geo/worker';
import { createUi } from './ui';
import { LANGS } from './ui/i18n';

const q = new URLSearchParams(location.search), canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('ui')!;
// #41.0055,28.9769 opens a place directly; ?tiles=/__tiles uses the development cache instead of the public bucket
const m = /^#(-?[\d.]+),(-?[\d.]+)/.exec(location.hash), start = m ? { lat: Number(m[1]), lon: Number(m[2]), country: q.get('country') ?? undefined } : undefined;
const pack = import.meta.env.VITE_PACK as string | undefined; // a preview with a few cities inside, see tools/pack-cities.mts
const tiles = q.get('tiles') ?? (window as { T3D_TILES?: string }).T3D_TILES, source: SourceDef | undefined = pack ? { kind: 'pack', base: new URL(pack, document.baseURI).href } : tiles ? { kind: 'folder', base: new URL(tiles, location.href).href } : undefined;
try {
  const app = new App({ root, canvas, createUi, base: new URL('./', document.baseURI).href, source, pack: source?.kind === 'pack' ? await packIndex(source.base) : undefined, start, lang: LANGS.find(([l]) => l === q.get('lang'))?.[0] });
  if (import.meta.env.DEV || q.has('shot')) (window as unknown as { app: App }).app = app;
} catch (e) { // no WebGL 2: the first page still opens and says so
  console.error(e); root.replaceChildren(); createUi({ root, actions: new Proxy({}, { get: () => () => Promise.resolve(null) }) as never, hour: 10, dataDate: { overture: '', osm: '' } }).problem('webgl');
}
