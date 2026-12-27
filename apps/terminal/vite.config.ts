import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // apps/terminal раздаётся Express'ом из apps/api под /terminal (см.
  // apps/api/src/app.ts, тот же приём, что у apps/pu/apps/installer) — без
  // этого собранные ассеты будут ссылаться на корень домена и 404-ить.
  base: '/terminal/',
  plugins: [react()],
  server: {
    port: 5176,
    proxy: {
      // Тот же приём, что в остальных apps/*/vite.config.ts — префикс /api
      // не срезаем, в проде тот же Express-процесс отдаёт и API, и все SPA
      // из-под общего домена.
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
