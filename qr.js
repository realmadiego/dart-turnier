/* QR-Code als SVG: Byte-Modus, Fehlerkorrektur M, Versionen 1 bis 10 (bis 213 Zeichen). */
const QR = (() => {
  // je Version: Korrekturbytes pro Block, dann [Anzahl Blöcke, Datenbytes]
  const V = [, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  const AUS = [, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const E = [], L = []; for (let i = 0, x = 1; i < 255; i++) { E[i] = x; L[x] = i; x <<= 1; if (x > 255) x ^= 285; }
  const mul = (a, b) => a && b ? E[(L[a] + L[b]) % 255] : 0;
  const korrektur = (d, n) => {
    let g = [1]; for (let i = 0; i < n; i++) { const h = [...g, 0]; g.forEach((c, j) => { h[j + 1] ^= mul(c, E[i]); }); g = h; }
    const r = [...d, ...Array(n).fill(0)];
    for (let i = 0; i < d.length; i++) { const f = r[i]; g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
    return r.slice(d.length);
  };
  const MASKE = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + (c / 3 | 0)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  const matrix = text => {
    const b = [...new TextEncoder().encode(text)];
    let v = 1, cap; for (; v <= 10; v++) { cap = V[v].slice(1).reduce((s, [n, k]) => s + n * k, 0); if (b.length + (v > 9 ? 3 : 2) <= cap) break; }
    if (v > 10) return null;
    const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
    put(4, 4); put(b.length, v > 9 ? 16 : 8); b.forEach(x => put(x, 8)); put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 236; data.length < cap; p ^= 236 ^ 17) data.push(p);
    const bl = []; let o = 0; V[v].slice(1).forEach(([n, k]) => { while (n--) { bl.push(data.slice(o, o + k)); o += k; } });
    const ec = bl.map(d => korrektur(d, V[v][0])), out = [];
    for (let i = 0; i < bl.at(-1).length; i++) bl.forEach(d => { if (i < d.length) out.push(d[i]); });
    for (let i = 0; i < V[v][0]; i++) ec.forEach(d => out.push(d[i]));
    const s = 17 + 4 * v, M = Array.from({ length: s }, () => Array(s).fill(null)), F = M.map(r => r.map(() => false));
    const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < s && c < s) { M[r][c] = +!!x; F[r][c] = true; } };
    [[3, 3], [3, s - 4], [s - 4, 3]].forEach(([r, c]) => { for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); set(r + i, c + j, d !== 2 && d !== 4); } });
    for (let i = 8; i < s - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    AUS[v].forEach(r => AUS[v].forEach(c => { if (F[r][c] && !(r === 6 || c === 6) || r < 9 && c < 9 || r < 9 && c > s - 10 || r > s - 10 && c < 9) return; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); }));
    if (v > 6) { let x = v; for (let i = 0; i < 12; i++) x = x << 1 ^ (x >> 11) * 0x1f25; x |= v << 12; for (let i = 0; i < 18; i++) { const q = x >> i & 1, a = s - 11 + i % 3, c = i / 3 | 0; set(a, c, q); set(c, a, q); } }
    const format = m => {
      let x = m; for (let i = 0; i < 10; i++) x = x << 1 ^ (x >> 9) * 0x537; x = (m << 10 | x) ^ 0x5412; const q = i => x >> i & 1;
      for (let i = 0; i < 6; i++) set(i, 8, q(i)); set(7, 8, q(6)); set(8, 8, q(7)); set(8, 7, q(8)); for (let i = 9; i < 15; i++) set(8, 14 - i, q(i));
      for (let i = 0; i < 8; i++) set(8, s - 1 - i, q(i)); for (let i = 8; i < 15; i++) set(s - 15 + i, 8, q(i)); set(s - 8, 8, 1);
    };
    format(0); let k = 0;
    for (let c = s - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < s; i++) for (const x of [c, c - 1]) { const r = (c + 1 & 2) ? i : s - 1 - i; if (!F[r][x]) { M[r][x] = k < out.length * 8 ? out[k >> 3] >> 7 - k % 8 & 1 : 0; k++; } } }
    const mask = m => M.forEach((r, i) => r.forEach((_, j) => { if (!F[i][j] && MASKE[m](i, j) === 0) M[i][j] ^= 1; }));
    const strafe = () => {
      let p = 0, dunkel = 0; const zeilen = [...M, ...M.map((_, i) => M.map(r => r[i]))];
      zeilen.forEach(z => { const t = z.join(''); (t.match(/0{5,}|1{5,}/g) || []).forEach(x => { p += x.length - 2; }); for (const f of ['10111010000', '00001011101']) for (let i = t.indexOf(f); i >= 0; i = t.indexOf(f, i + 1)) p += 40; });
      for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) { dunkel += M[i][j]; if (i && j && M[i][j] === M[i - 1][j] && M[i][j] === M[i][j - 1] && M[i][j] === M[i - 1][j - 1]) p += 3; }
      return p + Math.floor(Math.abs(dunkel * 20 - s * s * 10) / (s * s)) * 10;
    };
    let best = 0, min = Infinity; for (let m = 0; m < 8; m++) { mask(m); format(m); const p = strafe(); if (p < min) { min = p; best = m; } mask(m); }
    mask(best); format(best); return M;
  };
  const svg = (text, titel) => { const M = matrix(text); if (!M) return ''; const n = M.length + 8;
    return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="${titel}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#111214" d="${M.map((r, i) => r.map((x, j) => x ? `M${j + 4} ${i + 4}h1v1h-1z` : '').join('')).join('')}"/></svg>`; };
  return { matrix, svg };
})();
if (typeof module !== 'undefined') module.exports = QR;
