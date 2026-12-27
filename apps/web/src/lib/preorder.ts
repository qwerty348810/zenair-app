import type { Product } from '@zenair/shared';

// Модель «под заказ» (см. sync.ts, флаг attributes.preorder): в WooCommerce у
// неё нет цены и/или стоит тег «Предзаказ».
export function isPreorder(product: Product): boolean {
  return product.attributes.preorder === true;
}

// Цена 0 у предзаказа — не «бесплатно», а «цена ещё не назначена».
export function formatProductPrice(product: Product): string {
  return product.price > 0 ? `${product.price} BYN` : 'цена не указана';
}
