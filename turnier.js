/* Turnierlogik ohne Oberfläche und ohne Datenspeicher. */
const T = (() => {
  const clone = x => JSON.parse(JSON.stringify(x));
  const DEF = { boards: 7, groups: 8, ko: 16, grpBest: 1, rest: true, koBest: 3, dbl: 2, bronze: false, min: 8 };
  const empty = () => ({ v: 1, rev: 0, name: 'Dart-Turnier', cfg: { ...DEF }, players: [], phase: 'setup', groups: [], res: {}, live: [], hold: {}, bonus: {}, ko: [], e180: null, test: false, extra: false });
  // Vorschlag für jede Spielerzahl: Aus jeder Gruppe kommen gleich viele weiter, und Gruppen unterscheiden sich höchstens um eine Person
  const suggest = n => {
    const groups = n >= 28 ? 8 : n >= 14 ? 4 : n >= 6 ? 2 : 1;
    return { groups, ko: groups * 2 };
  };
  const sizes = (n, g) => Array.from({ length: g }, (_, i) => Math.floor(n / g) + (i < n % g ? 1 : 0));
  // Ist die Einteilung fair? pro: sichere Plätze je Gruppe, extra: Plätze, die über einen Vergleich zwischen den Gruppen vergeben werden
  const fair = (n, c) => {
    const s = sizes(n, c.groups), min = Math.min(...s), max = Math.max(...s), pro = Math.floor(c.ko / c.groups), extra = c.ko % c.groups;
    return { sizes: s, min, max, pro, extra, ok: extra === 0 && pro < min && min >= 3 };
  };
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Jeder gegen jeden, als Runden
  const roundRobin = ids => {
    const a = [...ids], out = []; if (a.length % 2) a.push(null);
    for (let r = 0; r < a.length - 1; r++) {
      const round = [];
      for (let i = 0; i < a.length / 2; i++) { const x = a[i], y = a[a.length - 1 - i]; if (x && y) round.push(r % 2 ? [y, x] : [x, y]); }
      out.push(round); a.splice(1, 0, a.pop());
    }
    return out;
  };
  const roundName = n => ({ 1: 'Final', 2: 'Halbfinal', 4: 'Viertelfinal', 8: 'Achtelfinal', 16: 'Sechzehntelfinal' })[n] || 'K.-o.-Runde';
  const letter = i => String.fromCharCode(65 + i);
  // Plauschgruppe: Mit S.extra spielt die letzte Gruppe nur für sich und kommt nicht in die K.-o.-Phase. Ihre Spiele tragen x
  const zahl = S => S.groups.length - (S.extra ? 1 : 0);
  const gruppe = (S, gi) => S.extra && gi === zahl(S) ? 'Plauschgruppe' : 'Gruppe ' + letter(gi);
  // Alle Spiele werden aus Gruppen, Setzliste und Resultaten abgeleitet
  const model = S => {
    const mark = m => { const r = S.res[m.id]; m.r = r && m.a && m.b && ((r.w === m.a && r.l === m.b) || (r.w === m.b && r.l === m.a)) ? r : null; return m; };
    const per = S.groups.map(roundRobin), g = [], k = [];
    for (let r = 0; r < Math.max(0, ...per.map(p => p.length)); r++) per.forEach((p, gi) => (p[r] || []).forEach(([a, b]) =>
      g.push(mark({ id: `g${gi}_${[a, b].sort().join('_')}`, ph: 'g', gi, a, b, best: S.cfg.grpBest, dbl: false, x: !!S.extra && gi === zahl(S), label: gruppe(S, gi) }))));
    const rounds = [];
    if (S.ko.length) {
      let slots = S.ko;
      while (slots.length > 1) {
        const n = slots.length / 2, round = [];
        for (let i = 0; i < n; i++) round.push(mark({ id: `k${n}_${i}`, ph: 'k', n, a: slots[2 * i], b: slots[2 * i + 1], best: S.cfg.koBest, dbl: n <= S.cfg.dbl, label: roundName(n) }));
        rounds.push(round); slots = round.map(m => m.r ? m.r.w : null);
      }
      const semi = rounds.find(r => r[0].n === 2);
      const third = S.cfg.bronze && semi ? mark({ id: 'k3', ph: 'k', n: 1, a: semi[0].r?.l || null, b: semi[1].r?.l || null, best: S.cfg.koBest, dbl: S.cfg.dbl >= 1, label: 'Spiel um Platz 3' }) : null;
      rounds.forEach(r => { if (r[0].n === 1 && third) k.push(third); k.push(...r); });
      return { g, k, rounds, third };
    }
    return { g, k, rounds, third: null };
  };
  const matches = (S, M) => S.phase === 'ko' ? [...M.k, ...M.g.filter(m => m.x)] : M.g;
  const table = (S, M, gi) => {
    const rows = S.groups[gi].map((id, i) => ({ id, i, gi, p: 0, w: 0, d: 0, rest: 0, h: 0, bonus: S.bonus[id] || 0 }));
    const by = Object.fromEntries(rows.map(r => [r.id, r])), ms = M.g.filter(m => m.gi === gi && m.r);
    ms.forEach(({ r }) => { const w = by[r.w], l = by[r.l]; w.p++; l.p++; w.w++; w.d += r.wl - r.ll; l.d -= r.wl - r.ll; l.rest += r.rest || 0; });
    const same = (a, b) => a.w === b.w && a.d === b.d;
    rows.forEach(x => { x.h = ms.filter(({ r }) => r.w === x.id && same(by[r.l], x)).length; });
    const cmp = (a, b) => b.w - a.w || b.d - a.d || b.h - a.h || (S.cfg.rest ? a.rest - b.rest : 0) || b.bonus - a.bonus;
    rows.sort((a, b) => cmp(a, b) || a.i - b.i);
    rows.forEach((x, i) => { x.pos = i; x.tie = x.p > 0 && [rows[i - 1], rows[i + 1]].some(y => y && y.p && cmp(x, y) === 0); });
    return rows;
  };
  const ranking = (S, M) => S.groups.slice(0, zahl(S)).flatMap((_, gi) => table(S, M, gi)).sort((a, b) =>
    a.pos - b.pos || b.w / (b.p || 1) - a.w / (a.p || 1) || b.d / (b.p || 1) - a.d / (a.p || 1) || a.rest / (a.p || 1) - b.rest / (b.p || 1) || a.gi - b.gi);
  const seedOrder = n => { let a = [1]; while (a.length < n) { const L = a.length * 2 + 1; a = a.flatMap(x => [x, L - x]); } return a; };
  const bracket = (S, M) => {
    const q = ranking(S, M).slice(0, S.cfg.ko), pairs = [], o = seedOrder(q.length);
    for (let i = 0; i < o.length; i += 2) pairs.push([q[o[i] - 1], q[o[i + 1] - 1]]);
    // Gruppengegner in der ersten Runde trennen
    pairs.forEach(p => { if (p[0].gi !== p[1].gi) return; const s = pairs.find(x => x !== p && x[1].gi !== p[0].gi && p[1].gi !== x[0].gi); if (s) [p[1], s[1]] = [s[1], p[1]]; });
    return pairs.flat().map(x => x.id);
  };
  // Baum während der Gruppenphase: Besetzung nach aktueller Rangliste, offen für alle ohne gespieltes Spiel
  const preview = (S, M) => {
    const da = S.phase === 'group' ? new Set(ranking(S, M).filter(r => r.p).map(r => r.id)) : new Set();
    const ko = da.size ? bracket(S, M).map(id => da.has(id) ? id : null) : Array(S.cfg.ko).fill(null);
    return model({ ...S, res: {}, groups: [], ko });
  };
  const open = (S, M) => matches(S, M).filter(m => !m.r && m.a && m.b).map((m, i) => [m, i]).sort((x, y) => (S.hold[x[0].id] || 0) - (S.hold[y[0].id] || 0) || x[1] - y[1]).map(x => x[0]);
  // Freie Boards mit dem nächsten Spiel belegen; niemand spielt doppelt
  const fill = S => {
    if (S.phase === 'setup') { S.live = []; S.seit = {}; return S; }
    const o = open(S, model(S)), busy = new Set(), used = new Set(), live = [];
    for (let i = 0; i < S.cfg.boards; i++) { const m = o.find(x => x.id === S.live[i]); live[i] = null; if (m && !busy.has(m.a) && !busy.has(m.b)) { live[i] = m.id; busy.add(m.a).add(m.b); used.add(m.id); } }
    for (let i = 0; i < S.cfg.boards; i++) if (!live[i]) { const m = o.find(x => !used.has(x.id) && !busy.has(x.a) && !busy.has(x.b)); if (m) { live[i] = m.id; busy.add(m.a).add(m.b); used.add(m.id); } }
    // Seit wann ein Spiel an seinem Board steht, damit vergessene Resultate auffallen
    S.seit = Object.fromEntries(live.filter(Boolean).map(id => [id, S.seit?.[id] || Date.now()]));
    S.live = live; return S;
  };
  // extra: Namen der Plauschgruppe
  const start = (S, names, extra = []) => {
    const seen = {};
    S.players = names.map((n, i) => { seen[n] = (seen[n] || 0) + 1; return { id: 'p' + (i + 1), n: seen[n] > 1 ? `${n} (${seen[n]})` : n }; });
    S.groups = Array.from({ length: S.cfg.groups }, () => []);
    const x = S.players.filter((_, i) => extra.includes(names[i]));
    shuffle(S.players.filter(p => !x.includes(p))).forEach((p, i) => S.groups[i % S.cfg.groups].push(p.id));
    S.extra = x.length > 0; if (S.extra) S.groups.push(shuffle(x).map(p => p.id));
    S.tid = Math.random().toString(36).slice(2, 10); S.phase = 'group'; S.res = {}; S.hold = {}; S.bonus = {}; S.ko = []; S.live = []; S.seit = {}; S.e180 = null; return S;
  };
  const startKo = S => { const M = model(S); S.ko = bracket(S, M); S.phase = 'ko'; S.live = S.live.map(id => M.g.some(m => m.x && m.id === id) ? id : null); S.hold = {}; return S; };
  const add = (S, n, extra) => { const id = 'p' + (Math.max(0, ...S.players.map(p => +p.id.slice(1))) + 1); S.players.push({ id, n }); (extra && S.extra ? S.groups.at(-1) : S.groups.slice(0, zahl(S)).reduce((a, b) => b.length < a.length ? b : a)).push(id); return S; };
  // Ausbullen: Wer zuerst gewinnt, steht zuoberst; spätere Sieger landen darunter, aber vor den Verlierern
  const bull = (S, id) => { S.bonus[id] = Math.min(1, ...Object.values(S.bonus)) / 2; return S; };
  // Führt gleichzeitige Änderungen zusammen: überträgt alles, was sich von basis zu mein geändert hat, auf fremd.
  // null heisst: Dort läuft inzwischen ein anderes Turnier oder eine andere Phase, die eigene Änderung ist hinfällig.
  const merge = (basis, mein, fremd) => {
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (mein.tid !== basis.tid) return clone(mein);
    if (fremd.tid !== basis.tid || (fremd.phase !== basis.phase && mein.phase === basis.phase)) return null;
    const out = clone(fremd), nimm = (z, b, m, k) => { if (eq(b?.[k], m?.[k])) return; if (m?.[k] === undefined) delete z[k]; else z[k] = clone(m[k]); };
    const alle = (a, b) => new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const k of alle(basis, mein)) {
      if (['rev', 'w', 'live', 'seit', 'e180'].includes(k)) continue;
      if (['res', 'hold', 'bonus', 'info', 'cfg'].includes(k)) { out[k] ??= {}; for (const x of alle(basis[k], mein[k])) nimm(out[k], basis[k], mein[k], x); }
      else nimm(out, basis, mein, k);
    }
    out.live = Array.from({ length: Math.max(fremd.live.length, mein.live.length) }, (_, i) => (eq(basis.live[i], mein.live[i]) ? fremd : mein).live[i] ?? null);
    // Erster 180er: melden ihn zwei Geräte gleichzeitig, zählt der frühere
    const e = mein.e180 || null, f = fremd.e180 || null;
    if (!eq(e, basis.e180 || null)) out.e180 = e && f && !basis.e180 && f.t < e.t ? clone(f) : clone(e);
    out.seit = { ...mein.seit, ...fremd.seit };
    out.rev = Math.max(mein.rev, fremd.rev) + 1;
    return fill(out);
  };
  // Wie merge, aber für Geräte mit Turnier-Code: Es gilt der fremde Stand, ergänzt um eigene neue Resultate und den ersten 180er.
  // null heisst: nichts mehr zu speichern
  const ergaenze = (basis, mein, fremd) => {
    if (mein.tid !== fremd.tid || mein.phase !== fremd.phase) return null;
    const out = clone(fremd); let neu = false;
    for (const k in mein.res) if (!basis.res[k] && !fremd.res[k] && fremd.live.includes(k)) { out.res[k] = clone(mein.res[k]); delete out.hold[k]; neu = true; }
    if (mein.e180 && !basis.e180 && !fremd.e180) { out.e180 = clone(mein.e180); neu = true; }
    if (!mein.e180 && basis.e180 && fremd.e180) { out.e180 = null; neu = true; }
    if (!neu) return null;
    out.rev = Math.max(mein.rev, fremd.rev) + 1;
    return fill(out);
  };
  const estimate = (n, c, x = 0) => {
    const gr = sizes(n, c.groups);
    const games = gr.reduce((s, x) => s + x * (x - 1) / 2, 0), max = Math.max(...gr), rounds = max % 2 ? max : max - 1;
    const legs = b => b === 1 ? 1 : b === 3 ? 2.5 : 4;
    let t = Math.max(Math.ceil(games / c.boards), rounds) * legs(c.grpBest), koGames = c.ko - 1 + (c.bronze && c.ko > 2 ? 1 : 0);
    for (let k = c.ko / 2; k >= 1; k /= 2) t += Math.ceil(k / c.boards) * legs(c.koBest);
    const xGames = x * (x - 1) / 2; if (x) t = Math.max(t + Math.ceil(xGames / c.boards) * legs(c.grpBest), (x % 2 ? x : x - 1) * legs(c.grpBest));
    return { games, koGames, xGames, minutes: Math.round(t * c.min / 5) * 5, sizes: gr };
  };
  // Stände können von Veranstaltern stammen: Freier Text ist nur bei Namen und Angaben erlaubt, alles andere muss harmlos sein
  const sauber = s => {
    const E = empty(), harmlos = x => /^[\w:.-]{0,60}$/.test(x);
    const geh = (x, p) => {
      if (typeof x === 'string') return p === 'name' || /^info\.\w+$/.test(p) || /^players\.\d+\.n$/.test(p) || harmlos(x) ? x : '';
      if (Array.isArray(x)) return x.map((y, i) => geh(y, p + '.' + i));
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).filter(([k]) => harmlos(k) && k !== '__proto__').map(([k, y]) => [k, geh(y, p ? p + '.' + k : k)]));
      return x;
    };
    const o = geh(s && typeof s === 'object' && !Array.isArray(s) ? s : {}, ''), art = x => Array.isArray(x) ? 'liste' : x === null ? 'null' : typeof x;
    for (const k in E) if (k !== 'e180' && art(o[k]) !== art(E[k])) o[k] = E[k];
    for (const k in DEF) if (typeof o.cfg[k] !== typeof DEF[k]) o.cfg[k] = DEF[k];
    if (!['setup', 'group', 'ko'].includes(o.phase)) o.phase = 'setup';
    o.players = o.players.filter(x => x && typeof x.id === 'string'); o.groups = o.groups.filter(Array.isArray);
    if (o.e180 && typeof o.e180 !== 'object') o.e180 = null;
    if (o.info !== undefined && art(o.info) !== 'object') o.info = {};
    return o;
  };
  return { clone, empty, sauber, suggest, fair, model, matches, table, ranking, preview, open, fill, start, startKo, add, bull, merge, ergaenze, estimate, letter, zahl, gruppe, roundName };
})();
if (typeof module !== 'undefined') module.exports = T;
