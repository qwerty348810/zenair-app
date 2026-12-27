import webpush from 'web-push';
import { prisma } from '../prisma';
import { getVapidConfig } from './vapid';

interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

// Best-effort: вызывающий код (jobs/router.ts) не ждёт и не падает из-за
// этого — уведомление теряется молча при любой проблеме (не настроены
// ключи, недоступен push-сервис браузера), создание/смена статуса Job не
// должны зависеть от push. Протухшие подписки (410/404 — пользователь
// отозвал разрешение или переустановил приложение) чистим сразу, остальные
// ошибки просто игнорируем для конкретной подписки.
export async function sendPushToManagers(managerIds: number[], payload: PushPayload): Promise<void> {
  const config = getVapidConfig();
  if (!config || managerIds.length === 0) {
    return;
  }
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

  const subscriptions = await prisma.pushSubscription.findMany({ where: { managerId: { in: managerIds } } });
  if (subscriptions.length === 0) {
    return;
  }

  const json = JSON.stringify(payload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, json);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    }),
  );
}
