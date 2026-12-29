/* 위치도: 7·8·9단지와 용현학익1블럭부지조성공사 부지. 끌어서 이동, 두 손가락·휠·버튼으로 확대 */
(function () {
  const FULL = { x: 430, y: 40, w: 1620, h: 1458 };
  const VIEW = { all: FULL, 7: [1190, 950, 520], 8: [1120, 790, 430], 9: [870, 830, 480], I: FULL };
  const COLOR = { 7: '#1E78D2', 8: '#00875F', 9: '#CF2E2E', I: '#7B1FA2', S: '#A65300' };
  const LABEL = { 9: [870, 834], 8: [1104, 802], 7: [1202, 954], I: [1142, 356], I2: [1130, 1310], I3: [1850, 560] };   // 용현학익1블럭부지조성공사는 넓어서 이름표 세 곳
  const REG = { x: 690, y: 645, w: 690, h: 441 };   // 7·8·9단지만 볼 때의 범위
  let seq = 0;
  const mid = k => [LABEL[k][0], LABEL[k][1] - 42];   // 자리를 안 찍은 자재를 묶어 보일 곳: 현장 이름표 바로 위

  function box(k) {
    const v = VIEW[k] || FULL;
    if (!Array.isArray(v)) return { ...v };
    const h = v[2] * FULL.h / FULL.w;
    return { x: v[0] - v[2] / 2, y: v[1] - h / 2, w: v[2], h };
  }

  /* opt: only['7','8','9'] 또는 ['I']면 그 부지만 떼어서 보임. fit이면 비율을 고정하지 않고 칸을 가득 채움(높이는 CSS)
     photo{img,w,h}가 있으면 현장 전경사진(가로 1000 기준 좌표), 없으면 항공 위치도
     focus(처음 볼 현장), hide(이름표를 뺄 현장: 자리를 찍을 때 가리지 않게), pins[{x,y,n,site,label}], onPin(i), onPick(x,y)
     gates[{x,y,name,site}], onGate(i): 게이트. 현장 색 네모 표지. 지도가 작게 보일 때는 G1처럼 줄여 적음. short면 많이 확대했을 때만 이름을 다 적음(대시보드)
     areas[{a, site, c, t, p, col}]: a = 'all' | [x1,y1,x2,y2](옛 네모) | [x,y,x,y,x,y,…](점을 이은 모양). c면 찍는 중이라 점선과 모서리 점으로 보임. t는 p 자리에 적는 이름. col은 협력업체 색(핀도 같음, 핀에 없으면 현장 색) */
  window.MapView = function (el, opt) {
    if (!opt.photo && MapView.load) MapView.load();   // 배경 사진은 승인된 사람만 DB에서 받음
    const id = 'mv' + (++seq), g = window.GEO;
    const ph = opt.photo, only = opt.only, on = k => !only || only.includes(k), all = ph ? { x: 0, y: 0, w: 1000, h: 1000 * ph.h / ph.w } : only && !on('I') ? REG : FULL;
    let v = ph || only ? { ...all } : box(opt.focus || 'all'), pins = opt.pins || [], areas = opt.areas || [], gates = opt.gates || [];
    const still = opt.still, fit = opt.fit; let big = false, home = fit, W = all.w;   // 대시보드: 버튼이나 두 손가락으로 확대하기 전에는 화면 넘기기를 막지 않음
    el.classList.add('map');
    el.innerHTML = (ph ? `<svg role="group" aria-label="현장 전경사진" ${fit ? '' : `style="aspect-ratio:${ph.w}/${ph.h}"`}><image href="${ph.img}" width="${all.w}" height="${all.h}" preserveAspectRatio="none"/><g class="mv-area"></g><g class="mv-top"></g></svg>` : `
      <svg role="group" aria-label="${!only ? '7·8·9단지와 용현학익1블럭부지조성공사' : on('I') ? '용현학익1블럭부지조성공사' : '7·8·9단지'} 부지 위치도">
        <defs><mask id="${id}"><rect x="430" y="40" width="1620" height="1458" fill="#fff"/>
          ${on('I') ? `<path d="${g.I}" fill="#000"/><path d="${g.cut}" fill="#fff"/>` : ''}<path d="${g[7]}${g[8]}${g[9]}" fill="${on('7') ? '#000' : '#fff'}"/></mask></defs>
        <image class="mv-img" ${MapView.src ? `href="${MapView.src}"` : ''} x="430" y="40" width="1620" height="1458" preserveAspectRatio="none"/>
        <rect x="430" y="40" width="1620" height="1458" fill="#0b1217" opacity=".66" mask="url(#${id})"/>
        ${on('I') ? `<path d="${g.I}${g.cut}" fill="${COLOR.I}" fill-opacity=".14" fill-rule="evenodd"/>
        <path d="${g.I}" fill="none" stroke="${COLOR.I}" stroke-width="3" vector-effect="non-scaling-stroke"/>` : ''}
        ${['7', '8', '9'].filter(on).map(k => `<path d="${g[k]}" fill="${COLOR[k]}" fill-opacity=".22" stroke="${COLOR[k]}" stroke-width="3" vector-effect="non-scaling-stroke"/>`).join('')}
        <g class="mv-area"></g><g class="mv-top"></g>
      </svg>`) + `
      <div class="mv-zoom"><button type="button" data-z=".67" aria-label="확대">+</button><button type="button" data-z="1.5" aria-label="축소">−</button></div>`;
    let base = v.w; const svg = el.querySelector('svg'), top = el.querySelector('.mv-top'), zone = el.querySelector('.mv-area');

    /* 칸을 가득 채울 때의 처음 보기: 고른 현장이 있으면 그 현장, 없으면 전체 */
    const frame = A => { if (!only || only.length < 2 || !only.includes(opt.focus)) return null; const b = box(opt.focus); return [Math.max(b.w, 330 / A), b.x + b.w / 2, b.y + b.h / 2]; };
    function clamp() {
      if (fit) {
        const A = svg.clientHeight / svg.clientWidth || all.h / all.w, put = (p, s, a, t) => s >= t ? a + (t - s) / 2 : Math.min(a + t - s, Math.max(a, p)); W = Math.max(all.w, all.h / A);
        if (home) { const [w, x, y] = frame(A) || [W, all.x + all.w / 2, all.y + all.h / 2]; v.w = base = Math.min(W, w); v.x = x - v.w / 2; v.y = y - v.w * A / 2; }
        v.w = Math.min(W, Math.max(160, v.w)); v.h = v.w * A; v.x = put(v.x, v.w, all.x, all.w); v.y = put(v.y, v.h, all.y, all.h);
        return;
      }
      v.w = Math.min(all.w, Math.max(160, v.w)); v.h = v.w * all.h / all.w;
      v.x = Math.min(all.x + all.w - v.w, Math.max(all.x, v.x));
      v.y = Math.min(all.y + all.h - v.h, Math.max(all.y, v.y));
    }
    function draw() {
      clamp();
      svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
      if (zone) zone.innerHTML = areas.map(({ a, site, c, t, p, col = '#FFC400' }) => {
        const r = 1 / (svg.clientWidth || 600) * v.w, name = t ? `<text x="${p[0]}" y="${p[1]}" text-anchor="middle" dominant-baseline="central" font-size="${14 * r}" font-weight="700" fill="#212121" stroke="#fff" stroke-width="${4 * r}" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${t}</text>` : '';
        const s = `fill="${col}" fill-opacity=".4" fill-rule="evenodd" stroke="${col}" stroke-width="3" vector-effect="non-scaling-stroke"`;
        if (c || a.length > 4) return `<polygon points="${a.join(' ')}" ${s.replace('evenodd', 'nonzero')} stroke-linejoin="round"${c ? ' stroke-dasharray="7 5"' : ''}/>` + name + (c ? a.map((n, i) => i % 2 ? '' : `<circle cx="${n}" cy="${a[i + 1]}" r="${(i ? 6 : 9) * r}" fill="#fff" stroke="#212121" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`).join('') : '');
        return a === 'all' && ph ? `<rect x="3" y="3" width="${all.w - 6}" height="${all.h - 6}" ${s}/>` : a === 'all' ? `<path d="${site === 'I' ? g.I + g.cut : g[site]}" ${s}/>` : `<rect x="${Math.min(a[0], a[2])}" y="${Math.min(a[1], a[3])}" width="${Math.abs(a[2] - a[0])}" height="${Math.abs(a[3] - a[1])}" ${s}/>` + name;
      }).join('');
      const k = v.w / (svg.clientWidth || 600);   // 화면에서 글자 크기를 일정하게
      const small = k > 3 ? .68 : 1;               // 휴대폰 전체 보기에서는 핀·이름표를 줄여 서로 덜 가리게
      const at = (x, y) => `transform="translate(${x} ${y}) scale(${k * small})"`;
      const spot = gateSpots(k * small, k);
      top.innerHTML = (ph ? [] : Object.keys(LABEL).filter(x => x[0] !== opt.hide && on(x[0]))).map(key => {
        const s = key[0];
        const t = s === 'I' ? ['용현학익1블럭', '부지조성공사'] : [CFG.sites[s].name], w = Math.max(...t.map(x => x.length)) * 14 + 16;
        return `<g ${at(...LABEL[key])} pointer-events="none"><rect x="${-w / 2}" y="-13" width="${w}" height="${8 + t.length * 18}" rx="4" fill="#fff" stroke="${COLOR[s]}" stroke-width="2"/>${t.map((x, i) => `<text y="${5 + i * 18}" text-anchor="middle" font-size="14" font-weight="700" fill="${COLOR[s]}">${x}</text>`).join('')}</g>`;
      }).join('') + gates.map((q, i) => {
        const [w, cx, cy] = spot[i];
        return `<g ${at(q.x, q.y)} class="mv-gate" ${opt.onGate ? `role="button" tabindex="0" data-i="${i}"` : 'pointer-events="none"'}><title></title><rect x="${cx - Math.max(w, 36) / 2}" y="${cy - 18}" width="${Math.max(w, 36)}" height="36" fill="transparent"/><path d="M0 0L${cx} ${cy}" stroke="#fff" stroke-width="4"/><path d="M0 0L${cx} ${cy}" stroke="${COLOR[q.site]}" stroke-width="2"/><circle r="4" fill="${COLOR[q.site]}" stroke="#fff" stroke-width="1.5"/><rect x="${cx - w / 2}" y="${cy - 9}" width="${w}" height="18" rx="3" fill="${COLOR[q.site]}" stroke="#fff" stroke-width="1.5"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff"></text></g>`;
      }).join('') + pins.map((p, i) =>
        `<g ${at(p.x, p.y)} class="mv-pin" ${opt.onPin ? `role="button" tabindex="0" data-i="${i}"` : ''}><title></title><circle r="22" fill="transparent"/><path d="M0 0C-5-8-14-13-14-24a14 14 0 1 1 28 0C14-13 5-8 0 0Z" fill="${p.col || COLOR[p.site]}" stroke="${p.col && p.col !== '#212121' ? '#212121' : '#fff'}" stroke-width="2.5"/><text y="-19" text-anchor="middle" font-size="13" font-weight="700" fill="${p.col && p.col !== '#212121' ? '#212121' : '#fff'}">${p.n || ''}</text></g>`).join('');
      top.querySelectorAll('.mv-gate').forEach((e, i) => { const q = gates[i]; e.querySelector('title').textContent = `${CFG.sites[q.site].name} ${q.name}`; e.querySelector('text').textContent = gateText(q, k); });
      top.querySelectorAll('.mv-pin').forEach((e, i) => { e.querySelector('title').textContent = pins[i].label || ''; });
    }
    const gateText = (q, k) => (opt.short ? k <= .55 : ph || k <= 1.05) ? q.name : MapView.gate(q.name);
    /* 게이트 이름표 자리: 게이트에는 점만 찍고 이름표는 현장 바깥쪽에 둠. 핀·현장 이름표·다른 게이트와 겹치면 옆으로 돌림 */
    function gateSpots(s, k) {
      const hit = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
      const used = [...pins.map(p => [p.x / s - 16, p.y / s - 40, 32, 42]), ...gates.map(q => [q.x / s - 5, q.y / s - 5, 10, 10]),
        ...(ph ? [] : Object.keys(LABEL).filter(x => x[0] !== opt.hide && on(x[0])).map(x => x[0] === 'I' ? [LABEL[x][0] / s - 57, LABEL[x][1] / s - 13, 114, 44] : [LABEL[x][0] / s - 30, LABEL[x][1] / s - 13, 60, 26]))];
      const z = 60 * k / s, view = [v.x / s, v.y / s, v.w / s, v.h / s], btn = [view[0] + view[2] - z, view[1], z, z * 1.8];   // 확대 버튼 자리도 피함
      return gates.map(q => {
        const w = [...gateText(q, k)].reduce((n, c) => n + (c > '\u00ff' ? 12 : 7.5), 10), x = q.x / s, y = q.y / s;
        const [ox, oy] = ph ? [500, all.h / 2] : q.site === 'I' ? [q.x, q.y + 1] : LABEL[q.site], a0 = Math.atan2(q.y - oy, q.x - ox); let best = null;
        [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI].forEach((d, n) => {
          const cx = Math.cos(a0 + d) * (w / 2 + 11), cy = Math.sin(a0 + d) * 20, b = [x + cx - w / 2 - 2, y + cy - 11, w + 4, 22];
          const c = [...used, btn].reduce((t, o) => t + hit(b, o), 0) + (b[2] * b[3] - hit(b, view)) * 2 + n * 12;
          if (!best || c < best.c) best = { c, b, r: [w, cx, cy] };
        });
        used.push(best.b); return best.r;
      });
    }
    const toMap = e => {
      const r = svg.getBoundingClientRect();
      return [v.x + (e.clientX - r.left) / r.width * v.w, v.y + (e.clientY - r.top) / r.height * v.h];
    };
    function zoom(f, cx, cy) {
      const w = Math.min(W, Math.max(160, v.w * f)); f = w / v.w; home = fit && w >= W - 1 && !frame(1);
      v = { x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f, w, h: v.h * f };
      if (still) { big = v.w < base - 1; svg.style.touchAction = big ? 'none' : 'pan-y'; svg.style.cursor = big ? 'grab' : 'default'; }
      draw();
    }
    svg.addEventListener('keydown', e => {
      const p = e.target.closest('.mv-pin');
      if (p && opt.onPin && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); opt.onPin(+p.dataset.i); }
      const q = e.target.closest('.mv-gate'); if (q && opt.onGate && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); opt.onGate(+q.dataset.i); }
    });
    new ResizeObserver(draw).observe(svg);
    const api = { focus(k) { v = box(k); base = v.w; draw(); }, setPins(p, a, q) { pins = p; areas = a || []; if (q) gates = q; draw(); } };
    if (still) { svg.style.touchAction = 'pan-y'; svg.style.cursor = 'default'; }
    const P = new Map(); let moved = 0, gap = 0, hit = null, hitG = null;
    svg.addEventListener('pointerdown', e => {
      if (!P.size) { moved = 0; hit = e.target.closest('.mv-pin'); hitG = e.target.closest('.mv-gate'); }
      P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0;
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o) return;
      const dx = e.clientX - o[0], dy = e.clientY - o[1];
      P.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 2) {
        const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (gap) zoom(gap / d, ...toMap({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }));
        gap = d;
      } else if (moved > 6 && (!still || big)) {
        const k = v.w / svg.clientWidth; home = false; v.x -= dx * k; v.y -= dy * k; draw();
      }
    });
    const up = e => {
      if (!P.delete(e.pointerId) || P.size || e.type !== 'pointerup' || moved > 6) return;
      if (hit && opt.onPin) opt.onPin(+hit.dataset.i);
      else if (hitG && opt.onGate) opt.onGate(+hitG.dataset.i);
      else if (opt.onPick) opt.onPick(...toMap(e).map(Math.round));
    };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', e => { if (still && !big && !e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : .83, ...toMap(e)); }, { passive: false });
    el.querySelector('.mv-zoom').addEventListener('click', e => {
      const z = e.target.dataset.z; if (z) zoom(+z, v.x + v.w / 2, v.y + v.h / 2);
    });
    return api;
  };
  MapView.mid = mid;
  MapView.gate = n => { const m = /\d+(-\d+)?/.exec(n); return m ? 'G' + m[0] : [...n].slice(0, 3).join(''); };   // 1번 게이트 → G1
})();
