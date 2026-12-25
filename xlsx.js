/* 엑셀(.xlsx)·CSV 파일을 이 기기 안에서 읽음. 파일은 서버로 보내지 않음
   readSheets(file) → [{ name, rows: [[글자, …], …], d1904 }] */
(function () {
  const MAX = 5e6, BIG = 3e7, ROWS = 3000, COLS = 60;
  const fail = m => { throw Object.assign(new Error(m), { say: m }); };
  const LOCK = '파일을 읽지 못했습니다. 암호나 회사 문서보안이 걸렸거나 옛 형식(.xls)일 수 있습니다. 엑셀에서 ‘Excel 통합 문서(.xlsx)’로 다시 저장하거나, 표를 복사해 아래 칸에 붙여 넣어 주세요.';

  async function inflate(b) {
    if (!window.DecompressionStream) fail('이 브라우저에서는 엑셀 파일을 읽을 수 없습니다. 최신 Chrome으로 열거나, 표를 복사해 붙여 넣어 주세요.');
    const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), a = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > BIG) { r.cancel(); fail('파일 안의 내용이 너무 큽니다. 고위험작업 표만 남겨 다시 저장해 주세요.'); } a.push(value); }
    return new Blob(a).text();
  }
  function entries(u) {
    const v = new DataView(u.buffer); let e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) fail(LOCK);
    const m = {}; let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) fail(LOCK);
      const n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      m[new TextDecoder().decode(u.subarray(p + 46, p + 46 + n))] = { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at };
      p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return async name => {
      const f = m[name]; if (!f) return null;
      const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), b = u.subarray(s, s + f.size);
      return f.how ? inflate(b) : new TextDecoder().decode(b);
    };
  }
  const xml = t => new DOMParser().parseFromString(t, 'application/xml');
  const all = (n, t) => [...n.getElementsByTagNameNS('*', t)];
  const text = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const pos = r => { const m = /^([A-Z]+)(\d+)$/.exec(r); let c = 0; for (const x of m[1]) c = c * 26 + x.charCodeAt(0) - 64; return [+m[2] - 1, c - 1]; };

  function grid(doc, ss) {
    const g = []; let r = -1;
    for (const row of all(doc, 'row')) {
      r = row.getAttribute('r') ? +row.getAttribute('r') - 1 : r + 1; if (r >= ROWS) break;
      const a = g[r] = []; let c = -1;
      for (const x of all(row, 'c')) {
        c = x.getAttribute('r') ? pos(x.getAttribute('r'))[1] : c + 1; if (c >= COLS) break;
        const t = x.getAttribute('t'), v = all(x, 'v')[0], s = v ? v.textContent : '';
        a[c] = (t === 's' ? ss[+s] || '' : t === 'inlineStr' ? text(x) : t === 'e' ? '' : s).replace(/\r\n?/g, '\n').trim();
      }
    }
    /* 합친 칸은 모든 칸에 같은 값을 채움 */
    for (const m of all(doc, 'mergeCell')) {
      const [a, b] = m.getAttribute('ref').split(':').map(pos); if (!b) continue;
      const v = (g[a[0]] || [])[a[1]]; if (!v) continue;
      for (let i = a[0]; i <= Math.min(b[0], ROWS - 1, a[0] + 300); i++) for (let j = a[1]; j <= Math.min(b[1], COLS - 1); j++) (g[i] = g[i] || [])[j] = v;
    }
    return Array.from(g, x => Array.from(x || [], y => y || ''));
  }

  async function xlsx(u) {
    const get = entries(u), wb = await get('xl/workbook.xml'); if (!wb) fail(LOCK);
    const doc = xml(wb), rel = {}; all(xml(await get('xl/_rels/workbook.xml.rels') || '<a/>'), 'Relationship').forEach(x => { rel[x.getAttribute('Id')] = x.getAttribute('Target'); });
    const st = await get('xl/sharedStrings.xml'), ss = st ? all(xml(st), 'si').map(text) : [], out = [];
    const pr = all(doc, 'workbookPr')[0], d1904 = !!pr && /^(1|true)$/.test(pr.getAttribute('date1904') || '');
    for (const s of all(doc, 'sheet').filter(x => !/hidden/i.test(x.getAttribute('state') || '')).slice(0, 40)) {
      const id = [...s.attributes].find(a => a.localName === 'id' && a.name !== 'sheetId'), t = id && rel[id.value]; if (!t) continue;
      const x = await get(t[0] === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '')); if (x) out.push({ name: s.getAttribute('name'), rows: grid(xml(x), ss), d1904 });
    }
    return out;
  }
  function csv(u) {
    let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (_) { t = new TextDecoder('euc-kr').decode(u); }   // 엑셀의 'CSV(쉼표로 분리)'는 한글이 euc-kr
    t = t.replace(/^\ufeff/, ''); const one = t.split('\n')[0];
    return [{ name: 'CSV', rows: window.sheetCells(t, one.includes('\t') ? '\t' : one.includes(',') ? ',' : ';', '\n') }];
  }
  window.readSheets = async file => {
    if (file.size > MAX) fail('파일이 5MB를 넘습니다. 사진을 빼고 표만 남겨 다시 저장해 주세요.');
    const u = new Uint8Array(await file.arrayBuffer());
    if (u[0] === 0x50 && u[1] === 0x4b) { try { return await xlsx(u); } catch (e) { if (e.say) throw e; console.error(e); fail(LOCK); } }
    if (/\.(csv|txt)$/i.test(file.name)) return csv(u);
    fail(LOCK);
  };
})();
