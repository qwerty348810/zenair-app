import { test, expect } from '@playwright/test';

// Полный путь менеджера с замоканным API (page.route) — в отличие от
// login.spec.ts, здесь не нужен реальный бэкенд/БД/SSH-туннель: логин,
// каталог, справочник работ и сохранение КП — все фикстуры. Так тест
// не плодит настоящие записи Client/Quote на бою и гоняется на обоих
// Playwright-проектах (desktop + мобильный вьюпорт) без лишних побочных
// эффектов. Реальную интеграцию с БД проверяет login.spec.ts.

const manager = { id: 1, email: 'e2e-manager@example.com', name: 'Тестовый Менеджер', role: 'MANAGER' };

const products = [
  {
    id: 101,
    wcId: 9101,
    sku: 'GREE-AMBER-09',
    name: 'Gree Amber Prestige GWH09',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1350,
    imageUrl: null,
    attributes: {},
    active: true,
  },
];

const works = [
  { id: 1, code: 'install', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  { id: 2, code: 'drilling', title: 'Штробление стен', defaultPrice: 80, isBase: false, sortOrder: 1 },
];

async function json(route: import('@playwright/test').Route, status: number, body: unknown) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockApi(page: import('@playwright/test').Page) {
  await page.route('**/api/auth/refresh', (route) => json(route, 401, { error: 'Unauthorized' }));
  await page.route('**/api/auth/login', (route) => json(route, 200, { accessToken: 'test-token', manager }));
  await page.route('**/api/products', (route) => json(route, 200, products));
  await page.route('**/api/installation-works', (route) => json(route, 200, works));
  await page.route('**/api/quotes', (route) => json(route, 201, { id: 1, clientId: 1, total: 1690, createdAt: new Date().toISOString() }));
}

test('менеджер проходит весь путь: логин → кондиционер → монтаж → заказчик → печать PNG', async ({ page }) => {
  await mockApi(page);

  await page.goto('/login');
  await page.getByLabel('Email').fill(manager.email);
  await page.getByLabel('Пароль').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL('/');

  // Выбор кондиционера через каскад Бренд→Серия→Модель
  await page.getByRole('button', { name: 'Добавить кондиционер' }).click();
  await page.getByLabel('Бренд').selectOption('Gree');
  await page.getByLabel('Серия').selectOption('Amber Prestige');
  await page.getByLabel('Модель').selectOption(String(products[0].id));
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(page.getByText('Gree Amber Prestige GWH09')).toBeVisible();

  // Панель «Монтаж» — добавить одну доп. работу
  await page.getByRole('button', { name: 'Монтаж' }).click();
  await page.getByRole('button', { name: 'Увеличить количество: Штробление стен' }).click();
  await page.getByLabel('Закрыть').click();

  // На мобильном вьюпорте (iPhone SE) страница не должна разъезжаться по горизонтали
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(hasHorizontalOverflow).toBe(false);

  // Панель «Заказчик» — обязательные для печати поля
  await page.getByRole('button', { name: 'Заказчик' }).click();
  await page.getByLabel('Имя заказчика').fill('Иван Иванов');
  await page.getByLabel('Телефон').fill('+375291234567');
  await page.getByLabel('Закрыть').click();

  // Печать → PNG, реально скачивается файл
  await page.getByRole('button', { name: 'Печать' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PNG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^КП_Иван_Иванов_\d{4}-\d{2}-\d{2}\.png$/);
});

test('печать без данных заказчика блокируется модалкой', async ({ page }) => {
  await mockApi(page);

  await page.goto('/login');
  await page.getByLabel('Email').fill(manager.email);
  await page.getByLabel('Пароль').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL('/');

  await page.getByRole('button', { name: 'Добавить кондиционер' }).click();
  await page.getByLabel('Бренд').selectOption('Gree');
  await page.getByLabel('Серия').selectOption('Amber Prestige');
  await page.getByLabel('Модель').selectOption(String(products[0].id));
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();

  await page.getByRole('button', { name: 'Печать' }).click();
  await expect(page.getByText('Заполните данные заказчика')).toBeVisible();
});
