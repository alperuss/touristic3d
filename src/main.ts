import { readAddress } from './app/address';
import { App } from './app/app';
import { watch } from './app/version';
import { packIndex } from './geo/pack';
import type { SourceDef } from './geo/worker';
import { createUi } from './ui';

const page = window as unknown as { app?: App; T3D_TILES?: string; T3D_OLD?: boolean /* index.html has told the visitor already */; T3D_UP?: () => void };
const q = new URLSearchParams(location.search), canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('ui')!;
const { start, lang, tiles = page.T3D_TILES } = readAddress(location.href);
const pack = import.meta.env.VITE_PACK as string | undefined; // a preview with a few cities inside, see tools/pack-cities.mts
const source: SourceDef | undefined = pack ? { kind: 'pack', base: new URL(pack, document.baseURI).href } : tiles ? { kind: 'folder', base: new URL(tiles, location.href).href } : undefined;
if (!page.T3D_OLD) {
  watch();
  try {
    const app = new App({ root, canvas, createUi, base: new URL('./', document.baseURI).href, source, pack: source?.kind === 'pack' ? await packIndex(source.base) : undefined, start, lang });
    if (import.meta.env.DEV || q.has('shot')) page.app = app;
  } catch (e) { // no WebGL 2: the first page still opens and says so
    console.error(e); root.replaceChildren(); createUi({ root, actions: new Proxy({}, { get: () => () => Promise.resolve(null) }) as never, hour: 10, dataDate: { overture: '', osm: '' } }).problem('webgl');
  }
  page.T3D_UP?.();
}
