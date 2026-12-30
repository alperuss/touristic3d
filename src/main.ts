import { readAddress } from './app/address';
import { App } from './app/app';
import { listen, reason, recall, verdict, whenBack } from './app/gpu';
import { watch } from './app/version';
import { packIndex } from './geo/pack';
import type { SourceDef } from './geo/worker';
import { createUi, loadLang, startLang } from './ui';

const page = window as unknown as { app?: App; T3D_TILES?: string; T3D_OLD?: boolean /* index.html has told the visitor already */; T3D_UP?: () => void };
const q = new URLSearchParams(location.search), root = document.getElementById('ui')!;
const { start, lang: asked, tiles = page.T3D_TILES } = readAddress(location.href), lang = asked ?? startLang();
const pack = import.meta.env.VITE_PACK as string | undefined; // a preview with a few cities inside, see tools/pack-cities.mts
const source: SourceDef | undefined = pack ? { kind: 'pack', base: new URL(pack, document.baseURI).href } : tiles ? { kind: 'folder', base: new URL(tiles, location.href).href } : undefined;
if (!page.T3D_OLD) {
  watch(); const index = source?.kind === 'pack' ? await packIndex(source.base) : undefined; await loadLang(lang);
  const boot = () => {
    const canvas = document.getElementById('view') as HTMLCanvasElement; listen(canvas); // the browser says here why it refuses
    try {
      const app = new App({ root, canvas, createUi, base: new URL('./', document.baseURI).href, source, pack: index, start, lang });
      if (import.meta.env.DEV || q.has('shot')) page.app = app;
    } catch (e) { // no 3D: the first page still opens and says so
      console.error(e, reason()); root.replaceChildren(); const kind = verdict(recall(), reason()), ui = createUi({ root, actions: new Proxy({}, { get: () => () => Promise.resolve(null) }) as never, hour: 10, dataDate: { overture: '', osm: '' }, lang });
      // the card gave up a moment ago: the browser keeps it from us for a while, then the page starts by itself
      const again = () => { stop(); ui.dispose(); root.replaceChildren(); const fresh = canvas.cloneNode() as HTMLCanvasElement; canvas.replaceWith(fresh); boot(); }, stop = kind === 'gpu' ? whenBack(again) : () => {}; ui.problem(kind, kind === 'gpu' ? again : undefined);
    }
  };
  boot(); page.T3D_UP?.();
}
