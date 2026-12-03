/* Health Path mudou para https://thekingtiago4-bot.github.io/Health-Path/ — este service worker antigo se desliga sozinho. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(() => self.registration.unregister())); });
