import type { Product } from '@zenair/shared';
import { parseAreaClass } from './constructor';

// Больше сорока карточек в списке на телефоне бесполезны (и заметно тормозят
// без виртуализации) — остальное отсекаем, показывая счётчик «найдено N».
export const SEARCH_LIMIT = 40;

function haystack(product: Product): string {
  return `${product.name} ${product.brand} ${product.series ?? ''} ${product.sku ?? ''}`.toLowerCase();
}

/**
 * Совпадение по всем словам запроса в любом порядке: «gree 09» находит
 * «Gree Amber Prestige GWH09YE», «amber gree» — тоже.
 */
export function matchesQuery(product: Product, query: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const text = haystack(product);
  return tokens.every((token) => text.includes(token));
}

/**
 * Поиск + необязательный фильтр по классу площади (тот же класс и тот же
 * парсер, что во вкладке «Конструктор», см. constructor.ts). Модели без
 * распознанной площади из фильтра выпадают — как и в конструкторе.
 */
export function filterProducts(
  products: Product[],
  query: string,
  areaClass: number | null,
): Product[] {
  return products.filter((product) => {
    if (areaClass !== null && parseAreaClass(product.attributes.area) !== areaClass) return false;
    return matchesQuery(product, query);
  });
}

export function sortByName(products: Product[]): Product[] {
  return [...products].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
