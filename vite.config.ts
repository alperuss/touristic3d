import { defineConfig } from 'vite';

// `base: './'` keeps every URL relative, so the build runs from any sub-path
// (GitHub Pages, an artifact, a plain folder).
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1' },
});
