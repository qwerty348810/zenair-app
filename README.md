# ZenAir КП

Сервис коммерческих предложений (КП) для климатической компании [ZenAir](https://zenair.by): менеджер собирает подборку кондиционеров и монтажных работ, оформляет КП и отправляет клиенту — публичной ссылкой, PDF или PNG.

[![CI](https://github.com/qwerty348810/zenair-app/actions/workflows/ci.yml/badge.svg)](https://github.com/qwerty348810/zenair-app/actions/workflows/ci.yml)

## Возможности

- **Конструктор КП** — каталог техники (синхронизация с WooCommerce), подбор моделей, монтажные работы, акции и спецпредложения
- **Отправка клиенту** — экспорт КП в PDF/PNG и публичная ссылка вида `/q/:token`, доступная без входа в систему
- **Панель управления** — каталог и синк с WooCommerce, акции, пользователи и точки продаж, монтажные работы, аналитика, журнал аудита
- **Монтаж** — терминал монтажной бригады (диспетчерская доска, PIN-вход) и приложение монтажника с push-уведомлениями (Web Push / VAPID)
- **Безопасность** — роли (супер-админ, админ, менеджер, монтажник), JWT access/refresh в httpOnly-cookie, rate-limit на вход, bcrypt-хеши паролей

## Стек

- **API** — Node.js 20, Express 4, Prisma (MySQL/MariaDB), JWT, Web Push
- **Фронт** — React 18, Vite, TypeScript, Tailwind CSS, React Router
- **Тесты** — Vitest (юнит-тесты, 507 тестов), Playwright (e2e)
- **Монорепа** — npm workspaces

## Структура

| Пакет | Что это |
|---|---|
| `apps/api` | REST API; в проде также раздаёт статику собранного веба |
| `apps/web` | веб-приложение менеджера: конструктор КП (PWA) |
| `apps/pu` | панель управления для админов |
| `apps/terminal` | терминал монтажной бригады |
| `apps/installer` | приложение монтажника |
| `packages/shared` | общие типы, константы и валидация |
| `prisma/` | схема БД и миграции |

## Запуск локально

Требуются Node.js 20+ и доступный MySQL/MariaDB.

```bash
git clone https://github.com/qwerty348810/zenair-app.git
cd zenair-app
npm install
npx prisma generate
npx prisma migrate deploy   # накатить схему на вашу БД

cp .env.example .env        # заполнить DATABASE_URL и JWT-секреты
npm run dev                 # API + все приложения одновременно
```

`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` — обязательны (подпись токенов). WooCommerce-ключи и VAPID-пара опциональны: без них не работает синк каталога и push-уведомления, остальное функционирует. Первый аккаунт супер-админа создаётся скриптом:

```bash
ADMIN_PASSWORD=<надёжный пароль> npm run seed:admin --workspace apps/api
```

## Скрипты

| Команда | Что делает |
|---|---|
| `npm run dev` | API + все пять приложений в режиме разработки |
| `npm run build` | сборка API и всех фронтов |
| `npm test` | юнит-тесты всех пакетов (Vitest) |
| `npm run test:e2e` | e2e-тесты (Playwright, нужен поднятый API с БД) |
| `npm run typecheck` | TypeScript по всем пакетам |
| `npm run lint` | ESLint |

## Лицензия

[MIT](LICENSE)
