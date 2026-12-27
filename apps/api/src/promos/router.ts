import { Router } from 'express';
import { promoCreateSchema, type Promo } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';

export const promosRouter = Router();

function toPromo(record: { id: number; clientId: number; createdAt: Date }): Promo {
  return {
    id: record.id,
    clientId: record.clientId,
    createdAt: record.createdAt.toISOString(),
  };
}

// Сохранение акции (Этап переделки «Акции» — режим экрана HomePage, тогл в
// TopBar). Только создание, без списка/истории — экран просмотра акций не
// входит в этот этап (см. PROGRESS.md). Тот же приём, что и POST /quotes:
// клиент заводится заново на каждую акцию (без дедупликации по телефону),
// productSnapshot/priceOriginal — копия данных товара на момент печати, а
// не ссылка (цена в каталоге может измениться позже).
promosRouter.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = promoCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { client, productId, product, title, priceDiscounted, badgeText, colorTheme, heroImageUrl, description, promoCode } =
      parsed.data;

    // discountType.discountType (не деструктурированная переменная) — иначе
    // TS не сузит parsed.data по веткам discriminated union ниже.
    const data = parsed.data;

    // Два последовательных create вместо вложенного client: { create } —
    // Prisma не даёт смешивать raw managerId (unchecked-форма) с вложенной
    // записью в другое отношение в одном вызове (тот же приём, что в
    // quotes/router.ts).
    const clientRecord = await prisma.customer.create({ data: client });
    const promo = await prisma.promo.create({
      data: {
        managerId: req.managerId!,
        clientId: clientRecord.id,
        productId,
        productSnapshot: product,
        title,
        discountType: data.discountType,
        // Поля, специфичные для шаблона (см. promoCreateSchema —
        // discriminated union по discountType), у остальных двух веток
        // отсутствуют в parsed.data вовсе, поэтому Prisma просто получит
        // undefined → NULL в колонке, как и задумано в schema.prisma.
        discountPercent: data.discountType === 'PERCENT' ? data.discountPercent : undefined,
        bundlePayCount: data.discountType === 'BUNDLE' ? data.bundlePayCount : undefined,
        bundleFreeCount: data.discountType === 'BUNDLE' ? data.bundleFreeCount : undefined,
        badgeText,
        colorTheme,
        heroImageUrl,
        description,
        promoCode,
        priceOriginal: Math.floor(product.price),
        priceDiscounted,
      },
    });

    res.status(201).json(toPromo(promo));
  }),
);
