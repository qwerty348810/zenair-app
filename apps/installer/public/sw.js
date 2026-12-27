// Минимальный service worker только ради Web Push (см. lib/push.ts,
// ARCHITECTURE.md — «Push-уведомления»). Не кэширует ничего, не офлайн-first —
// офлайн-режим сознательно не берём (см. ARCHITECTURE.md, "Что НЕ берём").
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'ZenAir', {
      body: data.body || '',
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.openWindow(url));
});
