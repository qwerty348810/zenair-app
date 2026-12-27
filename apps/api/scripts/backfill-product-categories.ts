/**
 * Одноразовое заполнение категорий конструктора без полного синка каталога.
 * Не трогает цены и остальные поля товара. Сначала запуск без --apply (dry run).
 */
import mysql from 'mysql2/promise';
import { wcGetPage } from '../src/wc/client';

interface WooProduct {
  id: number;
  categories?: { name: string }[];
}

interface ProductRow {
  id: number;
  wcId: number | null;
  brand: string;
  name: string;
  attributes: string | Record<string, unknown>;
}

async function main() {
  const categoriesByWcId = new Map<number, string[]>();
  for (let page = 1; ; page += 1) {
    const result = await wcGetPage<WooProduct[]>(`/products?per_page=100&page=${page}&status=publish`);
    for (const product of result.data) categoriesByWcId.set(product.id, product.categories?.map((category) => category.name) ?? []);
    process.stdout.write(`WooCommerce: страница ${page}/${result.totalPages}, товаров ${categoriesByWcId.size}\n`);
    if (page >= result.totalPages) break;
  }
  const categorized = [...categoriesByWcId.values()].filter((categories) => categories.length > 0).length;
  const heatPumps = [...categoriesByWcId.values()].filter((categories) => categories.some((category) => /теплов(?:ые|ой|ого)\s+насос/u.test(category.toLocaleLowerCase('ru')))).length;
  process.stdout.write(`WooCommerce: с категориями ${categorized}, тепловых насосов ${heatPumps}\n`);
  if (categorized === 0) throw new Error('WooCommerce не вернул категории; запись отменена');

  const pool = mysql.createPool(process.env.DATABASE_URL!);
  try {
    const [rows] = await pool.query('SELECT `id`, `wcId`, `brand`, `name`, `attributes` FROM `Product` WHERE `active` = 1');
    const products = rows as ProductRow[];
    process.stdout.write(`База: активных товаров ${products.length}\n`);
    const categoriesByName = new Map<string, string[]>();
    for (const product of products) {
      if (product.wcId === null) continue;
      const categories = categoriesByWcId.get(product.wcId);
      if (categories) categoriesByName.set(`${product.brand}\u0000${product.name}`, categories);
    }

    let changed = 0;
    let missing = 0;
    for (const product of products) {
      const categories = product.wcId === null
        ? categoriesByName.get(`${product.brand}\u0000${product.name}`)
        : categoriesByWcId.get(product.wcId);
      if (!categories) { missing += 1; continue; }
      const attributes = typeof product.attributes === 'string' ? JSON.parse(product.attributes) as Record<string, unknown> : product.attributes;
      if (JSON.stringify(attributes.categories ?? []) === JSON.stringify(categories)) continue;
      changed += 1;
      if (process.argv.includes('--apply')) {
        await pool.query('UPDATE `Product` SET `attributes` = ?, `updatedAt` = NOW(3) WHERE `id` = ?',
          [JSON.stringify({ ...attributes, categories }), product.id]);
      }
    }
    process.stdout.write(`${process.argv.includes('--apply') ? 'Обновлено' : 'Будет обновлено'}: ${changed}; без соответствия в WooCommerce: ${missing}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
