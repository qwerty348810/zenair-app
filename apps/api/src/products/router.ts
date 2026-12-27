import { Router } from 'express';
import type { Product, ProductAttributes } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';

export const productsRouter = Router();

export function toProduct(record: {
  id: number;
  wcId: number | null;
  sku: string | null;
  name: string;
  brand: string;
  series: string | null;
  price: number;
  imageUrl: string | null;
  attributes: unknown;
  active: boolean;
}): Product {
  return {
    id: record.id,
    wcId: record.wcId,
    sku: record.sku,
    name: record.name,
    brand: record.brand,
    series: record.series,
    price: record.price,
    imageUrl: record.imageUrl,
    // attributes пишем только сами (сид/синк) — форма гарантирована на входе.
    attributes: record.attributes as ProductAttributes,
    active: record.active,
  };
}

productsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { brand, series } = req.query;
    // Каталог скопирован по заведениям (Product.venueId, см. PLAN.md, Этап
    // 11.2) — менеджер/клиент видит только меню своего заведения. У
    // ADMIN/SUPER_ADMIN venueId нет (не привязаны к одному заведению), им
    // фильтр не применяется.
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, select: { venueId: true } });
    const products = await prisma.product.findMany({
      where: {
        active: true,
        ...(manager?.venueId ? { venueId: manager.venueId } : {}),
        ...(typeof brand === 'string' ? { brand } : {}),
        ...(typeof series === 'string' ? { series } : {}),
      },
      orderBy: [{ brand: 'asc' }, { series: 'asc' }, { name: 'asc' }],
    });
    // Копии каталогов хранят свои цены и настройки, но могут быть созданы до
    // появления ссылки и потребления в синке. Дополняем только эти поля из
    // исходного WooCommerce-товара, не меняя сами копии в БД.
    const copiesNeedDetails = products.some((product) => {
      if (product.wcId !== null) return false;
      const attrs = product.attributes as ProductAttributes;
      return !attrs.productUrl || !attrs.consumptionCoolKw || !attrs.consumptionHeatKw;
    });
    const sourceByKey = new Map<string, { wcId: number | null; attributes: ProductAttributes }>();
    if (copiesNeedDetails) {
      const sources = await prisma.product.findMany({
        where: { active: true, wcId: { not: null } },
        select: { wcId: true, sku: true, brand: true, name: true, attributes: true },
      });
      for (const source of sources) {
        const value = { wcId: source.wcId, attributes: source.attributes as ProductAttributes };
        sourceByKey.set(`${source.brand}\0${source.name}`, value);
        if (source.sku) sourceByKey.set(`${source.brand}\0${source.sku}`, value);
      }
    }
    res.json(products.map((record) => {
      const product = toProduct(record);
      if (product.wcId !== null) return product;
      const source = sourceByKey.get(`${product.brand}\0${product.sku || product.name}`)
        ?? sourceByKey.get(`${product.brand}\0${product.name}`);
      if (!source) return product;
      const sourceAttrs = source.attributes;
      return { ...product, attributes: {
        ...product.attributes,
        productUrl: product.attributes.productUrl ?? sourceAttrs.productUrl ??
          (source.wcId ? `https://zenair.by/?post_type=product&p=${source.wcId}` : undefined),
        consumptionCoolKw: product.attributes.consumptionCoolKw ?? sourceAttrs.consumptionCoolKw,
        consumptionHeatKw: product.attributes.consumptionHeatKw ?? sourceAttrs.consumptionHeatKw,
        powerKw: product.attributes.powerKw ?? sourceAttrs.powerKw,
        powerKwHeat: product.attributes.powerKwHeat ?? sourceAttrs.powerKwHeat,
      } };
    }));
  }),
);
