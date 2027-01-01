/* WorkUpdate Service Worker — Web Push & Notification Click Handler */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'WorkUpdate Reminder',
    body: 'You have an upcoming work deadline.',
    url: '/?view=notifications',
    tag: 'workupdate-reminder',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    taskId: null,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'workupdate-reminder',
    renotify: true,
    requireInteraction: payload.reminderType === 'overdue' || payload.reminderType === 'deadline_day',
    vibrate: [180, 80, 180],
    data: {
      url: payload.url || '/',
      taskId: payload.taskId || null,
    },
    actions: [
      { action: 'open', title: 'Open Task' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
