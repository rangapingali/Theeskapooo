self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== 'GET' || requestUrl.origin !== self.location.origin) return;

  event.respondWith(fetch(event.request));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const page = event.notification.data?.page === 'operator.html' ? 'operator.html' : 'dashboard.html';
  const target = new URL(page, self.registration.scope),shop=event.notification.data?.shop;
  if(typeof shop==='string'&&shop!=='kitsw'&&/^[a-z][a-z0-9-]{2,39}$/.test(shop))target.searchParams.set('shop',shop);
  const url = target.href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = clients.find(client => {const u=new URL(client.url);return u.pathname===target.pathname&&(u.searchParams.get('shop')||'kitsw')===(target.searchParams.get('shop')||'kitsw');});
    if (existing) return existing.focus();
    return self.clients.openWindow(url);
  })());
});
