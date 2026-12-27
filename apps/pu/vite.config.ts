import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // ПУ раздаётся Express'ом из apps/api под путём /pu (см. apps/api/src/app.ts) —
  // без этого собранные ассеты будут ссылаться на корень домена и 404-ить.
  base: '/pu/',
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      // Тот же приём, что в apps/web/vite.config.ts — префикс /api не срезаем,
      // в проде тот же Express-процесс отдаёт и API, и обе SPA из-под общего домена.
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
