/* Öffentlicher Speicher über Supabase, ohne Bibliothek.
   Lesen: alle, Abfrage alle 3 Sekunden (kommt nichts Neues, ist die Antwort leer).
   Schreiben: nur die angemeldete Leitung. Durchgesetzt wird das in supabase.sql, nicht hier. */
const Speicher = (K, { takt = 3000 } = {}) => {
  const url = K.url.replace(/\/+$/, ''), AUTH = 'dart:auth', PFAD = '/rest/v1/turnier?id=eq.aktuell';
  const fehler = (code, text) => Object.assign(new Error(text || code), { code });
  let sitzung = null; try { sitzung = JSON.parse(localStorage.getItem(AUTH)); } catch {}
  const merke = s => { sitzung = s; try { s ? localStorage.setItem(AUTH, JSON.stringify(s)) : localStorage.removeItem(AUTH); } catch {} };
  const ruf = async (pfad, { token, ...o } = {}) => {
    const headers = { apikey: K.schluessel, 'Content-Type': 'application/json', ...o.headers };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch(url + pfad, { cache: 'no-store', signal: AbortSignal.timeout(10000), ...o, headers });
    const b = await r.json().catch(() => null);
    if (!r.ok) throw fehler(r.status === 429 || r.status >= 500 ? 'netz' : r.status === 401 || r.status === 403 ? 'verboten' : 'abgelehnt', b?.message || b?.msg || b?.error_description);
    return b;
  };
  const anmelden = async (art, daten) => {
    const b = await ruf('/auth/v1/token?grant_type=' + art, { method: 'POST', body: JSON.stringify(daten) });
    merke({ zugang: b.access_token, neu: b.refresh_token, bis: Date.now() + b.expires_in * 1000 });
  };
  // Es darf nur eine Erneuerung laufen, denn jeder Erneuerungsschlüssel gilt einmal
  let erneuert = null;
  const token = async () => {
    if (!sitzung) throw fehler('verboten');
    if (sitzung.bis - Date.now() < 60000) {
      erneuert ??= anmelden('refresh_token', { refresh_token: sitzung.neu }).finally(() => { erneuert = null; });
      try { await erneuert; } catch (e) { if (e.code === 'verboten' || e.code === 'abgelehnt') { merke(null); throw fehler('verboten'); } throw e; }
    }
    return sitzung.zugang;
  };
  let version = -1, letzter = null, schreibt = 0, runde = 0;
  return {
    login: async (email, password) => { await anmelden('password', { email, password }); },
    logout: () => merke(null),
    angemeldet: () => !!sitzung,
    canEdit: async () => {
      if (!sitzung) return false;
      try { return (await ruf('/rest/v1/leitung?select=user_id', { token: await token() })).length > 0; }
      catch (e) { if (e.code === 'verboten') return false; throw e; }
    },
    async set(stand) {
      schreibt++;
      try {
        const z = await ruf(PFAD + '&select=version&version=eq.' + version, { method: 'PATCH', token: await token(), headers: { Prefer: 'return=representation' }, body: JSON.stringify({ stand }) });
        if (!z.length) {
          // Entweder war ein anderes Gerät schneller, oder die Zugriffsregel hat die Zeile ausgeblendet
          const [n] = await ruf(PFAD + '&select=stand,version');
          if (!n || n.version === version) throw fehler('verboten');
          version = n.version; letzter = n.stand; throw Object.assign(fehler('konflikt'), { stand: n.stand });
        }
        version = z[0].version; letzter = stand;
      } finally { schreibt--; runde++; }
    },
    onSnapshot(cb, err) {
      let uhr, aktiv = false, gestoert = false;
      const melde = () => cb({ exists: !!letzter?.v, data: () => letzter, metadata: { fromCache: false, hasPendingWrites: false } });
      const hole = async () => {
        if (aktiv) return; aktiv = true; clearTimeout(uhr); const r = runde;
        try {
          const z = await ruf(PFAD + '&select=stand,version&version=neq.' + version);
          // Antworten verwerfen, die ein eigener Schreibvorgang überholt hat
          if (!schreibt && r === runde) {
            if (z.length) { version = z[0].version; letzter = z[0].stand; melde(); }
            else if (version < 0) throw fehler('leer', 'Die Zeile «aktuell» fehlt. Wurde supabase.sql ausgeführt?');
            else if (gestoert) melde();
            gestoert = false;
          }
        } catch (e) { gestoert = true; err(e); }
        aktiv = false; uhr = setTimeout(hole, document.hidden ? takt * 5 : takt);
      };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) hole(); });
      hole();
    }
  };
};
