/* Avisos do App Atlântica (Web Push). Sem cache: só mostra as notificações e abre o app no toque. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Atlântica Natural', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.tag || 'atlantica', renotify: true,
    data: { url: new URL(d.url || './', self.registration.scope).href }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) {
      const p = new URL(w.url).pathname;
      if (w.url.startsWith(self.registration.scope) && !p.includes('/demo/') && !p.includes('/controle/')) { w.focus(); w.postMessage({ tipo: 'abrir', url }); return; }
    }
    return self.clients.openWindow(url);
  }));
});
