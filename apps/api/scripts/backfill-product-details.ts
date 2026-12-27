import mysql, { type RowDataPacket } from 'mysql2/promise';
import { wcGetPage } from '../src/wc/client';
import { productDetailAttributes } from '../src/products/sync';

interface WcDetailProduct {
  id: number;
  permalink?: string;
  attributes: { slug: string; name: string; options: string[] }[];
  meta_data: { key: string; value: unknown }[];
}

const apply = process.argv.includes('--apply');
const pool = mysql.createPool(process.env.DATABASE_URL!);

interface ExistingRow extends RowDataPacket {
  id: number;
  wcId: number;
  attributes: string | Record<string, unknown>;
}

try {
  const [rows] = await pool.query<ExistingRow[]>('SELECT `id`, `wcId`, `attributes` FROM `Product` WHERE `wcId` IS NOT NULL');
  const byWcId = new Map(rows.map((row) => [row.wcId, row]));
  let page = 1;
  let checked = 0;
  let changed = 0;
  for (;;) {
    const result = await wcGetPage<WcDetailProduct[]>(`/products?per_page=50&page=${page}&status=publish`);
    for (const product of result.data) {
      const row = byWcId.get(product.id);
      if (!row) continue;
      checked += 1;
      const previous = typeof row.attributes === 'string' ? JSON.parse(row.attributes) as Record<string, unknown> : row.attributes;
      const detail = productDetailAttributes(product);
      const patch = Object.fromEntries(Object.entries(detail).filter(([, value]) => typeof value === 'string' && value.trim() !== ''));
      const next = { ...previous, ...patch };
      if (Object.keys(patch).every((key) => previous[key] === patch[key])) continue;
      changed += 1;
      if (apply) await pool.query('UPDATE `Product` SET `attributes` = ?, `updatedAt` = NOW(3) WHERE `id` = ?', [JSON.stringify(next), row.id]);
    }
    if (page >= result.totalPages) break;
    page += 1;
  }
  process.stdout.write(`${apply ? 'Обновлено' : 'Будет обновлено'} ${changed} из ${checked} товаров WooCommerce; цены не изменялись.\n`);
} finally {
  await pool.end();
}
