import './env';
import mysql from 'mysql2/promise';

// MySQL 1615 "Prepared statement needs to be re-prepared" — на этом
// (шаред-)хостинге детерминированно валит любой Prisma-write (см.
// PROGRESS.md 2026-08-08/09). Причина на стороне сервера БД: слишком малый
// table_definition_cache вытесняет table cache под нагрузкой, что
// инвалидирует подготовленные выражения; Prisma всегда шлёт запросы как
// prepared statements (COM_STMT_PREPARE/EXECUTE) и не умеет иначе — ни в
// старом Rust-движке, ни в официальных MySQL driver adapters. mysql2's
// pool.query() (в отличие от .execute()) подставляет параметры на клиенте и
// шлёт обычный текстовый SQL (COM_QUERY) — как wpdb в WordPress — этим
// багом не задет. Используется точечно только для операций, которые
// подтверждённо падают через Prisma здесь; для остального (SELECT и
// незадетые write) Prisma работает нормально, отдельный пул тут не нужен.
// Ленивая инициализация: без DATABASE_URL (чистый чекаут без .env) модуль
// должен просто импортироваться, а не ронять процесс/тесты конструктором
// пула — падать нужно только при реальной попытке что-то записать.
let pool: mysql.Pool | undefined;
function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool(process.env.DATABASE_URL!);
  }
  return pool;
}

export async function rawUpdateVenue(
  id: number,
  data: { name?: string; phone?: string; address?: string | null; logoUrl?: string | null; bannerUrl?: string | null },
): Promise<void> {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined) as [string, string | null][];
  if (entries.length === 0) return;
  const setClause = entries.map(([col]) => `\`${col}\` = ?`).join(', ');
  await getPool().query(`UPDATE \`Venue\` SET ${setClause} WHERE \`id\` = ?`, [...entries.map(([, v]) => v), id]);
}

export async function rawUpdateManagerStatus(id: number, data: { active: boolean; deletedAt: Date | null }): Promise<void> {
  await getPool().query('UPDATE `Manager` SET `active` = ?, `deletedAt` = ? WHERE `id` = ?', [data.active, data.deletedAt, id]);
}

// Правка цены кондиционера админом (admin/productsRouter.ts) — тот же обход
// 1615, что и выше. updatedAt Prisma ставит на клиенте (@updatedAt), в сыром
// SQL его нужно выставить самим.
export async function rawUpdateProductPrice(id: number, price: number): Promise<void> {
  await getPool().query('UPDATE `Product` SET `price` = ?, `updatedAt` = NOW(3) WHERE `id` = ?', [price, id]);
}

// Статусы КП (quotes/publicRouter.ts, quotes/router.ts) — тот же обход 1615.
// Проверено 2026-09-22: `prisma.quote.update()` после ALTER TABLE Quote
// валится с 1615 так же, как Manager/Venue/Product до этого.

// Отметка первого открытия ссылки клиентом. Условие `status = 'SENT'` прямо
// в запросе — заодно снимает гонку, если клиент открыл ссылку с двух
// устройств одновременно: второй UPDATE просто не найдёт строку.
export async function rawMarkQuoteViewed(id: number): Promise<void> {
  await getPool().query(
    "UPDATE `Quote` SET `status` = 'VIEWED', `viewedAt` = NOW(3) WHERE `id` = ? AND `status` = 'SENT'",
    [id],
  );
}

// Решение по КП: согласие клиента со своей страницы или отметка менеджера.
export async function rawSetQuoteDecision(
  id: number,
  status: 'ACCEPTED' | 'DECLINED',
  declineReason: string | null,
): Promise<void> {
  await getPool().query(
    'UPDATE `Quote` SET `status` = ?, `decidedAt` = NOW(3), `declineReason` = ? WHERE `id` = ?',
    [status, declineReason, id],
  );
}

// Освежение данных склеенного клиента при новом КП (quotes/router.ts): имя и
// адрес берём из свежего обращения, заметку перезаписываем только непустой —
// иначе КП без заметки затирало бы то, что менеджер записал в прошлый раз.
// Сырой SQL — всё тот же обход 1615.
export async function rawRefreshCustomer(
  id: number,
  data: { name: string; address: string | null; notes: string | null },
): Promise<void> {
  await getPool().query(
    'UPDATE `Customer` SET `name` = ?, `address` = ?, `notes` = COALESCE(?, `notes`) WHERE `id` = ?',
    [data.name, data.address, data.notes, id],
  );
}

export interface RawProductSyncData {
  sku: string | null;
  name: string;
  brand: string;
  series: string | null;
  price: number;
  imageUrl: string | null;
  attributes: unknown;
  active: boolean;
  venueId: number;
}

// Синк каталога из WooCommerce (products/sync.ts): апдейт существующего
// товара — сырым SQL, создание новых остаётся на Prisma (INSERT багом не задет).
export async function rawUpdateProduct(id: number, data: RawProductSyncData): Promise<void> {
  await getPool().query(
    'UPDATE `Product` SET `sku` = ?, `name` = ?, `brand` = ?, `series` = ?, `price` = ?, `imageUrl` = ?, `attributes` = ?, `active` = ?, `venueId` = ?, `updatedAt` = NOW(3) WHERE `id` = ?',
    [
      data.sku,
      data.name,
      data.brand,
      data.series,
      data.price,
      data.imageUrl,
      JSON.stringify(data.attributes),
      data.active,
      data.venueId,
      id,
    ],
  );
}

// Снимает с публикации товары, которых не было в выдаче WooCommerce. `wcId NOT
// IN` не трогает строки с wcId IS NULL (копии каталога по заведениям) — как и
// прежний Prisma `notIn`. Возвращает число реально снятых товаров.
export async function rawDeactivateProductsNotIn(wcIds: number[]): Promise<number> {
  const [result] = await getPool().query(
    'UPDATE `Product` SET `active` = 0, `updatedAt` = NOW(3) WHERE `active` = 1 AND `wcId` NOT IN (?)',
    [wcIds.length > 0 ? wcIds : [-1]],
  );
  return (result as { affectedRows: number }).affectedRows;
}
