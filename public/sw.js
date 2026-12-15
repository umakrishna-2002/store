/* Service Worker: receives Web Push notifications for new store orders */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Sri Sai Lakshmi Organic Store',
    body: 'New order received!',
    url: '/#admin'
  };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch (_) {}

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/images/farmers-with-cow.png',
      badge: '/images/farmers-with-cow.png',
      vibrate: [200, 100, 200],
      data: { url: payload.url || '/#admin' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/#admin';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
      return null;
    })
  );
});
