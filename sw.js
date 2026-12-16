/* SIB Field Reports offline cache. Bump VERSION on every app update so phones pick it up.
   'sib-howto' (saved How-to videos/charts) and 'sib-pdfjs' (PDF viewer) are kept across updates. */
const VERSION = 'sib-field-v2.35.0';
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => {
    await c.addAll(SHELL);
    try { await c.add(new Request(JSPDF, { mode: 'cors' })); } catch (err) { /* cached on first use instead */ }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'sib-howto' && k !== 'sib-pdfjs' && k !== 'sib-push').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
// v2.35.0: push notifications: the phone's own sound and a long vibration, repeated for about 25 seconds. The push
// service sends it again every few minutes until the person taps Got it.
const ANDROID = /android/i.test(self.navigator.userAgent);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function alertPerson(d) {
  const tag = 'sib-' + (d.id || 'msg');
  const o = { body: d.body || 'Open the app to read the message.', icon: 'icon-192.png', badge: 'badge-96.png', tag, data: { id: d.id }, requireInteraction: true, silent: false, renotify: true,
    vibrate: [800, 200, 800, 200, 800, 200, 800], actions: d.id && d.id !== 'test' ? [{ action: 'ok', title: 'Got it' }] : [] };
  const show = () => self.registration.showNotification(d.title || 'SIB Tech Hub', o);
  await show();
  for (let i = 0; ANDROID && i < 5; i++) { await pause(5000); if (!(await self.registration.getNotifications({ tag })).length) return; await show(); }
}
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (err) { /* shown with the standard text */ }
  e.waitUntil(Promise.all([alertPerson(d), self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage({ sib: 'push' })))]));
});
// "Got it" on the notification itself (Android). Returns false when it couldn't be recorded, and then the app opens instead.
async function gotIt(id) {
  try { const r = await (await caches.open('sib-push')).match('me'); if (!r) return false; const me = await r.json();
    const a = await (await fetch(me.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: me.token, action: 'seen', ids: [id] }) })).json(); return !!a.ok;
  } catch (err) { return false; }
}
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window' });
    if (e.action === 'ok' && await gotIt(e.notification.data.id)) { cs.forEach((c) => c.postMessage({ sib: 'push' })); return; }
    if (cs.length) { cs[0].postMessage({ sib: 'push', open: true }); return cs[0].focus(); }
    return self.clients.openWindow('./#ntf');
  })());
});
