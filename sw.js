/* Zwischenspeicher der App. Eigene Dateien kommen immer zuerst aus dem Netz, damit Updates sofort ankommen;
   der Speicher springt ein, wenn das Netz fehlt oder länger als 4 Sekunden braucht. Turnierdaten (Supabase) laufen nie hier durch. */
const SPEICHER = 'dart-v37';
const DATEIEN = ['./', 'turnier.js?v=37', 'rechner.js?v=37', 'qr.js?v=37', 'speicher.js?v=37', 'konfig.js?v=37', 'manifest.webmanifest', 'fonts/geist-latin.woff2', 'fonts/geist-latin-ext.woff2', 'icons/icon-192.png'];
importScripts('konfig.js?v=37', 'turnier.js?v=37');
self.addEventListener('install', e => e.waitUntil(caches.open(SPEICHER).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dart-') && x !== SPEICHER).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;
  // Leitet der Server auf eine andere Adresse um (eigene Domain), muss der Browser selbst dorthin wechseln
  const merke = async r => { if (r.redirected && new URL(r.url).origin !== location.origin) return q.mode === 'navigate' ? Response.redirect(r.url) : r; if (r.ok) { const k = r.clone(); await (await caches.open(SPEICHER)).put(q.mode === 'navigate' ? './' : q, k); } return r; };
  if (u.origin === location.origin && u.href.startsWith(self.registration.scope)) {
    const netz = fetch(q.mode === 'navigate' ? q.url : q, { cache: 'no-cache' }).then(merke);
    e.waitUntil(netz.catch(() => {}));
    e.respondWith((async () => {
      const alt = await caches.match(q.mode === 'navigate' ? './' : q);
      if (!alt) return netz;
      return Promise.race([netz.catch(() => alt), new Promise(r => setTimeout(r, 4000, alt))]);
    })());
  }
});

// Benachrichtigung: Das Zeichen vom Server ist leer. Wer dran ist, liest das Gerät selbst aus dem Turnierstand
self.addEventListener('push', e => e.waitUntil((async () => {
  let titel = 'dartduell', text = 'Benachrichtigungen sind eingeschaltet. Du erhältst eine Meldung, sobald du dran bist.';
  try {
    const ich = await (await caches.match('ich.json')).json();
    const r = await fetch(KONFIG.url.replace(/\/+$/, '') + '/rest/v1/turnier?id=eq.' + (ich.t || 'aktuell') + '&select=stand', { headers: { apikey: KONFIG.schluessel }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const s = T.sauber((await r.json())[0].stand);
    if (s.tid === ich.tid) {
      const alle = T.matches(s, T.model(s)), m = s.live.map(id => alle.find(x => x.id === id)).find(x => x && (x.a === ich.id || x.b === ich.id));
      if (m) { titel = 'Du bist dran: Board ' + (s.live.indexOf(m.id) + 1); text = 'Gegen ' + s.players.find(p => p.id === (m.a === ich.id ? m.b : m.a)).n + ', ' + m.label; }
    }
  } catch { titel = 'Neues bei deinem Turnier'; text = 'Öffne dartduell und sieh nach, ob du dran bist.'; }
  await self.registration.showNotification(titel, { body: text, icon: 'icons/icon-192.png', tag: 'dran', renotify: true, lang: 'de-CH', vibrate: [200, 100, 200] });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const [c] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const ich = await caches.match('ich.json').then(r => r.json()).catch(() => ({})), t = ich.t?.startsWith('t-') ? '?t=' + ich.t.slice(2) : '';
    if (c && new URL(c.url).search === t) { c.postMessage('naechstes'); return c.focus(); }
    return self.clients.openWindow('./' + t + '#naechstes');
  })());
});
