/// <reference types="vitest" />
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The host-execution guard lives outside this workspace, so the repository root
// has to be on the allow list. Vite infers it when it can; under a relative
// `--root` it cannot, and loading the guard is refused rather than the suite
// running unguarded. Naming it changes nothing about what vite serves normally.
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: Number(process.env.WEB_PORT ?? 3000),
    strictPort: true,
    fs: {
      allow: process.env.CERT_LOCAL === '1' ? [fileURLToPath(new URL('.', import.meta.url)), repositoryRoot + 'node_modules'] : [repositoryRoot],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/content/terraform-certification/**', '**/docs/terraform-certification/**'],
    },
    // Docker Desktop bind mounts do not always deliver inotify events.
    watch: { usePolling: true, interval: 300 },
    /*
     * Same-origin development: leave VITE_API_URL / VITE_TERMINAL_WS_URL unset
     * and the UI calls `/api/*`, `/auth/*` and `/terminal` on this dev server,
     * which forwards to the api and terminal processes on localhost.
     *
     * `/auth` must be same-origin like the rest: the session cookie is
     * host-only and `SameSite=Lax`, so it is only ever sent back to the origin
     * that set it.
     */
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/auth': {
        target: process.env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/terminal': {
        target: process.env.VITE_DEV_TERMINAL_PROXY ?? 'http://127.0.0.1:4001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: Number(process.env.WEB_PORT ?? 3000),
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/auth': {
        target: process.env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/terminal': {
        target: process.env.VITE_DEV_TERMINAL_PROXY ?? 'http://127.0.0.1:4001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['test/**/*.test.{ts,tsx}'],
    // PLATFORM-006: the host-execution guard. The UI suite has no business
    // starting a process, and this is what proves it rather than assuming it.
    setupFiles: ['../../test-support/vitest.setup.ts', './test/rtl-setup.ts'],
  },
});
