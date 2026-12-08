// PomoPond Service Worker — handles native OS notifications and click-to-focus

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_NOTIFICATION') return;

  const { title, body, tag } = data.payload || {};
  const scopeUrl = self.registration.scope;
  const iconUrl = new URL('pomopond-icon.png', scopeUrl).href;

  event.waitUntil(
    self.registration.showNotification(title || 'Pomodoro Completed', {
      body: body || 'Your focus session is complete.',
      icon: iconUrl,
      badge: iconUrl,
      tag: tag || 'pomopond-session-complete',
      renotify: true,
      silent: false,
      data: { url: scopeUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) ||
    self.registration.scope;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
