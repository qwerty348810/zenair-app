import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5173',
  },
  webServer: {
    // Логин — реальные HTTP-запросы к Express, поэтому поднимаем не только
    // Vite, но и api (корневой `npm run dev`), не только web.
    command: 'npm run dev',
    cwd: path.resolve(__dirname, '../..'),
    port: 5173,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Этап 8 «Полировка»: проверка мобильного вьюпорта (iPhone SE) на
    // тестах, которые сами мокают API (не требуют реальной БД/SSH-туннеля).
    // login.spec.ts намеренно не гоняется здесь — он ходит в реальный бэкенд/БД
    // (см. apps/api/scripts/seed-e2e-manager.ts), дублировать это на второй
    // вьюпорт ни к чему.
    {
      name: 'mobile-iphone-se',
      testMatch: /smoke\.spec\.ts|manager-journey\.spec\.ts/,
      // devices['iPhone SE'] тянет за собой defaultBrowserType: 'webkit' — в
      // этом окружении установлен только Chromium (см. baseURL/webServer
      // выше, других браузеров ставили). Нам нужна не сама WebKit-специфика,
      // а именно вьюпорт/эмуляция мобильного устройства (375×667, touch,
      // deviceScaleFactor) — поэтому оставляем профиль устройства, но явно
      // переопределяем движок на chromium.
      use: { ...devices['iPhone SE'], browserName: 'chromium' },
    },
  ],
});
