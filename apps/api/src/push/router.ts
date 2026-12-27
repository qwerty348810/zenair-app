import { Router } from 'express';
import { pushSubscribeSchema, pushUnsubscribeSchema, type VapidPublicKeyResponse } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';
import { getVapidConfig } from './vapid';

export const pushRouter = Router();

// Публичный (без авторизации) — фронт запрашивает его до подписки, ещё не
// зная, настроен ли push вообще (503, если VAPID-ключи не проставлены на
// хостинге — фронт тогда просто не показывает кнопку «Включить уведомления»).
pushRouter.get('/vapid-public-key', (_req, res) => {
  const config = getVapidConfig();
  if (!config) {
    res.status(503).json({ error: 'Push-уведомления не настроены' });
    return;
  }
  const body: VapidPublicKeyResponse = { publicKey: config.publicKey };
  res.json(body);
});

// endpoint — уникальный ключ подписки (выдаёт браузер), upsert по нему:
// повторная подписка того же устройства (например, после смены аккаунта на
// терминале по PIN) просто переписывает managerId/ключи на текущего.
pushRouter.post(
  '/subscribe',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = pushSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { endpoint, keys } = parsed.data;

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { managerId: req.managerId!, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { managerId: req.managerId!, p256dh: keys.p256dh, auth: keys.auth },
    });
    res.status(204).send();
  }),
);

// Отписка — только своя (managerId из сессии в фильтре, не из тела запроса),
// чужой endpoint удалить нельзя, даже зная его.
pushRouter.delete(
  '/subscribe',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = pushUnsubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    await prisma.pushSubscription.deleteMany({ where: { endpoint: parsed.data.endpoint, managerId: req.managerId } });
    res.status(204).send();
  }),
);
