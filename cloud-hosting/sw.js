// No private documents, HTML, API responses or OAuth URLs are stored offline.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioDrive · Çevrimdışı</title><body style="background:#101318;color:#e0e5ee;font:16px system-ui;padding:40px"><h1>İnternet bağlantısı yok</h1><p>StudioDrive dosyalarınıza erişmek için yeniden internete bağlanın.</p><a style="color:#b7cfeb" href="/">Yeniden dene</a></body></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
