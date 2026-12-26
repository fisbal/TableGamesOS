import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/** Folds the script and styles into the page: one file that can be opened or shared anywhere. */
const oneFile = (): Plugin => ({
  name: 'one-file',
  enforce: 'post',
  generateBundle(_o, out) {
    const page = Object.values(out).find((f) => f.fileName.endsWith('.html')) as { source: string };
    for (const f of Object.values(out)) {
      if (f.type === 'chunk') {
        page.source = page.source.replace(new RegExp(`<script[^>]*${f.fileName}[^>]*></script>`), '');
        // nothing left to preload: everything is in this page
        const code = f.code.replace(/__VITE_PRELOAD__\w*/g, 'void 0').replace(/<\/script/g, '<\\/script');
        page.source = page.source.replace('</body>', () => `<script type="module">${code}</script></body>`);
      } else if (f.fileName.endsWith('.css')) {
        page.source = page.source.replace(new RegExp(`<link[^>]*${f.fileName}[^>]*>`), () => `<style>${f.source}</style>`);
      } else continue;
      delete out[f.fileName];
    }
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  plugins: [react(), oneFile()],
  assetsInclude: ['**/*.glb', '**/*.bin'],
  build: { outDir: '../dist-demo', emptyOutDir: true, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 5000, rollupOptions: { input: fileURLToPath(new URL(`./${process.env.PAGE ?? 'podium'}.html`, import.meta.url)), output: { codeSplitting: false } } },
});
