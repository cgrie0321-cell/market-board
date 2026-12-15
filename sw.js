/* Offline support for the vendor board.
   The page, map, fonts and Firebase code are kept on the phone so the board opens with no signal.
   The page and firebase-config.js are checked online first (2.5 s), so updates show on the next open.
   Firebase data itself is cached by Firestore, not here. */
const VERSION = 'board-v1';
const SHELL = [
  './', 'index.html', 'fb.js', 'firebase-config.js', 'manifest.webmanifest',
  'full-map.webp', 'coastline-lot.webp', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'barlow-400.woff2', 'barlow-500.woff2', 'barlow-600.woff2', 'barlow-700.woff2',
  'barlow-condensed-600.woff2', 'barlow-condensed-700.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromNetwork(req, cache) {
  return fetch(req).then(res => {
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // Firebase traffic goes straight to Google
  const fresh = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname) || /firebase-config\.js$/.test(url.pathname);
  event.respondWith(caches.open(VERSION).then(async cache => {
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await cache.match(key, {ignoreSearch: true});
    if (fresh) {
      const net = fromNetwork(req.mode === 'navigate' ? new Request('index.html', {cache: 'no-cache'}) : new Request(req, {cache: 'no-cache'}), cache);
      if (!cached) return net.catch(() => new Response('Offline', {status: 503, headers: {'Content-Type': 'text/plain'}}));
      const timeout = new Promise(res => setTimeout(() => res(null), 2500));
      const first = await Promise.race([net.catch(() => null), timeout]);
      return first && first.ok ? first : cached;
    }
    if (cached) { fromNetwork(req, cache).catch(() => {}); return cached; }
    return fromNetwork(req, cache);
  }));
});
