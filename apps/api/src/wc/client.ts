import '../env';

// Авторизация к WooCommerce REST API — синк каталога (см. products/sync.ts).
export function wcApiUrl(): string {
  return process.env.WC_API_URL ?? 'https://zenair.by';
}

export function wcAuthHeader(): string {
  const key = process.env.WC_CONSUMER_KEY;
  const secret = process.env.WC_CONSUMER_SECRET;
  if (!key || !secret) {
    throw new Error('WC_CONSUMER_KEY / WC_CONSUMER_SECRET не заданы в .env');
  }
  return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
}

/** Постраничный GET (см. products/sync.ts) — читает X-WP-TotalPages, которого нет у одиночных запросов. */
export async function wcGetPage<T>(path: string): Promise<{ data: T; totalPages: number }> {
  const res = await fetch(`${wcApiUrl()}/wp-json/wc/v3${path}`, {
    headers: { Authorization: wcAuthHeader() },
  });
  if (!res.ok) {
    throw new Error(`WooCommerce API GET ${path} → ${res.status} ${res.statusText}`);
  }
  const totalPages = Number(res.headers.get('X-WP-TotalPages') ?? '1');
  return { data: (await res.json()) as T, totalPages };
}
