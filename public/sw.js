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
  event.waitUntil(
    self.registration.showNotification(title || 'Pomodoro Completed', {
      body: body || 'Your focus session is complete.',
      icon: '/pomopond-icon.png',
      badge: '/pomopond-icon.png',
      tag: tag || 'pomopond-session-complete',
      renotify: true,
      silent: false,
      data: { url: '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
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
          return self.clients.openWindow('/');
        }
        return undefined;
      })
  );
});
