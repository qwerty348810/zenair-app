// Читаем VAPID-ключи из env лениво (не при импорте модуля) — сервер должен
// запускаться и без них, push-уведомления просто отключены (см. send.ts),
// а не роняют весь процесс на старте, если их ещё не проставили на хостинге.
export function getVapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return null;
  }
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@zenair.by';
  return { publicKey, privateKey, subject };
}
