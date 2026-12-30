import { defineConfig, type Connect, type Plugin } from 'vite';
import { DiskSource } from './tools/disk-source';
import type { Theme } from './src/geo/tiles';

/** Dev only: world tiles through a disk cache, so tests are repeatable and polite to the public bucket. */
const tileCache = (): Plugin => ({
  name: 'tile-cache', apply: 'serve',
  configureServer: (s) => serveTiles(s.middlewares), configurePreviewServer: (s) => serveTiles(s.middlewares),
});
function serveTiles(m: Connect.Server) {
    const src = new DiskSource();
    m.use('/__tiles', async (req, res) => {
      const m = /^\/(buildings|transportation|base|places|divisions|dem)\/(\d+)\/(\d+)\/(\d+)\.bin/.exec(req.url ?? '');
      if (!m) { res.statusCode = 404; return void res.end(); }
      try { const [z, x, y] = m.slice(2).map(Number), b = m[1] === 'dem' ? await src.dem(z, x, y) : await src.vector(m[1] as Theme, z, x, y); if (!b) res.statusCode = 404; res.setHeader('content-type', 'application/octet-stream'); res.end(b ? Buffer.from(b) : undefined); }
      catch (e) { res.statusCode = 502; res.end(String(e)); }
    });
}

/** index.html loads the texts of one language ahead of the app: this tells it the names of the built files. */
const texts = (): Plugin => ({
  name: 'texts', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html, { bundle }) => html.replace('/* texts */', Object.values(bundle ?? {}).flatMap((c) => { const m = c.type === 'chunk' && /i18n\/([a-z]{2})\.ts$/.exec(c.facadeModuleId ?? ''); return m ? `${m[1]}: './${c.fileName}'` : []; }).join(', ')) },
});

// `base: './'` keeps every URL relative, so the build runs from any sub-path (GitHub Pages, an artifact, a plain folder).
export default defineConfig({
  base: './', plugins: [tileCache(), texts()], worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', watch: { ignored: ['**/.cache/**', '**/public/world/**'] } },
});
