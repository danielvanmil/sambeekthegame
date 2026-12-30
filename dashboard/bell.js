// Shows the dashboard's notifications on Android, where a page cannot do that itself. It keeps no files and handles no requests.
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('notificationclick', e => {
  e.notification.close(); const home = self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => { const page = all.find(c => c.url.startsWith(home)); return page ? page.focus() : self.clients.openWindow(home); }));
});
