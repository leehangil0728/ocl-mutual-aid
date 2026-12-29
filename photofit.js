/* 전경사진 두 장을 자동으로 맞춤. 도로·건물처럼 두 사진에 똑같이 있는 곳을 찾아, 옛 사진의 자리가 새 사진의 어디인지 계산함.
   계산은 이 기기에서만 하고 사진을 밖으로 보내지 않음. 화면이 멈추지 않게 뒤에서(Worker) 돌림.
   PhotoFit(옛 사진 주소, 새 사진 주소) → { h, n, rate } 또는 null(믿을 만큼 맞지 않음). h: 가로·세로 0~1 자리를 0~1 자리로 바꾸는 3×3 */
'use strict';
if (typeof document !== 'undefined') {
  window.PhotoFit = async (a, b) => {
    const load = src => new Promise((res, rej) => {
      const i = new Image(); i.onerror = () => rej(new Error('사진을 열 수 없음'));
      i.onload = () => { const z = Math.min(1, 900 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * z); c.height = Math.round(i.naturalHeight * z); const g = c.getContext('2d'); g.drawImage(i, 0, 0, c.width, c.height); res(g.getImageData(0, 0, c.width, c.height)); };
      i.src = src;
    });
    const p = await Promise.all([load(a), load(b)]), w = new Worker('photofit.js');
    try { return await new Promise((res, rej) => { const t = setTimeout(() => res(null), 90000); w.onmessage = e => { clearTimeout(t); res(e.data); }; w.onerror = e => { clearTimeout(t); rej(new Error(e.message || '맞추기 오류')); }; w.postMessage(p.map(x => ({ w: x.width, h: x.height, d: x.data }))); }); } finally { w.terminate(); }
  };
} else {
  onmessage = e => { postMessage(run(...e.data.map(gray))); };

  function gray(p) { const g = new Float32Array(p.w * p.h); for (let i = 0; i < g.length; i++) g[i] = .3 * p.d[i * 4] + .59 * p.d[i * 4 + 1] + .11 * p.d[i * 4 + 2]; return { w: p.w, h: p.h, g }; }
  function blur(m, s) {
    const r = Math.ceil(s * 2.5), k = []; let t = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * s * s)); k.push(v); t += v; }
    const { w, h, g } = m, a = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * g[y * w + Math.min(w - 1, Math.max(0, x + i))]; a[y * w + x] = v / t; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * a[Math.min(h - 1, Math.max(0, y + i)) * w + x]; o[y * w + x] = v / t; }
    return { w, h, g: o };
  }
  const val = (m, x, y) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= m.w - 1 || j >= m.h - 1) return NaN; const a = x - i, b = y - j, p = j * m.w + i, g = m.g; return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + m.w] * (1 - a) + g[p + m.w + 1] * a) * b; };
  function shrink(m, z) {   // z<1. 줄이기 전에 흐리게 해서 계단 무늬를 막음
    const s = blur(m, .5 / z), w = Math.round(m.w * z), h = Math.round(m.h * z), g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = val(s, Math.min(m.w - 1.01, (x + .5) / z - .5), Math.min(m.h - 1.01, (y + .5) / z - .5));
    return { w, h, g };
  }

  /* 눈에 띄는 점과 그 둘레 모양(방향·크기가 달라도 비교할 수 있는 128개 숫자) */
  function points(img) {
    const out = [];
    for (let l = 0; l < 7; l++) {
      const z = Math.pow(1.26, -l), m = l ? shrink(img, z) : img, A = blur(m, 1.3), B = blur(m, 2.1), { w, h } = m, D = new Float32Array(w * h); if (Math.min(w, h) < 60) break;
      for (let i = 0; i < D.length; i++) D[i] = A.g[i] - B.g[i];
      const c = [];
      for (let y = 12; y < h - 12; y++) for (let x = 12; x < w - 12; x++) {
        const p = y * w + x, v = D[p], q = Math.abs(v); if (q < 1) continue;
        let top = true; for (let j = -1; j <= 1 && top; j++) for (let i = -1; i <= 1; i++) if ((i || j) && (v > 0 ? D[p + j * w + i] >= v : D[p + j * w + i] <= v)) { top = false; break; }
        if (!top) continue;
        const xx = D[p + 1] + D[p - 1] - 2 * v, yy = D[p + w] + D[p - w] - 2 * v, xy = (D[p + w + 1] - D[p + w - 1] - D[p - w + 1] + D[p - w - 1]) / 4, det = xx * yy - xy * xy, tr = xx + yy;
        if (det <= 0 || tr * tr / det > 12) continue;   // 긴 선 위의 점은 자리가 미끄러져 뺌
        c.push([q, x, y]);
      }
      /* 한곳에 몰리지 않게 칸마다 고르게 뽑음 */
      const cell = {}, cap = 3; c.sort((a, b) => b[0] - a[0]);
      for (const [, x, y] of c) { const k = Math.floor(x / 40) + ',' + Math.floor(y / 40); if ((cell[k] = (cell[k] || 0) + 1) > cap) continue; describe(A, x, y, z, out); }
    }
    return out;
  }
  function describe(m, x, y, z, out) {
    const { w, g } = m, H = new Float32Array(36);
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { if (i * i + j * j > 50) continue; const p = (y + j) * w + x + i, a = g[p + 1] - g[p - 1], b = g[p + w] - g[p - w]; H[Math.floor((Math.atan2(b, a) / Math.PI + 1) * 18) % 36] += Math.hypot(a, b) * Math.exp(-(i * i + j * j) / 32); }
    const S = H.map((_, i) => (H[(i + 35) % 36] + 2 * H[i] + H[(i + 1) % 36])), mx = Math.max(...S);
    for (let k = 0, n = 0; k < 36 && n < 2; k++) {
      if (S[k] < mx * .85 || S[k] < S[(k + 35) % 36] || S[k] <= S[(k + 1) % 36]) continue; n++;
      const t = (k + .5) / 18 * Math.PI - Math.PI, c = Math.cos(t), s = Math.sin(t), d = new Float32Array(128); let bad = false;
      for (let j = 0; j < 16 && !bad; j++) for (let i = 0; i < 16; i++) {
        const u = (i - 7.5) * 1.25, v = (j - 7.5) * 1.25, X = x + c * u - s * v, Y = y + s * u + c * v, a = val(m, X + 1, Y) - val(m, X - 1, Y), b = val(m, X, Y + 1) - val(m, X, Y - 1);
        if (!(a === a && b === b)) { bad = true; break; }
        const r = Math.hypot(a, b) * Math.exp(-(u * u + v * v) / 200), o = ((Math.atan2(b, a) - t) / Math.PI * 4 + 16) % 8, o0 = Math.floor(o), f = o - o0, fx = (i - 1.5) / 4, fy = (j - 1.5) / 4, x0 = Math.floor(fx), y0 = Math.floor(fy);
        for (let q = 0; q < 2; q++) for (let e = 0; e < 2; e++) { const cx = x0 + e, cy = y0 + q; if (cx < 0 || cy < 0 || cx > 3 || cy > 3) continue; const k2 = r * (e ? fx - x0 : 1 - fx + x0) * (q ? fy - y0 : 1 - fy + y0), at = (cy * 4 + cx) * 8; d[at + o0 % 8] += k2 * (1 - f); d[at + (o0 + 1) % 8] += k2 * f; }
      }
      if (bad) continue;
      let sum = 1e-6; for (const v of d) sum += v; for (let i = 0; i < 128; i++) d[i] = Math.sqrt(d[i] / sum);
      out.push({ x: (x + .5) / z - .5, y: (y + .5) / z - .5, s: 1 / z, t, d });
    }
  }
  function match(A, B) {
    const out = [];
    for (const a of A) {
      let b1 = -1, i1 = null, b2 = -1; const d = a.d;
      for (const b of B) { const e = b.d; let v = 0; for (let i = 0; i < 128; i += 4) v += d[i] * e[i] + d[i + 1] * e[i + 1] + d[i + 2] * e[i + 2] + d[i + 3] * e[i + 3]; if (v > b1) { if (i1 && Math.hypot(i1.x - b.x, i1.y - b.y) > 8) b2 = b1; b1 = v; i1 = b; } else if (v > b2 && Math.hypot(i1.x - b.x, i1.y - b.y) > 8) b2 = v; }
      const r = Math.sqrt((1 - b1) / Math.max(1e-9, 1 - b2)); if (r < .9) out.push({ a, b: i1, r });
    }
    return out.sort((p, q) => p.r - q.r).slice(0, 700);
  }

  const go = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  /* 점 짝들에 가장 잘 맞는 변환. aff면 기울기까지만(원근 없음) */
  function fit(P, aff) {
    const n = aff ? 6 : 8, M = Array.from({ length: n }, () => new Float64Array(n + 1)), k = 450;
    const put = (r, v) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += r[i] * r[j]; M[i][n] += r[i] * v; } };
    for (const [x0, y0, u0, v0] of P) { const x = x0 / k - 1, y = y0 / k - 1, u = u0 / k - 1, v = v0 / k - 1; put([x, y, 1, 0, 0, 0, -u * x, -u * y], u); put([0, 0, 0, x, y, 1, -v * x, -v * y], v); }
    for (let c = 0; c < n; c++) { let p = c; for (let r = c; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;[M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return null; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; } }
    const h = M.map((r, i) => r[n] / r[i]); if (aff) h.push(0, 0); h.push(1);
    return mul([k, 0, k, 0, k, k, 0, 0, 1], mul(h, [1 / k, 0, -1, 0, 1 / k, -1, 0, 0, 1]));
  }
  const mul = (a, b) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => { const r = Math.floor(i / 3) * 3, c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
  const err = (h, [x, y, u, v]) => { const q = go(h, x, y); return Math.hypot(q[0] - u, q[1] - v); };
  let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  /* 엉뚱한 짝을 걸러 내며 맞춤 */
  function robust(P, tol, turns = 400) {
    if (P.length < 8) return null; let best = [];
    for (let i = 0; i < turns; i++) { const s = [0, 1, 2, 3].map(() => P[rnd(P.length)]); if (new Set(s).size < 4) continue; const h = fit(s, false); if (!h) continue; const q = P.filter(p => err(h, p) < tol); if (q.length > best.length) best = q; }
    let h = null; for (let i = 0; i < 4 && best.length >= 8; i++) { h = fit(best, false); if (!h) return null; best = P.filter(p => err(h, p) < tol); }
    return h && best.length >= 8 ? { h, n: best.length, in: best } : null;
  }
  /* 지금 짐작한 자리 둘레 r칸을 뒤져 같은 무늬가 정확히 어디인지 찾음 */
  function search(A, B, h, spots, r, half) {
    const out = []; let tried = 0;
    for (const [x, y] of spots) {
      const [u, v] = go(h, x, y); if (!(u > half + r + 1 && v > half + r + 1 && u < B.w - half - r - 2 && v < B.h - half - r - 2)) continue;
      const [ax, ay] = go(h, x + 1, y), [bx, by] = go(h, x, y + 1), a = ax - u, b = bx - u, c = ay - v, d = by - v, det = a * d - b * c; if (Math.abs(det) < 1e-6) continue;
      const T = []; let m = 0, s = 0; for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) { const q = val(A, x + (d * i - b * j) / det, y + (-c * i + a * j) / det); T.push(q); m += q; } if (m !== m) continue;
      m /= T.length; for (let i = 0; i < T.length; i++) { T[i] -= m; s += T[i] * T[i]; } if (s < T.length * 9) continue; tried++;
      const U = Math.round(u), V = Math.round(v), N = 2 * r + 1, S = new Float32Array(N * N); let top = -2, p = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        let k = 0, e = 0, e2 = 0, t = 0; for (let j = -half; j <= half; j++) { let o = (V + dy + j) * B.w + U + dx - half; for (let i = -half; i <= half; i++, o++, t++) { const q = B.g[o]; k += T[t] * q; e += q; e2 += q * q; } }
        const z = e2 - e * e / t, w = z > 1 ? k / Math.sqrt(s * z) : 0, at = (dy + r) * N + dx + r; S[at] = w; if (w > top) { top = w; p = at; }
      }
      if (top < .5) continue; const px = p % N, py = Math.floor(p / N); let sx = 0, sy = 0;
      if (px > 0 && px < N - 1) { const l = S[p - 1], g = S[p + 1], z = l + g - 2 * top; if (z < 0) sx = (l - g) / (2 * z); } if (py > 0 && py < N - 1) { const l = S[p - N], g = S[p + N], z = l + g - 2 * top; if (z < 0) sy = (l - g) / (2 * z); }
      out.push([x, y, U + px - r + sx, V + py - r + sy, Math.hypot(U + px - r + sx - u, V + py - r + sy - v)]);
    }
    return { out, tried };
  }
  const grid = (m, nx, ny) => { const a = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a.push([(i + .5) / nx * m.w, (j + .5) / ny * m.h]); return a; };

  function run(a, b) {
    const P = match(points(a), points(b)); if (P.length < 8) return null;
    /* 짝 하나마다 크기·방향·자리를 짐작해 보고, 다른 짝들이 가장 많이 따르는 것을 고름 */
    const Q = P.map(p => [p.a.x, p.a.y, p.b.x, p.b.y]), tol = .03 * Math.max(b.w, b.h), C = [];
    for (const { a: p, b: q } of P) {
      const s = q.s / p.s; if (s < .3 || s > 3.4) continue; const t = q.t - p.t, c = s * Math.cos(t), d = s * Math.sin(t), h = [c, -d, q.x - c * p.x + d * p.y, d, c, q.y - d * p.x - c * p.y, 0, 0, 1];
      const cell = new Set(); for (const z of Q) if (err(h, z) < tol) cell.add(Math.floor(z[0] / 12) + ',' + Math.floor(z[1] / 12)); C.push([cell.size, h]);
    }
    C.sort((p, q) => q[0] - p[0]); const pick = [];
    for (const [, h] of C) { if (pick.length > 3) break; const m = go(h, a.w / 2, a.h / 2), e = go(h, 0, 0); if (!pick.some(o => Math.hypot(go(o, a.w / 2, a.h / 2)[0] - m[0], go(o, a.w / 2, a.h / 2)[1] - m[1], go(o, 0, 0)[0] - e[0], go(o, 0, 0)[1] - e[1]) < tol * 2)) pick.push(h); }
    const z = .5, a2 = shrink(a, z), b2 = shrink(b, z), hf = h => mul([z, 0, 0, 0, z, 0, 0, 0, 1], mul(h, [1 / z, 0, 0, 0, 1 / z, 0, 0, 0, 1])), up = h => mul([1 / z, 0, 0, 0, 1 / z, 0, 0, 0, 1], mul(h, [z, 0, 0, 0, z, 0, 0, 0, 1]));
    const A2 = blur(a2, .8), B2 = blur(b2, .8), G = grid(a2, 20, 13); let best = null;
    for (let h of pick) {
      for (const t of [tol, tol * .6, tol * .4]) { const q = Q.filter(p => err(h, p) < t); if (q.length < 5) break; h = fit(q, true) || h; }
      let k = hf(h); for (const [r, t] of [[14, 4], [9, 2.5], [6, 1.8]]) { const s = search(A2, B2, k, G, r, 9), o = robust(s.out, t); if (!o) { k = null; break; } k = o.h; } if (!k) continue;
      const s = search(A2, B2, k, G, 10, 9), ok = s.out.filter(p => p[4] < 1.6), rate = ok.length / Math.max(1, s.tried);
      if (!best || ok.length > best.n) best = { h: up(k), n: ok.length, rate, ok };
    }
    if (!best) return null;
    /* 원래 크기에서 한 번 더 다듬음 */
    const f = robust(search(blur(a, .8), blur(b, .8), best.h, grid(a, 24, 16), 5, 11).out, 2); if (f && f.n >= best.n * .6) best.h = f.h;
    /* 믿을 만한지: 맞은 곳이 충분하고 한쪽에 몰리지 않아야 하며, 사진이 접히거나 뒤집히면 안 됨 */
    const area = new Set(best.ok.map(p => Math.floor(p[0] / a2.w * 4) + ',' + Math.floor(p[1] / a2.h * 3))).size, q = [[0, 0], [a.w, 0], [a.w, a.h], [0, a.h]].map(p => go(best.h, ...p));
    const turn = q.map((p, i) => { const r = q[(i + 1) % 4], s = q[(i + 2) % 4]; return (r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0]); }), sure = best.n >= 14 && best.rate >= .12 && area >= 5 && turn.every(v => v > 0);
    return { h: mul([1 / b.w, 0, 0, 0, 1 / b.h, 0, 0, 0, 1], mul(best.h, [a.w, 0, 0, 0, a.h, 0, 0, 0, 1])), n: best.n, rate: best.rate, area, sure };
  }
}
