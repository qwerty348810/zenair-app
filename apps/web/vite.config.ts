import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Фронт зовёт /api/* → проксируем на Express, чтобы не ловить CORS в дев-режиме.
      // Префикс /api НЕ срезаем: в проде тот же самый Express-процесс отдаёт и
      // статику, и API из-под одного префикса — пути должны совпадать в обоих режимах.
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
