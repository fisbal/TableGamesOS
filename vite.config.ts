/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the same build works on GitHub Pages (/TableGamesOS/), in the hub
// shell, and inside the Android / Windows / Mac app wrappers.
export default defineConfig({
  base: './',
  plugins: [react()],
  assetsInclude: ['**/*.glb', '**/*.bin'],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1000 },
  test: { include: ['src/**/*.test.ts'] },
});
