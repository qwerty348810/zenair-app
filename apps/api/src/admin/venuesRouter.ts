import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { venueCreateSchema, venueUpdateSchema, type Venue } from '@zenair/shared';
import { prisma } from '../prisma';
import { rawUpdateVenue } from '../rawDb';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { logAudit, diffFields } from '../audit/log';

export const venuesRouter = Router();

function toVenue(record: {
  id: number;
  name: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  phone: string;
  address: string | null;
}): Venue {
  return {
    id: record.id,
    name: record.name,
    logoUrl: record.logoUrl,
    bannerUrl: record.bannerUrl,
    phone: record.phone,
    address: record.address,
  };
}

venuesRouter.get(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const venues = await prisma.venue.findMany({ orderBy: { name: 'asc' } });
    res.json(venues.map(toVenue));
  }),
);

venuesRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = venueCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { name, phone, address, logoUrl, bannerUrl, templateVenueId } = parsed.data;

    // Гибрид с копированием шаблона (см. PLAN.md, Этап 11.2): если задан
    // templateVenueId — копируем текущий каталог этого заведения, дальше
    // копия независима (правки/цены/удаления не затрагивают источник).
    let templateProducts: Prisma.ProductGetPayload<Record<string, never>>[] = [];
    if (templateVenueId !== undefined) {
      const template = await prisma.venue.findUnique({ where: { id: templateVenueId } });
      if (!template) {
        res.status(400).json({ error: 'Заведение-шаблон не найдено' });
        return;
      }
      templateProducts = await prisma.product.findMany({ where: { venueId: templateVenueId } });
    }

    const venue = await prisma.venue.create({ data: { name, phone, address, logoUrl, bannerUrl } });

    if (templateProducts.length > 0) {
      // wcId: null — копии не являются WooCommerce-товарами и не могут делить
      // wcId с оригиналом (unique-индекс), синк их не тронет.
      await prisma.product.createMany({
        data: templateProducts.map((p) => ({
          wcId: null,
          sku: p.sku,
          name: p.name,
          brand: p.brand,
          series: p.series,
          price: p.price,
          imageUrl: p.imageUrl,
          attributes: p.attributes as Prisma.InputJsonValue,
          active: p.active,
          venueId: venue.id,
        })),
      });
    }

    res.status(201).json(toVenue(venue));
  }),
);

venuesRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = venueUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const id = Number(req.params.id);
    const existing = await prisma.venue.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Заведение не найдено' });
      return;
    }

    await rawUpdateVenue(id, parsed.data);
    const venue = await prisma.venue.findUniqueOrThrow({ where: { id } });
    void logAudit({
      actorId: req.managerId!,
      action: 'venue.update',
      targetType: 'Venue',
      targetId: id,
      venueId: id,
      changes: diffFields(existing, venue, ['name', 'phone', 'address', 'logoUrl', 'bannerUrl']),
    });
    res.json(toVenue(venue));
  }),
);
