/* Zwischenspeicher der App. Eigene Dateien kommen immer zuerst aus dem Netz, damit Updates sofort ankommen;
   der Speicher springt ein, wenn das Netz fehlt oder länger als 4 Sekunden braucht. Turnierdaten (Supabase) laufen nie hier durch. */
const SPEICHER = 'dart-v21';
const DATEIEN = ['./', 'turnier.js?v=21', 'rechner.js?v=21', 'qr.js?v=21', 'speicher.js?v=21', 'konfig.js?v=21', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SPEICHER).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dart-') && x !== SPEICHER).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;
  const merke = async r => { if (r.ok) { const k = r.clone(); await (await caches.open(SPEICHER)).put(q.mode === 'navigate' ? './' : q, k); } return r; };
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(q).then(t => t || fetch(q).then(merke)));
  } else if (u.origin === location.origin && u.href.startsWith(self.registration.scope)) {
    const netz = fetch(q.mode === 'navigate' ? q.url : q, { cache: 'no-cache' }).then(merke);
    e.waitUntil(netz.catch(() => {}));
    e.respondWith((async () => {
      const alt = await caches.match(q.mode === 'navigate' ? './' : q);
      if (!alt) return netz;
      return Promise.race([netz.catch(() => alt), new Promise(r => setTimeout(r, 4000, alt))]);
    })());
  }
});
