/* SIB Field Reports offline cache. Bump VERSION on every app update so phones pick it up.
   'sib-howto' (saved How-to videos/charts) and 'sib-pdfjs' (PDF viewer) are kept across updates. */
const VERSION = 'sib-field-v2.30.0';
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => {
    await c.addAll(SHELL);
    try { await c.add(new Request(JSPDF, { mode: 'cors' })); } catch (err) { /* cached on first use instead */ }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'sib-howto' && k !== 'sib-pdfjs').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // PDF library: cache first (pinned version never changes).
  if (url.href === JSPDF) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); } return res; })));
    return;
  }
  // v2.29.0: the PDF viewer (pdf.js, pinned version) is kept for offline charts and data sheets.
  if (url.href.startsWith('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/')) {
    e.respondWith(caches.open('sib-pdfjs').then((c) => c.match(e.request.url).then((r) => r || fetch(e.request).then((res) => { if (res.ok) c.put(e.request.url, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  // Cockpit data: always the network, so the newest Monday file wins; the app keeps its own offline copy.
  if (url.pathname.includes('/data/')) return;
  // v2.29.0: How-to videos and charts: never through this cache (large files, video range requests); the app keeps its own saved copies.
  if (url.pathname.includes('/howto/')) return;
  // App files: network first so updates arrive, cache when offline.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => { // v2.3.2: always ask GitHub for the newest file (no 10-minute browser cache)
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});
