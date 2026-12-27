import { test, expect } from '@playwright/test';

// Реальный бэкенд/БД (см. playwright.config.ts — не мокает API, в отличие от
// manager-journey.spec.ts). Регистрации с Этапа 11.1 больше нет (заводит только
// ADMIN/SUPER_ADMIN через ПУ), поэтому вместо самостоятельной регистрации на
// каждый прогон используется один фиксированный тестовый менеджер — см.
// apps/api/scripts/seed-e2e-manager.ts, его нужно один раз накатить
// (npm run seed:e2e-manager --workspace apps/api) на ту БД, куда смотрит dev API.
const E2E_MANAGER_EMAIL = 'e2e-manager@example.com';
const E2E_MANAGER_PASSWORD = 'password123';

test('успешный вход ведёт на главный экран', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(E2E_MANAGER_EMAIL);
  await page.getByLabel('Пароль').fill(E2E_MANAGER_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: /ZenAir КП/i })).toBeVisible();
});

test('неверный пароль показывает ошибку и остаётся на /login', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(E2E_MANAGER_EMAIL);
  await page.getByLabel('Пароль').fill('wrong-password');
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Неверный email или пароль')).toBeVisible();
  await expect(page).toHaveURL('/login');
});
