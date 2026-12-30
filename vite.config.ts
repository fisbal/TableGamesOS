/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** The controller's page, /remote/: the same page and the same code under its own name and icon, so that a phone can keep it as an app of its own. */
const remotePage = (): Plugin => ({
  name: 'remote-page',
  enforce: 'post',
  apply: 'build',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') return;
    const own: [string, string][] = [
      ['="./manifest.webmanifest"', '="./manifest.webmanifest" data-own'],
      ['<link rel="apple-touch-icon" href="./icon-192.png"', '<link rel="apple-touch-icon" href="./apple-touch-icon.png" data-own'],
      ['<link rel="icon" href="./icon-192.png"', '<link rel="icon" href="./icon-192.png" data-own'],
      ['<title>Table Games OS</title>', '<meta name="apple-mobile-web-app-title" content="Table Remote" />\n    <title>Table Games Remote</title>'],
    ];
    let html = String(page.source);
    for (const [from, to] of own) {
      if (!html.includes(from)) throw new Error('remote-page: not found in index.html: ' + from);
      html = html.replace(from, to);
    }
    html = html.replace(/="\.\/([^"]*)"(?! data-own)/g, '="../$1"').replace(/ data-own/g, '');
    this.emitFile({ type: 'asset', fileName: 'remote/index.html', source: html });
  },
});

// base './' so the same build works on GitHub Pages (/TableGamesOS/), in the hub
// shell, and inside the Android / Windows / Mac app wrappers.
export default defineConfig({
  base: './',
  plugins: [react(), remotePage()],
  assetsInclude: ['**/*.glb', '**/*.bin'],
  // play/ is the invitation (src/invite): a light page of its own, the one people send to each other
  // chrome94: TV sticks and TVs keep old engines (src/client/old.ts)
  build: { target: ['chrome94', 'edge94', 'firefox114', 'safari16.4'], outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1000, rolldownOptions: { input: { index: 'index.html', play: 'play/index.html' } } },
  test: { include: ['src/**/*.test.ts'] },
});
