import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Only the test runner needs to import the shared host-execution guard.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [fileURLToPath(new URL('../../', import.meta.url))] } },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['../../test-support/vitest.setup.ts', './test/rtl-setup.ts'],
  },
});
