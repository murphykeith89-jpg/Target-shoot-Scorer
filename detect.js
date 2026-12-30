// Target reading: finds aiming marks and shot holes in a photo, and scores shots.
// A bull is an affine map from target millimetres to photo pixels:
//   px = cx + ux*X + vx*Y ,  py = cy + uy*X + vy*Y
const Detect = (() => {
  const grey = img => {
    const g = new Float32Array(img.width * img.height), d = img.data;
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2];
    return g;
  };

  function shrink(g, w, h, max) {
    const f = Math.max(1, Math.max(w, h) / max), W = Math.floor(w / f), H = Math.floor(h / f), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * f), x1 = Math.max(x0 + 1, Math.floor((x + 1) * f)), y0 = Math.floor(y * f), y1 = Math.max(y0 + 1, Math.floor((y + 1) * f));
      let s = 0, n = 0;
      for (let b = y0; b < y1 && b < h; b++) for (let a = x0; a < x1 && a < w; a++) { s += g[b * w + a]; n++; }
      o[y * W + x] = s / n;
    }
    return { g: o, W, H, f };
  }

  // Grow (v=1) or shrink (v=0) a mask by r pixels, one axis at a time.
  function morph(m, W, H, r, v) {
    for (const [sx, sy] of [[1, 0], [0, 1]]) {
      const o = new Uint8Array(m.length).fill(1 - v);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x] === v)
        for (let k = -r; k <= r; k++) {
          const a = x + k * sx, b = y + k * sy;
          if (a >= 0 && b >= 0 && a < W && b < H) o[b * W + a] = v;
        }
      m = o;
    }
    return m;
  }

  function blobs(m, W, H) {
    const seen = new Uint8Array(m.length), out = [], st = [];
    const min = Math.min(W, H);
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || seen[i]) continue;
      const lo = new Map(), hi = new Map(); let n = 0, edge = false;
      st.push(i); seen[i] = 1;
      while (st.length) {
        const p = st.pop(), x = p % W, y = (p - x) / W; n++;
        if (!x || !y || x === W - 1 || y === H - 1) edge = true;
        if (!(lo.get(y) <= x)) lo.set(y, x);
        if (!(hi.get(y) >= x)) hi.set(y, x);
        if (x && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
        if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
        if (y && m[p - W] && !seen[p - W]) { seen[p - W] = 1; st.push(p - W); }
        if (y < H - 1 && m[p + W] && !seen[p + W]) { seen[p + W] = 1; st.push(p + W); }
      }
      if (edge || lo.size < min * .035) continue;
      // Moments of the outline filled row by row, so rings and holes inside don't matter.
      let A = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
      for (const [y, a] of lo) for (let x = a; x <= hi.get(y); x++) { A++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; }
      const cx = sx / A, cy = sy / A; xx = xx / A - cx * cx; yy = yy / A - cy * cy; xy = xy / A - cx * cy;
      const det = xx * yy - xy * xy; if (det <= 0) continue;
      const s = Math.sqrt(det), t = Math.sqrt(xx + yy + 2 * s);
      // 2*sqrt(covariance) maps the unit circle to the ellipse edge
      const a = 2 * (xx + s) / t, b = 2 * xy / t, c = 2 * (yy + s) / t;
      const m1 = (a + c) / 2, m2 = Math.hypot((a - c) / 2, b), ratio = (m1 - m2) / (m1 + m2);
      if (ratio < .6 || n / A < .4) continue;
      let hit = 0; const D = a * c - b * b;
      for (const [y, l] of lo) for (let x = l; x <= hi.get(y); x++) {
        const X = x - cx, Y = y - cy, p = (c * X - b * Y) / D, q = (a * Y - b * X) / D;
        if (p * p + q * q <= 1.02) hit++;
      }
      if (hit / A < .95) continue;
      out.push({ cx, cy, a, b, c, size: Math.sqrt(D), A });
    }
    return out;
  }

  function solve(M, v) {
    const n = v.length;
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      [M[i], M[p]] = [M[p], M[i]]; [v[i], v[p]] = [v[p], v[i]];
      if (Math.abs(M[i][i]) < 1e-9) return null;
      for (let r = 0; r < n; r++) if (r !== i) {
        const f = M[r][i] / M[i][i];
        for (let k = i; k < n; k++) M[r][k] -= f * M[i][k];
        v[r] -= f * v[i];
      }
    }
    return v.map((x, i) => x / M[i][i]);
  }

  // Slide the outline onto the black/white edge at full resolution, ignoring torn parts.
  function refine(g, w, h, e) {
    const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 255 : g[y * w + x]; };
    for (let pass = 0; pass < 3; pass++) {
      let P = [];
      for (let k = 0; k < 120; k++) {
        const th = k * Math.PI / 60, c = Math.cos(th), s = Math.sin(th), line = [];
        for (let t = .74; t < 1.26; t += .01) line.push(at(e.cx + t * (e.a * c + e.b * s), e.cy + t * (e.b * c + e.c * s)));
        let best = 0, bi = -1;
        for (let i = 7; i < line.length - 7; i++) {
          let d = 0; for (let j = 1; j < 7; j++) d += line[i + j] - line[i - j];
          if (d > best) { best = d; bi = i; }
        }
        if (bi > 0 && best > 6 * 25) P.push([th, .74 + bi * .01]);
      }
      let q = null;
      for (let it = 0; it < 4 && P.length > 30; it++) {
        const M = [...Array(5)].map(() => Array(5).fill(0)), v = Array(5).fill(0);
        const B = th => [1, Math.cos(th), Math.sin(th), Math.cos(2 * th), Math.sin(2 * th)];
        for (const [th, t] of P) { const b = B(th); for (let i = 0; i < 5; i++) { v[i] += b[i] * t; for (let j = 0; j < 5; j++) M[i][j] += b[i] * b[j]; } }
        q = solve(M, v); if (!q) break;
        const res = P.map(([th, t]) => Math.abs(B(th).reduce((s, b, i) => s + b * q[i], 0) - t));
        const med = [...res].sort((a, b) => a - b)[res.length >> 1], lim = Math.max(.012, 3 * med);
        const next = P.filter((_, i) => res[i] <= lim);
        if (next.length === P.length) break; P = next;
      }
      if (!q) return e;
      const [r, p, s, c2, s2] = q, { a, b, c } = e;
      const m11 = r + c2, m12 = s2, m22 = r - c2;
      const A = a * m11 + b * m12, B1 = a * m12 + b * m22, B2 = b * m11 + c * m12, C = b * m12 + c * m22;
      e = { ...e, cx: e.cx + a * p + b * s, cy: e.cy + b * p + c * s, a: A, b: (B1 + B2) / 2, c: C };
    }
    return e;
  }

  // Typical step from just inside to just outside an outline. Near zero for a thin printed ring.
  function edge(g, w, h, e) {
    const at = (c, s, t) => { const x = Math.round(e.cx + t * (e.a * c + e.b * s)), y = Math.round(e.cy + t * (e.b * c + e.c * s)); return x < 0 || y < 0 || x >= w || y >= h ? 0 : g[y * w + x]; };
    const v = [];
    for (let k = 0; k < 48; k++) { const c = Math.cos(k * Math.PI / 24), s = Math.sin(k * Math.PI / 24); let d = 0; for (const t of [.06, .08, .1, .12]) d += at(c, s, 1 + t) - at(c, s, 1 - t); v.push(d / 4); }
    return v.sort((a, b) => a - b)[24];
  }

  function findBulls(img, card) {
    const w = img.width, h = img.height, G = grey(img), S = shrink(G, w, h, 800);
    const sorted = Float32Array.from(S.g).sort(), top = sorted[Math.floor(sorted.length * .9)];
    let best = [], bestV = 0;
    for (const f of [.3, .4, .5, .6, .7]) for (const r of [1, 3]) {
      let m = new Uint8Array(S.g.length); for (let i = 0; i < m.length; i++) m[i] = S.g[i] < top * f ? 1 : 0;
      m = morph(morph(m, S.W, S.H, r, 1), S.W, S.H, r, 0);
      const c = blobs(m, S.W, S.H).filter(b => edge(S.g, S.W, S.H, b) > top * .3);
      for (const ref of c) {
        const grp = c.filter(b => b.size > ref.size * .8 && b.size < ref.size * 1.25), v = grp.reduce((s, b) => s + b.A, 0);
        if (v > bestV * 1.03) { bestV = v; best = grp; }
      }
    }
    const R = card.black / 2;
    const out = best.map(b => {
      const e = refine(G, w, h, { cx: (b.cx + .5) * S.f - .5, cy: (b.cy + .5) * S.f - .5, a: b.a * S.f, b: b.b * S.f, c: b.c * S.f });
      return { cx: e.cx, cy: e.cy, ux: e.a / R, uy: e.b / R, vx: e.b / R, vy: e.c / R };
    });
    // reading order: rows, then left to right
    const H = best.length ? Math.max(...best.map(b => b.size)) * S.f : 1;
    out.sort((a, b) => a.cy - b.cy); let row = 0, y0 = out[0]?.cy;
    const rows = out.map(b => { if (b.cy - y0 > H) { row++; y0 = b.cy; } return [row, b]; });
    return rows.sort((a, b) => a[0] - b[0] || a[1].cx - b[1].cx).map(r => r[1]);
  }

  const toMM = (b, x, y) => {
    const D = b.ux * b.vy - b.uy * b.vx, X = x - b.cx, Y = y - b.cy;
    return [(b.vy * X - b.vx * Y) / D, (b.ux * Y - b.uy * X) / D];
  };
  const toPx = (b, X, Y) => [b.cx + b.ux * X + b.vx * Y, b.cy + b.uy * X + b.vy * Y];

  const step = c => c.top === c.low ? 0 : (c.dLow - c.dTop) / (c.top - c.low);
  const ringR = (c, v) => (c.dTop + (c.top - v) * step(c)) / 2;

  function findShots(img, bull, card, others = []) {
    const { width: w, height: h, data: d } = img, hole = card.hole;
    let R = ringR(card, card.low) + hole * .6;
    for (const o of others) { const [x, y] = toMM(bull, o.cx, o.cy); R = Math.min(R, Math.hypot(x, y) / 2); }
    let s = 20 / hole; if (2 * R * s > 900) s = 900 / (2 * R);
    const N = Math.ceil(2 * R * s), px = new Uint8Array(N * N * 3), rad = new Int16Array(N * N).fill(-1);
    const bins = Math.ceil(R * s) + 2, hist = new Uint32Array(bins * 3 * 64);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = (x + .5) / s - R, Y = (y + .5) / s - R, r = Math.hypot(X, Y); if (r > R) continue;
      const [a, b] = toPx(bull, X, Y), x0 = Math.floor(a), y0 = Math.floor(b); if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
      const fx = a - x0, fy = b - y0, i = (y0 * w + x0) * 4, k = y * N + x, q = rad[k] = Math.floor(r * s);
      for (let c = 0; c < 3; c++) {
        const v = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[i + w * 4 + c] * (1 - fx) + d[i + w * 4 + 4 + c] * fx) * fy;
        px[k * 3 + c] = v; hist[(q * 3 + c) * 64 + (v >> 2)]++;
      }
    }
    const med = (from, to, c) => {
      let n = 0, t = 0; const H = new Uint32Array(64);
      for (let q = Math.max(0, from); q < Math.min(bins, to); q++) for (let j = 0; j < 64; j++) { const v = hist[(q * 3 + c) * 64 + j]; H[j] += v; n += v; }
      if (!n) return null;
      for (let j = 0; j < 64; j++) if ((t += H[j]) * 2 >= n) return j * 4 + 2;
    };
    const bR = card.black / 2, ch = [0, 1, 2];
    const black = ch.map(c => med(Math.floor(Math.min(hole, bR * .5) * s), Math.floor(bR * .96 * s), c) ?? 40);
    const paper = ch.map(c => med(Math.floor(bR * 1.08 * s), bins, c) ?? 225);
    const con = Math.max(40, ...ch.map(c => paper[c] - black[c]));
    // What an unshot card looks like at each radius: rings are concentric, so the median hides holes.
    // Near the middle one hole can cover everything, so use the card's own colour there.
    const exp = []; for (let q = 0; q < bins; q++) exp.push(q < hole * .9 * s ? (q < (card.dot || 0) / 2 * s ? paper : black) : ch.map(c => med(q - 1, q + 2, c) ?? paper[c]));
    const W = new Float32Array(N * N);
    for (let k = 0; k < W.length; k++) if (rad[k] >= 0) {
      const e = exp[rad[k]]; let m = 0; for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(px[k * 3 + c] - e[c]));
      W[k] = Math.min(1, Math.max(0, (m / con - .15) / .3));
    }
    const kr = hole * .55 * s, K = []; let tot = 0;
    for (let y = -Math.ceil(kr); y <= kr; y++) for (let x = -Math.ceil(kr); x <= kr; x++) { const v = 1 - (x * x + y * y) / (kr * kr); if (v > 0) { K.push([x, y, v]); tot += v; } }
    const val = (x, y) => { let t = 0; for (const [a, b, v] of K) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N) t += v * W[Y * N + X]; } return t / tot; };
    const M = new Float32Array(N * N), st = 2;
    const scan = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) M[y * N + x] = rad[y * N + x] < 0 ? 0 : val(x, y); };
    scan(0, N, 0, N);
    const out = [], cap = card.perBull || 10;
    while (out.length < cap) {
      let m = 0, p = 0; for (let y = 0; y < N; y += st) for (let x = 0; x < N; x += st) if (M[y * N + x] > m) { m = M[y * N + x]; p = y * N + x; }
      if (m < .5) break;
      let bx = p % N, by = Math.floor(p / N);
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) { const v = val(p % N + a, Math.floor(p / N) + b); if (v > m) { m = v; bx = p % N + a; by = Math.floor(p / N) + b; } }
      const [x, y] = toPx(bull, (bx + .5) / s - R, (by + .5) / s - R);
      out.push({ x, y });
      const rr = hole * .53 * s, c = Math.ceil(rr);
      for (let b = -c; b <= c; b++) for (let a = -c; a <= c; a++) if (a * a + b * b <= rr * rr) { const X = bx + a, Y = by + b; if (X >= 0 && Y >= 0 && X < N && Y < N) W[Y * N + X] = 0; }
      const z = 2 * c + 2, ev = v => Math.max(0, v) & ~1;
      scan(ev(bx - z), Math.min(N, bx + z), ev(by - z), Math.min(N, by + z));
    }
    return out;
  }

  // Score one shot. rule: 'in' = touching a line earns the higher ring, 'out' = must be wholly inside, 'mid' = centre of hole.
  function score(card, bull, x, y) {
    const [X, Y] = toMM(bull, x, y), d = Math.hypot(X, Y), k = card.rule === 'in' ? -1 : card.rule === 'out' ? 1 : 0;
    const e = d + k * card.hole / 2, px = Math.sqrt(Math.abs(bull.ux * bull.vy - bull.uy * bull.vx));
    let v = 0, near = Infinity;
    for (let r = card.low; r <= card.top; r++) { const R = ringR(card, r); if (e <= R) v = r; near = Math.min(near, Math.abs(e - R)); }
    return { v, x: !!card.inner && e <= card.inner / 2, close: near < Math.max(step(card) * .05, 1.2 / px), d };
  }
  return { findBulls, findShots, score, toMM, toPx, ringR };
})();
