import type { ProductAttributes } from '@zenair/shared';
import { prisma } from '../prisma';
import { wcGetPage } from '../wc/client';
import { rawDeactivateProductsNotIn, rawUpdateProduct } from '../rawDb';
import { decodeHtmlEntities } from './decodeEntities';
import featureFamilies from './featureFamilies.json';

const PER_PAGE = 50;

interface WcTerm {
  id: number;
  name: string;
}

interface WcBrandTerm extends WcTerm {
  parent: number;
  image?: { src: string } | null;
}

interface WcAttribute {
  slug: string;
  name: string;
  options: string[];
}

interface WcMeta {
  key: string;
  value: unknown;
}

interface WcProduct {
  id: number;
  permalink?: string;
  sku: string;
  name: string;
  price: string;
  images: { src: string }[];
  brands: WcTerm[];
  categories?: WcTerm[];
  tags?: WcTerm[];
  attributes: WcAttribute[];
  meta_data: WcMeta[];
}

// Бренды в WooCommerce — иерархическая таксономия: термин верхнего уровня
// (parent 0) — это бренд («Gree», «MDV»…), дочерний термин под ним — серия
// («Amber Prestige», «All Easy»…). У каждого товара всегда ровно два термина;
// порядок в ответе API не гарантирован (наблюдали и «бренд, серия», и
// «серия, бренд»), поэтому определяем роль термина по parent, а не по позиции.
//
// Терминов много (бренды + все серии — 215 на момент правки, 3 страницы по
// 100), поэтому читаем все страницы: раньше брался только первый запрос, и
// каталог, выросший за 100 терминов, «терял» бренд у трети товаров — синк их
// пропускал, а затем снимал с публикации (deactivated).
//
// У каждого термина (и бренда, и серии) есть своё поле image (миниатюра
// WooCommerce Brands) — у товара обычно логотип нужен от бренда-родителя, не
// от серии, поэтому храним его вместе с parent и берём по id корневого термина.
interface BrandTermInfo {
  parent: number;
  logoUrl: string | null;
}

async function fetchBrandTerms(): Promise<Map<number, BrandTermInfo>> {
  const terms = new Map<number, BrandTermInfo>();
  let page = 1;
  for (;;) {
    const { data, totalPages } = await wcGetPage<WcBrandTerm[]>(`/products/brands?per_page=100&page=${page}`);
    for (const term of data) terms.set(term.id, { parent: term.parent, logoUrl: term.image?.src ?? null });
    if (page >= totalPages) break;
    page += 1;
  }
  return terms;
}

// Функции («Ионизатор», «Самоочистка»…) — глобальный атрибут pa_attr_functions.
// В товаре REST отдаёт только названия опций, а карта плиток конструктора
// (featureFamilies.json, из feature-families-data.php сайта) — по ID терминов:
// названия в ней и в REST расходятся типографикой. Поэтому один раз за синк
// тянем термины атрибута и строим соответствие название → ID.
const FUNCTIONS_ATTR_SLUG = 'pa_attr_functions';

async function fetchFunctionTermIds(): Promise<Map<string, number>> {
  const { data: attributes } = await wcGetPage<{ id: number; slug: string }[]>('/products/attributes');
  const attribute = attributes.find((a) => a.slug === FUNCTIONS_ATTR_SLUG);
  const idByName = new Map<string, number>();
  if (!attribute) return idByName;

  let page = 1;
  for (;;) {
    const { data, totalPages } = await wcGetPage<WcTerm[]>(
      `/products/attributes/${attribute.id}/terms?per_page=100&page=${page}&_fields=id,name`,
    );
    for (const term of data) idByName.set(decodeHtmlEntities(term.name), term.id);
    if (page >= totalPages) break;
    page += 1;
  }
  return idByName;
}

async function fetchAllProducts(): Promise<WcProduct[]> {
  const all: WcProduct[] = [];
  let page = 1;
  for (;;) {
    const { data, totalPages } = await wcGetPage<WcProduct[]>(
      `/products?per_page=${PER_PAGE}&page=${page}&status=publish`,
    );
    all.push(...data);
    if (page >= totalPages) break;
    page += 1;
  }
  return all;
}

function attrOption(attrs: WcAttribute[], slug: string): string | undefined {
  const option = attrs.find((a) => a.slug === slug)?.options[0];
  return option === undefined ? undefined : decodeHtmlEntities(option);
}

// «Мощность на обогрев, кВт» не заведена как глобальный WooCommerce-атрибут
// (нет pa_-таксономии под неё, в отличие от area/inverter/etc.) — это
// локальный атрибут товара, у него нет пригодного для сопоставления slug
// (WooCommerce генерирует его из кириллического названия), поэтому ищем по
// точному тексту названия, как оно показано в таблице характеристик на
// странице товара.
function attrOptionByName(attrs: WcAttribute[], name: string): string | undefined {
  const option = attrs.find((a) => a.name?.trim() === name)?.options[0];
  return option === undefined ? undefined : decodeHtmlEntities(option);
}

// Мощность на охлаждение приходит не из атрибута, а из произвольного мета-поля
// model_power_kw (см. «Данные WooCommerce» в PLAN.md).
function metaString(meta: WcMeta[], key: string): string | undefined {
  const value = meta.find((m) => m.key === key)?.value;
  return typeof value === 'string' && value.length > 0 ? decodeHtmlEntities(value) : undefined;
}

/** Характеристики, которые можно обновить без изменения цены и меню заведения. */
export function productDetailAttributes(product: Pick<WcProduct, 'attributes' | 'meta_data' | 'permalink'>): Partial<ProductAttributes> {
  const attrs = product.attributes ?? [];
  return {
    powerKw: metaString(product.meta_data ?? [], 'model_power_kw') ?? attrOptionByName(attrs, 'Мощность на охлаждение, кВт'),
    powerKwHeat: attrOptionByName(attrs, 'Мощность на обогрев, кВт'),
    consumptionCoolKw: attrOptionByName(attrs, 'Потребление на охлаждение, кВт'),
    consumptionHeatKw: attrOptionByName(attrs, 'Потребление на обогрев, кВт'),
    ...(product.permalink?.startsWith('https://') ? { productUrl: product.permalink } : {}),
  };
}

// «Предзаказ» — модель без цены в WooCommerce (пустая/нулевая) либо с тегом
// «Предзаказ»: цену для неё менеджер ещё не может назвать, в приложении такие
// модели подсвечиваются (см. ProductPicker/ProductRow).
function isPreorder(product: WcProduct): boolean {
  const hasTag = (product.tags ?? []).some((t) => t.name.trim().toLowerCase() === 'предзаказ');
  return hasTag || !(Number(product.price) > 0);
}

// Ключи плиток конструктора, чьи функции есть у товара. Wi-Fi и инвертор сюда
// не входят — это отдельные флаги wifi/inverter.
function toFeatures(attrs: WcAttribute[], functionIdByName: Map<string, number>): string[] {
  // Опции декодируем так же, как ключи idByName, — иначе сущность в одной
  // стороне и текст в другой сломали бы сопоставление.
  const options = (attrs.find((a) => a.slug === FUNCTIONS_ATTR_SLUG)?.options ?? []).map(decodeHtmlEntities);
  const ids = new Set(options.map((name) => functionIdByName.get(name)).filter((id): id is number => id !== undefined));
  return Object.entries(featureFamilies as Record<string, number[]>)
    .filter(([, tileIds]) => tileIds.some((id) => ids.has(id)))
    .map(([tile]) => tile);
}

function toAttributes(product: WcProduct, functionIdByName: Map<string, number>): ProductAttributes {
  const attrs = product.attributes ?? [];
  const features = toFeatures(attrs, functionIdByName);
  return {
    area: attrOption(attrs, 'pa_area'),
    noiseInner: attrOption(attrs, 'pa_noise_inner'),
    inverter: attrOption(attrs, 'pa_inverter') === 'Есть',
    minTemp: attrOption(attrs, 'pa_min_temp'),
    wifi: attrOption(attrs, 'pa_wi_fi') === 'Есть',
    classEnergy: attrOption(attrs, 'pa_class_energy'),
    typeSystem: attrOption(attrs, 'pa_type_system'),
    ...(product.categories?.length ? { categories: product.categories.map((category) => decodeHtmlEntities(category.name)) } : {}),
    ...productDetailAttributes(product),
    // Только true — у обычных товаров ключа нет вовсе, JSON остаётся прежним.
    ...(isPreorder(product) ? { preorder: true } : {}),
    ...(features.length > 0 ? { features } : {}),
  };
}

export interface SyncResult {
  total: number;
  upserted: number;
  deactivated: number;
  skipped: { wcId: number; name: string; reason: string }[];
}

/**
 * Тянет весь опубликованный каталог из WooCommerce и апсертит в Product по wcId.
 * Товары, которых в этот раз не было в ответе (сняты с публикации в WooCommerce,
 * либо это старые сид-строки с фейковым wcId) — не удаляются, а помечаются
 * active: false, чтобы не терять историю уже выданных КП, ссылавшихся на них.
 */
export async function syncProductsFromWooCommerce(): Promise<SyncResult> {
  // Синк всегда пишет в одно заведение-источник (см. PLAN.md, Этап 11.2) —
  // остальные заведения заводятся отдельно (пустое меню/копия каталога),
  // WooCommerce про них ничего не знает.
  const sourceVenue = await prisma.venue.findFirstOrThrow({ where: { isSyncSource: true } });
  const [brandTerms, products, functionIdByName] = await Promise.all([
    fetchBrandTerms(),
    fetchAllProducts(),
    fetchFunctionTermIds(),
  ]);

  // Существующие товары обновляются сырым SQL (rawDb.ts) — Prisma-UPDATE на
  // этом хостинге падает с MySQL 1615, см. PROGRESS.md 2026-08-11. Заранее
  // одним SELECT берём соответствие wcId → id, вместо upsert на каждый товар.
  const existingRows = await prisma.product.findMany({ where: { wcId: { not: null } }, select: { id: true, wcId: true } });
  const idByWcId = new Map(existingRows.map((row) => [row.wcId as number, row.id]));

  const skipped: SyncResult['skipped'] = [];
  const syncedWcIds: number[] = [];

  for (const product of products) {
    const terms = product.brands ?? [];
    const brandTerm = terms.find((t) => brandTerms.get(t.id)?.parent === 0);
    const seriesTerm = terms.find((t) => t.id !== brandTerm?.id);

    if (!brandTerm) {
      skipped.push({ wcId: product.id, name: product.name, reason: 'нет бренда верхнего уровня среди терминов' });
      continue;
    }

    const brandLogoUrl = brandTerms.get(brandTerm.id)?.logoUrl ?? undefined;
    const data = {
      sku: product.sku || null,
      name: decodeHtmlEntities(product.name),
      brand: decodeHtmlEntities(brandTerm.name),
      series: seriesTerm ? decodeHtmlEntities(seriesTerm.name) : null,
      price: Number(product.price) || 0,
      imageUrl: product.images?.[0]?.src ?? null,
      attributes: { ...toAttributes(product, functionIdByName), ...(brandLogoUrl ? { brandLogoUrl } : {}) },
      active: true,
      venueId: sourceVenue.id,
    };

    const existingId = idByWcId.get(product.id);
    if (existingId !== undefined) {
      await rawUpdateProduct(existingId, data);
    } else {
      await prisma.product.create({ data: { wcId: product.id, ...data } });
    }
    syncedWcIds.push(product.id);
  }

  const deactivated = await rawDeactivateProductsNotIn(syncedWcIds);

  return { total: products.length, upserted: syncedWcIds.length, deactivated, skipped };
}
