import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // apps/installer раздаётся Express'ом из apps/api под /installer (см.
  // apps/api/src/app.ts, тот же приём, что и apps/pu) — без этого собранные
  // ассеты будут ссылаться на корень домена и 404-ить.
  base: '/installer/',
  plugins: [react()],
  server: {
    port: 5175,
    proxy: {
      // Тот же приём, что в apps/web и apps/pu vite.config.ts — префикс /api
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
