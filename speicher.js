/* Öffentlicher Speicher über Supabase, ohne Bibliothek.
   Lesen: alle, Abfrage alle 3 Sekunden (kommt nichts Neues, ist die Antwort leer).
   Schreiben: die angemeldete Leitung alles, Spieler mit Turnier-Code nur neue Resultate.
   Veranstalter speichern mit einem geheimen Schlüssel genau ein Turnier.
   Durchgesetzt wird das in supabase.sql und supabase-turniere.sql, nicht hier.
   id: Zeile des Turniers («aktuell» oder «t-NAME»), ns: Vorsatz für Angaben auf dem Gerät. */
const Speicher = (K, { takt = 3000, id = 'aktuell', ns = '' } = {}) => {
  const url = K.url.replace(/\/+$/, ''), AUTH = 'dart:auth', ZEILE = '/rest/v1/turnier?id=eq.', PFAD = ZEILE + id, neben = was => id === 'aktuell' ? was : was + id.slice(1);
  const fehler = (code, text) => Object.assign(new Error(text || code), { code });
  let sitzung = null; try { sitzung = JSON.parse(localStorage.getItem(AUTH)); } catch {}
  const lies = k => { try { return localStorage.getItem('dart:' + ns + k); } catch { return null; } }, setze = (k, v) => { try { v ? localStorage.setItem('dart:' + ns + k, v) : localStorage.removeItem('dart:' + ns + k); } catch {} };
  let code = lies('code'), geheim = lies('schluessel'), chef = false, helfer = false, mehrere = false;
  const merke = s => { sitzung = s; try { s ? localStorage.setItem(AUTH, JSON.stringify(s)) : localStorage.removeItem(AUTH); } catch {} };
  const ruf = async (pfad, { token, ...o } = {}) => {
    const headers = { apikey: K.schluessel, 'Content-Type': 'application/json', ...o.headers };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch(url + pfad, { cache: 'no-store', signal: AbortSignal.timeout(10000), ...o, headers });
    const b = await r.json().catch(() => null);
    if (r.status === 404) throw fehler('fehlt');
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
  const rpc = async (name, daten = {}, mit) => ruf('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(daten), ...(mit && chef ? { token: await token() } : {}) });
  const wo = () => mehrere ? { welches: id } : {};
  // Logo und Sponsoren liegen neben dem Stand, damit sie nicht bei jedem Resultat mitgeladen werden. null heisst, die Zeile fehlt noch
  const nebenLesen = async (was, k = neben(was)) => (await ruf(ZEILE + k + '&select=stand'))[0]?.stand ?? null;
  const nebenSetzen = async (was, b) => {
    if (helfer) { if ((await rpc('leitung_speichert', { welches: id, geheim, was, bekannt: null, neu: b })).falsch) throw fehler('verboten'); return; }
    if (!(await ruf(ZEILE + neben(was) + '&select=id', { method: 'PATCH', token: await token(), headers: { Prefer: 'return=representation' }, body: JSON.stringify({ stand: b }) })).length) throw fehler('fehlt');
  };
  const CODE = '/rest/v1/turniercode?';
  let version = -1, letzter = null, leer = true, schreibt = 0, runde = 0;
  return {
    login: async (email, password) => { await anmelden('password', { email, password }); },
    logout: () => merke(null),
    angemeldet: () => !!sitzung,
    canEdit: async () => {
      if (!sitzung) return false;
      try { return chef = (await ruf('/rest/v1/leitung?select=user_id', { token: await token() })).length > 0; }
      catch (e) { if (e.code === 'verboten') return false; throw e; }
    },
    // Gibt es mehrere Turniere (supabase-turniere.sql ausgeführt)? stimmt: Dieses Gerät hat den Schlüssel des Veranstalters
    pruefeMehrere: async () => {
      try { helfer = await rpc('leitung_stimmt', { welches: id, geheim: geheim || '' }) === true && !chef; mehrere = true; }
      catch (e) { if (e.code !== 'fehlt') throw e; mehrere = helfer = false; }
      return { mehrere, stimmt: helfer };
    },
    schluessel: () => geheim,
    setSchluessel: k => { geheim = k; setze('schluessel', k); },
    liste: () => ruf('/rest/v1/turnier?or=(id.eq.aktuell,id.like.t-*)&select=id,name:stand->>name,phase:stand->>phase,info:stand->info,players:stand->players,final:stand->res->k1_0'),
    neu: (kuerzel, anfang) => rpc('turnier_neu', { kuerzel, anfang }, true),
    weg: welches => rpc('turnier_weg', { welches }, true),
    schluesselNeu: () => rpc('schluessel_neu', { welches: id }, true),
    seiteLesen: () => nebenLesen('seite', 'seite'),
    seiteSetzen: async b => { if (!(await ruf(ZEILE + 'seite&select=id', { method: 'PATCH', token: await token(), headers: { Prefer: 'return=representation' }, body: JSON.stringify({ stand: b }) })).length) throw fehler('fehlt'); },
    // Fassung der Funktionen in supabase-turniere.sql, 1 für alles vor der Plauschgruppe
    fassung: () => rpc('fassung').catch(e => { if (e.code === 'fehlt') return 1; throw e; }),
    // Turnier-Code: 'fehlt' heisst, das SQL wurde noch nicht ausgeführt
    code: () => code,
    setCode: c => { code = c; setze('code', c); },
    codeAktiv: () => rpc('code_aktiv', wo()).catch(e => { if (e.code === 'fehlt') return false; throw e; }),
    codeStimmt: c => rpc('code_stimmt', { eingabe: c, ...wo() }),
    codeLesen: async () => { if (mehrere) return rpc('zugang_lesen', { welches: id, geheim: geheim || '' }, true); try { return { code: (await ruf(CODE + 'select=code', { token: await token() }))[0]?.code || null }; } catch (e) { if (e.code === 'fehlt') return { fehlt: true }; throw e; } },
    codeSetzen: async c => { if (mehrere) return rpc('code_setzen', { welches: id, neu: c, geheim: geheim || '' }, true); await ruf(CODE + 'on_conflict=id', { method: 'POST', token: await token(), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: 1, code: c }) }); },
    codeAus: async () => { if (mehrere) return rpc('code_setzen', { welches: id, neu: null, geheim: geheim || '' }, true); await ruf(CODE + 'id=eq.1', { method: 'DELETE', token: await token() }); },
    // Benachrichtigungen (supabase-push.sql): schluessel, an, aus, probe
    push: (was, daten) => rpc('push_' + was, was === 'an' ? { ...daten, ...wo() } : daten),
    // Online-Anmeldung (supabase-anmeldung.sql): stand und neu für alle, liste und weg nur für die Leitung
    anmeldung: (was, daten = {}) => rpc('anmeldung_' + was, { welches: id, ...(was === 'liste' || was === 'weg' ? { geheim: geheim || '' } : {}), ...daten }, was === 'liste' || was === 'weg'),
    bildLesen: von => nebenLesen('logo', von && (von === 'aktuell' ? 'logo' : 'logo' + von.slice(1))),
    bildSetzen: b => nebenSetzen('logo', b),
    sponsorenLesen: () => nebenLesen('sponsoren'),
    sponsorenSetzen: b => nebenSetzen('sponsoren', b),
    // Gibt mit Turnier-Code den Stand zurück, den der Server daraus gemacht hat
    async set(stand) {
      schreibt++;
      try {
        if (helfer) {
          const z = await rpc('leitung_speichert', { welches: id, geheim, was: 'stand', bekannt: version, neu: stand });
          if (z.falsch) throw fehler('verboten');
          version = z.version;
          if (z.konflikt) { letzter = T.sauber(z.stand); throw Object.assign(fehler('konflikt'), { stand: letzter }); }
          letzter = stand; leer = false; return;
        }
        if (!chef && code) {
          const z = await rpc('spieler_speichert', { eingabe: code, bekannt: version, neu: stand, ...wo() });
          if (z.falsch) throw fehler('verboten');
          version = z.version; letzter = T.sauber(z.stand);
          if (z.konflikt) throw Object.assign(fehler('konflikt'), { stand: letzter });
          return letzter;
        }
        const z = await ruf(PFAD + '&select=version&version=eq.' + version, { method: 'PATCH', token: await token(), headers: { Prefer: 'return=representation' }, body: JSON.stringify({ stand }) });
        if (!z.length) {
          // Entweder war ein anderes Gerät schneller, oder die Zugriffsregel hat die Zeile ausgeblendet
          const [n] = await ruf(PFAD + '&select=stand,version');
          if (!n || n.version === version) throw fehler('verboten');
          version = n.version; letzter = T.sauber(n.stand); throw Object.assign(fehler('konflikt'), { stand: letzter });
        }
        version = z[0].version; letzter = stand; leer = false;
      } finally { schreibt--; runde++; }
    },
    onSnapshot(cb, err) {
      let uhr, aktiv = false, gestoert = false;
      const melde = () => cb({ exists: !!letzter && !leer, data: () => letzter, metadata: { fromCache: false, hasPendingWrites: false } });
      const hole = async () => {
        if (aktiv) return; aktiv = true; clearTimeout(uhr); const r = runde;
        try {
          const z = await ruf(PFAD + '&select=stand,version&version=neq.' + version);
          // Antworten verwerfen, die ein eigener Schreibvorgang überholt hat
          if (!schreibt && r === runde) {
            if (z.length) { version = z[0].version; leer = !z[0].stand?.v; letzter = T.sauber(z[0].stand); melde(); }
            else if (version < 0) throw fehler('leer', 'Dieses Turnier gibt es nicht.');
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
