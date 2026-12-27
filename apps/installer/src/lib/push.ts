import { vapidPublicKeyResponseSchema } from '@zenair/shared';
import { apiFetch } from './api';

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// applicationServerKey PushManager.subscribe() ждёт как Uint8Array/BufferSource,
// а бэк отдаёт VAPID public key в urlsafe-base64 (стандартный формат VAPID) —
// стандартный конвертер, других вариантов нет.
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// import.meta.env.BASE_URL — это заданный в vite.config.ts base ('/installer/'),
// одинаково и в dev, и в проде — не хардкодим путь строкой.
async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

export async function getExistingSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) {
    return null;
  }
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  if (!registration) {
    return null;
  }
  return registration.pushManager.getSubscription();
}

// Запрос разрешения — только по явному действию пользователя (клик на
// кнопку), браузеры блокируют/игнорируют автоматический запрос при загрузке.
export async function subscribeToPush(accessToken: string): Promise<void> {
  const registration = await registerServiceWorker();

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Уведомления не разрешены в браузере');
  }

  const keyData = await apiFetch<unknown>('/push/vapid-public-key', { accessToken });
  const { publicKey } = vapidPublicKeyResponseSchema.parse(keyData);

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    // Каст — расхождение в типах между Uint8Array (ArrayBufferLike) и
    // ожидаемым lib.dom.d.ts ArrayBufferView<ArrayBuffer> строже, чем
    // фактическое поведение API (обычный Uint8Array принимается везде).
    applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
  });

  await apiFetch('/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription.toJSON()),
    accessToken,
  });
}

// Отписка — сначала у самого браузера (subscription.unsubscribe(), иначе
// он продолжит присылать push на уже неактуальный endpoint), потом убираем
// строку на бэке тем же endpoint (DELETE не требует токена устройства —
// managerId для проверки берётся из сессии, не из тела, см. push/router.ts).
export async function unsubscribeFromPush(accessToken: string): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) {
    return;
  }
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  await apiFetch('/push/subscribe', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
    accessToken,
  });
}
