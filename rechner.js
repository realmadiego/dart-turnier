/* Dart-Rechner ohne Oberfläche. Der Spielstand wird immer aus der Liste aller Eingaben neu berechnet,
   darum ist «Zurück» einfach das Entfernen der letzten Eingabe.
   Eingaben: {v, m} = ein Dart (Feld 0–20 oder 25, Faktor 1–3), {s} = ganze Aufnahme, {b: 1} = Aufnahme überworfen */
const Rechner = (() => {
  const spiel = ({ best, dbl, start }, liste) => {
    const s = { rest: [501, 501], legs: [0, 0], an: start, darts: [], punkte: [0, 0], n: [0, 0], letzte: [null, null], sieger: null, neuesLeg: false, max: [0, 0] };
    let beginnt = start, vor = 501;
    for (const t of liste) {
      if (s.sieger !== null) break;
      const p = s.an, ganz = !('v' in t), wert = t.b ? 0 : ganz ? t.s : t.v * t.m, nach = s.rest[p] - wert;
      if (!s.darts.length) vor = s.rest[p];
      s.neuesLeg = false; s.darts.push(t); s.n[p] += ganz ? 3 : 1;
      const aus = !t.b && nach === 0 && (!dbl || ganz || t.m === 2), ueber = !!t.b || nach < 0 || (dbl && nach < 2 && !aus);
      if (ueber) { s.punkte[p] -= vor - s.rest[p]; s.rest[p] = vor; } else { s.rest[p] = nach; s.punkte[p] += wert; }
      if (ueber || aus || ganz || s.darts.length === 3) {
        s.letzte[p] = ueber ? 'überworfen' : vor - s.rest[p]; s.darts = []; s.an = 1 - p;
        if (s.letzte[p] === 180) s.max[p]++; // Anzahl 180er
        if (aus) {
          s.legs[p]++;
          if (s.legs[p] === (best + 1) / 2) { s.sieger = p; s.an = p; }
          else { beginnt = 1 - beginnt; s.an = beginnt; s.rest = [501, 501]; s.letzte = [null, null]; s.neuesLeg = true; }
        }
      }
    }
    s.schnitt = s.n.map((n, i) => n ? s.punkte[i] / n * 3 : 0);
    return s;
  };
  const name = (v, m) => v === 25 ? (m === 2 ? 'Bull' : '25') : v === 0 ? '0' : ['', '', 'D', 'T'][m] + v;
  const reihe = (m, l) => l.map(v => [name(v, m), v * m]), ab = [...Array(20)].map((_, i) => 20 - i);
  const D = [...reihe(2, [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1]), ['Bull', 50]];
  const E = [...reihe(1, ab), ['25', 25]], TR = reihe(3, ab), ALLE = [...TR, ['Bull', 50], ...E, ...D], merk = {};
  // Vorschlag, wie der Rest mit höchstens n Darts zu schaffen ist
  const weg = (rest, n, dbl) => merk[[rest, n, dbl]] ??= (() => {
    const letzter = dbl ? D : [...E, ...D, ...TR], such = (r, k) => { if (k === 1) { const x = letzter.find(x => x[1] === r); return x ? [x[0]] : null; } for (const [t, w] of ALLE) if (w < r) { const z = such(r - w, k - 1); if (z) return [t, ...z]; } return null; };
    if (rest > 180 || rest < 1) return []; for (let k = 1; k <= n; k++) { const z = such(rest, k); if (z) return z; } return [];
  })();
  // Prüft eine ganze Aufnahme; leerer Text heisst gültig
  const pruefe = (w, rest, dbl) => !Number.isInteger(w) || w < 0 || w > 180 || [163, 166, 169, 172, 173, 175, 176, 178, 179].includes(w) ? 'Mit drei Darts sind das keine möglichen Punkte.' : w === rest && !weg(rest, 3, dbl).length ? `${rest} lässt sich nicht mit drei Darts ${dbl ? 'und einem Double ' : ''}beenden.` : '';
  return { spiel, name, weg, pruefe };
})();
if (typeof module !== 'undefined') module.exports = Rechner;
