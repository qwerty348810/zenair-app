import { Router } from 'express';
import { productPriceUpdateSchema } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { logAudit, diffFields } from '../audit/log';
import { toProduct } from '../products/router';
import { rawUpdateProductPrice } from '../rawDb';

export const adminProductsRouter = Router();

// Ручная правка цены кондиционера. Меняет только строку Product (меню одного
// заведения) — уже выданные КП хранят снепшот цены и не затрагиваются.
// Внимание: ручной синк из WooCommerce (POST /admin/sync-products) перезапишет
// цену значением из магазина — для заведения-источника правка живёт до
// следующего синка.
adminProductsRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = productPriceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const id = Number(req.params.id);
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Кондиционер не найден' });
      return;
    }

    // Сырой UPDATE (rawDb.ts) — Prisma-UPDATE на проде падает с MySQL 1615,
    // потом обычный SELECT для ответа в прежнем формате.
    await rawUpdateProductPrice(id, parsed.data.price);
    const product = await prisma.product.findUniqueOrThrow({ where: { id } });
    void logAudit({
      actorId: req.managerId!,
      action: 'product.update',
      targetType: 'Product',
      targetId: id,
      venueId: existing.venueId,
      changes: diffFields(existing, product, ['price']),
    });
    res.json(toProduct(product));
  }),
);
