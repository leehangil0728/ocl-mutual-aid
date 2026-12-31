/* 시티오씨엘 현장 공조 — 화면 */
(function () {
  'use strict';
  const $ = (q, el = document) => el.querySelector(q);
  const app = $('#app'), dlg = $('#dlg');

  /* 화면에 넣는 모든 값은 html`` 을 거치며 자동으로 이스케이프됨 */
  class Raw { constructor(s) { this.s = s; } }
  const esc = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('')
    : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = (t, ...v) => new Raw(t.reduce((a, s, i) => a + s + (i < v.length ? esc(v[i]) : ''), ''));
  const put = (el, h) => { el.innerHTML = esc(h); };

  const site = k => (CFG.sites[k] || { name: '?', full: '?' });
  const nameW = k => k === 'I' ? html`용현학익1블럭<wbr>부지조성공사` : k === 'S' ? html`송도역세권구역<wbr>도시개발사업<wbr>부지조성공사` : site(k).name;   // 좁은 곳에서는 두 줄로
  const chip = k => html`<span class="chip s${k}">${nameW(k)}</span>`;
  const when = t => t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  /* 전화번호는 적은 모양과 상관없이 010-0000-0000 으로 보임 */
  const telNo = p => { const d = String(p || '').replace(/\D/g, ''); return /^01\d{8,9}$/.test(d) ? d.replace(/^(\d{3})(\d+)(\d{4})$/, '$1-$2-$3') : p; };
  const tel = p => p ? html`<a class="tel" href="tel:${p}">${telNo(p)}</a>` : '';
  const today = () => new Date().toLocaleDateString('sv-SE');           // 2026-12-24
  const dayOf = s => s ? `${+s.slice(5, 7)}. ${+s.slice(8, 10)}.${s.length > 10 ? ' ' + s.slice(11, 16) : ''}` : '';
  const isOut = l => l.status === 'lent' || l.status === 'ret';
  const given = l => isOut(l) || l.status === 'done';   // 실제로 건네준 대여
  const gaveAt = l => l.outAt || l.okAt;
  const late = l => isOut(l) && l.due < today();
  const free = i => i.qty - (i.lent || 0);
  const person = (s, title, name) => `${site(s).name} ${title ? title + ' ' : ''}${name || ''}`;   // 7단지 안전관리자 홍길동
  const list = o => Object.entries(o || {}).map(([id, v]) => ({ id, ...v }));

  const ST = { req: '승인 대기', ok: '인계 대기', lent: '대여 중', ret: '회수 확인 대기', done: '회수 완료', no: '거절', cancel: '요청 취소' };
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  /* ===== 상태 ===== */
  let me = null, admin = false, authUser = null, signing = false;
  let items = {}, loans = null, users = {}, offs = [], reg = null, installEvt = null;
  let noPhoto = false, edits = null, logs = null, offLog = null, placing = false;   // placing: true=새 위치, '현장|위치'=그 위치 옮기기
  let ideas = null, ideaBy = {}, mgr = false, mgrs = {}, offUsers = null, photos = {}, photoWait = {}, fits = {}, gates = {}, gateAt = null, layer = 'photo', byItem = {}, held = {};   // held: 승인했지만 아직 건네지 않은 수량
  let sos = null, offSos = null;
  let tab = 'dash', connected = true, everConnected = false;
  const F = { site: 'all', cat: '', q: '', loan: 'open', map: 'all', led: '', ledM: '', ledQ: '', view: 'all', mon: '', day: '', hd: '', lk: 'S', lm: '', tq: '', dm: 'hw' };

  const mySite = () => me.site;
  /* 본사 담당자: 소속이 '본사'인 이용자. 모든 현장 자료를 보기만 함(서버 규칙도 같음). 이용자 명단은 보지 않음 */
  const HQ = 'H', hq = () => !admin && me.site === HQ;
  /* 항공 위치도에 없는 현장(config 의 photo). 그 현장 전경사진 위에 표시하고, 좌표도 사진 기준(가로 1000) */
  const off = k => !!(CFG.sites[k] || {}).photo;
  const midK = k => off(k) ? [500, photos[k] ? Math.round(500 * photos[k].h / photos[k].w) : 350] : MapView.mid(k);
  const mapOn = k => off(k) ? { photo: photos[k] } : { focus: k };
  const avail = i => free(i) - (held[i.id] || 0);
  const canEdit = i => admin || i.site === mySite();   // 총괄 관리자는 모든 현장(서버 규칙도 같음)
  const loanList = () => list(loans).sort((a, b) => b.at - a.at);
  const todo = () => loanList().filter(l => l.from === mySite() && (l.status === 'req' || l.status === 'ok' || l.status === 'ret' || late(l)) || l.to === mySite() && l.status === 'lent' && late(l));
  const pending = () => list(users).filter(u => u.status === 'pending');
  /* 현장 관리자는 자기 현장의 안전관리자·보건관리자·안전보건책임자만 승인. 서버 규칙도 같음 */
  const TITLES = ['안전관리자', '보건관리자', '안전보건책임자'], OKT = TITLES.slice(0, 2);   // OKT: 전문강사를 맡는 직책
  const canOk = u => admin || (mgr && u.site === mySite() && TITLES.includes(u.title));
  const canPhoto = k => admin || (mgr && k === mySite());
  const titleField = v => html`<label>직책<select name="title">${TITLES.map(t => html`<option ${t === v && new Raw('selected')}>${t}</option>`)}<option value="" ${v && !TITLES.includes(v) && new Raw('selected')}>기타 (직접 입력)</option></select></label>
    <label class="t2">직책 직접 입력<input name="title2" maxlength="30" value="${TITLES.includes(v) ? '' : v}" placeholder="예: 공사담당"></label>`;
  const bindTitle = f => { const set = () => { const e = !f.title.value; f.title2.closest('label').hidden = !e; f.title2.required = e; }; f.title.onchange = set; set(); };
  const readTitle = d => d.title || d.title2.trim();

  /* 단위: 고르거나 직접 입력. 실제 값은 항상 뒤쪽 입력칸에 있음 */
  const UNITS = ['EA', '박스'];
  const unitField = (v, attr) => { const own = !UNITS.includes(v); return html`<label>단위<select data-unit aria-label="단위">${UNITS.map(u => html`<option ${u === v && new Raw('selected')}>${u}</option>`)}<option value="" ${own && new Raw('selected')}>직접 입력</option></select><input ${new Raw(attr)} value="${v}" maxlength="10" placeholder="예: 포" aria-label="단위 직접 입력" ${!own && new Raw('hidden')}></label>`; };

  /* ===== 공통 동작 ===== */
  let toastT;
  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 5000);
  }
  function why(e) {
    const c = (e && e.code) || '';
    if (/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c)) return '사번 또는 비밀번호가 맞지 않습니다.';
    if (/email-already/.test(c)) return '이미 가입한 사번입니다. 로그인해 주세요.';
    if (/too-many/.test(c)) return '여러 번 틀려 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요.';
    if (/weak-password/.test(c)) return '비밀번호가 너무 쉽습니다. 다른 것으로 정해 주세요.';
    if (/network|unavailable/.test(c)) return '인터넷 연결을 확인하고 다시 해 주세요.';
    if (/permission/i.test(c + e)) return '처리하지 못했습니다. 그사이 내용이 바뀌었거나 권한이 없습니다. 화면을 확인하고 다시 해 주세요.';
    return '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.';
  }
  /* 폼 제출: 두 번 눌림 막기 + 오류를 폼 안에 표시 */
  function onSubmit(form, fn) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const b = form.querySelector('[type=submit]'), er = form.querySelector('.err');
      b.disabled = true; er.textContent = '';
      try { await fn(Object.fromEntries(new FormData(form))); } catch (x) { er.textContent = x.say || why(x); if (!x.say) console.error(x); }
      b.disabled = false;
    });
  }
  const say = m => Object.assign(new Error(m), { say: m });
  const need = () => { if (!connected) throw say('인터넷이 끊겨 있습니다. 연결된 뒤 다시 눌러 주세요.'); };

  function openDlg(h) { put(dlg, h); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('change', e => { if (!e.target.matches('[data-unit]')) return; const i = e.target.nextElementSibling; i.value = e.target.value; i.hidden = !!i.value; if (!i.hidden) i.focus(); });
  /* 닫힘 신호는 늦게 올 수 있어, 그사이 새 창이 열렸으면 지우지 않음 */
  dlg.addEventListener('close', () => { if (!dlg.open) dlg.innerHTML = ''; });

  /* ===== 플랫폼 수정 중 =====
     DB의 maint 가 있으면 총괄 관리자를 뺀 모든 이용자를 막음. until 이 지나면 저절로 열림.
     저장은 서버 규칙이 막고, 여기서는 화면을 막음. 적던 내용은 그대로 두었다가 열리면 이어서 씀 */
  let maint = null, maintOn = false, known = false, asBoss = false, maintT;   // known: 총괄 관리자인지 확인이 끝남
  const shut = () => !!maint && maint.until > Date.now();
  const hm = t => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const wall = document.createElement('dialog');
  wall.id = 'wall'; wall.setAttribute('aria-labelledby', 'wallT'); document.body.append(wall);
  wall.addEventListener('cancel', e => e.preventDefault());
  wall.addEventListener('close', () => { if (blocked()) wall.showModal(); });   // Esc 를 거듭 눌러도 다시 막음
  const blocked = () => shut() && (authUser ? known && !admin : !asBoss);
  function gateMaint() {
    clearTimeout(maintT);
    if (shut()) maintT = setTimeout(gateMaint, Math.min(maint.until - Date.now() + 1000, 3600000));
    if (blocked()) {
      put(wall, html`<div class="wallin"><img src="logo.png" alt="IPARK현대산업개발" width="822" height="88">
        <h2 id="wallT">플랫폼 수정 중입니다</h2><p>지금은 사용할 수 없습니다. 수정이 끝나면 자동으로 다시 열립니다.</p>
        <p class="wallt">늦어도 <b>${hm(maint.until)}</b>에는 다시 열립니다.</p>
        <p class="hint">급한 지원은 해당 현장에 바로 전화해 주세요. 119 신고가 필요하면 신고부터 합니다.</p>
        ${!authUser && html`<button type="button" class="btn sm" id="boss">총괄 관리자 로그인</button>`}</div>`);
      if ($('#boss', wall)) $('#boss', wall).onclick = () => { asBoss = true; gateMaint(); };
      if (!wall.open) wall.showModal();
      maintOn = true;
    } else {
      if (wall.open) wall.close(); if (admin) maintOn = false;
      if (maintOn && !shut()) { maintOn = false; if (dlg.open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) toast('수정이 끝났습니다. 이어서 쓰셔도 됩니다.'); else return location.reload(); }   // 새 버전으로 다시 엶
      if (!shut()) asBoss = false;
    }
    if (admin) { drawBars(); if (tab === 'me' && $('#main')) viewMe(); }
  }
  function shutForm() {
    openDlg(html`<form id="f"><h2>이용자 접근 막기</h2><p>총괄 관리자를 뺀 모든 이용자에게 ‘플랫폼 수정 중입니다’가 나오고, SOS와 대여 요청도 할 수 없습니다.</p>
      <label>막을 시간<select name="m"><option value="30">30분</option><option value="60">1시간</option><option value="120">2시간</option></select></label><p class="hint">시간이 지나면 저절로 열립니다. 먼저 끝나면 ‘다시 열기’를 누르세요.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">막기</button></div></form>`);
    onSubmit($('#f'), async d => { need(); await DB.update({ maint: { at: DB.now(), until: Date.now() + d.m * 60000 } }); dlg.close(); toast('이용자 접근을 막았습니다.'); });
  }

  /* ===== 로그인 · 가입 ===== */
  const head = html`<header class="lhead"><picture><source media="(min-width: 900px)" srcset="logo-w.png"><img src="logo.png" alt="IPARK현대산업개발" width="822" height="88"></picture><div><h1>시티오씨엘 현장 공조</h1><p>다섯 현장의 자재와 고위험작업을 함께 봅니다</p></div><span class="slog"><img src="slogan-w.png" alt="IPARK 삶을 바꾸는 비전" width="724" height="72"></span></header>`;

  function viewLogin() {
    put(app, html`<main class="gate">${head}
      <form id="f" class="card">
        <h2>로그인</h2>
        <label>사번<input name="sabun" autocomplete="username" autocapitalize="off" required></label>
        <label>비밀번호<input name="pw" type="password" autocomplete="current-password" required></label>
        <p class="err" role="alert"></p>
        <button type="submit" class="btn main">로그인</button>
        <button type="button" class="btn" id="join">처음이면 가입 신청</button>
        <p class="hint">비밀번호를 잊었으면 ${CFG.approver}에게 알려 주세요.</p>
      </form></main>`);
    onSubmit($('#f'), d => DB.login(d.sabun.trim(), d.pw));
    $('#join').onclick = () => viewJoin();
  }

  /* old: 로그인은 됐지만 가입 정보가 없는 사람(다시 신청) */
  function viewJoin(old) {
    put(app, html`<main class="gate">${head}
      <form id="f" class="card">
        <h2>${old ? '가입 신청서 작성' : '가입 신청'}</h2>
        <p class="hint">신청하면 소속 현장의 관리자 또는 ${CFG.approver}가 확인하고 승인합니다. 본사 담당자는 ‘본사’를 고르세요. 승인 전에는 자료를 볼 수 없습니다.</p>
        <fieldset><legend>소속</legend><div class="pick">
          ${[...CFG.order, HQ].map(k => html`<label class="s${k}"><input type="radio" name="site" value="${k}" required><span>${nameW(k)}</span></label>`)}
        </div></fieldset>
        <label>이름<input name="name" autocomplete="name" minlength="2" maxlength="20" required></label>
        ${titleField(TITLES[0])}
        <label>휴대폰 번호<input name="phone" type="tel" autocomplete="tel" placeholder="010-0000-0000" pattern="[0-9\\-]{9,14}" required></label>
        ${old ? html`<p class="hint">사번 ${authUser.sabun}</p>` : html`
        <label>사번<input name="sabun" autocomplete="username" autocapitalize="off" pattern="[0-9A-Za-z]{4,12}" title="숫자·영문 4~12자" required></label>
        <label>비밀번호 <small>8자 이상, 사번은 쓸 수 없음</small><input name="pw" type="password" autocomplete="new-password" minlength="8" required></label>
        <label>비밀번호 확인<input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>`}
        <label class="check"><input type="checkbox" required><span>개인정보 수집에 동의합니다. <small>항목: 사번·이름·직책·휴대폰 번호·소속 현장 / 목적: 본인 확인과 현장 간 자재 대여 연락 / 보관: 퇴직하거나 현장을 떠나 이용을 마칠 때까지. 가입 정보는 사이트 관리자와 소속 현장의 관리자가 봅니다. 대여를 요청하거나 승인하면 이름·직책·번호가 다른 현장 이용자와 본사 담당자에게도 보입니다. 동의하지 않으면 가입할 수 없습니다.</small></span></label>
        <p class="err" role="alert"></p>
        <button type="submit" class="btn main">가입 신청</button>
        <button type="button" class="btn" id="back">${old ? '로그아웃' : '로그인으로 돌아가기'}</button>
      </form></main>`);
    bindTitle($('#f'));
    $('#f').querySelectorAll('[name=site]').forEach(r => { r.addEventListener('change', () => { const t = $('#f').title; t.value = r.value === HQ ? '' : t.value || TITLES[0]; t.onchange(); }); });
    $('#back').onclick = () => old ? DB.logout() : viewLogin();
    onSubmit($('#f'), async d => {
      const sabun = old ? authUser.sabun : d.sabun.trim().toLowerCase();
      if (!old) {
        if (d.pw !== d.pw2) throw say('비밀번호 두 개가 서로 다릅니다.');
        if (d.pw.toLowerCase().includes(sabun)) throw say('비밀번호에 사번을 넣지 마세요.');
      }
      signing = true;
      try {
        const uid = old ? authUser.uid : await DB.signup(sabun, d.pw);
        const u = { sabun, name: d.name.trim(), phone: d.phone.trim(), site: d.site, status: 'pending', at: DB.now() };
        u.title = readTitle(d);
        await DB.update({ ['users/' + uid]: u });
        DB.ping('join', uid).catch(() => {});
      } finally { signing = false; if (authUser) enter(authUser); }
    });
  }

  function viewWait() {
    const t = { pending: ['가입 승인을 기다리는 중입니다', `${me.site === HQ ? '' : '소속 현장의 관리자 또는 '}${CFG.approver}가 승인하면 이 화면이 자동으로 바뀝니다.`],
      rejected: ['가입이 승인되지 않았습니다', '소속 현장이나 이름이 맞는지 확인하고 다시 신청해 주세요.'],
      blocked: ['이용이 중지된 계정입니다', `계속 쓰려면 ${CFG.approver}에게 문의해 주세요.`] }[me.status];
    put(app, html`<main class="gate">${head}<div class="card" role="status"><h2>${t[0]}</h2><p>${t[1]}</p>
      <dl class="kv"><dt>이름</dt><dd>${me.name}</dd><dt>소속</dt><dd>${site(me.site).full}</dd><dt>사번</dt><dd>${me.sabun}</dd></dl>
      ${me.status === 'rejected' && html`<button class="btn main" id="again">다시 신청</button>`}
      ${me.status === 'pending' && notifyBox()}
      <button class="btn" id="out">로그아웃</button></div></main>`);
    if ($('#again')) $('#again').onclick = () => viewJoin(true);
    $('#out').onclick = () => DB.logout();
  }

  /* 비밀번호를 초기화한 사람: 새 비밀번호를 정해야 들어감 */
  function viewTemp() {
    if ($('#tempF')) return;   // 적던 내용을 지우지 않음
    put(app, html`<main class="gate">${head}<form id="tempF" class="card"><h2>새 비밀번호 정하기</h2><p>비밀번호가 초기화되었습니다. 앞으로 쓸 비밀번호를 정해 주세요.</p>
      <input type="text" autocomplete="username" value="${me.sabun}" hidden><label>받은 임시 비밀번호<input name="a" type="password" autocomplete="current-password" autocapitalize="off" required></label>
      <label>새 비밀번호 <small>8자 이상, 사번은 쓸 수 없음</small><input name="b" type="password" autocomplete="new-password" minlength="8" required></label><label>새 비밀번호 확인<input name="c" type="password" autocomplete="new-password" minlength="8" required></label>
      <p class="err" role="alert"></p><button type="submit" class="btn main">정하고 들어가기</button><button type="button" class="btn" id="out">로그아웃</button></form></main>`);
    $('#out').onclick = () => DB.logout();
    onSubmit($('#tempF'), async d => { await newPw(d); await DB.update({ ['pwTemp/' + authUser.uid]: null }); toast('비밀번호를 정했습니다.'); });
  }
  async function newPw(d) {
    if (d.b !== d.c) throw say('새 비밀번호 두 개가 서로 다릅니다.');
    if (d.b === d.a) throw say('지금 비밀번호와 다른 것으로 정해 주세요.');
    if (d.b.toLowerCase().includes(me.sabun)) throw say('비밀번호에 사번을 넣지 마세요.');
    try { await DB.changePw(d.a, d.b); } catch (e) { if (/wrong-password|invalid-credential|invalid-login/.test(e.code || '')) throw say('지금 비밀번호가 맞지 않습니다.'); throw e; }
  }

  /* 로그인 상태가 바뀔 때마다 여기서 시작 */
  function reset() { ideas = null; ideaBy = {}; known = false; offs.forEach(f => f()); offs = []; items = {}; loans = null; users = {}; MapView.load = null; MapView.src = ''; me = null; admin = false; edits = null; placing = false; maps = []; if (offSos) offSos(); offSos = null; sos = null; if (offLog) offLog(); offLog = null; logs = null; F.led = ''; if (offUsers) offUsers(); offUsers = null; mgr = false; mgrs = {}; photos = {}; photoWait = {}; fits = {}; gates = {}; gateAt = null; byItem = {}; held = {}; draft = null; events = null; hz = {}; council = {}; turns = null; tlogs = {}; teach = null; F.tq = ''; openHz.clear(); }
  function enter(u) {
    reset(); authUser = u;
    if (dlg.open) dlg.close();
    if (!u) { viewLogin(); return gateMaint(); }
    asBoss = false;
    let started = false;
    const fail = e => { console.error(e); put(app, html`<main class="gate">${head}<div class="card"><h2>연결하지 못했습니다</h2><p>${why(e)}</p><button class="btn main" id="re">다시 시도</button></div></main>`); $('#re').onclick = () => location.reload(); };
    let adminKnown = false, first = true, temp = null;   // temp: 임시 비밀번호로 들어온 사람(새로 정하기 전에는 못 씀)
    const go = () => {
      if (!adminKnown || first || temp === null || signing) return;
      if (!me) return started ? (reset(), enter(authUser)) : viewJoin(true);
      if (admin && me.status !== 'approved') return DB.update({ [`users/${u.uid}/status`]: 'approved' }).catch(fail);
      if (me.status !== 'approved') { if (started) return enter(authUser); return viewWait(); }
      if (temp) return started ? enter(authUser) : viewTemp();
      if (started) return render();
      started = true; start();
    };
    offs.push(DB.on('admins/' + u.uid, v => { admin = v === true; adminKnown = known = true; go(); gateMaint(); }, fail));
    offs.push(DB.on('pwTemp/' + u.uid, v => { temp = !!v; go(); }, fail));
    offs.push(DB.on('users/' + u.uid, v => {
      const moved = started && me && v && (v.site !== me.site || v.name !== me.name);
      me = v; first = false;
      moved ? enter(authUser) : go();   // 소속이나 이름이 바뀌면 처음부터 다시 그림
    }, fail));
  }
  function start() {
    const lost = e => { console.error(e); };
    offs.push(DB.on('items', v => { items = v || {}; render(); }, lost));
    // shortcut: 최근 2,000건만 읽음. 끝난 기록이 아주 많아지면 연도별로 나눌 것
    offs.push(DB.on('loans', v => { const prev = loans; loans = v || {}; byItem = {}; held = {}; loanList().forEach(l => { if (!l.itemId) return; if (given(l)) (byItem[l.itemId] = byItem[l.itemId] || []).push(l); else if (l.status === 'ok') held[l.itemId] = (held[l.itemId] || 0) + l.okQty; }); if (prev) watch(prev); render(); }, lost, 2000));
    // shortcut: 최근 등록한 일정 1,000건만 읽음. 더 쌓이면 달별로 나눌 것
    offs.push(DB.on('siteFit', v => { fits = {}; for (const k in v || {}) { const t = fitOf(v[k].f); if (t) fits[k] = t; } if (tab === 'map' && $('#mapbox')) drawPins(); if (tab === 'dash' && $('#dMaps')) keep(drawDash); }, e => console.error(e)));
    offs.push(DB.on('gates', v => { gates = v || {}; if (tab === 'map' && $('#mapbox')) drawPins(); if (tab === 'dash' && $('#dMaps')) drawDash(); }, e => console.error(e)));
    offs.push(DB.on('events', v => { events = v || {}; render(); }, e => { console.error(e); events = {}; }, 1000));
    offs.push(DB.on('council', v => { council = v || {}; render(); }, lost));
    offs.push(DB.on('turns', v => { turns = v || {}; render(); }, e => { console.error(e); turns = {}; }, 1000));
    offs.push(DB.on('turnLog', v => { tlogs = v || {}; render(); }, lost, 1000));
    offs.push(DB.on('ideas', v => {
      const old = ideas; ideas = v || {};
      /* 이름은 따로 오므로 잠깐 기다렸다 알림. 올린 사람은 처리 결과, 총괄 관리자는 새 의견만 */
      const now = ideas; if (old) setTimeout(() => { if (me) list(now).forEach(x => { const o = old[x.id], b = ideaBy[x.id] || {}, mine = b.uid === authUser.uid; if (admin ? !o && !mine : mine && o && (o.st !== x.st || o.re !== x.re)) alertMe(admin ? '새 의견' : '의견 처리', admin ? `${b.name ? `${site(b.site).name} ${b.name} · ` : ''}${x.kind}` : ideaSt(x), 'idea-' + x.id, 'dash'); }); }, 600);
      if (tab === 'dash') render();
    }, e => { console.error(e); ideas = {}; }, 1000));
    offs.push(DB.on('ideaBy', v => { ideaBy = v || {}; if (tab === 'dash') render(); }, e => console.error(e), admin ? null : { by: 'uid', eq: authUser.uid }));
    offs.push(DB.on('teach', v => { teach = v || {}; render(); }, e => { console.error(e); teach = {}; }));
    const watchUsers = () => {
      if (offUsers) offUsers(); offUsers = null; users = {}; if (!admin && !mgr) return;
      let had = false;
      offUsers = DB.on('users', v => {
        const old = users; users = v || {};
        if (had) pending().filter(p => canOk(p) && (!old[p.id] || old[p.id].status !== 'pending')).forEach(p => alertMe('가입 신청', person(p.site, p.title, p.name), 'join-' + p.id, 'admin'));
        had = true; render();
      }, lost, admin ? null : { by: 'site', eq: mySite() });
    };
    watchUsers();
    watchSos();
    CFG.order.forEach(photoOf);
    offs.push(DB.on(`managers/${mySite()}/${authUser.uid}`, v => { const was = mgr; mgr = v === true; if (was !== mgr) { if (!admin) { watchUsers(); watchSos(); } if ($('#main')) draw(tab === 'map' || tab === 'admin' || tab === 'sos'); } }, lost));
    offs.push(DB.on('tokens/' + authUser.uid, v => { devs = Object.keys(v || {}).length; if (tab === 'me') render(); }, () => {}));
    MapView.load = () => {
      MapView.load = null;
      offs.push(onPic('map', v => {
        noPhoto = !v; MapView.src = v && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.img) ? v.img : '';
        document.querySelectorAll('.mv-img').forEach(e => e.setAttribute('href', MapView.src));
        if (admin && noPhoto && tab === 'map') viewMap();
      }, lost));
    };
    if (admin) offs.push(DB.on('edits', v => {
      const old = edits; edits = v || {};
      if (old) editList().filter(e => !e.ok && !(old[e.uid] || {})[e.id]).forEach(e => alertMe('정보 수정', `${(users[e.uid] || {}).name || '이용자'} · ${editText(e)}`, e.id, 'admin'));
      render();
    }, lost));
    const h = location.hash.slice(1); if (h) history.replaceState(null, '', location.pathname); if (h.startsWith('n-') && TABS().some(t => t[0] === h.slice(2))) tab = h.slice(2);   // 첫 화면은 늘 대시보드. 알림을 눌러 연 때만(#n-화면) 그 화면으로
    shell(); pushNote(`앱 열림 · 허용 ${permNow()} · 준비 ${DB.pushReady()}`); pushAuto();
  }

  /* ===== 알림 ===== */
  const Notification_ok = () => 'Notification' in window && Notification.permission === 'granted';
  function watch(prev) {
    for (const l of list(loans)) {
      const o = prev[l.id]; if (o && o.status === l.status) continue;
      const what = `${l.name} ${l.okQty || l.qty}${l.unit}`;
      if (l.from === mySite() && l.by !== authUser.uid) {
        if (l.status === 'req') alertMe(`${l.urgent ? '[긴급] ' : ''}${site(l.to).name}에서 대여 요청`, `${what} · ${dayOf(l.start)} ~ ${dayOf(l.due)} · ${person(l.to, l.byTitle, l.byName)}`, l.id + 'req', 'loans', l.urgent);
        if (l.status === 'ret') alertMe(`${site(l.to).name} 반납 완료`, `${what} · 회수 확인을 해 주세요`, l.id + 'ret', 'loans');
        if (l.status === 'cancel') alertMe(`${site(l.to).name} 요청 취소`, what, l.id + 'cancel', 'loans');
      } else if (l.by === authUser.uid) {
        if (l.status === 'ok') alertMe(`${site(l.from).name} 대여 승인`, `${what} · ${person(l.from, l.okTitle, l.okName)} ${l.okPhone || ''}`, l.id + 'ok', 'loans');
        if (l.status === 'lent') alertMe(`${site(l.from).name} 대여 완료`, `${what} · 우리 현장 자재에 추가했습니다`, l.id + 'lent', 'items');
        if (l.status === 'no') alertMe(`${site(l.from).name} 대여 거절`, `${what}${l.okMemo ? ' · ' + l.okMemo : ''}`, l.id + 'no', 'loans');
        if (l.status === 'done') alertMe('회수 확인 완료', what, l.id + 'done', 'loans');
      }
    }
  }
  let ac;
  document.addEventListener('pointerdown', () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); });
  function beep(n) {
    if (!ac) return;
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .35;
      o.frequency.value = i % 2 ? 660 : 880; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .3);
    }
  }
  function alertMe(title, body, tag, to, urgent) {
    toast(title + ' — ' + body); beep(urgent ? 6 : 2);
    if (navigator.vibrate) try { navigator.vibrate(urgent ? [300, 120, 300, 120, 300] : 200); } catch (_) { /* 지원 안 함 */ }
    if (document.hidden && Notification_ok() && reg) reg.showNotification(title, { body, tag, icon: 'icon-192.png', badge: 'badge.png', requireInteraction: !!urgent, data: { tab: to } });
  }
  /* 삼성 인터넷으로 설치한 앱은 알림 허용 요청에 응답이 없는 경우가 있어(2026-12-24 갤럭시에서 확인) Chrome으로 넘김 */
  const SAM = /SamsungBrowser/.test(navigator.userAgent);
  const toChrome = () => html`<a class="btn main sm" href="intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end">Chrome으로 열기</a>`;
  function notifyBox() {
    if (me && me.status === 'approved' && hq()) return '';
    if (pushBusy === 'auto' || Notification_ok() && (DB.pushOn() || !DB.pushReady())) return '';
    if (pushBusy) return html`<div class="note" role="status"><b>알림을 등록하는 중입니다</b><p>최대 1분 걸립니다. 다른 메뉴로 옮겨도 계속 진행됩니다.</p></div>`;
    if (IOS && !installed()) return html`<div class="note"><b>아이폰에서 알림을 받으려면</b><p>Safari 아래쪽 공유 버튼을 누르고 ‘홈 화면에 추가’를 고른 뒤, 홈 화면에 생긴 앱으로 여세요.</p></div>`;
    if (!('Notification' in window)) return html`<div class="note"><p>이 브라우저는 알림을 지원하지 않습니다. 안드로이드는 Chrome, 아이폰은 홈 화면에 추가한 앱으로 여세요.</p></div>`;
    if (Notification.permission === 'denied') return html`<div class="note"><b>알림이 막혀 있습니다</b><p>휴대폰이나 브라우저 설정에서 이 사이트의 알림을 허용해 주세요.</p></div>`;
    if (SAM) return html`<div class="note"><b>알림은 Chrome에서 켜 주세요</b><p>삼성 인터넷에서는 알림 허용이 안 될 수 있습니다. Chrome으로 열어 로그인한 뒤 알림을 켜세요.</p>${toChrome()} <button type="button" class="btn sm" data-act="notify">여기서 켜기</button></div>`;
    return html`<div class="note"><b>대여 요청 알림을 켜세요</b><p>켜야 다른 현장의 긴급 요청을 바로 받습니다.</p>${pushErr && html`<p class="err">${pushErr}</p>`}<button type="button" class="btn main sm" data-act="notify">알림 켜기</button></div>`;
  }
  /* 등록 상태는 화면이 아니라 여기에 둠. 메뉴를 옮겨 다시 그려도 '등록 중'이 유지됨 */
  let pushErr = '', pushBusy = '';   // pushBusy: ''=안 하는 중, auto=앱이 스스로, ask=버튼으로
  const pushDraw = () => { if (me && me.status === 'approved') render(); else if (me) viewWait(); };
  /* 안 되는 휴대폰의 원인을 관리자가 볼 수 있게 마지막 상태 한 건만 남김 */
  const pushNote = res => DB.pushLog({ at: DB.now(), ver: VER, res, app: installed(), ua: navigator.userAgent.slice(0, 200) }).catch(e => console.warn('pushLog', e));
  const permNow = () => 'Notification' in window ? Notification.permission : '지원 안 함';
  async function pushGo(how) {
    if (pushBusy) return;
    let step = '알림 허용', err = '', res = 'ok';
    pushBusy = how; if (how === 'ask') pushErr = '';
    try {
      const ask = Notification_ok() ? 'granted' : Notification.requestPermission(); pushDraw();
      if (how === 'ask') pushNote('버튼 누름 · 허용 ' + permNow());
      Promise.resolve(ask).then(() => setTimeout(pushAuto, 500), () => {});   // 늦게 허용해도 이어서 등록
      const p = await Promise.race([ask, new Promise((_, no) => setTimeout(() => no(new Error('허용 창이 20초 동안 응답하지 않음')), 20000))]);
      if (p !== 'granted') err = p === 'denied' ? '휴대폰이나 브라우저 설정에서 알림이 막혀 있습니다.' : '허용을 묻는 창에서 ‘허용’을 누르지 않았습니다.';
      else if (DB.pushReady()) {
        step = '앱 준비';
        reg = reg || await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('앱 준비가 끝나지 않음')), 15000))]);
        step = '기기 등록'; await DB.pushStart(reg);
        if (how === 'ask') toast('알림을 켰습니다.');
      } else { res = '이 브라우저는 꺼진 상태의 알림을 지원하지 않음'; if (how === 'ask') toast('앱을 열어 둘 때만 알림이 울립니다.'); }
    } catch (e) { console.error('push', e); err = `등록 실패: ${step} · ${e.code || e.name || ''} ${String(e.message || e).slice(0, 160)}`; }
    pushErr = err; pushBusy = '';
    if (err && how === 'ask') toast('알림을 켜지 못했습니다. ' + err, true);
    pushDraw();
    pushNote(err || res);
  }
  const pushAuto = () => { if (me && me.status === 'approved' && Notification_ok() && DB.pushReady() && !DB.pushOn()) pushGo('auto'); };

  /* ===== 큰 틀 ===== */
  const TABS = () => [['dash', '대시보드'], ['sched', '달력'], ['learn', '학습·육성'], ['teach', '전문강사'], ['hw', '고위험'], ['map', '위치도'], ['items', '자재'], ['loans', '대여'], ['ledger', '대장'], ['sos', 'SOS'], ...(admin || mgr ? [['admin', '가입자']] : []), ['me', '내 정보']];
  /* 큰 묶음: 이름과 안에 든 화면. 묶음을 누르면 첫 화면부터 */
  const GROUPS = [['스케줄', ['sched', 'learn', 'teach']], ['자재관리', ['map', 'items', 'loans', 'ledger']]];
  const grp = k => GROUPS.find(g => g[1].includes(k));
  const MAIN = () => TABS().filter(([k]) => !grp(k) || grp(k)[1][0] === k).map(([k, t]) => grp(k) ? [k, grp(k)[0]] : [k, t]);
  const FOOT = ['dash', 'sched', 'hw', 'map'];   // 휴대폰 아래 메뉴. 나머지는 '전체'에
  const ICON = {
    dash: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', sched: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', hw: 'M12 4l9 16H3zM12 10v4M12 17v.2', menu: 'M4 7h16M4 12h16M4 17h16',
    items: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', map: 'M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
    learn: 'M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14',
    group: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    ledger: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', sos: 'M6 18v-5a6 6 0 1 1 12 0v5zM4 21h16M12 2v2M4 5l1.500 1.500M20 5l-1.500 1.500',
    loans: 'M4 8h14l-4-4M20 16H6l4 4', admin: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7M14 17l3 3 5-6', me: 'M12 12a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM3.500 21c.5-4.500 4-7 8.500-7s8 2.500 8.500 7' };

  function shell() {
    put(app, html`
      <header class="top"><img src="logo.png" alt="IPARK현대산업개발" width="822" height="88"><h1>시티오씨엘 현장 공조</h1><span class="who">${chip(me.site)} ${me.name}</span><button class="btn sosb" data-tab="sos">SOS<span id="sosn"></span></button></header>
      <nav id="nav" aria-label="메뉴"></nav>
      <nav id="sub"></nav>
      <div id="bars"></div>
      <main id="main" tabindex="-1"></main>
      <footer class="ft"><img src="slogan.png" alt="IPARK 삶을 바꾸는 비전" width="724" height="72"><span>시티오씨엘 7·8·9단지 · 용현학익1블럭부지조성공사 · 송도역세권구역도시개발사업부지조성공사 공조</span>${guideA('', '짧은 안내서', 1)}${guideA('', '자세한 안내서')}<a href="privacy.html">개인정보 안내</a></footer>`);
    draw(true);
  }
  function render() { if ($('#main')) draw(false); }
  function goTab(t) { tab = t; placing = false; gateAt = null; if (t !== 'map') spotKey = null; draw(true); scrollTo(0, 0); }

  const counts = () => ({ loans: todo().length, sos: sosTodo().length, learn: Object.values(learnTodo()).reduce((s, n) => s + n, 0), teach: Object.values(teachTodo()).reduce((s, n) => s + n, 0), admin: pending().filter(canOk).length + editList().filter(e => !e.ok).length });
  function draw(fresh) {
    if (!TABS().some(t => t[0] === tab)) { tab = 'dash'; fresh = true; }
    const n = counts(), g = grp(tab), big = g ? g[1][0] : tab, num = k => (grp(k) ? grp(k)[1] : [k]).reduce((s, x) => s + (n[x] || 0), 0), rest = MAIN().filter(([k]) => !FOOT.includes(k)), sum = rest.reduce((s, [k]) => s + (n[k] || 0), 0);
    const focusNav = document.activeElement && document.activeElement.closest('#nav, #sub');
    put($('#nav'), html`${MAIN().map(([k, t]) => html`<button data-tab="${k}" class="${!FOOT.includes(k) && 'sub2'}" ${big === k ? new Raw(`aria-current="${grp(k) ? 'true' : 'page'}"`) : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k === 'map' ? 'group' : k]}"/></svg>${t}${num(k) ? html`<b class="cnt" aria-label="처리할 일 ${num(k)}건">${num(k)}</b>` : ''}</button>`)}
      <button class="all" data-act="menu" ${!FOOT.includes(big) && new Raw('aria-current="true"')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON.menu}"/></svg>전체${sum > 0 && html`<b class="cnt" aria-label="처리할 일 ${sum}건">${sum}</b>`}</button>`);
    put($('#sosn'), n.sos > 0 && html`<b class="cnt" aria-label="회신할 요청 ${n.sos}건">${n.sos}</b>`);
    $('#sub').setAttribute('aria-label', g ? g[0] : '세부 메뉴');
    put($('#sub'), g && TABS().filter(([k]) => g[1].includes(k)).map(([k, t]) => html`<button data-tab="${k}" ${tab === k ? new Raw('aria-current="page"') : ''}>${t}${n[k] ? html`<b class="cnt" aria-label="처리할 일 ${n[k]}건">${n[k]}</b>` : ''}</button>`));
    if (focusNav) $(`#${focusNav.id === 'sub' && g ? 'sub' : 'nav'} [aria-current]`).focus();
    drawBars();
    if (tab === 'dash') (fresh || !$('#dMap')) ? viewDash() : keep(drawDash);
    else if (tab === 'sched') keep(viewSched);
    else if (tab === 'hw') keep(viewHaz);
    else if (tab === 'learn') keep(viewLearn);
    else if (tab === 'teach') keep(viewTeach);
    else if (tab === 'items') (fresh || !$('#ilist')) ? viewItems() : drawItems();
    else if (tab === 'map') (fresh || !$('#mapbox')) ? viewMap() : drawPins();
    else if (tab === 'loans') viewLoans();
    else if (tab === 'ledger') (fresh || !$('#ledger')) ? viewLedger() : drawLedger();
    else if (tab === 'sos') viewSos();
    else if (tab === 'admin') { if (!$('#main').contains(document.activeElement) || document.activeElement.tagName !== 'SELECT') viewAdmin(); }
    else {
      const f = !fresh && $('#main').contains(document.activeElement) && document.activeElement.dataset.act;
      viewMe();
      if (f && $(`#main [data-act="${f}"]`)) $(`#main [data-act="${f}"]`).focus();
    }
    if (fresh) $('#main').focus({ preventScroll: true });
  }
  function drawBars() {
    if (!$('#bars')) return;
    const od = loanList().filter(l => late(l) && (l.from === mySite() || l.to === mySite()));
    const req = todo().filter(l => l.status === 'req').sort((a, b) => !!b.urgent - !!a.urgent);
    put($('#bars'), html`${admin && shut() && html`<p class="bar"><span><b>플랫폼 수정 중</b> 이용자 접근을 막았습니다 · ${hm(maint.until)}에 자동으로 열림</span><button type="button" class="link go" data-act="shutOff">다시 열기</button></p>`}
      ${!connected && everConnected && html`<p class="bar off" role="status">인터넷이 끊겼습니다. 보이는 내용이 최신이 아닐 수 있습니다.</p>`}
      ${tab !== 'sos' && sosTodo().map(s => html`<button class="bar urgent" data-tab="sos"><span><b>SOS 지원 요청</b> ${site(s.site).name} · ${needText(s)}</span><span class="go">회신하기</span></button>`)}
      ${tab !== 'sos' && sosList().filter(s => !s.end && s.site === mySite()).map(s => html`<button class="bar" data-tab="sos"><span><b>우리 현장 SOS 진행 중</b> ${Object.keys(s.help || {}).length}개 현장 회신</span><span class="go">확인하기</span></button>`)}
      ${tab !== 'loans' && req[0] && html`<button class="bar ${req[0].urgent ? 'urgent' : ''}" data-tab="loans"><span><b>${req[0].urgent ? '긴급 대여 요청' : '대여 요청'}</b> ${site(req[0].to).name} ${req[0].name} ${req[0].qty}${req[0].unit}${req.length > 1 ? ` 외 ${req.length - 1}건` : ''}</span><span class="go">답변하기</span></button>`}
      ${tab !== 'loans' && tab !== 'me' && od[0] && html`<button class="bar" data-tab="loans"><span><b>반납 기한 경과</b> ${od[0].from === mySite() ? `${site(od[0].to).name}에 대여한` : `${site(od[0].from).name}에서 차용한`} ${od[0].name} ${od[0].okQty}${od[0].unit} (${dayOf(od[0].due)}까지)${od.length > 1 ? ` 외 ${od.length - 1}건` : ''}</span><span class="go">확인하기</span></button>`}
      ${tab !== 'me' && notifyBox()}`);
  }

  /* ===== 자재 ===== */
  function viewItems() {
    put($('#main'), html`
      <div class="mhead"><h2>자재 현황</h2>${!hq() && html`<div class="ac"><button class="btn" data-act="bulk">일괄 등록</button><button class="btn main" data-act="add">${admin || site(mySite()).name.length > 4 ? '' : site(mySite()).name + ' '}자재 등록</button></div>`}</div>
      <div class="filter">
        <div class="seg" role="group" aria-label="현장">${['all', ...CFG.order].map(k => html`<button data-site="${k}" aria-pressed="${F.site === k}">${k === 'all' ? '전체' : nameW(k)}</button>`)}</div>
        <input id="q" type="search" placeholder="자재 이름이나 위치로 찾기" aria-label="자재 찾기" value="${F.q}">
        <select id="cat" aria-label="구분"><option value="">모든 구분</option>${CFG.cats.map(c => html`<option ${F.cat === c && new Raw('selected')}>${c}</option>`)}</select>
      </div>
      <div id="ilist"></div>`);
    $('#q').oninput = e => { F.q = e.target.value; drawItems(); };
    $('#cat').onchange = e => { F.cat = e.target.value; drawItems(); };
    drawItems();
  }
  /* 차용한 자재: 대여 완료를 누르면 차용 현장 목록에 생기고, 반납 처리하면 사라짐. 대여 기록에서 바로 만들어 수량이 어긋나지 않음 */
  const borrowed = () => loanList().filter(l => l.status === 'lent').map(l => ({ id: l.id, loan: l, site: l.to, name: l.name, cat: (items[l.itemId] || {}).cat || '기타', place: '' }));
  function filtered() {
    const q = F.q.trim().toLowerCase();
    return [...list(items), ...borrowed()].filter(i => (F.site === 'all' || i.site === F.site) && (!F.cat || i.cat === F.cat) && (!q || (i.name + ' ' + i.place + ' ' + (i.memo || '') + (i.loan ? ' 차용 ' + site(i.loan.from).name : '')).toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.site.localeCompare(b.site));
  }
  /* 지금 누가 언제 대여받았고 누가 승인했는지 */
  const holder = l => html`<b>${person(l.to, l.byTitle, l.byName)}</b> ${l.okQty}${l.unit} · ${when(gaveAt(l))} 대여<br>${l.outName ? '대여 완료' : '승인'} ${person(l.from, l.outName ? l.outTitle : l.okTitle, l.outName || l.okName)} · 반납 예정 ${dayOf(l.due)}`;
  function using(id) {
    const all = byItem[id] || [], a = all.filter(isOut);
    return all.length > 0 && html`<div class="using">${a.slice(0, 2).map(l => html`<p class="${late(l) && 'late'}">${holder(l)}</p>`)}<button class="link" data-act="hist" data-id="${id}">대여 이력 ${all.length}건</button></div>`;
  }
  function hist(id) {
    const i = items[id], a = byItem[id] || [];
    openDlg(html`<div class="how"><h2>대여 이력</h2><p>${chip(i.site)} <b>${i.name}</b></p><ul class="hist">${a.map(l => html`<li><span class="st ${l.status}">${ST[l.status]}</span><p>${holder(l)}${l.doneAt && html`<br>회수 확인 ${person(l.from, l.doneTitle, l.doneName)} · ${when(l.doneAt)} · ${l.retQty}${l.unit}`}</p></li>`)}</ul><button type="button" class="btn main" data-close>닫기</button></div>`);
  }
  function rowIn(i) {
    const l = i.loan;
    return html`<li class="item lentin">
      <div class="nm"><b>${l.name}</b><span class="sub">${chip(l.to)} ${i.cat}</span></div>
      <div class="qt"><b>${l.okQty}</b><span>${l.unit}</span></div>
      <div class="pl">${chip(l.from)} <b>${site(l.from).name}에서 차용</b><small class="${late(l) && 'late'}">반납 예정 ${dayOf(l.due)}${late(l) && ' · 기한 경과'}</small><small>${when(gaveAt(l))} ${l.byName}</small></div>
      <div class="ac">${l.to === mySite() && html`<button class="btn main sm" data-act="ret" data-id="${l.id}">반납 처리</button>`}</div></li>`;
  }
  function row(i) {
    if (i.loan) return rowIn(i);
    const f = free(i), av = avail(i);
    return html`<li class="item">
      <div class="nm"><b>${i.name}</b><span class="sub">${chip(i.site)} ${i.cat}</span></div>
      <div class="qt ${f <= 0 ? 'zero' : ''}"><b>${f}</b><span>/ ${i.qty}${i.unit}</span>${i.lent > 0 && html`<small>대여 중 ${i.lent}</small>`}${held[i.id] > 0 && html`<small>인계 대기 ${held[i.id]}</small>`}</div>
      <div class="pl">${i.place}${i.x || i.px != null || gateAs(i.site, i.place) ? html` <button class="link" data-act="where" data-id="${i.id}">지도</button>` : ''}${i.memo && html`<small>${i.memo}</small>`}<small>${when(i.at)} ${i.byName}</small>${using(i.id)}</div>
      <div class="ac">${i.site !== mySite() && !hq() ? html`<button class="btn main sm" data-act="borrow" data-id="${i.id}" ${av <= 0 && new Raw('disabled')}>${av > 0 ? '대여 요청' : '잔여 없음'}</button>` : ''}
        ${canEdit(i) && html`<button class="btn main sm" data-act="move" data-id="${i.id}">반입·반출</button><button class="btn sm" data-act="edit" data-id="${i.id}">수정</button>`}</div></li>`;
  }
  function drawItems() {
    const a = filtered(), none = !Object.keys(items).length && !borrowed().length;
    put($('#ilist'), a.length ? html`<div class="ihead" aria-hidden="true"><span>자재</span><span>대여 가능 / 보유 수량</span><span>보관 위치</span><span></span></div><ul class="items">${a.map(row)}</ul>`
      : html`<p class="empty">${none ? hq() ? '아직 등록된 자재가 없습니다.' : '아직 등록된 자재가 없습니다. ‘자재 등록’이나 ‘일괄 등록’으로 우리 현장 자재부터 올려 주세요.' : '조건에 맞는 자재가 없습니다. 다른 현장이나 구분으로 찾아 보세요.'}</p>`);
  }
  /* 수량이 바뀔 때는 항상 대장 기록을 같이 씀. 규칙이 둘 중 하나만 쓰는 것을 막음 */
  const at = (id, v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [`items/${id}/${k}`, x]));
  function entry(st, id, name, unit, d, why, note) {
    const k = DB.key(), e = { at: DB.now(), itemId: id, name, unit, d, why, byName: me.name };
    if (note) e.note = note;
    return { [`items/${id}/lg`]: k, [`log/${st}/${k}`]: e };
  }
  /* 같은 보관 위치에 이미 찍어 둔 자리가 있으면 물려받음. x·y=항공 위치도, px·py=현장 전경사진(가로·세로 0~1000) */
  function coords(st, place, own) {
    const g = gateAs(st, place); if (g) return Object.fromEntries(['x', 'y', 'px', 'py'].map(k => [k, g[k] ?? null]));
    const pal = list(items).filter(x => x.site === st && x.place === place), o = {};
    for (const [a, b] of [['x', 'y'], ['px', 'py']]) { const s = own && own[a] != null ? own : pal.find(x => x[a] != null) || {}; o[a] = s[a] == null ? null : s[a]; o[b] = s[b] == null ? null : s[b]; }
    return o;
  }
  function fresh(v) {
    const g = gateAs(v.site, v.place); if (g) v = { ...v, place: g.name };
    if (list(items).some(x => x.site === v.site && x.name === v.name && x.place === v.place)) throw say(`‘${v.place}’에 ${v.name}이(가) 이미 있습니다. 그 자재의 ‘반입·반출’에서 수량을 늘려 주세요.`);
    const id = DB.key();
    return { ...at(id, { ...v, ...coords(v.site, v.place, v), lent: 0, at: DB.now(), byName: me.name }), ...entry(v.site, id, v.name, v.unit, v.qty, '자재 등록') };
  }
  const WHY = { in: ['구입', '본사 지원', '잔여분 반환', '수량 바로잡기', '기타'], out: ['지급', '현장 사용', '폐기', '수량 바로잡기', '기타'] };
  function moveForm(id) {
    const i = items[id];
    openDlg(html`<form id="f"><h2>반입·반출</h2><p>${chip(i.site)} <b>${i.name}</b><br><span class="hint">현장에 있는 수량 ${free(i)}${i.unit} · ${i.place}</span></p>
      <fieldset><legend>구분</legend><div class="pick sX"><label><input type="radio" name="k" value="in" required><span>반입 (들어옴)</span></label><label><input type="radio" name="k" value="out"><span>반출 (나감)</span></label></div></fieldset>
      <div class="two"><label>수량<input name="q" type="number" inputmode="numeric" min="1" max="99999" step="1" required></label><label>사유<select name="why"></select></label></div>
      <label>업체·사용처<input name="note" maxlength="100" placeholder="예: 골조팀 지급, 302동 1층"></label>
      <p class="hint">저장하면 대장에 자동으로 적힙니다. 다른 현장에 대여하는 자재는 ‘대여’에서 처리하면 따로 적지 않아도 됩니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    const f = $('#f'), set = () => { const o = f.k.value === 'out'; put(f.why, html`${WHY[o ? 'out' : 'in'].map(w => html`<option>${w}</option>`)}`); f.q.max = o ? free(items[id]) : 99999; };
    f.querySelectorAll('[name=k]').forEach(r => { r.onchange = set; }); set();
    onSubmit(f, async d => {
      need(); const n = d.k === 'out' ? -d.q : +d.q;
      await DB.update({ [`items/${id}/qty`]: DB.inc(n), [`items/${id}/at`]: DB.now(), [`items/${id}/byName`]: me.name, ...entry(items[id].site, id, items[id].name, items[id].unit, n, d.why, d.note.trim()) });
      dlg.close(); toast('저장하고 대장에 적었습니다.');
    });
  }
  function itemForm(id, st, keep) {
    const i = id ? items[id] : { cat: CFG.cats[0], unit: UNITS[0], ...keep, site: st || mySite() };
    if (!i) return;
    const s = i.site; let own = { x: i.x, y: i.y, px: i.px, py: i.py }, touched = false;
    openDlg(html`<form id="f"><h2>${id ? '자재 수정' : '자재 등록'}</h2>
      ${admin && !id ? html`<label>현장<select id="fs">${CFG.order.map(k => html`<option value="${k}" ${k === s && new Raw('selected')}>${site(k).name}</option>`)}</select></label>` : html`<p>${chip(s)}</p>`}
      <label>자재 이름<input name="name" value="${i.name}" maxlength="60" required placeholder="예: 들것, 소화기 3.3kg"></label>
      <div class="two"><label>구분<select name="cat">${CFG.cats.map(c => html`<option ${c === i.cat && new Raw('selected')}>${c}</option>`)}</select></label>
      ${unitField(i.unit, 'name="unit" required')}</div>
      ${id ? html`<p class="hint">보유 수량 ${i.qty}${i.unit} · 수량은 ‘반입·반출’에서 바꿉니다. 그래야 대장에 남습니다.</p>` : html`<label>보유 수량<input name="qty" type="number" inputmode="numeric" min="1" max="99999" step="1" value="${i.qty}" required></label>`}
      <label>보관 위치<input name="place" value="${i.place}" maxlength="80" required list="places" placeholder="예: 안전교육장 옆 비상물품 컨테이너"></label>
      ${gateList(s).length > 0 && html`<div class="gpick" id="gpk" role="group" aria-label="게이트에 있는 자재면 게이트 고르기"><span>게이트에 있으면</span>${gateList(s).map(g => html`<button type="button" class="btn sm" data-g="${g.name}">${g.name}</button>`)}</div>`}
      <datalist id="places">${placeOpts(s)}</datalist>
      <div class="lb"><span id="pickh">위치도</span>에서 위치 누르기 <small>(선택)</small></div><div id="pick"></div><p class="hint" id="pickt"></p>
      <label>메모<input name="memo" value="${i.memo}" maxlength="200" placeholder="예: 열쇠는 안전팀 보관"></label>
      <p class="err" role="alert"></p>
      <div class="btns">${id && html`<button type="button" class="btn danger" id="del">삭제</button>`}<button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    const f = $('#f');
    if ($('#fs')) $('#fs').onchange = e => { itemForm(null, e.target.value, Object.fromEntries(new FormData(f))); $('#fs').focus(); };   // 적은 내용은 두고 현장만 바꿈
    let m = null, ph = null;
    photoOf(s).then(p => {
      if (!f.isConnected) return;
      ph = p; $('#pickh', f).textContent = p ? '현장 전경사진' : '위치도';
      m = MapView($('#pick', f), { focus: s, photo: p, gates: gatesOn([s], p), onPick(x, y) { const g = gateAs(s, f.place.value); if (g) return toast(`‘${g.name}’에 있는 자재는 게이트 자리에 표시됩니다. 다른 자리에 두려면 보관 위치 이름을 바꿔 주세요.`, true); Object.assign(own, unpos(p, x, y, s)); touched = true; show(); } }); show();
    });
    const show = () => { const g = gateAs(s, f.place.value); f.querySelectorAll('[data-g]').forEach(b => b.setAttribute('aria-pressed', !!g && b.dataset.g === g.name)); if (!m) return; const xy = pos(ph, g || own, s); m.setPins(xy ? [{ x: xy[0], y: xy[1], site: s }] : []); $('#pickt', f).textContent = g ? `‘${g.name}’ 자리에 표시됩니다. 게이트를 옮기면 자재도 함께 옮겨집니다.` : xy ? '위치를 표시했습니다. 다시 누르면 옮겨집니다.' : '화면을 끌어서 움직이고, + 로 확대할 수 있습니다.'; };
    /* 이미 등록한 보관 위치를 고르면 지도 위치도 따라옴 */
    if ($('#gpk')) { $('#gpk').onclick = e => { const b = e.target.closest('[data-g]'); if (b) { f.place.value = b.dataset.g; show(); } }; f.place.oninput = show; show(); }
    f.place.onchange = () => { if (gateAs(s, f.place.value)) return show(); const p = coords(s, f.place.value.trim()); if (!touched && (p.x != null || p.px != null)) { own = p; show(); } };
    onSubmit(f, async d => {
      need();
      const v = { name: d.name.trim(), cat: d.cat, unit: d.unit.trim(), place: d.place.trim(), memo: d.memo.trim() || null, ...Object.fromEntries(['x', 'y', 'px', 'py'].map(k => [k, own[k] == null ? null : own[k]])) };
      if (!v.name || !v.unit || !v.place) throw say('이름·단위·보관 위치를 적어 주세요.');
      const g = gateAs(s, v.place); if (g) Object.assign(v, { place: g.name }, coords(s, g.name));
      if (id) await DB.update(at(id, { ...v, at: DB.now(), byName: me.name }));
      else await DB.update(fresh({ ...v, site: s, qty: +d.qty }));
      dlg.close(); toast('저장했습니다.');
    });
    if (id) $('#del').onclick = async e => {
      const b = e.target;
      if (held[id] > 0) return ($('.err', f).textContent = '승인하고 아직 건네지 않은 수량이 있습니다. ‘대여’에서 대여 완료나 승인 취소를 먼저 해 주세요.');
      if ((items[id] || {}).lent > 0) return ($('.err', f).textContent = '대여 중인 수량이 있어 삭제할 수 없습니다. 회수를 확인한 뒤 삭제해 주세요.');
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 삭제'; $('.err', f).textContent = '지우면 되돌릴 수 없습니다. 한 번 더 누르면 지워집니다.'; return; }
      try {
        need(); const q = items[id].qty;
        if (q > 0) await DB.update({ [`items/${id}/qty`]: DB.inc(-q), ...entry(items[id].site, id, items[id].name, items[id].unit, -q, '목록에서 삭제') });
        await DB.update({ ['items/' + id]: null }); dlg.close(); toast('삭제했습니다.'); } catch (x) { $('.err', f).textContent = x.say || why(x); }
    };
  }

  /* ===== 자재 일괄 등록 =====
     엑셀 표를 붙여 넣거나 여러 줄을 적어 한 번에 저장. 적던 내용은 창을 닫아도 남겨 둠 */
  let draft = null;
  const BK = ['name', 'cat', 'qty', 'unit', 'place', 'memo'], BH = ['자재 이름', '구분', '수량', '단위', '보관 위치', '메모'], BMAX = 200;
  const BRE = { name: /이름|품명|자재명|품목|물품|^자재$/, cat: /구분|분류/, qty: /수량|개수/, unit: /단위/, place: /위치|장소/, memo: /메모|비고/ };
  function cells(t) {
    const rows = [[]]; let c = '', q = false; t = t.replace(/\r\n?/g, '\n');
    const end = () => { rows[rows.length - 1].push(c.trim()); c = ''; };
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (q) { if (x !== '"') c += x === '\n' ? ' ' : x; else if (t[i + 1] === '"') { c += x; i++; } else q = false; }
      else if (x === '"' && !c) q = true;
      else if (x === '\t') end(); else if (x === '\n') { end(); rows.push([]); } else c += x;
    }
    end(); return rows.filter(r => r.some(Boolean));
  }
  function parseBulk(t) {
    const a = cells(t); let ix = Object.fromEntries(BK.map((k, n) => [k, n]));
    if (a.length && a[0].some(x => BRE.name.test(x)) && a[0].some(x => BRE.qty.test(x))) { const h = a.shift(); ix = Object.fromEntries(BK.map(k => [k, h.findIndex(x => BRE[k].test(x))])); }   // 제목 줄이 있으면 열 순서는 상관없음
    return a.map(r => {
      const v = Object.fromEntries(BK.map(k => [k, r[ix[k]] || ''])), m = v.qty.match(/^([\d,]+)\s*(\D*)$/);
      if (m) { v.qty = m[1].replace(/,/g, ''); v.unit = v.unit || m[2].trim(); }
      v.unit = !v.unit || /^ea$/i.test(v.unit) ? 'EA' : /^box$/i.test(v.unit) ? '박스' : v.unit;
      if (v.cat && !CFG.cats.includes(v.cat)) { v.cat0 = v.cat; v.cat = CFG.cats.find(c => v.cat.includes(c) || c.includes(v.cat)) || '기타'; }
      return v;
    });
  }
  function bulkForm(st) {
    const s = st || (draft && canEdit({ site: draft.s }) ? draft.s : mySite());
    const blank = () => ({ cat: CFG.cats[0], unit: UNITS[0] });
    const line = v => { const own = !UNITS.includes(v.unit); return html`<fieldset class="br"><legend class="no"></legend>
      <input data-k="name" value="${v.name}" maxlength="60" placeholder="자재 이름" aria-label="자재 이름">
      <select data-k="cat" aria-label="구분">${CFG.cats.map(c => html`<option ${c === v.cat && new Raw('selected')}>${c}</option>`)}</select>
      <input data-k="qty" value="${v.qty}" type="number" inputmode="numeric" min="1" max="99999" step="1" placeholder="수량" aria-label="수량">
      <div class="u"><select data-unit aria-label="단위">${UNITS.map(u => html`<option ${u === v.unit && new Raw('selected')}>${u}</option>`)}<option value="" ${own && new Raw('selected')}>직접 입력</option></select><input data-k="unit" value="${v.unit}" maxlength="10" placeholder="예: 포" aria-label="단위 직접 입력" ${!own && new Raw('hidden')}></div>
      <input data-k="place" value="${v.place}" maxlength="80" list="places" placeholder="보관 위치" aria-label="보관 위치">
      <input data-k="memo" value="${v.memo}" maxlength="200" placeholder="메모 (선택)" aria-label="메모">
      <button type="button" class="rm" aria-label="이 줄 지우기">✕</button><p class="rerr"></p></fieldset>`; };
    openDlg(html`<form id="f" class="bulk" novalidate><h2>자재 일괄 등록</h2>
      ${admin ? html`<label>현장<select id="fs">${CFG.order.map(k => html`<option value="${k}" ${k === s && new Raw('selected')}>${site(k).name}</option>`)}</select></label>` : html`<p>${chip(s)}</p>`}
      <label>엑셀에서 붙여 넣기<textarea id="bp" rows="2" placeholder="엑셀에서 표를 복사해 여기에 붙여 넣으면 아래 줄이 채워집니다"></textarea></label>
      <p class="hint" id="bt">열 순서: 자재 이름, 구분, 수량, 단위, 보관 위치, 메모 <button type="button" class="link" id="bx">엑셀 양식 받기</button></p>
      <div><div class="br bhead" aria-hidden="true"><span></span>${BH.map(h => html`<span>${h}</span>`)}<span></span></div><div id="brs"></div></div>
      <datalist id="places">${placeOpts(s)}</datalist>
      <button type="button" class="btn" id="bmore">5줄 추가</button>
      <p class="hint">보관 위치를 비우면 바로 윗줄과 같은 위치로 등록합니다. 빈 줄은 저장하지 않습니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">등록</button></div></form>`);
    const f = $('#f'), box = $('#brs'), el = (r, k) => r.querySelector(`[data-k=${k}]`);
    const read = r => Object.fromEntries(BK.map(k => [k, el(r, k).value.trim()])), used = v => v.name || v.qty || v.place || v.memo;
    const rows = () => [...box.children], live = () => rows().filter(r => used(read(r)));
    const sync = () => { rows().forEach((r, n) => { r.querySelector('.no').textContent = n + 1; }); const a = live(); draft = a.length ? { s, rows: a.map(read) } : null; f.querySelector('[type=submit]').textContent = a.length ? `${a.length}건 등록` : '등록'; };
    const add = a => { box.insertAdjacentHTML('beforeend', a.slice(0, BMAX - rows().length).map(v => esc(line(v))).join('')); sync(); };
    const blanks = n => add(Array.from({ length: n }, blank));
    const paste = t => {
      const a = parseBulk(t); if (!a.length) return;
      rows().forEach(r => { if (!used(read(r))) r.remove(); });
      const room = BMAX - rows().length, etc = [...new Set(a.filter(v => v.cat0 && v.cat === '기타').map(v => v.cat0))];
      add(a.map(v => ({ ...v, cat: v.cat || CFG.cats[0] })));
      $('.err', f).textContent = a.length > room ? `한 번에 ${BMAX}줄까지입니다. ${a.length - room}줄은 넣지 못했으니 등록한 뒤 이어서 붙여 넣어 주세요.` : '';
      toast(`${Math.min(a.length, room)}줄을 넣었습니다.${etc.length ? ` 없는 구분(${etc.slice(0, 3).join(', ')})은 ‘기타’로 넣었습니다.` : ''} 내용을 확인한 뒤 등록하세요.`);
    };
    if (draft) add(draft.rows); else blanks(innerWidth < 768 ? 3 : 5);
    if ($('#fs')) $('#fs').onchange = e => { if (draft) draft.s = e.target.value; bulkForm(e.target.value); $('#fs').focus(); };
    $('#bmore').onclick = () => { const n = rows().length; blanks(5); if (rows()[n]) el(rows()[n], 'name').focus(); };
    $('#bx').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + BH.join(',') + '\r\n'], { type: 'text/csv' })); a.download = '자재_일괄등록_양식.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    f.addEventListener('paste', e => { const t = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; if (t && (e.target.id === 'bp' || /[\t\n]/.test(t.trim()))) { e.preventDefault(); paste(t); } });
    $('#bp').oninput = e => { if (/[\t\n]/.test(e.target.value.trim())) { paste(e.target.value); e.target.value = ''; } };   // 붙여넣기 신호를 주지 않는 휴대폰 자판
    box.onclick = e => { if (e.target.closest('.rm')) { e.target.closest('.br').remove(); if (!rows().length) blanks(1); sync(); } };
    for (const n of ['input', 'change']) box.addEventListener(n, e => { const r = e.target.closest('.br'); r.classList.remove('bad'); r.querySelector('.rerr').textContent = ''; sync(); });
    onSubmit(f, async () => {
      need();
      if ($('#bp').value.trim()) { paste($('#bp').value); $('#bp').value = ''; throw say('붙여 넣은 내용을 아래 줄에 넣었습니다. 확인한 뒤 다시 눌러 주세요.'); }
      const a = live(), seen = new Set(), have = new Set(list(items).filter(x => x.site === s).map(x => x.name + '|' + x.place)); let last = '', bad = 0;
      if (!a.length) throw say('등록할 자재를 한 줄 이상 적어 주세요.');
      const jobs = a.map(r => {
        const v = read(r), key = v.name + '|' + (v.place = v.place || last), q = +v.qty; last = v.place;
        const e = !v.name ? '자재 이름을 적어 주세요.' : !(Number.isInteger(q) && q >= 1 && q <= 99999) ? '수량은 1 이상의 숫자로 적어 주세요.' : !v.unit ? '단위를 적어 주세요.' : !v.place ? '보관 위치를 적어 주세요.'
          : v.name.length > 60 || v.unit.length > 10 || v.place.length > 80 || v.memo.length > 200 ? '글이 너무 깁니다. 이름 60자, 단위 10자, 위치 80자, 메모 200자까지입니다.'
          : have.has(key) ? '이미 등록된 자재입니다. 이 줄을 지우고 ‘반입·반출’에서 수량을 바꿔 주세요.' : seen.has(key) ? '위에 같은 자재가 있습니다. 한 줄로 합쳐 주세요.' : '';
        seen.add(key); r.classList.toggle('bad', !!e); r.querySelector('.rerr').textContent = e; if (e) bad++;
        return { r, v: { ...v, memo: v.memo || null, qty: q, site: s } };
      });
      if (bad) { box.querySelector('.bad').scrollIntoView({ block: 'center' }); throw say(`${bad}줄을 고쳐 주세요. 아직 아무것도 등록하지 않았습니다.`); }
      jobs.forEach(j => { el(j.r, 'place').value = j.v.place; });
      let n = 0; const pin = jobs.some(j => { const c = coords(s, j.v.place); return c.x == null && c.px == null; });
      for (let i = 0; i < jobs.length; i += 25) {
        const part = jobs.slice(i, i + 25);
        try { await DB.update(Object.assign({}, ...part.map(j => fresh(j.v)))); }
        catch (x) { throw say(`${n ? n + '건은 등록했습니다. 남은 줄만 다시 눌러 주세요. ' : ''}${x.say || why(x)}`); }
        part.forEach(j => j.r.remove()); n += part.length; sync();
      }
      draft = null; dlg.close(); toast(`${n}건을 등록했습니다.${pin ? ' 위치도에서 자리를 지정하면 핀이 생깁니다.' : ''}`);
    });
  }

  /* ===== 위치도 =====
     전체는 항공 위치도와 그 밖에 있는 현장(송도)의 전경사진, 현장을 고르면 그 현장이 올린 전경사진(없으면 항공 위치도) */
  const pos = (p, i, st = i.site) => { const c = both(st, i); return p ? (c.px == null ? null : [c.px, c.py * p.h / p.w]) : c.x == null ? null : [c.x, c.y]; };
  const unpos = (p, x, y, st) => both(st, p ? { px: Math.min(1000, Math.max(0, Math.round(x))), py: Math.min(1000, Math.max(0, Math.round(y * p.w / p.h))) } : { x, y });
  /* 전경사진과 항공 위치도를 맞춰 둔 현장(siteFit)은 한쪽 자리로 다른 쪽 자리를 계산. 사진에 찍은 자리가 먼저 */
  function both(st, c) {
    const t = fits[st], ok = (q, a, b, d, e) => q && q[0] >= a && q[0] <= b && q[1] >= d && q[1] <= e; if (!t) return c;
    if (c.px != null) { const q = t.to(c.px, c.py), y = ok(q, 430, 2050, 40, 1498); return { ...c, x: y ? q[0] : null, y: y ? q[1] : null }; }
    if (c.x != null) { const q = t.back(c.x, c.y), y = ok(q, 0, 1000, 0, 1000); return { ...c, px: y ? q[0] : null, py: y ? q[1] : null }; }
    return c;
  }
  /* 같은 곳 네 군데(사진 px,py = 지도 x,y)로 사진↔지도 변환을 구함. 비스듬히 찍은 사진도 됨. 한 줄로 늘어섰거나 순서가 엇갈리면 null */
  function fitOf(f) {
    const q = String(f || '').split(';').map(s => s.split(',').map(Number)); if (q.length !== 4 || q.some(a => a.length !== 4 || !a.every(Number.isFinite))) return null;
    const A = q.map(a => [a[0], a[1]]), B = q.map(a => [a[2], a[3]]), det = (p, i, j, k) => (p[j][0] - p[i][0]) * (p[k][1] - p[i][1]) - (p[k][0] - p[i][0]) * (p[j][1] - p[i][1]);
    for (const [i, j, k] of [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]) { const a = det(A, i, j, k), b = det(B, i, j, k); if (Math.abs(a) < 8000 || Math.abs(b) < 300 || a > 0 !== b > 0) return null; }
    const solve = (P, Q) => {
      const M = []; P.forEach(([x, y], n) => { const [u, v] = Q[n]; M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
      for (let c = 0; c < 8; c++) {
        let p = c; for (let r = c; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) return null;
        for (let r = 0; r < 8; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 9; j++) M[r][j] -= k * M[c][j]; }
      }
      const h = M.map((r, i) => r[8] / r[i]);
      return (x, y) => { const w = h[6] * x + h[7] * y + 1; return w > 1e-6 ? [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w] : null; };
    };
    const nm = (p, s, d) => p.map(([x, y]) => [(x - d[0]) / s, (y - d[1]) / s]), o = B[0], f1 = solve(nm(A, 1000, A[0]), nm(B, 1, o)), f2 = solve(nm(B, 1000, o), nm(A, 1, A[0]));
    if (!f1 || !f2) return null;
    const mv = (g, d, e) => (x, y) => { const r = g((x - d[0]) / 1000, (y - d[1]) / 1000); return r && [r[0] + e[0], r[1] + e[1]]; };
    const to = mv(f1, A[0], o), back = mv(f2, o, A[0]), rd = g => (x, y) => { const r = g(x, y); return r && r.map(Math.round); };
    return { to: rd(to), back: rd(back), raw: { to, back } };
  }
  /* 두 그림에서 같은 곳을 번갈아 네 번씩 누름. o: 제목, 안내, 그림 두 개(m), 누른 자리를 저장 단위로 바꾸기(to)와 되돌리기(from) */
  function fourPairs(k, o) {
    const a = []; let t = null;
    openDlg(html`<form id="f"><h2>${o.title}</h2><p>${chip(k)}</p>
      <p class="hint">현장 모서리나 도로 모퉁이처럼 두 사진에서 똑같이 보이는 곳 네 군데를 고르세요. 서로 멀리 떨어질수록 정확합니다.</p>
      <p class="note" id="fq" role="status"></p><div id="fp"></div><div id="fa" hidden></div>
      <button type="button" class="btn" id="fu">마지막 지우기</button>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">${o.ok}</button></div></form>`);
    const f = $('#f'), m = ['#fp', '#fa'].map((s, r) => MapView($(s), { ...o.m[r], onPick: (x, y) => { if (a.length < 8 && a.length % 2 === r) { a.push(o.to[r](x, y)); show(); } } }));
    const code = () => [0, 1, 2, 3].map(i => [...a[i * 2], ...a[i * 2 + 1]].join(',')).join(';');
    const show = () => {
      const n = a.length, end = n === 8, side = end || n % 2, no = Math.floor(n / 2) + 1; t = end ? fitOf(code()) : null;
      $('#fp').hidden = !!side; $('#fa').hidden = !side; $('#fu').disabled = !n; f.querySelector('[type=submit]').disabled = !t; f.querySelector('.err').textContent = '';
      $('#fq').textContent = !end ? `${no}/4 · ${side ? `방금 누른 ${no}번과 같은 곳을 ${o.name[1]}에서 누르세요.` : `${o.name[0]}에서 ${no}번 자리를 누르세요.`}` : t ? o.done : '네 곳이 한 줄로 모였거나 짝이 어긋났습니다. ‘마지막 지우기’로 다시 찍어 주세요.';
      const pin = r => a.filter((_, i) => i % 2 === r).map(([x, y], i) => ({ x, y: o.from[r](y), n: i + 1, site: k }));
      m[0].setPins(pin(0)); m[1].setPins(pin(1), t && o.area ? o.area(t) : []);
    };
    $('#fu').onclick = () => { a.pop(); show(); }; show();
    onSubmit(f, async () => { if (!t) throw say('네 곳을 모두 짝지어 주세요.'); await o.save(t, code()); });
  }
  const lim = (v, a, b) => Math.min(b, Math.max(a, Math.round(v))), inPh = p => (x, y) => [lim(x, 0, 1000), lim(y * p.w / p.h, 0, 1000)], upPh = p => y => y * p.h / p.w;
  function fitForm(k) {
    const p = photos[k]; if (!p) return;
    fourPairs(k, { title: '전경사진을 전체 지도와 맞추기', ok: '저장', name: ['전경사진', '전체 지도'], m: [{ photo: p }, { focus: k, hide: k }], to: [inPh(p), (x, y) => [lim(x, 430, 2050), lim(y, 40, 1498)]], from: [upPh(p), y => y],
      done: '노란 구간이 전경사진에 찍힌 범위입니다. 지도와 맞으면 저장하세요. 어긋나면 ‘마지막 지우기’로 다시 찍으세요.',
      area: t => { const c = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]].map(q => t.to(...q)); return c.every(Boolean) ? [{ a: c.flat(), site: k }] : []; },
      save: async (t, code) => { need(); await DB.update({ ['siteFit/' + k]: { f: code, at: DB.now(), byName: me.name } }); dlg.close(); shown(k); toast('맞췄습니다. 대시보드에도 전경사진이 나오고, 표시한 자리는 ‘전체’에서도 제자리에 나옵니다.'); } });
  }
  /* 위치도를 고친 뒤: 대시보드에서 고쳤으면 대시보드로, 아니면 자재 위치도로 */
  const shown = k => { if (tab === 'dash') return viewDash(); F.map = k; layer = 'photo'; viewMap(); };
  const nowPhoto = () => F.map !== 'all' && (layer === 'photo' || off(F.map)) && photos[F.map] || null;
  /* 사진은 커서, 바뀐 때(at)만 새로 받고 나머지는 이 기기에 둔 것을 씀(로그아웃하면 지움) */
  function onPic(path, cb, bad) {
    let n = 0; const key = './__pic/' + path;
    return DB.on(path + '/at', async at => {
      const no = ++n; if (at == null) return cb(null);
      let v = null; const box = await caches.open('ocl-photo').catch(() => null);
      try { const r = box && await box.match(key); v = r ? await r.json() : null; } catch (e) { console.error(e); }
      if (!v || v.at !== at) { try { v = await once(path); } catch (e) { return no === n && bad(e); } if (box && v) box.put(key, new Response(JSON.stringify(v))).catch(() => {}); }
      if (no === n) cb(v);
    }, bad);
  }
  function photoOf(k) {
    photoWait[k] = photoWait[k] || new Promise(res => offs.push(onPic('siteMap/' + k, v => {
      photos[k] = v && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.img) && v.w > 0 && v.h > 0 ? v : null;
      res(photos[k]); if (tab === 'map' && (F.map === k || F.map === 'all') && $('#mapbox')) viewMap(); if (tab === 'dash' && $('#dMaps')) keep(drawDash);
    }, e => { console.error(e); photos[k] = null; res(null); if (tab === 'dash' && $('#dMaps')) keep(drawDash); })));
    return photoWait[k].then(() => photos[k]);   // 그사이 바뀌었을 수 있어 늘 지금 사진을 줌
  }
  /* ----- 게이트: 현장 관리자가 자기 현장 것을 등록. 대시보드와 자재 위치도에 현장 색으로 나옴 ----- */
  const gateList = k => list(gates[k]).map(g => ({ ...g, site: k })).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
  /* 보관 위치 이름이 그 현장 게이트 이름과 같으면 게이트에 있는 자재. 핀은 게이트 자리를 따라감 */
  const nz = s => String(s || '').replace(/\s/g, ''), gateAs = (k, place) => gateList(k).find(g => nz(g.name) === nz(place));
  const atGate = (k, name) => list(items).filter(i => i.site === k && nz(i.place) === nz(name)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const locOf = i => { const g = gateAs(i.site, i.place); return g ? { ...i, x: g.x, y: g.y, px: g.px, py: g.py } : i; };
  const placeOpts = s => [...new Set([...gateList(s).map(g => g.name), ...list(items).filter(x => x.site === s).map(x => x.place)])].map(p => html`<option value="${p}">`);
  const gatesOn = (ks, ph) => ks.flatMap(gateList).flatMap(g => { const c = pos(ph, g, g.site); return c && off(g.site) === !!(off(g.site) && ph) ? [{ ...g, x: c[0], y: c[1] }] : []; });
  const gateSave = (k, id, g, more) => DB.update({ ...more, [`gates/${k}/${id}`]: { name: g.name, use: g.use || null, x: g.x ?? null, y: g.y ?? null, px: g.px ?? null, py: g.py ?? null, at: DB.now(), byName: me.name } });
  const gateTip = (c, k) => c.x == null && !off(k) ? ' ‘전체’와 대시보드에도 나오게 하려면 ‘전체 지도와 맞추기’를 하거나 ‘항공 위치도’에서도 자리를 지정해 주세요.' : '';
  function gateForm(k, id, c) {
    const g = id && (gates[k] || {})[id], names = gateList(k).filter(x => x.id !== id).map(x => x.name); let n = 1; while (names.includes(n + '번 게이트')) n++;
    openDlg(html`<form id="f"><h2>게이트 ${g ? '수정' : '등록'}</h2><p>${chip(k)}</p>
      <label>게이트 이름<input name="name" maxlength="12" required value="${g ? g.name : n + '번 게이트'}" placeholder="예: 1번 게이트"></label>
      <label>용도 <small>(선택)</small><input name="use" maxlength="30" value="${g && g.use}" placeholder="예: 덤프 진출, 보행자 출입"></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    onSubmit($('#f'), async d => {
      need(); const name = d.name.trim(); if (!name) throw say('게이트 이름을 적어 주세요.'); if (names.some(x => nz(x) === nz(name))) throw say('같은 이름의 게이트가 이미 있습니다.');
      const v = { ...g, ...c, name, use: d.use.trim() }, mv = g && g.name !== name ? atGate(k, g.name) : [];   // 이름을 바꾸면 그곳 자재의 보관 위치도 같이
      await gateSave(k, id || DB.key(), v, Object.assign({}, ...mv.map(i => at(i.id, { place: name }))));
      gateAt = null; dlg.close(); tab === 'dash' ? mapEdit(k) : viewMap(); toast(`‘${name}’ 저장했습니다.${gateTip(v, k)}`);
    });
  }
  function gateCard(k, id) {
    const g = (gates[k] || {})[id]; if (!g) return; const own = canPhoto(k), a = atGate(k, g.name);
    openDlg(html`<div class="how"><h2>${g.name}</h2><p>${chip(k)}</p>${g.use && html`<p>용도: ${g.use}</p>`}<p class="hint">${when(g.at)} ${g.byName} 등록</p>
      <h3>여기 있는 자재 ${a.length > 0 && html`<small>${a.length}종</small>`}</h3>${a.length ? html`<ul class="items slim" id="gItems">${a.map(row)}</ul>` : html`<p class="hint">아직 등록된 자재가 없습니다.</p>`}
      ${canEdit({ site: k }) && html`<button type="button" class="btn main" id="gItem">이 게이트에 자재 등록</button>`}${own && html`<button type="button" class="btn" id="gMove">위치 옮기기</button><button type="button" class="btn" id="gEdit">이름·용도 수정</button><button type="button" class="btn" id="gDel">삭제</button>`}<button type="button" class="btn" data-close>닫기</button></div>`);
    if ($('#gItems')) $('#gItems').onclick = e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.id, b); };
    if ($('#gItem')) $('#gItem').onclick = () => gateItem(k, id);
    if (!own) return;
    $('#gMove').onclick = () => { if (tab === 'dash') return mapEdit(k, id); dlg.close(); if (off(k) && !photos[k]) return toast('현장 전경사진이 있어야 자리를 지정할 수 있습니다.', true); gateAt = { site: k, id }; placing = false; F.map = k; viewMap(); scrollTo(0, 0); };
    $('#gEdit').onclick = () => gateForm(k, id);
    $('#gDel').onclick = () => {
      openDlg(html`<form id="f"><h2>게이트 삭제</h2><p>${chip(k)} <b>${g.name}</b></p><p>위치도와 대시보드에서 없어지며 되돌릴 수 없습니다.</p>${a.length > 0 && html`<p>이곳에 등록한 자재 ${a.length}종은 지워지지 않고 같은 자리에 남습니다.</p>`}<p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>취소</button><button type="submit" class="btn main">삭제</button></div></form>`);
      onSubmit($('#f'), async () => { need(); await DB.update(Object.assign({ [`gates/${k}/${id}`]: null }, ...atGate(k, g.name).map(i => at(i.id, coords(k, g.name))))); dlg.close(); toast('게이트를 삭제했습니다.'); });
    };
  }
  const gateItem = (k, id) => { const g = gates[k][id]; spotForm({ site: k, place: g.name, a: atGate(k, g.name), gate: id }); };
  async function pickGate(c) {
    const { site: k, id } = gateAt; return id ? moveGate(k, id, c) : gateForm(k, null, c);
  }
  async function moveGate(k, id, c) {
    const g = (gates[k] || {})[id], back = () => { gateAt = null; tab === 'dash' ? mapEdit(k) : viewMap(); }; if (!g) return back();
    try { need(); await gateSave(k, id, { ...g, ...c }); back(); toast(`${g.name} 위치를 옮겼습니다.${gateTip({ ...g, ...c }, k)}`); } catch (x) { toast(x.say || why(x), true); }
  }
  const spotSite = () => admin && F.map !== 'all' ? F.map : mySite();   // 새 위치를 넣을 현장
  function viewMap() {
    const k = F.map, pk = k === 'all' ? mySite() : k, ph = nowPhoto(), ks = k === 'all' ? CFG.order : [k]; ks.forEach(photoOf); if (gateAt && gateAt.site !== k) gateAt = null;
    put($('#main'), html`<div class="mhead"><h2>자재 위치도</h2>${!hq() && html`<button class="btn main" data-act="place">${placing ? '취소' : '위치도에 자재 등록'}</button>`}</div>
      ${placing && html`<p class="note" role="status">${placing === true ? `${admin && k === 'all' ? '' : site(spotSite()).name + ' '}자재가 있는 자리를 누르세요. ${admin ? '이미 있는' : '우리 현장'} 핀이나 게이트를 누르면 그 위치에 물품을 더합니다.` : `‘${placing.split('|')[1]}’의 새 자리를 누르세요.`}</p>`}
      ${gateAt && html`<p class="note" role="status">${site(gateAt.site).name} ${gateAt.id ? `${gates[gateAt.site][gateAt.id].name}의 새` : '게이트가 있는'} 자리를 누르세요. +를 눌러 확대하면 정확합니다.</p>`}
      <div class="seg" role="group" aria-label="볼 현장">${['all', ...CFG.order].map(x => html`<button data-focus="${x}" aria-pressed="${k === x}">${x === 'all' ? '전체' : nameW(x)}</button>`)}</div>
      ${(k !== 'all' && photos[k] || canPhoto(pk)) && html`<div class="mbar">${k !== 'all' && photos[k] && !off(k) && html`<div class="seg" role="group" aria-label="배경">${[['photo', '전경사진'], ['air', '항공 위치도']].map(([x, n]) => html`<button data-act="layer" data-id="${x}" aria-pressed="${layer === x}">${n}</button>`)}</div>`}
        ${canPhoto(pk) && html`<button class="btn sm" data-act="gateAdd" data-id="${pk}">${gateAt ? '게이트 표시 취소' : k === 'all' ? `${site(pk).name} 게이트 등록` : '게이트 등록'}</button>`}${canPhoto(pk) && html`<label class="btn sm up">${site(pk).name} 전경사진 ${photos[pk] ? '교체' : '등록'}<input type="file" id="phf" accept="image/*"></label>`}${ph && !off(k) && canPhoto(k) && html`<button class="btn sm" data-act="fit" data-id="${k}">전체 지도와 ${fits[k] ? '다시 ' : ''}맞추기</button>`}</div>`}
      ${admin && noPhoto && html`<div class="note"><b>항공 위치도 사진이 아직 없습니다</b><p>‘관리자용’ 폴더의 위치도_사진.jpg를 올리면 승인된 이용자에게만 보입니다.</p><label class="btn main sm up">사진 올리기<input type="file" id="mapf" accept="image/jpeg"></label></div>`}
      <div class="mapg ${k === 'all' && 'all'}" id="mapbox">${ks.map(x => html`<figure class="mp mp${x}"><figcaption><b><i class="sw s${x}"></i>${nameW(x)}</b><span class="ac">${k === 'all' ? html`<button class="btn sm" data-focus="${x}" aria-label="${site(x).name}만 보기">이 현장만</button>` : ph && html`<small class="hint">전경사진 ${when(ph.at)} ${ph.byName}</small>`}</span></figcaption><div id="mMap${x}"></div></figure>`)}</div>
      <p class="hint" id="mTip" role="status"></p><section id="spot"></section>`);
    const busy = () => toast('핀이나 게이트가 없는 빈 자리를 눌러 주세요.', true);
    maps = ks.map(x => {
      const el = $('#mMap' + x), p = baseOf(x), o = { k: x, p, no: photos[x], s: [], g: [] };
      if (noPic(x)) { put(el, noMap(x)); return o; }
      o.m = MapView(el, { ...siteOn(x, p), fit: true, still: true, short: k === 'all',
        onGate: i => { const g = o.g[i]; placing === true && canEdit(g) ? gateItem(g.site, g.id) : gateAt || placing ? busy() : gateCard(g.site, g.id); },
        onPin: n => { const s = o.s[n]; gateAt || placing && placing !== true ? busy() : placing && canEdit(s) ? spotForm(s) : spotCard(s); },
        onPick: (a, b) => { const q = unpos(p, a, b, x); gateAt ? pickGate(q) : placing === true ? canEdit({ site: x }) ? spotForm({ ...q, site: x }) : toast('우리 현장 지도에서 자리를 눌러 주세요.', true) : placing && pickSpot(q); } });
      return o;
    });
    if ($('#mapf')) $('#mapf').onchange = e => {
      const r = new FileReader(), f = e.target.files[0]; if (!f) return;
      if (f.size > 2e6) return toast('사진이 너무 큽니다. 2MB 이하로 올려 주세요.', true);
      r.onload = async () => { try { need(); await DB.update({ map: { img: r.result, at: DB.now() } }); viewMap(); toast('위치도 사진을 올렸습니다.'); } catch (x) { toast(x.say || why(x), true); } };
      r.readAsDataURL(f);
    };
    if ($('#phf')) $('#phf').onchange = e => { const f = e.target.files[0]; if (f) photoForm(pk, f); };
    drawPins();
  }
  const noMap = k => html`<div class="nomap"><b>${photos[k] === undefined ? '불러오는 중입니다…' : '현장 전경사진이 아직 없습니다'}</b>${photos[k] === null && html`<p>${canPhoto(k) ? '전경사진을 등록하면 그 위에 자재와 고위험작업 위치를 표시할 수 있습니다.' : '이 현장의 관리자가 전경사진을 등록하면 여기에 나옵니다.'}</p>`}</div>`;
  /* 휴대폰 사진은 커서 긴 변 1600으로 줄임. 이때 촬영 위치(GPS) 같은 숨은 정보도 빠짐 */
  async function shrink(file, side = 1600, cap = 9e5) {
    const b = await createImageBitmap(file), z = Math.min(1, side / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.width * z)); c.height = Math.max(1, Math.round(b.height * z));
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    for (const q of [.8, .65, .5, .35]) { const img = c.toDataURL('image/jpeg', q); if (img.length < cap || q === .35) return { img, w: c.width, h: c.height }; }
  }
  async function photoForm(k, file) {
    let p; try { p = await shrink(file); } catch (x) { console.error(x); return toast('이 사진은 열 수 없습니다. JPG나 PNG 사진으로 올려 주세요.', true); }
    const old = await photoOf(k), hz = old && off(k) ? await hazAhead(k) : [];
    if (old && (fits[k] || hz.length || [...list(items).filter(i => i.site === k), ...gateList(k)].some(i => i.px != null))) return swapForm(k, old, p, hz);
    openDlg(html`<form id="f"><h2>전경사진 ${old ? '교체' : '등록'}</h2><p>${chip(k)}</p><img class="prev" src="${p.img}" alt="올릴 전경사진 미리보기">
      <p class="hint">승인된 이용자만 볼 수 있습니다.${old && ' 지금 사진은 새 사진으로 바뀌며 되돌릴 수 없습니다.'}</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>취소</button><button type="submit" class="btn main">${old ? '교체' : '등록'}</button></div></form>`);
    onSubmit($('#f'), async () => {
      need(); await DB.update({ ['siteMap/' + k]: { ...p, at: DB.now(), byName: me.name } });
      photos[k] = { ...p, at: Date.now(), byName: me.name }; dlg.close(); shown(k); if (tab === 'dash' && !off(k)) { fitForm(k); return toast('전경사진을 등록했습니다. 네 곳을 짝지으면 대시보드에 나옵니다.'); }
      toast(off(k) ? '전경사진을 등록했습니다. 이제 사진 위에 위치를 표시할 수 있습니다.' : '전경사진을 등록했습니다. ‘전체 지도와 맞추기’를 한 번 해 두면 자재가 ‘전체’에서도 제자리에 나옵니다.');
    });
  }
  /* ----- 전경사진 교체: 옛 사진에 표시한 자리를 새 사진의 같은 곳으로 옮김. 자동으로 못 맞추면 네 곳을 직접 짝지음 ----- */
  /* 사진에만 있는 현장(송도)은 고위험작업 자리도 사진 기준이라, 오늘부터 2주치를 함께 옮김 */
  const hazAhead = async k => (await Promise.all([...Array(14).keys()].map(n => new Promise(res => { let end = null, done = false; const d = new Date(today() + 'T12:00'); d.setDate(d.getDate() + n); const fin = v => { if (done) return; done = true; res(list(v)); setTimeout(() => end && end()); }; end = DB.on('hazards', fin, e => { console.error(e); fin({}); }, { by: 'date', eq: d.toLocaleDateString('sv-SE') }); })))).flat().filter(h => h.site === k && h.x != null);
  const mover = h => { const go = m => (x, y) => { x /= 1000; y /= 1000; const w = m[6] * x + m[7] * y + m[8]; return w * m[8] > 1e-9 ? [1000 * (m[0] * x + m[1] * y + m[2]) / w, 1000 * (m[3] * x + m[4] * y + m[5]) / w] : null; }, [a, b, c, d, e, f, g, i, j] = h; return { to: go(h), back: go([e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d]) }; };
  /* 옮긴 뒤의 자리들. 새 사진 밖으로 나간 자리는 전체 지도 자리만 남기고, 그것도 없으면 사진 가장자리에 둠 */
  function moved(k, old, p, t, hz) {
    let out = 0; const one = c => {
      const b = fits[k] ? both(k, c) : c, r = { x: b.x ?? null, y: b.y ?? null }; if (b.px == null) return { ...r, px: null, py: null };
      const q = t.to(b.px, b.py), ok = q && q.every(v => v >= 0 && v <= 1000); if (!ok) out++;
      return ok ? { ...r, px: Math.round(q[0]), py: Math.round(q[1]) } : r.x != null || !q ? { ...r, px: r.x != null ? null : 500, py: r.x != null ? null : 500 } : { ...r, px: lim(q[0], 0, 1000), py: lim(q[1], 0, 1000) };
    };
    const H = p.h / p.w * 1000, xy = (x, y) => { const q = t.to(x, y * old.w / old.h) || [500, 500]; return [lim(q[0], 1, 1000), lim(q[1] * p.h / p.w, 1, Math.round(H))]; };
    const its = list(items).filter(i => i.site === k).map(locOf).filter(i => i.px != null || i.x != null).map(i => ({ id: i.id, place: i.place, ...one(i) })), gs = gateList(k).map(g => ({ ...g, ...one(g) }));
    const hs = hz.map(h => { const [x, y] = xy(h.x, h.y); return { id: h.id, x, y, zone: !h.zone || h.zone === 'all' ? h.zone || null : h.zone.split(';').map(s => { const n = s.split(',').map(Number), o = []; for (let i = 0; i + 1 < n.length; i += 2) o.push(...xy(n[i], n[i + 1])); return o.join(','); }).join(';') }; });
    return { its, gs, hs, out, fit: newFit(k, t) };
  }
  /* 전체 지도와 맞춘 값도 새 사진 것으로 바꿈. 저장은 정수라서, 네 귀퉁이 근처에서 지도 자리가 정수에 가장 가까운 곳을 고름 */
  function newFit(k, t) {
    if (!fits[k]) return null; const at = (x, y) => { const q = t.back(x, y); return q && fits[k].raw.to(...q); };
    const c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([r, s]) => { let b = null; for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const x = r ? 1000 - i : i, y = s ? 1000 - j : j, q = at(x, y); if (!q || q[0] < 0 || q[1] < 0) continue; const e = Math.hypot(q[0] - Math.round(q[0]), q[1] - Math.round(q[1])); if (!b || e < b.e) b = { e, f: [x, y, Math.round(q[0]), Math.round(q[1])].join(',') }; } return b; });
    const f = c.every(Boolean) && c.map(b => b.f).join(';'), n = f && f.length <= 79 && fitOf(f);
    return n && [[100, 100], [900, 100], [900, 900], [100, 900], [500, 500]].every(q => { const a = at(...q), b = n.raw.to(...q); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5; }) ? f : null;
  }
  function swapForm(k, old, p, hz, t) {
    openDlg(html`<form id="f"><h2>전경사진 교체</h2><p>${chip(k)}</p><p class="note" id="ps" role="status"></p><div id="pv"></div>
      <p class="hint">승인된 이용자만 볼 수 있습니다. 지금 사진은 새 사진으로 바뀌며 되돌릴 수 없습니다.</p>
      <button type="button" class="btn" id="pm">직접 맞추기</button>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>취소</button><button type="submit" class="btn main">교체</button></div></form>`);
    const f = $('#f'), go = f.querySelector('[type=submit]'), v = MapView($('#pv'), { photo: p }), msg = s => { $('#ps', f).textContent = s; };
    const cnt = m => [[new Set(m.its.filter(i => i.px != null).map(i => i.place)).size, '자재 위치', '곳'], [m.gs.filter(g => g.px != null).length, '게이트', '곳'], [m.hs.length, '고위험작업', '건']].filter(x => x[0]).map(([n, a, b]) => `${a} ${n}${b}`).join(', ');
    const lay = m => { const y = c => c.py * p.h / p.w, g = {}; m.its.filter(i => i.px != null).forEach(i => { (g[i.place] = g[i.place] || { x: i.px, y: y(i), site: k, n: 0, label: i.place }).n++; }); v.setPins(Object.values(g), [], m.gs.filter(c => c.px != null).map(c => ({ ...c, x: c.px, y: y(c) }))); };
    const ready = () => {
      const m = moved(k, old, p, t, hz), n = cnt(m); lay(m); go.disabled = false;
      msg(`${n ? `${n}을 새 사진의 같은 자리로 옮겼습니다. 아래에서 자리가 맞는지 보고 ‘교체’를 누르세요.` : '새 사진을 전체 지도와도 맞췄습니다. ‘교체’를 누르세요.'} 어긋나 보이면 ‘직접 맞추기’를 누르세요.${m.out ? ` 새 사진에 안 보이는 ${m.out}곳은 ${off(k) ? '사진 가장자리에 둡니다' : '전체 지도 자리를 그대로 씁니다'}.` : ''}`);
    };
    $('#pm').onclick = () => fourPairs(k, { title: '새 사진에 직접 맞추기', ok: '맞추기', name: ['지금 사진', '새 사진'], m: [{ photo: old }, { photo: p }], to: [inPh(old), inPh(p)], from: [upPh(old), upPh(p)], done: '네 곳을 모두 짝지었습니다. ‘맞추기’를 누르면 옮긴 자리를 미리 볼 수 있습니다.', save: async q => swapForm(k, old, p, hz, q.raw) });
    if (t) ready(); else {
      go.disabled = true; msg('새 사진에서 같은 자리를 찾고 있습니다. 10초쯤 걸리고, 휴대폰은 더 걸릴 수 있습니다.');
      PhotoFit(old.img, p.img).catch(x => { console.error(x); return null; }).then(r => {
        if (!f.isConnected) return; if (r && r.sure) { t = mover(r.h); return ready(); }
        go.disabled = false; go.textContent = '맞추지 않고 교체'; msg('두 사진에서 같은 곳을 충분히 찾지 못했습니다. ‘직접 맞추기’를 눌러 네 곳을 짝지으면 표시한 자리가 모두 옮겨집니다. 맞추지 않고 교체하면 표시는 사진의 옛 자리에 그대로 남습니다.');
      });
    }
    onSubmit(f, async () => {
      need(); const U = { ['siteMap/' + k]: { ...p, at: DB.now(), byName: me.name } }, m = moved(k, old, p, t || { to: (x, y) => [x, y], back: (x, y) => [x, y] }, t ? hz : []), fx = !!fits[k];
      m.its.forEach(({ id, place, x, y, px, py }) => Object.assign(U, at(id, { ...(fx && { x, y }), px, py })));
      m.gs.forEach(({ id, site: _, ...g }) => { U[`gates/${k}/${id}`] = { ...g, at: DB.now(), byName: me.name }; });
      m.hs.forEach(h => { U[`hazards/${h.id}/x`] = h.x; U[`hazards/${h.id}/y`] = h.y; if (h.zone) U[`hazards/${h.id}/zone`] = h.zone; });
      if (fx) U['siteFit/' + k] = t && m.fit ? { f: m.fit, at: DB.now(), byName: me.name } : null;
      await DB.update(U); photos[k] = { ...p, at: Date.now(), byName: me.name }; dlg.close(); shown(k); if (tab === 'dash' && !off(k) && !(t && m.fit)) fitForm(k);
      toast(!t ? '전경사진을 교체했습니다. 핀 자리를 확인해 주세요.' : fx && !m.fit ? '전경사진을 교체하고 표시한 자리를 옮겼습니다. ‘전체 지도와 맞추기’는 다시 해 주세요.' : '전경사진을 교체하고 표시한 자리를 모두 옮겼습니다.');
    });
  }
  async function pickSpot(c) {
    const m = {}, key = placing; list(items).filter(i => i.site === key.split('|')[0] && nz(i.place) === nz(key.split('|')[1])).forEach(i => Object.assign(m, at(i.id, c)));
    try { need(); await DB.update(m); placing = false; spotKey = key; viewMap(); toast('위치를 옮겼습니다.'); } catch (x) { toast(x.say || why(x), true); }
  }
  let spotKey = null, maps = [], rows = [];   // maps: 지금 보이는 현장별 지도 {k 현장, p 전경사진, m 지도, s 핀, g 게이트}, rows: 아래 목록의 위치
  /* 이 현장 지도의 바탕. '전체'에서도 전경사진. 전체 지도와 맞추지 않았으면 자재 자리가 더 많이 찍힌 쪽. 사진 밖에 자재나 게이트가 있으면 항공 위치도 */
  function baseOf(k) {
    if (F.map !== 'all') return nowPhoto();
    const p = photos[k]; if (!p || off(k)) return p || null; const its = list(items).filter(i => i.site === k).map(locOf), g = gateList(k);
    if (!fits[k]) { const a = its.length ? its : g, n = c => a.filter(i => i[c] != null).length; return n('px') >= n('x') ? p : null; }
    return [...its, ...g].every(i => { if (i.px != null || i.x == null) return true; const q = toPh(k, p, i.x, i.y); return q && q[0] >= 0 && q[0] <= 1000 && q[1] >= 0 && q[1] <= 1000 * p.h / p.w; }) ? p : null;
  }
  function spotsOf(v, ph, far) {   // v: 현장, far: 자리가 없는 자재도 가운데 핀으로
    const g = {}, no = {};
    for (const i of list(items)) {
      if (i.site !== v) continue;
      const gt = gateAs(i.site, i.place), place = gt ? gt.name : i.place, key = i.site + '|' + place, c = gt && pos(ph, gt) || pos(ph, i), o = c ? g : no;
      (o[key] = o[key] || { key, site: i.site, x: c && c[0], y: c && c[1], place, gate: gt && pos(ph, gt) && gt.id, a: [] }).a.push(i);
    }
    const a_ = Object.values(g), gone = Object.values(no).filter(s => !g[s.key]);
    /* 항공 위치도에 자리가 없는 자재도 빠지지 않게 현장마다 핀 하나로 묶음(위치도 '전체'와 대시보드) */
    if (tab === 'dash' || far && !placing) for (const k of [v]) {
      const l = Object.values(no).filter(s => s.site === k); if (!l.length) continue;
      const [x, y] = midPh(k, ph), a = l.flatMap(s => s.a);
      a_.push({ key: 'auto|' + k, auto: true, site: k, x, y, place: `자재 ${a.length}종 (위치 ${l.length}곳)`, a });
    }
    return { spots: a_, lost: gone };
  }
  function drawPins() {
    if (maps.some(o => o.p !== baseOf(o.k) || off(o.k) && o.no !== photos[o.k])) return viewMap();   // 사진이 도착했거나 바탕이 바뀜
    rows = []; let now = null;
    for (const o of maps) {
      const r = spotsOf(o.k, o.p, F.map === 'all'), g = gatesOn([o.k], o.p); o.s = r.spots;
      o.g = g;   // 가까운 게이트를 볼 수 있게 자재가 없는 게이트도 항상
      rows.push(...[...o.s.filter(s => !s.auto), ...r.lost.map(s => ({ ...s, no: true }))].sort((a, b) => a.place.localeCompare(b.place, 'ko', { numeric: true })));
      now = now || o.s.find(s => s.key === spotKey);
      if (o.m) o.m.setPins(o.s.map(s => ({ ...s, n: s.a.length, col: s.key === spotKey ? '#FFC400' : null, label: `${site(s.site).name} ${s.place}${s.auto ? '' : ` 자재 ${s.a.length}종`}` })), [], o.g);
    }
    const g1 = maps.flatMap(o => o.g)[0], gt = g1 ? ` · 네모(${MapView.gate(g1.name)})는 게이트` : '', lost = maps.flatMap(o => o.m ? gateList(o.k).filter(g => !o.g.some(x => x.id === g.id)).map(g => `${F.map === 'all' ? site(o.k).name + ' ' : ''}${g.name}`) : []), ng = maps.filter(o => !gateList(o.k).length).map(o => site(o.k).name), gn = ng.length ? ` · 게이트 미등록: ${F.map === 'all' ? ng.join(', ') : '게이트를 등록하면 여기에 나옵니다'}` : '';
    $('#mTip').textContent = (now ? `노란 핀: ${site(now.site).name} ${now.place}` : maps.some(o => o.s.length) ? '동그란 핀은 자재 · 숫자는 물품 종류의 수 · 누르면 물품과 수량' : '표시할 자재가 없습니다.') + gt + (lost.length ? ` · 이 지도에 자리 없는 게이트: ${lost.join(', ')}` : '') + gn;
    spotList();
  }
  /* 지도 아래: 현장마다 카드 하나에 위치와 물품·수량 */
  function spotList() {
    const gl = F.map === 'all' ? [] : gateList(F.map);
    put($('#spot'), html`<h3>위치별 물품·수량</h3><div class="sites ${F.map === 'all' && 'all'}">${maps.map(({ k }) => {
      const a = rows.filter(s => s.site === k);
      return html`<section class="sc"><header><b><i class="sw s${k}"></i>${nameW(k)}</b>${a.length > 0 && html`<small>위치 ${a.length}곳 · 자재 ${a.reduce((n, s) => n + s.a.length, 0)}종</small>`}</header>
        ${a.length ? html`<ul>${a.map(s => html`<li><button data-spot="${s.key}" class="${s.key === spotKey && 'on'}"><b>${s.place}${s.no && html` <i class="nopos">자리 미지정</i>`}</b><dl>${s.a.map(i => html`<div><dt>${i.name}</dt><dd>${free(i)}${i.unit}</dd></div>`)}</dl></button></li>`)}</ul>` : html`<p class="hint">등록된 자재가 없습니다.</p>`}</section>`;
    })}${gl.length > 0 && html`<section class="sc"><header><b>게이트</b><small>${gl.length}곳</small></header><ul class="gl">${gl.map(g => html`<li><button data-act="gateSee" data-id="${g.site}|${g.id}">${gk(g)} <b>${g.name}</b>${g.use && html` <span>${g.use}</span>`}${!pos(maps[0].p, g) && html` <span>이 지도에는 자리 없음</span>`}</button></li>`)}</ul></section>`}</div>`);
  }
  const gk = g => html`<i class="gk s${g.site}">${MapView.gate(g.name)}</i>`;
  function spotForm(sp) {
    const old = !!sp.place, st = sp.site || spotSite();
    const line = () => html`<fieldset class="mat"><div class="three"><label>물품<input data-k="name" maxlength="60" required placeholder="예: 들것"></label><label>수량<input data-k="qty" type="number" inputmode="numeric" min="1" max="99999" step="1" required></label>${unitField(UNITS[0], 'data-k="unit" required')}</div>
      <div class="two"><label>구분<select data-k="cat">${CFG.cats.map(c => html`<option>${c}</option>`)}</select></label><button type="button" class="btn sm rm">이 물품 빼기</button></div></fieldset>`;
    openDlg(html`<form id="f"><h2>${sp.gate ? '게이트에 자재 등록' : '위치도에 자재 등록'}</h2><p>${chip(st)}</p>
      ${old ? html`<p><b>${sp.place}</b><br><span class="hint">지금 있는 물품: ${sp.a.map(i => `${i.name} ${free(i)}${i.unit}`).join(', ') || '없음'}</span></p>` : html`<label>위치 이름<input name="place" maxlength="80" required placeholder="예: 안전교육장 옆 비상물품함"></label>`}
      <div id="mats"></div><button type="button" class="btn" id="more">물품 추가</button>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    const f = $('#f'), box = $('#mats'), n = () => box.children.length;
    const sync = () => box.querySelectorAll('.rm').forEach(b => { b.hidden = n() < 2; });
    const add = () => { box.insertAdjacentHTML('beforeend', esc(line())); sync(); };
    add(); $('#more').onclick = () => { add(); box.lastElementChild.querySelector('input').focus(); };
    box.onclick = e => { if (e.target.closest('.rm')) { e.target.closest('.mat').remove(); sync(); } };
    onSubmit(f, async d => {
      need();
      const place = old ? sp.place : d.place.trim(), seen = new Set(); let m = {};
      if (!place) throw say('위치 이름을 적어 주세요.');
      if (!old && gateAs(st, place)) throw say('게이트 이름과 같습니다. 게이트 표지를 누르고 ‘이 게이트에 자재 등록’을 이용해 주세요.');
      if (!old && list(items).some(x => x.site === st && x.place === place)) throw say('같은 이름의 위치가 이미 있습니다. 지도에서 그 핀을 눌러 더하거나, 다른 이름을 쓰세요.');
      for (const r of box.children) {
        const v = k => r.querySelector(`[data-k=${k}]`).value.trim(), name = v('name');
        if (!name || !v('unit')) throw say('물품 이름과 단위를 적어 주세요.');
        if (seen.has(name)) throw say(`${name}을(를) 두 번 적었습니다. 한 줄로 합쳐 주세요.`);
        seen.add(name); m = { ...m, ...fresh({ name, cat: v('cat'), unit: v('unit'), qty: +v('qty'), place, ...(old ? {} : sp), site: st }) };
      }
      await DB.update(m);
      placing = false; spotKey = st + '|' + place;
      if (sp.gate) { if (tab === 'map') viewMap(); gateCard(st, sp.gate); return toast(`${place}에 등록했습니다.`); }
      dlg.close(); viewMap(); toast('위치도에 등록했습니다.');
    });
  }
  /* 핀이나 목록의 위치를 누르면 */
  function spotCard(s) {
    if (!s) return; spotKey = s.key; drawPins();
    openDlg(html`<div class="how"><h2>${s.auto ? '자리를 표시하지 않은 자재' : s.place}</h2><p>${chip(s.site)}</p>
      ${s.auto && html`<p class="hint">${off(s.site) ? '전경사진에 자리를 표시하지 않은 자재입니다. 핀은 사진 가운데에 있습니다.' : s.a.some(i => i.px != null) ? '전경사진을 전체 지도와 아직 맞추지 않아 핀을 현장 가운데에 모았습니다.' : '항공 위치도에 자리를 표시하지 않은 자재입니다. 핀은 현장 가운데에 있습니다.'}</p>`}
      <ul class="items slim" id="gItems">${s.a.map(row)}</ul>
      ${s.gate ? html`<button type="button" class="btn" data-act="gateSee" data-id="${s.site}|${s.gate}">게이트 보기</button>` : !s.auto && canEdit(s) && !noPic(s.site) && html`<button type="button" class="btn" data-act="spotMove" data-id="${s.key}">${s.no ? '위치 지정' : '위치 옮기기'}</button>`}
      ${F.map === 'all' && html`<button type="button" class="btn" id="sGo">${site(s.site).name} 위치도 보기</button>`}<button type="button" class="btn" data-close>닫기</button></div>`);
    dlg.querySelector('.how').onclick = e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'spotMove') dlg.close(); ACT[b.dataset.act](b.dataset.id, b); };
    if ($('#sGo')) $('#sGo').onclick = () => { dlg.close(); F.map = s.site; layer = baseOf(s.site) || off(s.site) || s.a.some(i => i.px != null) ? 'photo' : 'air'; viewMap(); scrollTo(0, 0); };
  }

  /* ===== 대여 ===== */
  function borrow(id) {
    const i = id ? { ...items[id], id } : null;
    const others = CFG.order.filter(k => k !== mySite());
    const visit = k => html`<div class="visit" data-for="${k}"><select aria-label="${site(k).name} 요청의 방문할 단지">${CFG.order.map(o => html`<option value="${o}" ${o === k && new Raw('selected')}>${site(o).name}</option>`)}</select><input maxlength="80" required aria-label="${site(k).name} 요청의 방문할 위치" value="${i && i.place}" placeholder="예: 2번 게이트"><span>위치 방문</span></div>`;
    openDlg(html`<form id="f"><h2>대여 요청</h2>
      ${i ? html`<p>${chip(i.site)} <b>${i.name}</b><br><span class="hint">대여 가능 수량 ${avail(i)}${i.unit} · ${i.place}</span></p>` : html`
      <fieldset><legend>어느 현장에 요청할까요? <small>여러 곳을 고를 수 있습니다</small></legend><div class="pick">${others.map(k => html`<label class="s${k}"><input type="checkbox" name="from" value="${k}"><span>${nameW(k)}</span></label>`)}</div><p class="hint" id="many" role="status"></p></fieldset>
      <label>필요한 자재<input name="name" maxlength="60" required></label>`}
      <div class="two"><label>수량<input name="qty" type="number" inputmode="numeric" min="1" max="${i ? avail(i) : 99999}" step="1" required></label>
      ${i ? html`<div class="unit">${i.unit}</div>` : unitField(UNITS[0], 'name="unit" required')}</div>
      <label class="check"><input type="checkbox" name="urgent" value="1"><span><b>긴급</b> <small>대상 현장에 가입된 모든 관리자에게 긴급 알림이 일괄 발송됩니다</small></span></label>
      <div class="two dates"><label>대여 일시<input name="start" type="datetime-local" value="${today()}T${new Date().toTimeString().slice(0, 5)}" required></label>
      <label>반납 예정일<input name="due" type="date" min="${today()}" required></label></div>
      <fieldset><legend>방문 위치</legend><div id="vis">${i ? visit(i.site) : html`<p class="hint">요청할 현장을 먼저 고르세요.</p>`}</div></fieldset>
      <label>요청 사유<input name="memo" maxlength="200" required placeholder="예: 우천 대비 배수 작업"></label>
      <p class="err" role="alert"></p>
      <div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">요청 보내기</button></div></form>`);
    const bf = $('#f'), vis = $('#vis'), picked = () => i ? [i.site] : [...bf.querySelectorAll('[name=from]:checked')].map(c => c.value), row = k => vis.querySelector(`[data-for="${k}"]`);
    /* 고른 현장마다 방문 위치 한 줄. 이미 적은 줄은 그대로 둠 */
    if (!i) bf.querySelectorAll('[name=from]').forEach(c => { c.onchange = () => {
      const a = picked(); $('#many').textContent = a.length > 1 ? `${a.length}개 현장에 같은 수량을 각각 요청합니다. 필요한 만큼 구했으면 나머지는 ‘요청 취소’를 눌러 주세요.` : '';
      vis.querySelectorAll('.visit').forEach(v => { if (!a.includes(v.dataset.for)) v.remove(); });
      if (!a.length) return put(vis, html`<p class="hint">요청할 현장을 먼저 고르세요.</p>`);
      vis.querySelectorAll('.hint').forEach(p => p.remove());
      a.forEach((k, n) => { if (!row(k)) { const t = document.createElement('template'); t.innerHTML = esc(visit(k)); vis.insertBefore(t.content, vis.children[n] || null); } });
    }; });
    onSubmit(bf, async d => {
      need(); const to = picked(); if (!to.length) throw say('요청할 현장을 한 곳 이상 골라 주세요.');
      const at = k => row(k).querySelector('input').value.trim(); if (!d.memo.trim() || to.some(k => !at(k))) throw say('방문 위치와 요청 사유를 적어 주세요.');
      if (d.due < d.start.slice(0, 10)) throw say('반납 예정일이 대여일보다 빠릅니다.');
      const l = { start: d.start.slice(0, 16), due: d.due, to: mySite(), by: authUser.uid, byName: me.name, name: i ? i.name : d.name.trim(), unit: i ? i.unit : d.unit.trim(), qty: +d.qty, urgent: !!d.urgent, status: 'req', at: DB.now() };
      if (id) l.itemId = id;
      if (me.phone) l.byPhone = me.phone;
      if (me.title) l.byTitle = me.title;
      l.memo = d.memo.trim();
      const all = to.map(k => [DB.key(), { ...l, from: k, visit: `${site(row(k).querySelector('select').value).name} ${at(k)} 위치 방문` }]);   // 현장마다 요청 한 건씩, 한꺼번에 저장
      await DB.update(Object.fromEntries(all.map(([k, v]) => ['loans/' + k, v])));
      all.forEach(([k]) => DB.ping('loan', k).catch(() => {}));
      dlg.close(); toast(`${to.map(k => site(k).name).join(', ')}에 요청을 보냈습니다.`); F.loan = 'open'; goTab('loans');
    });
  }
  const LOSS = '미회수';
  const OPEN = ['req', 'ok', 'lent', 'ret'];
  function loanCard(l) {
    const lender = l.from === mySite(), mine = l.to === mySite(), q = l.okQty || l.qty;
    return html`<li class="loan ${l.urgent && l.status === 'req' ? 'urgent' : ''}">
      <div class="lh">${chip(l.from)}<span aria-label="에서">→</span>${chip(l.to)}<span class="st ${l.status}">${ST[l.status]}</span>${l.urgent && html`<span class="ug">긴급</span>`}${late(l) && html`<span class="ug">반납 기한 경과</span>`}</div>
      <p class="lt"><b>${l.name} ${q}${l.unit}</b>${l.okQty && l.okQty !== l.qty && html` <small>(요청 ${l.qty}${l.unit})</small>`}</p>
      <p class="ld"><b>대여 일시 ${dayOf(l.start)} · 반납 예정 ${dayOf(l.due)}</b>${l.visit && html`<br>${l.visit}`}${l.memo && html`<br>요청 사유: ${l.memo}`}
        <br>대여 요청 ${when(l.at)} ${person(l.to, l.byTitle, l.byName)} ${tel(l.byPhone)}
        ${l.okAt && html`<br>${l.status === 'no' ? '대여 거절' : '대여 승인'} ${when(l.okAt)} ${person(l.from, l.okTitle, l.okName)} ${tel(l.okPhone)}${l.okMemo && html` · ${l.okMemo}`}`}
        ${l.outAt && html`<br><b>대여 완료</b> ${when(l.outAt)} ${person(l.from, l.outTitle, l.outName)}`}
        ${l.retAt && html`<br>반납 처리 ${when(l.retAt)} ${person(l.to, l.retTitle, l.retName)}`}
        ${l.doneAt && html`<br><b>회수 확인</b> ${when(l.doneAt)} ${person(l.from, l.doneTitle, l.doneName)}${l.retQty < l.okQty && html` · ${l.okQty - l.retQty}${l.unit} 미회수`}`}</p>
      <div class="ac">
        ${lender && l.status === 'req' && html`<button class="btn main sm" data-act="lend" data-id="${l.id}">대여 승인</button><button class="btn sm" data-act="deny" data-id="${l.id}">거절</button>`}
        ${lender && l.status === 'ok' && html`<button class="btn main sm" data-act="give" data-id="${l.id}">대여 완료</button><button class="btn sm" data-act="deny" data-id="${l.id}">승인 취소</button>`}
        ${lender && (l.status === 'lent' || l.status === 'ret') && html`<button class="btn ${l.status === 'ret' && 'main'} sm" data-act="done" data-id="${l.id}">회수 확인</button>`}
        ${mine && l.status === 'lent' && html`<button class="btn main sm" data-act="ret" data-id="${l.id}">반납 처리</button>`}
        ${mine && (l.status === 'req' || l.status === 'ok') && html`<button class="btn sm" data-act="cancel" data-id="${l.id}">요청 취소</button>`}</div></li>`;
  }
  function viewLoans() {
    const all = loanList();
    const sec = (t, a, e) => html`<section><h3>${t}${a.length > 0 && html` <span class="num">${a.length}</span>`}</h3>${a.length ? html`<ul class="loans">${a.map(loanCard)}</ul>` : html`<p class="empty">${e}</p>`}</section>`;
    const due = a => a.sort((x, y) => x.due.localeCompare(y.due));   // 반납일이 가까운 순
    const open = all.filter(l => OPEN.includes(l.status)).sort((a, b) => (b.status === 'req' && b.urgent ? 1 : 0) - (a.status === 'req' && a.urgent ? 1 : 0));
    put($('#main'), html`<div class="mhead"><h2>대여</h2>${!hq() && html`<button class="btn" data-act="borrowNew">목록에 없는 자재 요청</button>`}</div>
      <div class="seg" role="group" aria-label="보기">${[['open', '진행 중'], ['past', '지난 기록']].map(([k, t]) => html`<button data-loan="${k}" aria-pressed="${F.loan === k}">${t}</button>`)}</div>
      ${loans === null ? html`<p class="empty" role="status">불러오는 중입니다…</p>` : F.loan === 'open' ? hq() ? sec('모든 현장의 대여', due(open), '진행 중인 대여가 없습니다.') : html`
        ${sec('승인할 요청', open.filter(l => l.from === mySite() && l.status === 'req'), '다른 현장에서 온 요청이 없습니다.')}
        ${open.some(l => l.from === mySite() && l.status === 'ok') && sec('승인한 자재 — 건넨 뒤 대여 완료', open.filter(l => l.from === mySite() && l.status === 'ok'), '')}
        ${sec('대여 자재 — 회수 관리', due(open.filter(l => l.from === mySite() && isOut(l))), '회수할 자재가 없습니다.')}
        ${sec('차용 자재 — 반납 관리', due(open.filter(l => l.to === mySite())), '차용한 자재가 없습니다. ‘자재’에서 다른 현장 자재의 ‘대여 요청’을 누르세요.')}
        ${open.some(l => l.from !== mySite() && l.to !== mySite()) && sec('다른 현장끼리', open.filter(l => l.from !== mySite() && l.to !== mySite()), '')}`
      : sec('지난 기록', all.filter(l => !OPEN.includes(l.status)), '끝난 대여 기록이 없습니다.')}`);
  }
  async function setLoan(id, v, extra) {
    need();
    await DB.update({ ...Object.fromEntries(Object.entries(v).map(([k, x]) => [`loans/${id}/${k}`, x])), ...extra });
    DB.ping('loan', id).catch(() => {});
  }
  const sign = () => ({ okName: me.name, okTitle: me.title || null, okPhone: me.phone || null, okAt: DB.now() });
  function lend(id) {
    const l = loans[id], i = l.itemId && items[l.itemId], gone = l.itemId && !i, max = i ? Math.min(l.qty, avail({ ...i, id: l.itemId })) : l.qty;
    if (gone || max < 1) return deny(id, gone ? '목록에서 삭제된 자재입니다' : '잔여 수량이 없습니다');
    openDlg(html`<form id="f"><h2>대여 승인</h2><p>${chip(l.to)} <b>${l.name}</b> ${l.qty}${l.unit} 요청<br><span class="hint">${person(l.to, l.byTitle, l.byName)}${l.visit && ` · ${l.visit}`}</span></p>
      <label>대여 수량 <small>최대 ${max}${l.unit}</small><input name="q" type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${max}" required></label>
      <label>전달 사항<input name="m" maxlength="200" placeholder="예: 안전교육장 앞에서 인계"></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">승인</button></div></form>`);
    onSubmit($('#f'), async d => {
      await setLoan(id, { status: 'ok', okQty: +d.q, okMemo: d.m.trim() || null, ...sign() });
      dlg.close(); toast('대여를 승인했습니다. 자재를 건넨 뒤 ‘대여 완료’를 눌러 주세요.');
    });
  }
  /* 건네준 뒤: 우리 수량은 줄고 상대 현장 목록에 차용 자재로 생김 */
  function give(id) {
    const l = loans[id], i = l.itemId && items[l.itemId], max = i ? Math.min(l.okQty, free(i)) : l.okQty;
    if (l.itemId && !i || max < 1) return deny(id, i ? '잔여 수량이 없습니다' : '목록에서 삭제된 자재입니다');
    openDlg(html`<form id="f"><h2>대여 완료</h2><p>${chip(l.to)} <b>${l.name}</b> ${l.okQty}${l.unit} 승인<br><span class="hint">${person(l.to, l.byTitle, l.byName)}</span></p>
      <label>건네준 수량 <small>최대 ${max}${l.unit}</small><input name="q" type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${max}" required></label>
      <p class="hint">누르면 ${i && `${site(l.from).name} 대여 가능 수량이 줄고, `}${site(l.to).name} 자재 목록에 ‘${site(l.from).name}에서 차용’으로 추가됩니다. 자재를 실제로 건넨 뒤 눌러 주세요.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">대여 완료</button></div></form>`);
    onSubmit($('#f'), async d => {
      await setLoan(id, { status: 'lent', okQty: +d.q, outAt: DB.now(), outName: me.name, outTitle: me.title || null }, i ? { [`items/${l.itemId}/lent`]: DB.inc(+d.q) } : {});
      dlg.close(); toast(`대여를 완료했습니다. ${site(l.to).name} 자재 목록에 추가했습니다.`);
    });
  }
  function deny(id, m) {
    const l = loans[id];
    openDlg(html`<form id="f"><h2>${l.status === 'ok' ? '승인 취소' : '요청 거절'}</h2><p>${chip(l.to)} <b>${l.name}</b> ${l.qty}${l.unit}</p>
      <label>이유<input name="m" value="${m}" maxlength="200" placeholder="예: 우리 현장에서 사용 중입니다"></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn danger">${l.status === 'ok' ? '승인 취소' : '거절'}</button></div></form>`);
    onSubmit($('#f'), async d => { await setLoan(id, { status: 'no', okMemo: d.m.trim() || null, ...sign() }); dlg.close(); toast('처리했습니다. 요청자에게 알립니다.'); });
  }
  function done(id) {
    const l = loans[id];
    openDlg(html`<form id="f"><h2>회수 확인</h2><p>${chip(l.to)} <b>${l.name}</b> ${l.okQty}${l.unit} 대여<br><span class="hint">${person(l.to, l.byTitle, l.byName)} · ${when(gaveAt(l))}</span></p>
      <label>회수 수량<input name="q" type="number" inputmode="numeric" min="0" max="${l.okQty}" step="1" value="${l.okQty}" required></label>
      <p class="hint">일부만 회수했으면 회수한 수량만 적으세요. 부족한 수량은 미회수로 기록하고 보유 수량에서 뺍니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">확인</button></div></form>`);
    onSubmit($('#f'), async d => {
      const back = +d.q, x = {};
      if (l.itemId) { x[`items/${l.itemId}/lent`] = DB.inc(-l.okQty); if (back < l.okQty) Object.assign(x, { [`items/${l.itemId}/qty`]: DB.inc(back - l.okQty) }, entry(l.from, l.itemId, items[l.itemId].name, l.unit, back - l.okQty, LOSS, site(l.to).name)); }
      await setLoan(id, { status: 'done', retQty: back, doneAt: DB.now(), doneName: me.name, doneTitle: me.title || null }, x);
      dlg.close(); toast('회수를 확인했습니다. 대장에도 적었습니다.');
    });
  }

  /* ===== 반입·반출 대장 =====
     등록·반입·반출은 log 에, 대여·회수는 대여 기록에서 그대로 가져옴(두 번 적지 않음) */
  function ledgerRows(s) {
    const out = list(logs).filter(e => e.why !== LOSS).map(e => ({ at: e.at, id: e.itemId, name: e.name, unit: e.unit, d: e.d, why: e.why, peer: e.note, by: e.byName }));
    for (const l of list(loans)) {
      if (!given(l)) continue;
      const b = { name: l.name, unit: l.unit }, short = l.status === 'done' && l.retQty < l.okQty ? ` (${l.okQty - l.retQty}${l.unit} 미회수)` : '';
      if (l.from === s) {
        out.push({ ...b, id: l.itemId, at: gaveAt(l), d: -l.okQty, why: '대여', peer: `${person(l.to, l.byTitle, l.byName)} · ${dayOf(l.due)}까지`, by: l.outName ? `${l.outTitle || ''} ${l.outName}`.trim() : `${l.okTitle || ''} ${l.okName}`.trim() });
        if (l.doneAt) out.push({ ...b, id: l.itemId, at: l.doneAt, d: l.retQty, into: true, why: '회수', peer: person(l.to, l.byTitle, l.byName) + short, by: `${l.doneTitle || ''} ${l.doneName}`.trim() });
      }
      if (l.to === s) {
        out.push({ ...b, at: gaveAt(l), d: l.okQty, why: '차용', peer: `${person(l.from, l.outName ? l.outTitle : l.okTitle, l.outName || l.okName)} · ${dayOf(l.due)}까지`, by: `${l.byTitle || ''} ${l.byName}`.trim() });
        if (l.retAt || l.doneAt) out.push({ ...b, at: l.retAt || l.doneAt, d: -(l.doneAt ? l.retQty : l.okQty), into: false, why: '반납', peer: site(l.from).name + short, by: l.retName ? `${l.retTitle || ''} ${l.retName}`.trim() : l.doneName });
      }
    }
    out.sort((a, b) => b.at - a.at);
    /* 잔량 = 그때 현장에 남은 수량. 지금 수량에서 거꾸로 셈 */
    const left = {};
    for (const r of out) if (r.id) { if (!(r.id in left)) left[r.id] = items[r.id] ? free(items[r.id]) : 0; r.left = left[r.id]; left[r.id] -= r.d; }
    return out.map(r => ({ ...r, into: r.into === undefined ? r.d > 0 : r.into, n: Math.abs(r.d), m: new Date(r.at).toLocaleDateString('sv-SE').slice(0, 7) }));
  }
  function viewLedger() {
    if (!F.led) F.led = hq() ? CFG.order[0] : mySite();
    if (offLog) offLog(); logs = null;
    put($('#main'), html`<div class="mhead"><h2>자재 반입·반출 대장</h2><div class="ac"><button class="btn" data-act="csv">엑셀 저장</button><button class="btn" data-act="print">인쇄</button></div></div>
      <div class="seg" role="group" aria-label="현장">${CFG.order.map(k => html`<button data-led="${k}" aria-pressed="${F.led === k}">${nameW(k)}</button>`)}</div>
      <div class="filter two"><input id="lq" type="search" placeholder="품명·사유로 찾기" aria-label="대장에서 찾기" value="${F.ledQ}"><select id="lm" aria-label="기간"></select></div>
      <div id="ledger"><p class="empty" role="status">불러오는 중입니다…</p></div>`);
    $('#lm').onchange = e => { F.ledM = e.target.value; drawLedger(); };
    $('#lq').oninput = e => { F.ledQ = e.target.value; drawLedger(); };
    offLog = DB.on('log/' + F.led, v => { logs = v || {}; if (tab === 'ledger') drawLedger(); }, e => { console.error(e); toast('대장을 불러오지 못했습니다. 다시 열어 주세요.', true); }, 2000);
  }
  function ledgerView() {
    const all = ledgerRows(F.led), q = F.ledQ.trim().toLowerCase();
    return { months: [...new Set(all.map(r => r.m))], rows: all.filter(r => (!F.ledM || r.m === F.ledM) && (!q || `${r.name} ${r.why} ${r.peer || ''} ${r.by}`.toLowerCase().includes(q))) };
  }
  const mName = m => m ? `${m.slice(0, 4)}년 ${+m.slice(5)}월` : '전체 기간';
  function drawLedger() {
    if (!logs || !loans || !$('#ledger')) return;
    const { months, rows } = ledgerView(), sel = $('#lm');
    if (F.ledM && !months.includes(F.ledM)) months.unshift(F.ledM);
    if (document.activeElement !== sel) put(sel, html`<option value="">전체 기간</option>${months.map(m => html`<option value="${m}" ${m === F.ledM && new Raw('selected')}>${mName(m)}</option>`)}`);
    put($('#ledger'), rows.length ? html`<div class="ptitle"><h1>${site(F.led).full} 자재 반입·반출 대장</h1><p>${mName(F.ledM)} · 출력 ${dayOf(today())}</p></div>
      <table class="led"><thead><tr><th>일시</th><th>구분</th><th>품명</th><th>반입</th><th>반출</th><th>잔량</th><th>업체·사용처·상대 현장</th><th>담당</th></tr></thead><tbody>${rows.map(r => html`<tr>
        <td class="t">${when(r.at)}</td><td class="k"><b class="${r.into ? 'in' : 'out'}">${r.into ? '반입' : '반출'}</b> ${r.why}</td><td class="n">${r.name}</td>
        <td class="q i">${r.into && html`+${r.n}${r.unit}`}</td><td class="q o">${!r.into && html`−${r.n}${r.unit}`}</td><td class="l">${r.left === undefined ? '' : html`${r.left}${r.unit}`}</td><td class="p">${r.peer}</td><td class="b">${r.by}</td></tr>`)}</tbody></table>`
      : html`<p class="empty">이 조건에 맞는 기록이 없습니다. 자재를 등록하거나 반입·반출·대여하면 자동으로 쌓입니다.</p>`);
  }
  /* =,+,-,@ 로 시작하는 글이 엑셀에서 수식으로 실행되지 않게 앞에 ' 를 붙임 */
  function saveCsv(name, rows) {
    const c = v => typeof v === 'number' ? v : '"' + String(v == null ? '' : v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(c).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function csv() {
    const rows = ledgerView().rows.slice().reverse().map(r => [new Date(r.at).toLocaleString('sv-SE').slice(0, 16), r.into ? '반입' : '반출', r.why, r.name, r.unit, r.into ? r.n : '', r.into ? '' : r.n, r.left === undefined ? '' : r.left, r.peer, r.by]);
    saveCsv(`${site(F.led).full}_자재_반입반출_대장_${F.ledM || today()}.csv`, [['일시', '구분', '사유', '품명', '단위', '반입', '반출', '잔량', '업체·사용처·상대 현장', '담당'], ...rows]);
  }

  /* ===== 대시보드 · 스케줄 · 고위험작업 =====
     events: 일정(site 'A'=공통), hazards: 날짜별 고위험작업. 볼 현장(F.view)은 세 화면이 같이 씀 */
  let events = null, hz = {};
  const openHz = new Set();
  const DOW = '일월화수목금토';
  const dt = s => new Date(s + 'T12:00');
  const plus = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const dName = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)} (${DOW[dt(s).getDay()]})`;
  const inV = k => F.view === 'all' || k === F.view || k === 'A';
  const siteA = k => k === 'A' ? '공통' : site(k).name;
  const chipA = k => k === 'A' ? html`<span class="chip sX">공통</span>` : chip(k);
  const viewPick = () => html`<label class="vpick"><span>보기</span><select data-view aria-label="볼 현장">${['all', ...CFG.order].map(k => html`<option value="${k}" ${F.view === k && new Raw('selected')}>${k === 'all' ? '전체 현장' : site(k).name}</option>`)}</select></label>`;
  /* 공휴일(관공서의 공휴일 규정). 2027년은 2026-06-29 발표된 월력요항 기준. 해마다 다음 해 월력요항이 나오면 한 줄 추가 */
  const HOL = Object.fromEntries(Object.entries({
    2026: '0101신정 0216설날연휴 0217설날 0218설날연휴 0301삼일절 0302대체공휴일 0501노동절 0505어린이날 0524부처님오신날 0525대체공휴일 0603지방선거 0606현충일 0717제헌절 0815광복절 0817대체공휴일 0924추석연휴 0925추석 0926추석연휴 1003개천절 1005대체공휴일 1009한글날 1225성탄절',
    2027: '0101신정 0206설날연휴 0207설날 0208설날연휴 0209대체공휴일 0301삼일절 0501노동절 0503대체공휴일 0505어린이날 0513부처님오신날 0606현충일 0717제헌절 0719대체공휴일 0815광복절 0816대체공휴일 0914추석연휴 0915추석 0916추석연휴 1003개천절 1004대체공휴일 1009한글날 1011대체공휴일 1225성탄절 1227대체공휴일',
  }).flatMap(([y, s]) => s.split(' ').map(x => [`${y}-${x.slice(0, 2)}-${x.slice(2, 4)}`, x.slice(4)])));
  const HOLY = '2027';   // 공휴일을 넣어 둔 마지막 해
  /* 다시 그려도 누르던 자리를 잃지 않게 */
  function keep(fn) {
    const a = document.activeElement, k = a && $('#main').contains(a) ? JSON.stringify(a.dataset) : '{}'; fn();
    if (k !== '{}') { const b = [...$('#main').querySelectorAll('button,select,input')].find(e => JSON.stringify(e.dataset) === k); if (b) b.focus({ preventScroll: true }); }
  }
  /* 날짜별로 필요한 날만 읽음 */
  function hazOf(d) {
    if (!hz[d]) { hz[d] = { v: null }; offs.push(DB.on('hazards', v => { hz[d].v = v || {}; if (tab === 'hw' || tab === 'dash') render(); }, e => { console.error(e); hz[d].v = {}; }, { by: 'date', eq: d })); }
    return hz[d].v;
  }
  const hazList = d => list(hazOf(d)).filter(h => inV(h.site)).sort((a, b) => CFG.order.indexOf(a.site) - CFG.order.indexOf(b.site) || a.at - b.at);

  /* 고위험작업 구분: [줄임말, 바람 영향, 위험 예시, 대책 예시]. 예시는 양식에서 불러와 현장에 맞게 고쳐 씀 */
  const HT = {
    '굴착': ['굴착', 0, '굴착면 토사 무너짐에 의한 매몰\n굴착 단부에서 떨어짐', '굴착 전 지반·지하매설물 확인, 기울기와 흙막이 상태 점검\n굴착 단부 안전난간·출입통제, 상부에 자재·장비 두지 않기'],
    '항타기': ['항타', 1, '연약지반에서 항타기 넘어짐\n작업 반경 안 근로자 부딪힘·끼임', '지반 다짐과 철판 깔기 확인 후 거치\n작업 반경 출입통제, 신호수·유도자 배치'],
    '양중': ['양중', 1, '인양물 떨어짐에 의한 맞음\n크레인 넘어짐, 걸이용구 끊어짐', '정격하중과 걸이용구 상태 확인, 2줄 걸이와 유도로프 사용\n아웃트리거 받침 확인, 인양 구간 하부 출입통제, 신호수 배치'],
    '고소작업': ['고소', 1, '작업발판 단부·개구부에서 떨어짐\n고소작업대 넘어짐·끼임', '안전난간·개구부 덮개 설치, 안전대 걸이시설에 고리 체결\n고소작업대 과상승 방지장치 확인, 평탄한 곳에 설치'],
    '비계·거푸집': ['비계', 1, '비계·동바리 무너짐\n조립·해체 중 떨어짐, 부재 떨어짐', '조립도 준수, 벽이음·수평재 설치 확인\n조립·해체 구간 출입통제, 안전대 착용, 달줄·달포대로 부재 운반'],
    '밀폐공간': ['밀폐', 0, '산소결핍·유해가스에 의한 질식', '작업 전과 작업 중 산소·유해가스 농도 측정, 계속 환기\n감시인 배치, 송기마스크와 구조장비 비치'],
    '화기작업': ['화기', 0, '용접 불티에 의한 화재·폭발\n유해가스·흄 흡입', '주변 가연물 제거, 불티비산방지포·소화기 비치\n화재감시자 배치, 작업 후 잔불 확인, 환기'],
    '전기작업': ['전기', 0, '충전부 접촉에 의한 감전', '전원 차단 후 잠금·표지, 검전기로 정전 확인\n절연보호구 착용, 누전차단기·접지 상태 확인'],
    '해체·철거': ['해체', 0, '구조물 무너짐\n해체물 떨어짐에 의한 맞음', '해체 순서와 작업계획 준수, 잔재 과적 금지\n작업 구간 출입통제, 신호수 배치'],
    '중장비': ['장비', 0, '장비에 부딪힘·끼임\n장비 넘어짐', '유도자 배치, 보행자 통로 분리, 후방카메라·경보기 확인\n운행 경로 지반 상태 확인, 운전석을 떠날 때 시동 끄기'],
    '콘크리트 타설': ['타설', 0, '타설 중 거푸집·동바리 무너짐\n펌프카 붐대·호스에 맞음', '타설 전 동바리 점검, 한곳에 몰아 타설 금지, 타설 중 감시\n펌프카 아웃트리거 받침 확인, 붐대 아래 출입금지'],
    '기타': ['기타', 0, '', ''],
  };
  const TIMES = ['종일', '오전', '오후', '야간'], WIND = 7;
  const TI = t => html`<span class="ty" aria-hidden="true">${HT[t] ? HT[t][0] : String(t || '기타').replace(/\s/g, '').slice(0, 2)}</span>`;
  /* 구분: 목록에 없으면 '기타'를 고르고 직접 적음. 저장값은 적은 글 그대로이고, 비워 두면 '기타' */
  const TYMAX = 20, typeOpts = v => Object.keys(HT).map(t => html`<option value="${t}" ${t === (HT[v] ? v : '기타') && new Raw('selected')}>${t === '기타' ? '기타 (직접 입력)' : t}</option>`);
  const typeOf = d => d.type === '기타' && String(d.type2 || '').trim() || d.type;
  function windOf(h) {
    if (h.date !== today() || !(HT[h.type] || [])[1] || !WX.hours()) return '';
    const m = WX.hours().filter(x => x.day === h.date && (h.time === '야간' ? x.h >= 18 : h.time === '오전' ? x.h < 12 : h.time === '오후' ? x.h >= 12 && x.h <= 18 : x.h <= 18)).sort((a, b) => b.w - a.w)[0];
    return m && m.w >= WIND ? `${m.h}시 풍속 ${m.w.toFixed(0)} m/s 예보, 현장 풍속계 확인` : '';
  }
  const hazMeta = h => [h.place, `${h.co} ${h.people}명`, h.time, h.lead && `지휘 ${h.lead}`].filter(Boolean).join(' · ');

  /* ----- 대시보드 ----- */
  let dmaps = [];
  /* 현장마다 지도 하나. 전경사진을 전체 지도와 맞춰 둔 현장은 그 사진을, 아니면 항공 위치도에서 그 현장만 보여 줌
     오늘 고위험작업이 사진 밖에 있으면 엉뚱한 자리에 보이지 않게 항공 위치도로 바꿈 */
  function dPh(k) {
    const p = photos[k]; if (!p || off(k)) return p || null; if (!fits[k]) return null;
    return list(hazOf(today())).every(h => h.site !== k || h.x == null || zoneOf(h).every(o => { if (o === 'all') return true; const q = toPh(k, p, ...midOf(o, k)); return q && q[0] >= 0 && q[0] <= 1000 && q[1] >= 0 && q[1] <= 1000 * p.h / p.w; })) ? p : null;
  }
  const toPh = (k, p, x, y) => { const q = fits[k] && fits[k].raw.back(x, y); return q && [q[0], q[1] * p.h / p.w]; };
  const midPh = (k, p) => !p || off(k) ? midK(k) : toPh(k, p, ...midK(k)) || [500, 500 * p.h / p.w];
  /* 고위험작업의 점·구간(항공 좌표)을 지금 보는 바탕의 좌표로. 현장 전체는 부지 경계 모양대로 */
  function zonesOn(h, p) {
    const k = h.site, z = zoneOf(h); if (!p || off(k)) return z;
    return z.map(o => {
      if (o === 'all') { if (k === 'I') return o; o = GEO[k].match(/[\d.]+/g).map(Number); }
      if (o.length === 4) o = [o[0], o[1], o[2], o[1], o[2], o[3], o[0], o[3]];
      const q = pairs(o).map(c => toPh(k, p, ...c)); return q.every(Boolean) ? q.flat() : null;
    }).filter(Boolean);
  }
  const pinOf = (o, k, p) => o === 'all' ? midPh(k, p) : midOf(o, k);
  const areasIn = (h, p) => zonesOn(h, p).filter(o => o.length !== 2).map(a => ({ a, site: h.site, col: hex(h) }));
  const siteOn = (k, p) => p ? { photo: p } : { only: [k] };
  const noPic = k => off(k) && !photos[k];
  function viewDash() {
    const d = today(), ks = F.view === 'all' ? CFG.order : [F.view];
    put($('#main'), html`<div class="mhead dhead"><h2>오늘의 현장 현황 <small>${dName(d)}</small></h2>${viewPick()}</div>
      <section class="box" id="dMaps"><div class="bh"><h3>현장 위치도</h3>${mapSeg()}</div>
        <div class="mapg ${ks.length > 1 && 'all'}">${ks.map(k => html`<figure class="mp mp${k}"><figcaption><b><i class="sw s${k}"></i>${nameW(k)}</b><span class="ac">${canPhoto(k) && html`<button class="btn sm" data-act="mapEdit" data-id="${k}" aria-label="${site(k).name} 위치도 수정">수정</button>`}${!noPic(k) && html`<button class="btn sm" data-act="mapBig" data-id="${k}" aria-label="${site(k).name} 위치도 크게 보기">크게 보기</button>`}</span></figcaption><div id="dMap${k}"></div></figure>`)}</div>
        <ul class="leg" id="dLeg" aria-label="지도 표시"></ul><p class="hint" id="dMapT"></p></section>
      <div class="now4" id="dNow" role="group" aria-label="현장별 현황"></div>
      <div class="dgrid"><div class="dcol"><section class="box" id="dTodo"></section><section class="box" id="dHaz"></section><section class="box" id="dLoan"></section></div><div class="dcol">
        ${mgr && !admin && html`<section class="box" id="dMem"></section>`}<section class="box" id="dLearn"></section><section class="box" id="dCal"></section><section class="box" id="dIdea"></section><section class="box"><h3>사용 방법 안내서</h3>${guideLines()}</section></div></div>
      <section class="box" id="dWx"></section>`);
    dmaps = ks.map(k => {
      const el = $('#dMap' + k), p = dPh(k), o = { k, p, no: photos[k], pins: [] };
      if (noPic(k)) { put(el, noMap(k)); return o; }
      o.m = MapView(el, { ...siteOn(k, p), fit: true, short: true, still: true, onPin: i => dashPin(o.pins[i]), onGate: i => gateCard(k, o.g8[i].id) }); return o;
    });
    drawDash();
  }
  /* ===== 사용 방법 안내서: guide.pdf 를 바꿔 올리면 guide.json 의 표시가 달라져 늘 최신본이 열림 ===== */
  let guide = null;
  const guideOf = s => guide && (s ? guide.short : guide), guideUrl = s => (s ? 'guide-short.pdf' : 'guide.pdf') + (guideOf(s) ? '?v=' + guideOf(s).v : ''), guideTxt = s => guideOf(s) ? `${guideOf(s).pages}쪽 · ${guideOf(s).date.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1. $2. $3.')} 갱신` : 'PDF';
  const guideA = (cls, t, s = '', al = t) => html`<a class="${cls}" aria-label="${al}" data-guide="${s}" href="${guideUrl(s)}" target="_blank" rel="noopener">${t}</a>`;
  const guideLines = () => [['짧은 안내서', 1, '처음 쓰는 분은 이것부터 보세요'], ['자세한 안내서', '', '필요한 기능만 찾아보세요']].map(([t, s, h]) => html`<div class="line"><span>${t} <small>${h}</small><small data-guidet="${s}">${guideTxt(s)}</small></span>${guideA(s ? 'btn sm main' : 'btn sm', '열기', s, t + ' 열기')}</div>`);
  const guideLoad = () => fetch('guide.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(g => {
    const ok = x => x && /^[0-9a-f]{8,64}$/.test(x.v) && /^\d{4}-\d\d-\d\d$/.test(x.date);
    if (!ok(g) || !ok(g.short) || guide && guide.v === g.v && guide.short.v === g.short.v) return;
    guide = g; document.querySelectorAll('[data-guide]').forEach(a => { a.href = guideUrl(a.dataset.guide); }); document.querySelectorAll('[data-guidet]').forEach(e => { e.textContent = guideTxt(e.dataset.guidet); });
  }).catch(() => {});
  /* ===== 의견함: 플랫폼을 쓰면서 고칠 점. 내용(ideas)은 승인된 모두가 보고, 올린 사람 이름(ideaBy)은 본인과 총괄 관리자만 받음(서버 규칙도 같음) ===== */
  const IK = ['고칠 점', '추가할 기능', '안 되는 것', '기타'], IST = { plan: '반영 예정', done: '반영 완료', hold: '보류' };
  const ideaSt = x => IST[x.st] || (admin ? '새 의견' : '접수'), ideaList = () => list(ideas).map(x => ({ ...ideaBy[x.id], ...x, mine: (ideaBy[x.id] || {}).uid === authUser.uid })).sort((a, b) => !!a.st - !!b.st || b.at - a.at), ideaNew = () => admin ? ideaList().filter(x => !x.st).length : 0;
  const ideaRow = x => html`<li><button type="button" data-act="ideaSee" data-id="${x.id}"><span><b>${x.text.length > 60 ? x.text.slice(0, 60) + '…' : x.text}</b><small>${x.mine && html`<b class="myi">내 의견</b> · `}${x.kind} · ${admin && !x.mine && x.name && `${site(x.site).name} ${x.name} · `}${when(x.at)}${x.re && ' · 답변 있음'}</small></span><em class="${x.st === 'done' ? 'good' : admin && !x.st && 'bad'}">${ideaSt(x)}</em></button></li>`;
  function drawIdea() {
    const a = ideaList();
    put($('#dIdea'), html`<div class="bh"><h3>플랫폼 의견함 ${a.length > 0 && html`<span class="cntp">${a.length}건</span>`}</h3><button class="btn main sm" data-act="ideaAdd">의견 보내기</button></div>
      ${a.length > 0 && html`<ul class="rows">${a.slice(0, 5).map(ideaRow)}</ul>`}${a.length > 5 && html`<button class="goall" data-act="ideaAll">모두 보기 ${a.length}건 →</button>`}
      <p class="hint">${admin ? '의견을 누르면 처리 상태와 답변을 적을 수 있습니다.' : '쓰면서 불편한 점이나 더 있었으면 하는 기능을 알려 주세요. 의견 내용은 모든 이용자가 보고, 올린 사람 이름은 본인과 총괄 관리자만 봅니다.'}</p>`);
  }
  function ideaAll() {
    openDlg(html`<div class="how"><h2>플랫폼 의견함</h2><ul class="rows">${ideaList().map(ideaRow)}</ul><button type="button" class="btn" data-close>닫기</button></div>`);
    $('.how', dlg).onclick = e => { const b = e.target.closest('[data-act=ideaSee]'); if (b) ideaSee(b.dataset.id); };
  }
  function ideaAdd() {
    openDlg(html`<form id="f"><h2>의견 보내기</h2><label>구분<select name="kind">${IK.map(k => html`<option>${k}</option>`)}</select></label><label>내용<textarea name="text" rows="6" maxlength="1000" required placeholder="예: 자재 화면에서 소화기만 따로 볼 수 있으면 좋겠습니다"></textarea></label>
      <p class="hint">내용은 모든 이용자가 봅니다. 이름과 소속은 총괄 관리자에게만 보이니 내용에 적지 마세요. 사고 내용이나 다른 사람의 개인정보도 적지 마세요.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">보내기</button></div></form>`);
    onSubmit($('#f'), async d => { need(); if (!d.text.trim()) throw say('내용을 적어 주세요.'); const k = DB.key(); await DB.update({ ['ideas/' + k]: { kind: d.kind, text: d.text.trim(), at: DB.now() }, ['ideaBy/' + k]: { uid: authUser.uid, name: me.name, site: me.site } }); dlg.close(); toast('의견을 보냈습니다. 고맙습니다.'); });
  }
  function ideaSee(id) {
    const x = ideaList().find(i => i.id === id); if (!x) return; const del = admin || x.mine && !x.st, who = html`총괄 관리자${(admin || x.mine) && x.reBy && ` ${x.reBy}`}`;
    openDlg(html`<form id="f"><h2>${x.kind}</h2><p>${x.name ? html`${chip(x.site)} ${x.name}${x.mine && ' (나)'}` : '올린 사람 비공개'} <span class="hint">${when(x.at)}</span></p><div class="idea">${lines(x.text).map(l => html`<p>${l}</p>`)}</div>
      ${admin ? html`<label>처리 상태<select name="st">${Object.entries(IST).map(([k, t]) => html`<option value="${k}" ${k === x.st && new Raw('selected')}>${t}</option>`)}</select></label><label>답변 <small>(선택)</small><textarea name="re" rows="3" maxlength="500" placeholder="모든 이용자에게 보입니다. 올린 사람 이름은 적지 마세요">${x.re}</textarea></label>` : html`<p><b>${ideaSt(x)}</b></p>${x.re && html`<h3>답변 <small>${who}</small></h3><div class="idea">${lines(x.re).map(l => html`<p>${l}</p>`)}</div>`}`}
      ${admin ? formEnd(id) : html`<p class="err" role="alert"></p><div class="btns">${del && html`<button type="button" class="btn danger" id="del">삭제</button>`}<button type="button" class="btn" data-close>닫기</button></div>`}</form>`);
    const f = $('#f'); if (del) bindDel(f, { ['ideas/' + id]: null, ['ideaBy/' + id]: null });
    onSubmit(f, async d => { if (!admin) return; need(); await DB.update({ [`ideas/${id}/st`]: d.st, [`ideas/${id}/re`]: d.re.trim() || null, [`ideas/${id}/reAt`]: DB.now(), [`ideaBy/${id}/reBy`]: d.re.trim() ? me.name : null }); dlg.close(); toast('저장했습니다. 모든 이용자가 볼 수 있습니다.'); });
  }

  const allBtn = (t, x) => html`<button class="goall" data-tab="${t}">${x} →</button>`;
  function drawDash() {
    if (!!$('#dMem') !== (mgr && !admin)) return viewDash();   // 관리자 권한이 바뀌면 가입자 칸부터 다시
    if (dmaps.some(o => o.p !== dPh(o.k) || off(o.k) && o.no !== photos[o.k])) return viewDash();   // 사진이 도착했거나 바뀌면 바탕부터 다시
    const d = today(), haz = hazList(d), wait_ = hazOf(d) === null;
    WX.load(() => { if (tab === 'dash' && $('#dWx')) { drawWx(); drawHazBox(hazList(today()), hazOf(today()) === null); } });
    /* 할 일: 내가 처리해야 할 것만 */
    const lt = learnTodo(), tt = teachTodo(), t = todo(), c = f => t.filter(f).length, od = loanList().filter(l => late(l) && (l.from === mySite() || l.to === mySite())).length;
    const jobs = [[sosTodo().length, 'SOS 지원 요청 회신', 'sos', 1], [c(l => l.status === 'req'), '승인할 대여 요청', 'loans'], [c(l => l.status === 'ok'), '건넨 뒤 대여 완료 처리', 'loans'], [c(l => l.status === 'ret'), '회수 확인', 'loans'], [od, '반납 기한 경과', 'loans', 1], [lt.who, '이번 주 학습자 지정', 'learn'], [lt.log, '방문 일지 쓰기', 'learn'], [lt.ok, '방문 일지 확인', 'learn'], [tt.plan, '전문강사 일정 등록', 'teach'], [tt.file, '전문강사 강의 자료 등록', 'teach', 1],
      ...(admin || mgr ? [[pending().filter(canOk).length, '가입 승인', 'admin'], [editList().filter(e => !e.ok).length, '정보 수정 확인', 'admin']] : []), [ideaNew(), '새 의견 확인', 'idea']].filter(j => j[0]);
    put($('#dTodo'), html`<h3>할 일</h3>${jobs.length ? html`<ul class="jobs">${jobs.map(([n, x, to, hot]) => html`<li><button ${new Raw(to === 'idea' ? 'data-act="ideaAll"' : `data-tab="${to}"`)} class="${hot && 'hot'}">${x} <b>${n}건</b></button></li>`)}</ul>` : html`<p class="hint">지금 처리할 일이 없습니다.</p>`}`);
    /* 이번 달 일정 */
    const next = upcoming(5), n0 = next[0], D = e => { const n = Math.round((dt(e.on) - dt(d)) / 864e5); return n ? 'D-' + n : '오늘'; };
    put($('#dCal'), html`<div class="bh"><h3>${+d.slice(5, 7)}월 공통 스케줄</h3>${allBtn('sched', '달력')}</div><div class="cal2"><div>
      ${n0 ? html`<button class="next k${kc(n0)}" data-act="dayGo" data-id="${n0.on}"><small>다음 일정 <span>${n0.kind}</span></small><strong>${D(n0)}</strong><b>${n0.title}${n0.time && ` ${n0.time}`}</b><small>${dName(n0.on)} · ${siteA(n0.site)}</small></button>` : html`<p class="next none">${events === null ? '불러오는 중입니다…' : '예정된 일정이 없습니다.'}</p>`}
      <ul class="ups">${next.slice(1).map(e => html`<li><button data-act="dayGo" data-id="${e.on}"><i class="k${kc(e)}"></i><b>${dName(e.on)}</b><span>${e.title}</span><small>${D(e)}</small></button></li>`)}</ul></div>
      <table class="mini"><thead><tr>${[...DOW].map(x => html`<th scope="col">${x}</th>`)}</tr></thead><tbody>${weeks(d.slice(0, 7)).map(w => html`<tr>${w.map(x => html`<td>${x && html`<button class="${x === d && 'now'} ${x < d && 'old'} ${HOL[x] && 'hol'}" title="${HOL[x]}" data-act="dayGo" data-id="${x}" aria-label="${dName(x)} ${HOL[x] || ''} 일정 ${evOn(x).length}건">${+x.slice(8)}<span>${evOn(x).slice(0, 3).map(e => html`<i class="k${kc(e)}"></i>`)}</span></button>`}</td>`)}</tr>`)}</tbody></table></div>`);
    /* 대여·회수 */
    const ls = loanList().filter(l => OPEN.includes(l.status) && (inV(l.from) || inV(l.to)));
    put($('#dLoan'), html`<div class="bh"><h3>대여·회수 <span class="cntp">${ls.length}건</span></h3>${allBtn('loans', '대여')}</div>
      ${ls.length ? html`<ul class="rows">${ls.slice(0, 6).map(l => html`<li><button data-act="toLoans">${chip(l.from)}<span><b>${l.name} ${l.okQty || l.qty}${l.unit}</b><small>${site(l.from).name} → ${site(l.to).name} · ${dayOf(l.due)}까지</small></span><em class="${late(l) && 'bad'}">${late(l) ? '기한 경과' : ST[l.status]}</em></button></li>`)}</ul>` : html`<p class="hint">진행 중인 대여가 없습니다.</p>`}`);
    drawHazBox(haz, wait_); drawIdea();
    if ($('#dMem')) { const a = list(users).filter(u => u.status === 'approved').sort((x, y) => x.name.localeCompare(y.name, 'ko')); put($('#dMem'), html`<div class="bh"><h3>우리 현장 가입자 <span class="cntp">${a.length}명</span></h3>${allBtn('admin', '명단')}</div><ul class="rows">${a.slice(0, 6).map(u => html`<li><div class="evr"><span><b>${u.name}</b><small>${u.title}</small></span><em>${tel(u.phone)}</em></div></li>`)}</ul>${a.length > 6 && html`<p class="hint">외 ${a.length - 6}명</p>`}`); }
    const wk = ['S', 'M'].flatMap(turnList).filter(x => inT(x) && x.date >= d && x.date <= plus(d, 6)).sort((a, b) => a.date.localeCompare(b.date));
    put($('#dLearn'), html`<div class="bh"><h3>이번 주 학습·육성 <span class="cntp">${wk.length}건</span></h3>${allBtn('learn', '일정')}</div>
      ${wk.length ? html`<ul class="rows">${wk.slice(0, 8).map(x => html`<li><button data-act="turnSee" data-id="${x.id}">${chip(x.from)}<span><b>${whoOf(x)}</b><small>${LN[x.kind]} · ${dName(x.date)} ${x.time} · → ${site(x.to).name}</small></span><em class="${turnSt(x)[1]}">${turnSt(x)[0]}</em></button></li>`)}</ul>${wk.length > 8 && html`<p class="hint">외 ${wk.length - 8}건</p>`}` : html`<p class="hint">7일 안에 예정된 방문이 없습니다.</p>`}`);
    const all = list(hazOf(d)), dps = dmaps.map(o => { const dp = dashPins(haz, o.k, o.p); o.pins = dp.pins; o.g8 = gatesOn([o.k], o.p); if (o.m) o.m.setPins(dp.pins, dp.areas, o.g8); return dp; });
    put($('#dLeg'), html`${dps.map(p => p.leg)}${gateLeg(dmaps.flatMap(o => o.g8))}`);
    $('#dMapT').textContent = wait_ && F.dm === 'hw' ? '' : dps.some(p => p.pins.length) ? dps[0].tip : dps[0].none;
    const out = loanList().filter(isOut), stuff = list(items);
    put($('#dNow'), html`${CFG.order.map(k => html`<button data-act="nowV" data-id="${k}" aria-pressed="${F.view === k}">${chip(k)}<strong>${wait_ ? '–' : all.filter(h => h.site === k).length}<small>건</small></strong><em>오늘 고위험작업</em><small>자재 ${stuff.filter(i => i.site === k).length}종 · 대여 중 ${out.filter(l => l.from === k).length}건</small></button>`)}`);
    drawWx();
  }
  /* 대시보드 지도: 고위험작업과 자재를 나눠 봄 */
  const mapSeg = () => html`<div class="seg" role="group" aria-label="지도에 볼 내용">${[['hw', '고위험작업'], ['items', '자재']].map(([k, t]) => html`<button type="button" data-act="dmSet" data-id="${k}" aria-pressed="${F.dm === k}">${t}</button>`)}</div>`;
  function dashPins(haz0, k, ph) {
    const haz = haz0.filter(h => h.site === k);
    if (F.dm === 'items') {
      const a = spotsOf(k, ph).spots;
      return { pins: a.map(s => ({ ...s, n: s.a.length, label: `${site(s.site).name} ${s.place}` })), areas: [], none: '표시할 자재가 없습니다', tip: '자재가 있는 곳 · 숫자는 물품 종류의 수',
        leg: a.length > 0 && html`<li>${chip(k)} ${a.reduce((n, s) => n + s.a.length, 0)}종</li>` };
    }
    const pins = [], gap = ph ? 70 : k === 'I' ? 60 : 30, W = 1000, H = ph && W * ph.h / ph.w;
    haz.forEach(h => (h.x == null ? ['all'] : zonesOn(h, ph)).forEach(o => { let [x, y] = pinOf(o, k, ph); if (ph) { x = Math.min(W - 20, Math.max(20, x)); y = Math.min(H - 5, Math.max(45, y)); } const p = pins.find(q => q.site === h.site && Math.hypot(q.x - x, q.y - y) < gap); p ? p.h.add(h) : pins.push({ x, y, site: h.site, h: new Set([h]) }); }));
    return { pins: pins.map(p => ({ ...p, n: p.h.size, col: new Set([...p.h].map(toneOf)).size > 1 ? '#212121' : hex([...p.h][0]), label: `${site(p.site).name} 오늘 고위험작업 ${p.h.size}건: ${[...p.h].map(h => h.name).join(', ')}` })), areas: haz.flatMap(h => areasIn(h, ph)), none: '오늘 표시할 고위험작업이 없습니다', tip: '오늘 고위험작업 · 핀을 누르면 위치와 작업',
      leg: html`${haz.slice(0, 12).map(h => html`<li>${dot(h)}${F.view === 'all' && html`<b>${{ I: '용현학익', S: '송도' }[h.site] || site(h.site).name}</b> `}${h.name} <small>${h.co}</small></li>`)}${haz.length > 12 && html`<li>외 ${haz.length - 12}건</li>`}` };
  }
  const gateLeg = a => a.length > 0 && html`<li>${gk(a[0])} 게이트 <small>${MapView.gate(a[0].name)} = ${a[0].name}, 색은 현장 색</small></li>`;
  function dashPin(p) {
    if (p.h) return hazSpots(p.site);
    openDlg(html`<div class="how"><h2>자재 위치</h2><p>${chip(p.site)} <b>${p.place}</b></p><ul class="rows">${p.a.map(i => html`<li><div class="evr"><span><b>${i.name}</b><small>${i.cat}${p.auto && ` · ${i.place}`}</small></span><em>${free(i)} / ${i.qty}${i.unit}</em></div></li>`)}</ul><p class="hint">앞의 숫자는 지금 대여할 수 있는 수량입니다.</p>
      <button type="button" class="btn main" id="toMap">자재 위치도에서 보기</button><button type="button" class="btn" data-close>닫기</button></div>`);
    $('#toMap').onclick = () => { dlg.close(); F.map = p.site; layer = dPh(p.site) ? 'photo' : 'air'; goTab('map'); if (!p.auto) { spotKey = p.key; drawPins(); } };
  }
  function mapBig(k) {
    const ph = dPh(k);
    openDlg(html`<div class="how mapbig"><h2>현장 위치도</h2><p>${chip(k)}</p><div id="bSeg">${mapSeg()}</div><div id="bMap"></div><p class="hint">+ − 버튼, 휠, 두 손가락으로 확대하고 끌어서 옮깁니다.</p><ul class="leg" id="bLeg"></ul><button type="button" class="btn" data-close>닫기</button></div>`);
    let cur, cg; const go = m => { cur = dashPins(hazList(today()), k, ph); cg = gatesOn([k], ph); m.setPins(cur.pins, cur.areas, cg); put($('#bLeg'), html`${cur.leg}${gateLeg(cg)}`); }, m = MapView($('#bMap'), { ...siteOn(k, ph), fit: true, short: true, onPin: i => dashPin(cur.pins[i]), onGate: i => gateCard(k, cg[i].id) }); go(m);
    $('#bSeg').onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; F.dm = b.dataset.id; press(b); go(m); if (tab === 'dash') { drawDash(); segSync(); } };
  }
  /* 관리자가 대시보드에서 바로 고침: 바탕 사진과 게이트. move는 옮기는 중인 게이트 */
  function mapEdit(k, move) {
    if (!canPhoto(k)) return; const p = photos[k], ph = dPh(k) || (off(k) ? null : p && fits[k] ? p : null), none = noPic(k), g = move && (gates[k] || {})[move];
    openDlg(html`<div class="how mapbig"><h2>현장 위치도 수정</h2><p>${chip(k)}</p>
      <p class="note" role="status">${none ? '전경사진을 먼저 등록하면 게이트와 자재, 고위험작업을 표시할 수 있습니다.' : g ? `${g.name}의 새 자리를 누르세요.` : '게이트를 새로 넣으려면 지도에서 그 자리를 누르세요. 이미 있는 게이트는 표지를 눌러 옮기거나 고칩니다.'}</p>
      ${p && !off(k) && !fits[k] && html`<p class="note"><b>전경사진이 아직 대시보드에 나오지 않습니다.</b> ‘전체 지도와 맞추기’를 한 번 하면 항공 위치도 대신 전경사진이 나옵니다.</p>`}
      ${!none && html`<div id="eMap"></div>`}
      <div class="mbar"><label class="btn sm up ${none && 'main'}">전경사진 ${p ? '교체' : '등록'}<input type="file" id="ephf" accept="image/*"></label>${p && !off(k) && html`<button type="button" class="btn sm" id="eFit">전체 지도와 ${fits[k] ? '다시 ' : ''}맞추기</button>`}${!none && html`<button type="button" class="btn sm" id="eItem">자재 자리 고치기</button><button type="button" class="btn sm" id="eHaz">고위험작업 고치기</button>`}</div>
      <button type="button" class="btn" data-close>닫기</button></div>`);
    $('#ephf').onchange = e => { const f = e.target.files[0]; if (f) photoForm(k, f); };
    if ($('#eFit')) $('#eFit').onclick = () => fitForm(k);
    if (none) return;
    $('#eItem').onclick = () => { dlg.close(); F.map = k; layer = ph ? 'photo' : 'air'; goTab('map'); }; $('#eHaz').onclick = () => { dlg.close(); F.hd = today(); goTab('hw'); };
    const cg = gatesOn([k], ph).filter(x => x.id !== move);
    MapView($('#eMap'), { ...siteOn(k, ph), fit: true, gates: cg, onGate: i => move ? toast('게이트가 없는 빈 자리를 눌러 주세요.', true) : gateCard(k, cg[i].id), onPick: (x, y) => { const c = unpos(ph, x, y, k); move ? moveGate(k, move, c) : gateForm(k, null, c); } });
  }
  const segSync = () => $('#main').querySelectorAll('[data-act=dmSet]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === F.dm));
  function drawHazBox(haz, wait_) {
    put($('#dHaz'), html`<div class="bh"><h3>오늘 고위험작업 <span class="cntp">${haz.length}건</span></h3><span class="ac">${!hq() && html`<button class="btn main sm" data-act="hazToday">+ 작업 추가</button>`}${allBtn('hw', '전체')}</span></div>
      ${wait_ ? html`<p class="hint">불러오는 중입니다…</p>` : !haz.length ? html`<p class="hint">오늘 등록된 고위험작업이 없습니다.</p>` : CFG.order.filter(k => haz.some(h => h.site === k)).map(k => html`<h4>${chip(k)} <small>${haz.filter(h => h.site === k).length}건</small></h4><ul class="rows">${haz.filter(h => h.site === k).map(h => html`<li><button data-act="hazSee" data-id="${h.id}">${TI(h.type)}<span><b>${dot(h)}${h.name}</b><small>${h.place} · ${h.co} · ${h.people}명</small>${windOf(h) && html`<small class="warn">⚠ ${windOf(h)}</small>`}</span><em>${h.time}</em></button></li>`)}</ul>`)}`);
  }
  function drawWx() {
    const a = WX.hours(), n = a && a.slice(0, 12); if (!$('#dWx')) return;
    if (!n || !n.length) return put($('#dWx'), html`<h3>오늘 날씨</h3><p class="hint">${WX.failed ? '날씨를 불러오지 못했습니다. 잠시 뒤 자동으로 다시 불러옵니다.' : '날씨를 불러오는 중입니다…'}</p>`);
    const R = x => Math.round(x) + 0, lo = n.reduce((p, x) => x.f < p.f ? x : p), hi = n.reduce((p, x) => x.f > p.f ? x : p), wd = n.reduce((p, x) => x.w > p.w ? x : p), rain = n.reduce((s, x) => s + x.r, 0);
    const hot = hi.f >= 31, cold = lo.f <= -5, head = [hot && '더위 주의', cold && '추위 주의', wd.w >= WIND && '강풍 주의', rain >= 1 && '비·눈 예보'].filter(Boolean);
    const mn = Math.min(...n.map(x => x.f)), mx = Math.max(...n.map(x => x.f)), tm = a.filter(x => x.day === plus(today(), 1) && x.h >= 5 && x.h <= 18);
    const tip = [hot && (hi.f >= 33 ? '체감온도 33도 이상 예보: 2시간마다 20분 이상 휴식' : '체감온도 31도 이상 예보: 물·그늘·휴식 준비'), cold && '한랭질환 예방: 따뜻한 옷·물·장소 준비', wd.w >= WIND && `${wd.h}시 평균풍속 ${wd.w.toFixed(0)} m/s 예보: 양중·고소작업 전 현장 풍속계로 순간풍속 확인`].filter(Boolean);
    put($('#dWx'), html`<div class="wx"><div class="wx1"><small>지금 날씨 · 인천 미추홀구</small><strong>${head.slice(0, 2).join(', ') || n[0].s || '예보'}</strong><dl><div><dd>${R(n[0].t)}°</dd><dt>지금 기온</dt></div><div><dd>${R(hot ? hi.f : lo.f)}°</dd><dt>${hot ? '체감 최고' : '체감 최저'}</dt></div><div><dd>${R(wd.w)}</dd><dt>m/s 최대 풍속</dt></div></dl></div>
      <div class="wx2"><p><b>체감온도 · 시간별</b><small>앞으로 12시간</small></p><ol class="bars12">${n.map(x => html`<li class="${x === (hot ? hi : lo) && 'pk'}"><b>${R(x.f)}</b><i style="height:${Math.round(14 + (mx - mn ? (hot ? x.f - mn : mx - x.f) / (mx - mn) : 0) * 56)}px"></i><small>${x.h}시</small></li>`)}</ol></div></div>
      ${tip.length > 0 && html`<ul class="tips">${tip.map(x => html`<li>⚠ ${x}</li>`)}</ul>`}
      ${tm.length > 0 && html`<p class="tmr"><b>내일</b> ${tm[Math.floor(tm.length / 2)].s} · 최저 ${R(Math.min(...tm.map(x => x.t)))}° 최고 ${R(Math.max(...tm.map(x => x.t)))}° · 최대 풍속 ${R(Math.max(...tm.map(x => x.w)))} m/s${tm.some(x => x.r > 0) && ' · 비나 눈 예보'}</p>`}
      <p class="hint src">참고용 예보이며 공식 특보가 아닙니다. 풍속은 평균풍속입니다. 자료: MET Norway</p>`);
  }

  /* ----- 스케줄 ----- */
  const KIND = ['일반', '점검', '협의체', '교육', '장비'], KT = '학습·육성', TKT = '전문강사', kc = e => e.teach ? 6 : e.turn ? 5 : KIND.indexOf(e.kind);
  const canEv = k => admin || k === mySite() || (k === 'A' && mgr);   // 공통 일정은 현장 관리자부터(서버 규칙도 같음)
  const allEv = () => [...list(events), ...turnEv(), ...teachEv()];
  const evOn = d => allEv().filter(e => inV(e.site) && e.date <= d && (e.end || e.date) >= d).sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.at - b.at);
  const upcoming = n => { const d = today(); return allEv().filter(e => inV(e.site) && (e.end || e.date) >= d).map(e => ({ ...e, on: e.date < d ? d : e.date })).sort((a, b) => a.on.localeCompare(b.on) || (a.time || '').localeCompare(b.time || '')).slice(0, n); };
  function weeks(m) {
    const first = dt(m + '-01'), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), a = Array(first.getDay()).fill('');
    for (let i = 1; i <= n; i++) a.push(`${m}-${String(i).padStart(2, '0')}`);
    while (a.length % 7) a.push('');
    return Array.from({ length: a.length / 7 }, (_, i) => a.slice(i * 7, i * 7 + 7));
  }
  function viewSched() {
    if (!F.day) F.day = today(); if (!F.mon) F.mon = F.day.slice(0, 7);
    const m = F.mon, d = F.day, sel = evOn(d);
    put($('#main'), html`<div class="mhead"><h2>공통 스케줄</h2><div class="ac"><button class="btn sm" data-act="mon" data-id="-1" aria-label="이전 달">◀</button><b class="mlabel">${mName(m)}</b><button class="btn sm" data-act="mon" data-id="1" aria-label="다음 달">▶</button><button class="btn sm" data-act="mon" data-id="0">오늘</button>${!hq() && html`<button class="btn main sm" data-act="evAdd">+ 일정</button>`}${viewPick()}</div></div>
      <section class="box"><table class="cal"><thead><tr>${[...DOW].map(x => html`<th scope="col">${x}</th>`)}</tr></thead><tbody>${weeks(m).map(w => html`<tr>${w.map(x => { const a = x ? evOn(x) : []; return html`<td>${x && html`<button data-act="day" data-id="${x}" class="${x === today() && 'now'} ${HOL[x] && 'hol'}" aria-pressed="${x === d}" aria-label="${dName(x)} ${HOL[x] || ''} 일정 ${a.length}건"><b>${+x.slice(8)}</b>${HOL[x] && html`<span class="hn">${HOL[x]}</span>`}${a.slice(0, 3).map(e => html`<span class="ev k${kc(e)}">${e.title} <small>[${siteA(e.site)}]</small></span>`)}${a.length > 3 && html`<span class="evm">+${a.length - 3}건</span>`}</button>`}</td>`; })}</tr>`)}</tbody></table>
      <p class="legend">${[...KIND, KT, TKT].map((k, i) => html`<span><i class="k${i}"></i>${k}</span>`)}<span class="hn">빨간 글씨는 공휴일</span></p>${m.slice(0, 4) > HOLY && html`<p class="hint">${m.slice(0, 4)}년 공휴일은 정부가 발표한 뒤 넣습니다.</p>`}</section>
      <section class="box" id="dayBox"><div class="bh"><h3>${dName(d)} ${HOL[d] && html`<span class="hn">${HOL[d]}</span> `}일정 <span class="cntp">${sel.length}건</span></h3>${!hq() && html`<button class="btn sm" data-act="evAdd" data-id="${d}">이 날에 추가</button>`}</div>
      ${events === null ? html`<p class="hint">불러오는 중입니다…</p>` : sel.length ? html`<ul class="rows">${sel.map(e => html`<li><div class="evr"><i class="k${kc(e)}"></i><span><b>${e.title}</b><small>${siteA(e.site)} · ${e.kind}${e.time && ` · ${e.time}`}${e.end && ` · ${dName(e.date)} ~ ${dName(e.end)}`}</small>${e.memo && html`<small>${e.memo}</small>`}${e.rows && e.rows.map(x => html`<small>${x}</small>`)}<small>${e.rows ? `${e.kind}에서 자동으로 표시` : `${e.byName} 등록`}</small></span>${e.rows ? html`<button class="btn sm" data-act="${e.teach ? 'teachGo' : 'learnGo'}" data-id="${e.id}">보기</button>` : canEv(e.site) && html`<button class="btn sm" data-act="evEdit" data-id="${e.id}">수정</button>`}</div></li>`)}</ul>` : html`<p class="hint">이 날은 일정이 없습니다.</p>`}</section>`);
  }
  /* 한 번 더 눌러야 지워지는 삭제 버튼 */
  const bindDel = (f, path) => { const b = $('#del', f); if (b) b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 삭제'; $('.err', f).textContent = '지우면 되돌릴 수 없습니다. 한 번 더 누르면 지워집니다.'; return; }
    try { need(); await DB.update(typeof path === 'string' ? { [path]: null } : path); dlg.close(); toast('삭제했습니다.'); } catch (x) { $('.err', f).textContent = x.say || why(x); } }; };
  const formEnd = id => html`<p class="err" role="alert"></p><div class="btns">${id && html`<button type="button" class="btn danger" id="del">삭제</button>`}<button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div>`;
  function evForm(id, day) {
    const e = id ? events[id] : { site: F.view !== 'all' && canEv(F.view) ? F.view : canEv('A') ? 'A' : mySite(), kind: KIND[0], date: day || (F.mon === today().slice(0, 7) ? today() : F.mon + '-01') }; if (!e) return;
    openDlg(html`<form id="f"><h2>${id ? '일정 수정' : '일정 등록'}</h2>
      <div class="two"><label>현장<select name="site">${['A', ...CFG.order].filter(canEv).map(k => html`<option value="${k}" ${k === e.site && new Raw('selected')}>${k === 'A' ? '공통 (모든 현장)' : site(k).name}</option>`)}</select></label>
      <label>구분<select name="kind">${KIND.map(k => html`<option ${k === e.kind && new Raw('selected')}>${k}</option>`)}</select></label></div>
      <label>일정 이름<input name="title" value="${e.title}" maxlength="60" required placeholder="예: 합동 안전점검"></label>
      <div class="two"><label>날짜<input name="date" type="date" value="${e.date}" required></label><label>끝나는 날 <small>(여러 날일 때)</small><input name="end" type="date" value="${e.end}"></label></div>
      <label>시간 <small>(선택)</small><input name="time" type="time" value="${e.time}"></label>
      <label>메모 <small>(선택)</small><input name="memo" value="${e.memo}" maxlength="200" placeholder="예: 9단지 안전교육장 집합"></label>
      <p class="hint">승인된 모든 현장 이용자에게 보입니다.</p>${formEnd(id)}</form>`);
    const f = $('#f'); bindDel(f, 'events/' + id);
    onSubmit(f, async d => {
      need(); if (!d.title.trim()) throw say('일정 이름을 적어 주세요.'); if (d.end && d.end < d.date) throw say('끝나는 날이 시작하는 날보다 빠릅니다.');
      await DB.update({ ['events/' + (id || DB.key())]: { site: d.site, kind: d.kind, title: d.title.trim(), date: d.date, end: d.end && d.end !== d.date ? d.end : null, time: d.time || null, memo: d.memo.trim() || null, by: authUser.uid, byName: me.name, at: DB.now() } });
      F.day = d.date; F.mon = d.date.slice(0, 7); dlg.close(); toast('일정을 저장했습니다.'); if (tab === 'sched') viewSched();
    });
  }

  /* ----- 고위험작업 ----- */
  const HK = ['type', 'name', 'place', 'co', 'people', 'time', 'lead', 'check', 'watch', 'equip', 'risk', 'plan'], HH = ['구분', '작업명', '작업 위치', '협력업체', '인원', '시간', '작업지휘자', '점검자', '안전감시단', '사용 장비', '유해위험요인', '감소대책'];
  const HMAX = { name: 60, place: 100, co: 40, lead: 20, check: 20, watch: 40, equip: 60, risk: 500, plan: 500 };
  const hazSite = () => admin && F.view !== 'all' ? F.view : mySite();
  const lines = s => (s || '').split('\n').filter(Boolean);
  function viewHaz() {
    if (!F.hd) F.hd = today();
    const d = F.hd, a = hazList(d), busy = hazOf(d) === null; WX.load(() => { if (tab === 'hw') keep(viewHaz); });
    const row = h => html`<li><details data-h="${h.id}" ${openHz.has(h.id) && new Raw('open')}><summary>${TI(h.type)}<span><b>${dot(h)}${h.name}</b> <small>${h.type}</small><small class="m">${hazMeta(h)}</small>${windOf(h) && html`<small class="m warn">⚠ ${windOf(h)}</small>`}${h.x == null && canEdit(h) && html`<small class="m">지도 위치 미표시</small>`}</span></summary>
      <dl class="hd">${[['유해위험요인', 'risk'], ['감소대책', 'plan'], ['작업지휘자', 'lead'], ['점검자', 'check'], ['안전감시단', 'watch'], ['사용 장비', 'equip']].map(([t, k]) => h[k] && html`<dt>${t}</dt><dd>${lines(h[k]).map(x => html`<p>${x}</p>`)}</dd>`)}<dt>등록</dt><dd>${when(h.at)} ${h.byName}</dd></dl>
      ${(canEdit(h) || h.x != null) && html`<div class="ac left"><button class="btn sm" data-act="hazMap" data-id="${h.id}">${h.x == null ? '위치 표시' : '위치 보기'}</button>${canEdit(h) && html`<button class="btn sm" data-act="hazEdit" data-id="${h.id}">수정·삭제</button>`}</div>`}</details></li>`;
    put($('#main'), html`<div class="mhead"><h2>고위험작업</h2><div class="ac"><button class="btn sm" data-act="hday" data-id="-1" aria-label="이전 날">◀</button><input type="date" class="hdate" data-hdate aria-label="날짜" value="${d}"><button class="btn sm" data-act="hday" data-id="1" aria-label="다음 날">▶</button>${viewPick()}</div></div>
      ${!hq() && html`<div class="ac left hbtn"><button class="btn main" data-act="hazAdd">+ 작업 추가</button><button class="btn" data-act="hazCopy">이전 작업 불러오기</button></div>`}
      <div class="hlist">${busy ? html`<p class="empty" role="status">불러오는 중입니다…</p>` : !a.length ? html`<p class="empty">${dName(d)}에 등록된 고위험작업이 없습니다.${!hq() && ' ‘작업 추가’로 등록하거나 ‘이전 작업 불러오기’로 가져오세요.'}</p>` : CFG.order.filter(k => a.some(h => h.site === k)).map(k => { const g = a.filter(h => h.site === k); return html`<section class="box"><h3>${chip(k)} <small>${g.length}건 · ${g.reduce((s, h) => s + h.people, 0)}명</small></h3><ul class="hz">${g.map(row)}</ul></section>`; })}
      ${a.length > 0 && html`<p class="hint">줄을 누르면 유해위험요인과 감소대책이 펼쳐집니다.</p>`}</div>`);
  }
  function hazForm(id, st, kept) {
    const src = id && Object.values(hz).map(x => (x.v || {})[id]).find(Boolean); if (id && !src) return;
    const h = src || { type: '굴착', time: TIMES[0], date: F.hd || today(), ...kept, site: st || hazSite() }; let z = zoneOf(h), tone = 0, mine = false; const all = Object.values(hz).flatMap(x => list(x.v)).filter(x => x.site === h.site);
    const dl = k => html`<datalist id="l_${k}">${[...new Set(all.map(x => x[k]).filter(Boolean))].map(v => html`<option value="${v}">`)}</datalist>`;
    openDlg(html`<form id="f"><h2>${id ? '고위험작업 수정' : '고위험작업 등록'}</h2>
      ${admin && !id ? html`<label>현장<select id="fs">${CFG.order.map(k => html`<option value="${k}" ${k === h.site && new Raw('selected')}>${site(k).name}</option>`)}</select></label>` : html`<p>${chip(h.site)}</p>`}
      <div class="two"><label>작업일<input name="date" type="date" value="${h.date}" required></label><label>시간<select name="time">${TIMES.map(t => html`<option ${t === h.time && new Raw('selected')}>${t}</option>`)}</select></label></div>
      <div class="two"><label>구분<select name="type">${typeOpts(h.type)}</select></label><label>인원<input name="people" type="number" inputmode="numeric" min="1" max="999" step="1" value="${h.people}" required placeholder="명"></label></div>
      <label id="ty2">구분 직접 입력<input name="type2" maxlength="${TYMAX}" value="${h.type2 || (HT[h.type] ? '' : h.type)}" placeholder="예: 방수작업" list="l_type2" autocomplete="off"></label><datalist id="l_type2">${[...new Set(all.map(x => x.type).filter(x => x && !HT[x]))].map(v => html`<option value="${v}">`)}</datalist>
      <label>작업명<input name="name" value="${h.name}" maxlength="60" required list="l_name" placeholder="예: 흙막이 설치"></label>
      <label>작업 위치<input name="place" value="${h.place}" maxlength="100" required list="l_place" placeholder="예: 901동, 902동"></label>
      <label>협력업체<input name="co" value="${h.co}" maxlength="40" required list="l_co"></label>
      <div class="tones" role="radiogroup" aria-labelledby="toneL"><div class="lb" id="toneL"></div>${TONE.map(([n, c], i) => html`<label title="${n}"><input type="radio" name="tone" value="${i}" aria-label="${n}"><i class="tn" style="--t:${c}"></i></label>`)}</div><p class="hint" id="toneT" role="status"></p>
      <div class="lb">지도에 작업 위치 표시</div><div id="pick"></div><p class="hint" id="pickt"></p>
      <div class="peo"><label>작업지휘자<input name="lead" value="${h.lead}" maxlength="20" list="l_lead"></label><label>점검자<input name="check" value="${h.check}" maxlength="20" list="l_check"></label><label>안전감시단<input name="watch" value="${h.watch}" maxlength="40" list="l_watch"></label></div>
      <label>사용 장비<input name="equip" value="${h.equip}" maxlength="60" list="l_equip" placeholder="예: 굴착기 0.6㎥"></label>
      ${['name', 'place', 'co', 'lead', 'check', 'watch', 'equip'].map(dl)}
      <label>유해위험요인<textarea name="risk" rows="3" maxlength="500" required>${h.risk}</textarea></label>
      <label>감소대책<textarea name="plan" rows="3" maxlength="500" required>${h.plan}</textarea></label>
      <button type="button" class="btn" id="ex">구분에 맞는 예시 넣기</button><p class="hint">예시는 참고용입니다. 현장 위험성평가 내용에 맞게 고쳐 주세요.</p>${formEnd(id)}</form>`);
    const f = $('#f'); bindDel(f, 'hazards/' + id);
    const show = pickHaz($('#pick'), $('#pickt'), h.site, () => z, p => { z = p; }, () => TONE[tone][1]);
    /* 색은 작업마다 하나씩. 그날 다른 작업이 쓰는 색은 고를 수 없음(8건을 넘으면 겹쳐 쓸 수 있음) */
    const paint = () => {
      const day = f.date.value || h.date, m = usedTones(h.site, day, id), full = new Set(m.values()).size >= TONE.length, busy = i => !full && [...m.values()].includes(i);
      if (!mine || busy(tone)) { mine = false; tone = src && day === src.date ? toneOf({ ...src, id }) : src && src.tone != null && !busy(src.tone) ? src.tone : freeTone(m); }
      f.querySelectorAll('[name=tone]').forEach(r => { const i = +r.value, w = (list(hazOf(day) || {}).find(x => x.id !== id && m.get(x.id) === i) || {}).name; r.disabled = busy(i); r.checked = i === tone; r.parentNode.title = TONE[i][0] + (w ? ` · ${w}` : ''); });
      $('#toneL').textContent = `지도 표시 색: ${TONE[tone][0]}`;
      $('#toneT').textContent = full ? '이날 작업이 8건을 넘어 색이 겹칠 수 있습니다.' : m.size ? '흐린 색은 이날 다른 작업이 쓰고 있어 고를 수 없습니다.' : ''; show();
    };
    f.date.onchange = paint; f.querySelectorAll('[name=tone]').forEach(r => { r.onchange = () => { mine = true; tone = +r.value; paint(); }; }); paint();
    if ($('#fs')) $('#fs').onchange = e => { hazForm(null, e.target.value, Object.fromEntries(new FormData(f))); $('#fs').focus(); };
    const ex = $('#ex'), can = () => { ex.disabled = !HT[f.type.value][2]; $('#ty2').hidden = f.type.value !== '기타'; }; f.type.onchange = () => { can(); if (f.type.value === '기타') f.type2.focus(); }; can();
    ex.onclick = () => { const t = HT[f.type.value]; [['risk', t[2]], ['plan', t[3]]].forEach(([k, v]) => { if (!f[k].value.includes(v)) f[k].value = (f[k].value.trim() ? f[k].value.trim() + '\n' : '') + v; f[k].value = f[k].value.slice(0, 500); }); };
    onSubmit(f, async d => {
      need(); const v = hazRow({ ...d, site: h.site, ...zoneSave(z, h.site) }), er = hazBad(v); if (er) throw say(er);
      const m = usedTones(v.site, v.date, id), used = new Set(m.values()); if (used.has(v.tone) && used.size < TONE.length) v.tone = freeTone(m);
      const day = list(hazOf(v.date) || {}).filter(x => m.has(x.id) && x.tone !== m.get(x.id)).map(x => [x, m.get(x.id)]);   // 자동으로 정한 다른 작업 색은 밀리지 않게 굳힘
      await DB.update({ ['hazards/' + (id || DB.key())]: v, ...Object.fromEntries(day.map(([x, t]) => [`hazards/${x.id}/tone`, t])) }); F.hd = d.date; dlg.close(); toast('저장했습니다.'); if (tab === 'hw') viewHaz();
    });
  }
  /* 지도 색: 한 현장의 같은 날 작업을 서로 다르게(같은 업체라도 따로). 저장값 tone은 TONE의 번호, 없으면(예전 작업) 안 쓰는 색을 차례로 씀 */
  const TONE = [['노랑', '#FFC400'], ['하늘', '#3CC8FF'], ['분홍', '#FF6EB4'], ['연두', '#A8E600'], ['주황', '#FF7A00'], ['연보라', '#C79BFF'], ['흰색', '#FFFFFF'], ['청록', '#1FE0B0']];
  function tonesOf(k, d) {
    const a = list(hazOf(d) || {}).filter(h => h.site === k).sort((p, q) => p.at - q.at), m = new Map(), has = t => [...m.values()].includes(t);
    a.forEach(h => { if (h.tone != null && !has(h.tone)) m.set(h.id, h.tone); });
    a.forEach(h => { if (!m.has(h.id)) m.set(h.id, h.tone != null && new Set(m.values()).size >= TONE.length ? h.tone : freeTone(m)); });
    return m;
  }
  /* 가장 적게 쓴 색(안 쓴 색부터 차례로) */
  const freeTone = m => { const n = TONE.map((_, i) => [...m.values()].filter(t => t === i).length); return n.indexOf(Math.min(...n)); };
  const toneOf = h => { const m = tonesOf(h.site, h.date); return m.has(h.id) ? m.get(h.id) : h.tone || 0; };
  const usedTones = (k, d, skip) => { const m = tonesOf(k, d); m.delete(skip); return m; };
  const hex = h => TONE[toneOf(h)][1], dot = h => html`<i class="tn" style="--t:${hex(h)}"></i>`;
  /* 작업 위치 = 표시한 것들의 목록. 점 [x,y], 모서리를 이은 구간 [x,y,x,y,x,y,…], 'all'=현장 전체 (버전 26까지의 네모 구간은 [x1,y1,x2,y2])
     저장: x,y는 대표 자리, zone은 전체 목록("x,y;x,y,x,y,x,y"). 점 하나뿐이면 zone 없이 x,y만 */
  const ZMAX = 20;
  const zoneOf = h => h.zone === 'all' ? ['all'] : h.zone ? h.zone.split(';').map(s => s.split(',').map(Number)).filter(a => a.length > 1 && a.length % 2 === 0 && a.every(n => n > 0)) : h.x == null ? [] : [[h.x, h.y]];
  const midOf = (o, k) => o === 'all' ? midK(k) : o.length === 2 ? o : o.length === 4 ? [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2] : inside(o);
  const pairs = o => o.reduce((r, n, i) => { i % 2 ? r[r.length - 1].push(n) : r.push([n]); return r; }, []);
  /* 누른 점들을 이은 모양. 누른 순서대로 잇고, 선이 엇갈리면 엇갈리지 않는 가장 가까운 변에 끼워 넣음 */
  const turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const crossed = p => p.some((a, i) => p.some((c, j) => { const b = p[(i + 1) % p.length], d = p[(j + 1) % p.length]; return j > i + 1 && (j + 1) % p.length !== i && turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0; }));
  const shapeOf = taps => !crossed(taps) ? taps : taps.reduce((p, t) => {
    if (p.length < 3 || !crossed([...p, t])) return [...p, t];
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), all = p.map((a, i) => { const b = p[(i + 1) % p.length]; return { q: [...p.slice(0, i + 1), t, ...p.slice(i + 1)], d: len(a, t) + len(t, b) - len(a, b) }; }).sort((a, b) => a.d - b.d);
    return (all.find(x => !crossed(x.q)) || all[0]).q;
  }, []);
  /* 구간 안쪽의 한 점: 가운데 높이에서 가장 넓은 칸의 중간. ㄱ자처럼 꺾여도 핀이 밖으로 나가지 않음 */
  function inside(o) {
    const p = pairs(o), ys = p.map(q => q[1]), y = (Math.min(...ys) + Math.max(...ys)) / 2 + .01, xs = [];
    p.forEach(([x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length]; if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1)); });
    xs.sort((a, b) => a - b); let r = p[0], w = 0;
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > w) { w = xs[i + 1] - xs[i]; r = [(xs[i] + xs[i + 1]) / 2, y]; }
    return r;
  }
  function zoneSave(z, k) {
    if (!z.length) return { x: null, y: null, zone: null };
    const [x, y] = midOf(z[0], k).map(Math.round); return { x, y, zone: z.length === 1 && z[0].length === 2 ? null : z.join(';') };
  }
  const zoneText = z => { const p = z.filter(o => o.length === 2).length, b = z.length - p; return z[0] === 'all' ? '현장 전체' : [p && `점 ${p}곳`, b && `구간 ${b}곳`].filter(Boolean).join(', '); };
  /* 고위험작업 자리 고르기. set이 없으면 보기만 */
  function pickHaz(el, msg, k, get, set, col) {
    if (off(k) && !photos[k]) { el.remove(); msg.textContent = `${site(k).name}은(는) 현장 전경사진이 있어야 위치를 표시할 수 있습니다. 현장 관리자가 자재관리 → 위치도에서 등록합니다.`; return () => {}; }
    let mode = 'dot', cur = [], base = [], fin = false; const [x0, x1, y0, y1] = off(k) ? [1, 1000, 1, Math.round(1000 * photos[k].h / photos[k].w)] : [430, 2050, 40, 1498], X = n => Math.min(x1, Math.max(x0, n)), Y = n => Math.min(y1, Math.max(y0, n));
    const add = o => { const z = get().filter(x => x !== 'all'); if (z.length >= ZMAX) return toast(`한 작업에 ${ZMAX}곳까지 표시할 수 있습니다. 넓으면 ‘구간 표시’를 써 주세요.`, true); set([...z, o]); show(); };
    const made = () => cur.length < 3 ? cur : [shapeOf(cur).flat()];   // 두 곳까지는 점으로 저장
    /* 구간 끝내기: 다음에 누르는 모서리는 새 구간이 됨. 첫 모서리를 다시 눌러도 끝남 */
    const done = () => { cur = []; fin = true; show(); };
    const home = t => { const s = el.querySelector('svg'), px = s.viewBox.baseVal.width / (s.clientWidth || 600); return cur.length > 2 && Math.hypot(t[0] - cur[0][0], t[1] - cur[0][1]) < 14 * px; };
    const corner = t => {
      if (home(t)) return done();
      if (!cur.length) base = get().filter(x => x !== 'all');
      if (cur.length >= ZMAX) return toast(`한 구간의 모서리는 ${ZMAX}곳까지입니다. ‘구간 완료’를 누르고 이어서 새로 표시해 주세요.`, true);
      if (base.length >= ZMAX) return toast(`한 작업에 ${ZMAX}곳까지 표시할 수 있습니다.`, true);
      cur = [...cur, t]; fin = false; set([...base, ...made()]); show();
    };
    const m = MapView(el, { ...mapOn(k), hide: set && k, onPick: set && ((x, y) => { mode === 'dot' ? add([X(x), Y(y)]) : corner([X(x), Y(y)]); }) });
    const bar = set && document.createElement('div'), foot = set && document.createElement('div');
    if (set) {
      bar.className = 'zbar'; foot.className = 'zfoot'; el.before(bar); msg.after(foot);
      bar.onclick = e => { const b = e.target.closest('[data-z]'); if (!b) return; if (b.dataset.z === 'all') set(get()[0] === 'all' ? [] : ['all']); else { mode = b.dataset.z; if (get()[0] === 'all') set([]); } cur = []; fin = false; show(); bar.querySelector(`[data-z=${b.dataset.z}]`).focus(); };
      foot.onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; const u = b.dataset.u; if (u === 'next') return done(); fin = false; if (u === 'one' && cur.length) { cur = cur.slice(0, -1); set([...base, ...made()]); } else { cur = []; set(u === 'one' ? get().slice(0, -1) : []); } show(); };
    }
    const show = () => {
      const z = get(), all = z[0] === 'all';
      const fix = cur.length ? base : z, nth = fix.filter(o => o.length !== 2).length + 1; let n = 0;
      m.setPins(fix.filter(o => o.length === 2).map(o => ({ x: o[0], y: o[1], site: k, col: col() })), [...fix.filter(o => o.length !== 2).map(a => ({ a, site: k, col: col(), t: a !== 'all' && `구간 ${++n}`, p: midOf(a, k) })), ...(cur.length ? [{ a: shapeOf(cur).flat(), site: k, col: col(), c: true }] : [])]);
      if (!set) { msg.textContent = `${zoneText(z)} 표시. 화면을 끌어서 움직이고, + 로 확대할 수 있습니다.`; return; }
      put(bar, html`<div class="seg" role="group" aria-label="표시 방법">${[['dot', '점 찍기'], ['box', '구간 표시'], ['all', '현장 전체']].map(([i, n]) => html`<button type="button" data-z="${i}" aria-pressed="${i === 'all' ? all : !all && mode === i}">${n}</button>`)}</div>`);
      put(foot, z.length && !all ? html`<b>${cur.length && cur.length < 3 ? `구간 ${nth}: 모서리 ${cur.length}곳 누름` : cur.length ? `구간 ${nth} 표시 중` : `${zoneText(z)} 표시`}</b>${cur.length > 2 && html`<button type="button" class="btn sm main" data-u="next">구간 완료</button>`}<button type="button" class="btn sm" data-u="one">마지막 지우기</button><button type="button" class="btn sm" data-u="all">모두 지우기</button>` : '');
      msg.textContent = all ? '현장 전체를 작업 구간으로 표시했습니다. 다시 누르면 지워집니다.' : mode === 'box' ? cur.length > 2 ? '모서리를 다 눌렀으면 ‘구간 완료’를 누르세요. 그래야 다음 구간과 합쳐지지 않습니다.' : fin ? '구간을 완료했습니다. 다른 곳의 모서리를 누르면 새 구간으로 따로 표시됩니다.' : '작업 구간의 모서리를 차례로 눌러 주세요. 세 곳부터 그 모양대로 칠해집니다.' : '작업하는 자리를 모두 눌러 주세요. 끌면 지도가 움직이고, + 로 확대합니다.';
    };
    show(); return show;
  }
  /* 한 작업의 위치. 우리 현장 작업이면 여기서 바로 표시하거나 옮김 */
  function hazMap(id) {
    const h0 = Object.values(hz).map(x => (x.v || {})[id]).find(Boolean); if (!h0) return; const h = { ...h0, id }, own = canEdit(h); let z = zoneOf(h);
    openDlg(html`<form id="f"><h2>작업 위치</h2><p>${chip(h.site)} <b>${dot(h)}${h.name}</b><br><span class="hint">${dName(h.date)} · ${h.place} · ${h.co}</span></p><div id="pick"></div><p class="hint" id="pickt"></p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button>${own && html`<button type="submit" class="btn main">위치 저장</button>`}</div></form>`);
    pickHaz($('#pick'), $('#pickt'), h.site, () => z, own && (p => { z = p; }), () => hex(h));
    onSubmit($('#f'), async () => { need(); if (!own) return; if (!z.length) throw say('지도에 작업하는 자리나 구간을 표시해 주세요.'); await DB.update({ ['hazards/' + id]: hazRow({ ...h, ...zoneSave(z, h.site) }) }); dlg.close(); toast('작업 위치를 저장했습니다.'); });
  }
  /* 대시보드 핀: 그 현장의 오늘 작업을 크게 볼 수 있는 지도와 번호 목록 */
  function hazSpots(k) {
    const a = list(hazOf(today())).filter(h => h.site === k).sort((p, q) => (p.x == null) - (q.x == null) || p.at - q.at), on = a.filter(h => h.x != null), ph = dPh(k);
    openDlg(html`<div class="how"><h2>오늘 고위험작업 위치</h2><p>${chip(k)} ${dName(today())} · ${a.length}건</p>${on.length > 0 && !(off(k) && !photos[k]) && html`<div id="pick"></div>`}
      <ul class="rows">${a.map((h, i) => html`<li><button type="button" data-hsee="${h.id}"><b class="no tn" style="--t:${hex(h)}">${h.x == null ? '–' : i + 1}</b><span><b>${h.name}</b><small>${h.place} · ${h.co} · ${h.people}명</small>${h.x == null && html`<small>지도에 위치를 표시하지 않았습니다</small>`}</span><em>${h.time}</em></button></li>`)}</ul>
      <button type="button" class="btn" data-close>닫기</button></div>`);
    const go = id => { dlg.close(); PLAN_ACT.hazSee(id); };
    const pin = on.flatMap((h, i) => zonesOn(h, ph).map(o => { const [x, y] = pinOf(o, k, ph); return { x, y, n: i + 1, site: k, col: hex(h), id: h.id, label: `${i + 1}. ${h.name} (${h.place})` }; }));
    if ($('#pick')) MapView($('#pick'), { ...siteOn(k, ph), pins: pin, areas: on.flatMap(h => areasIn(h, ph)), gates: gatesOn([k], ph), short: true, onPin: i => go(pin[i].id) });
    dlg.querySelectorAll('[data-hsee]').forEach(b => { b.onclick = () => go(b.dataset.hsee); });
  }
  const hazRow = d => ({ site: d.site, date: d.date, type: typeOf(d), time: d.time, people: +d.people, x: d.x == null ? null : d.x, y: d.y == null ? null : d.y, zone: d.zone || null, tone: d.tone == null || d.tone === '' ? null : +d.tone, ...Object.fromEntries(Object.keys(HMAX).map(k => [k, String(d[k] || '').trim() || null])), by: authUser.uid, byName: me.name, at: DB.now() });
  const hazBad = v => { if (v.type.length > TYMAX) return `구분이 너무 깁니다. ${TYMAX}자까지입니다.`; const k = Object.keys(HMAX).find(x => (v[x] || '').length > HMAX[x]);
    return k ? `${HH[HK.indexOf(k)]}이(가) 너무 깁니다. ${HMAX[k]}자까지입니다.` : !v.name ? '작업명을 적어 주세요.' : !v.place ? '작업 위치를 적어 주세요.' : !v.co ? '협력업체를 적어 주세요.' : !(Number.isInteger(v.people) && v.people >= 1 && v.people <= 999) ? '인원은 1~999 사이 숫자로 적어 주세요.' : !v.risk ? '유해위험요인을 적어 주세요.' : !v.plan ? '감소대책을 적어 주세요.' : ''; };
  /* 다른 날 등록한 우리 현장 작업을 골라 그대로 가져옴 */
  function hazCopy() {
    const s = hazSite(), to = F.hd;
    openDlg(html`<form id="f"><h2>이전 작업 불러오기</h2><p>${chip(s)} ${dName(to)}로 가져옵니다</p><label>가져올 날<input type="date" id="from" value="${plus(to, -1)}" required></label><div id="cl" aria-live="polite"></div><p class="hint">가져온 뒤 인원과 위험요인이 오늘 작업과 맞는지 확인해 주세요.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">가져오기</button></div></form>`);
    const f = $('#f'); let a = [], off = null, seq = 0;
    const load = () => { const d = $('#from').value, me_ = ++seq; if (off) off(); a = []; if (!d) return;
      off = DB.on('hazards', v => { if (me_ !== seq || !f.isConnected || a.length) return; a = list(v).filter(h => h.site === s); put($('#cl'), a.length ? a.map((h, i) => html`<label class="check"><input type="checkbox" name="c${i}" checked><span><b>${h.name}</b> <small>${hazMeta(h)}</small></span></label>`) : html`<p class="empty">그날 등록된 작업이 없습니다. 다른 날을 골라 주세요.</p>`); }, e => { console.error(e); }, { by: 'date', eq: d }); };
    $('#from').onchange = load; load(); dlg.addEventListener('close', () => { if (off) off(); }, { once: true });
    onSubmit(f, async d => {
      need(); const b = a.filter((_, i) => d['c' + i]); if (!b.length) throw say('가져올 작업을 골라 주세요.'); if ($('#from').value === to) throw say('같은 날입니다. 다른 날을 골라 주세요.');
      const used = new Set(usedTones(s, to).values()), keep = h => h.tone == null || used.has(h.tone) ? null : (used.add(h.tone), h.tone);   // 원래 색이 비어 있으면 그대로, 아니면 자동
      await DB.update(Object.fromEntries(b.map(h => ['hazards/' + DB.key(), hazRow({ ...h, date: to, tone: keep(h) })]))); dlg.close(); toast(`${b.length}건을 가져왔습니다.`);
    });
  }
  const PLAN_ACT = {
    menu: () => openDlg(html`<div class="how"><h2>전체 메뉴</h2>${[...GROUPS.map(([h, a]) => [h, TABS().filter(([k]) => a.includes(k))]), ['', TABS().filter(([k]) => !grp(k))]].map(([h, a]) => html`${h && html`<h3>${h}</h3>`}<div class="menu ${a.length === 4 && h && 'm4'}">${a.map(([k, t]) => html`<button type="button" data-go="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>${t}${counts()[k] ? html`<b class="cnt">${counts()[k]}</b>` : ''}</button>`)}</div>`)}<button type="button" class="btn" data-close>닫기</button></div>`),
    dmSet: k => { F.dm = k; segSync(); drawDash(); }, mapBig, mapEdit: k => mapEdit(k),
    nowV: k => { F.view = F.view === k ? 'all' : k; keep(viewDash); },
    dayGo: d => { F.day = d; F.mon = d.slice(0, 7); goTab('sched'); }, day: d => { F.day = d; keep(viewSched); if (innerWidth < 768) $('#dayBox').scrollIntoView({ block: 'nearest' }); },
    mon: n => { if (n === '0') { F.day = today(); F.mon = F.day.slice(0, 7); } else { const x = dt(F.mon + '-01'); x.setMonth(x.getMonth() + +n); F.mon = x.toLocaleDateString('sv-SE').slice(0, 7); F.day = F.mon === today().slice(0, 7) ? today() : F.mon + '-01'; } keep(viewSched); },
    evAdd: d => evForm(null, d), evEdit: id => evForm(id),
    hday: n => { F.hd = plus(F.hd, +n); keep(viewHaz); }, hazAdd: () => hazForm(), hazToday: () => { F.hd = today(); hazForm(); }, hazEdit: id => hazForm(id), hazSee: id => { openHz.add(id); F.hd = today(); goTab('hw'); }, hazCopy, hazMap,
  };

  /* ===== 학습·육성 =====
     선행학습(S)과 책임자 육성(M)의 방문 일정은 turns, 일지는 turnLog, 사진은 turnPic(일지를 열 때만 받음).
     방문은 from 현장 사람이 to 현장으로 감. 일정 편성·확인은 운영책임자, 일지는 가는 현장이 씀(서버 규칙도 같음) */
  let council = {}, turns = null, tlogs = {};
  const LN = { S: '선행학습', M: '책임자 육성' };
  const SAW = { S: ['안전시설물', '굴착·흙막이', '비계·동바리', '양중·장비', '화기·전기', '작업통로', '보건관리', '교육·회의', '서류 관리'], M: ['현장 순찰', '팀원 소통', '리더십', '대관업무', '협력회사 소통'] };
  const LQ = { S: ['학습 주요 내용', '우리 현장 적용', '적용 결과'], M: ['순찰·면담 내용', '협의·공유 사항', '다음 방문까지 할 일'] };
  const lead = () => admin || !hq() && (council.head || {}).uid === authUser.uid;
  const mentors = () => council.mentors || {};
  const mentees = () => list(council.mentees).sort((a, b) => a.batch - b.batch || CFG.order.indexOf(a.site) - CFG.order.indexOf(b.site) || a.at - b.at);
  const turnList = k => list(turns).filter(t => t.kind === k).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || CFG.order.indexOf(a.from) - CFG.order.indexOf(b.from));
  const inT = t => F.view === 'all' || t.from === F.view || t.to === F.view;
  const canLog = t => lead() || t.from === mySite();
  const whoOf = t => t.who || (t.kind === 'S' ? '학습자 미정' : '멘토 미정');
  function turnSt(t) {
    const g = tlogs[t.id];
    return g ? g.ok ? ['확인 완료', 'good'] : ['확인 대기', ''] : t.date > today() ? ['예정', ''] : t.date === today() ? ['오늘 방문', ''] : ['일지 미작성', 'bad'];
  }
  const turnRow = t => { const [s, c] = turnSt(t); return html`<li><button data-act="turnSee" data-id="${t.id}">${chip(t.from)}<span><b>${whoOf(t)}</b><small>→ ${site(t.to).name}${t.kind === 'M' ? ` · 멘티 ${t.mname}` : ' 방문'}</small></span><em class="${c}">${s}</em></button></li>`; };
  function learnTodo() {
    const d = today(), a = list(turns), mine = a.filter(t => t.from === mySite());
    return { log: mine.filter(t => t.date <= d && !tlogs[t.id]).length, who: mine.filter(t => t.kind === 'S' && !t.who && t.date >= d && t.date <= plus(d, 7)).length, ok: lead() ? a.filter(t => tlogs[t.id] && !tlogs[t.id].ok).length : 0 };
  }
  /* 달력에 자동으로 나오는 학습·육성 일정: 방문은 같은 날 여러 곳이면 한 줄로, 운영책임자 면담은 멘티 현장별로. 원본은 turns·council 하나뿐이라 고치거나 지우면 달력도 바로 바뀜 */
  function turnEv() {
    const g = {}, add = (id, e, row) => { const x = g[id] = g[id] || { id, kind: KT, at: 0, rows: [], ...e }; x.rows.push(row); };
    for (const k of ['S', 'M']) for (const t of turnList(k).filter(inT)) add(k + t.date, { turn: k, site: 'A', date: t.date, time: t.time }, `${site(t.from).name} → ${site(t.to).name} · ${whoOf(t)}`);
    for (const m of mentees()) if (m.meet) add('M' + m.meet + m.site, { turn: 'M', site: m.site, date: m.meet, meet: true }, `멘티 ${m.name}`);
    return Object.values(g).map(e => ({ ...e, title: e.meet ? '운영책임자 면담' : `${LN[e.turn]} ${e.rows.length}곳 방문` }));
  }
  const showOn = d => { F.day = d; F.mon = d.slice(0, 7); };   // 저장한 날짜로 달력을 맞춤
  const byDay = a => Object.entries(a.reduce((o, t) => { (o[t.date] = o[t.date] || []).push(t); return o; }, {}));

  function viewLearn() {
    const k = F.lk, h = council.head;
    put($('#main'), html`<div class="mhead"><h2>학습·육성</h2><div class="ac">${viewPick()}</div></div>
      <div class="seg" role="group" aria-label="볼 내용">${['S', 'M'].map(x => html`<button data-act="lk" data-id="${x}" aria-pressed="${k === x}">${LN[x]}</button>`)}</div>
      <p class="hint headl">운영책임자 <b>${h ? `${h.name} (${site(h.site).name})` : '미지정'}</b>${admin && html`<button class="btn sm" data-act="headSet">${h ? '변경' : '지정'}</button>`}</p>
      ${turns === null ? html`<p class="empty" role="status">불러오는 중입니다…</p>` : k === 'S' ? viewStudy() : viewMentor()}`);
  }
  function viewStudy() {
    if (!F.lm) F.lm = today().slice(0, 7);
    const m = F.lm, a = turnList('S').filter(t => t.date.startsWith(m) && inT(t)), days = byDay(a), next = (a.find(t => t.date >= today()) || {}).date, L = lead();
    return html`<div class="lbar"><div class="ac left"><button class="btn sm" data-act="lmon" data-id="-1" aria-label="이전 달">◀</button><b class="mlabel">${mName(m)}</b><button class="btn sm" data-act="lmon" data-id="1" aria-label="다음 달">▶</button></div>${L && html`<div class="ac"><button class="btn main sm" data-act="planS">한 달 편성</button><button class="btn sm" data-act="turnNewS">+ 방문</button></div>`}</div>
      ${days.length ? html`<div class="days">${days.map(([d, g]) => html`<section class="box ${d === next && 'nextd'}"><div class="bh"><h3>${dName(d)} ${g[0].time}</h3>${d === next && html`<span class="cntp">${d === today() ? '오늘' : '다음 방문'}</span>`}</div><ul class="rows">${g.map(turnRow)}</ul></section>`)}</div>`
        : html`<p class="empty">${mName(m)} 선행학습 일정이 없습니다. ${L ? '‘한 달 편성’을 누르면 현장끼리 돌아가며 방문하는 일정을 한 번에 만듭니다.' : '운영책임자가 편성하면 여기에 나옵니다.'}</p>`}
      ${days.length > 0 && html`<section class="box"><h3>${+m.slice(5)}월 실적</h3><table class="need"><thead><tr><th scope="col">현장</th><th scope="col">방문</th><th scope="col">일지</th><th scope="col">확인</th></tr></thead><tbody>${CFG.order.filter(s => a.some(t => t.from === s)).map(s => { const g = a.filter(t => t.from === s), l = g.filter(t => tlogs[t.id]); return html`<tr><td>${site(s).name}</td><td>${g.length}</td><td class="${l.length < g.filter(t => t.date < today()).length && 'short'}">${l.length}</td><td>${l.filter(t => tlogs[t.id].ok).length}</td></tr>`; })}</tbody></table></section>`}
      <p class="hint">매주 한 번, 현장마다 1~2명이 다른 현장을 방문합니다. 줄을 누르면 학습자를 정하고 일지를 쓸 수 있습니다.</p>`;
  }
  /* 멘티 단계: 2번 순환한 뒤 운영책임자 면담 → 멘토 선정 */
  const ROUND = 2;
  function stage(m) {
    const n = turnList('M').filter(t => t.mid === m.id && tlogs[t.id]).length;
    return m.pick ? [3, `멘토 ${mentors()[m.pick] || '미정'} (${site(m.pick).name})`] : m.meet ? [2, '멘토 선정 대기'] : n >= ROUND ? [1, '운영책임자 면담 대기'] : [0, `순환 ${n}회 완료`];
  }
  function viewMentor() {
    const L = lead(), ms = mentees().filter(m => F.view === 'all' || m.site === F.view || turnList('M').some(t => t.mid === m.id && t.from === F.view)), a = turnList('M').filter(inT), d0 = today();
    const nd = (a.find(t => t.date >= d0) || {}).date, nx = a.filter(t => t.date === nd), dates = [...new Set(a.map(t => t.date))], past = dates.filter(d => d < d0), cols = [...past.slice(-3), ...dates.filter(d => d >= d0).slice(0, 10)], done = a.filter(t => t.date < d0).reverse().slice(0, 12);
    return html`<ol class="stp">${[['멘토 순환', '주 1회 방문해 순찰·면담'], ['운영책임자 면담', `${ROUND}~3회 순환한 뒤`], ['멘토 선정', '성향에 맞는 멘토와 계속']].map(([t, s], i) => html`<li><b>${i + 1}</b><span><strong>${t}</strong><small>${s}</small></span></li>`)}</ol>
      ${L && html`<div class="ac left"><button class="btn main sm" data-act="planM">순환표 만들기</button><button class="btn sm" data-act="turnNewM">+ 방문</button></div>`}
      <div class="dgrid"><div class="dcol">
        <section class="box ${nd && 'nextd'}"><div class="bh"><h3>다음 방문</h3>${nd && html`<span class="cntp">${dName(nd)} ${nx[0].time}</span>`}</div>${nd ? html`<ul class="rows">${nx.map(turnRow)}</ul>` : html`<p class="hint">예정된 방문이 없습니다.</p>`}</section>
        ${done.length > 0 && html`<section class="box"><h3>지난 방문</h3><ul class="rows">${done.map(t => html`<li><button data-act="turnSee" data-id="${t.id}"><span><b>${dName(t.date)} ${whoOf(t)} → ${t.mname}</b><small>${site(t.from).name} → ${site(t.to).name}</small></span><em class="${turnSt(t)[1]}">${turnSt(t)[0]}</em></button></li>`)}</ul></section>`}
      </div><div class="dcol">
        <section class="box"><div class="bh"><h3>멘티 <span class="cntp">${ms.length}명</span></h3>${L && html`<button class="btn sm" data-act="menteeAdd">+ 멘티</button>`}</div>${ms.length ? html`<ul class="rows">${ms.map(m => html`<li><div class="evr">${chip(m.site)}<span><b>${m.name}</b><small>${m.batch}차 육성 대상 · ${stage(m)[1]}</small></span>${L && html`<button class="btn sm" data-act="menteeSet" data-id="${m.id}">관리</button>`}</div></li>`)}</ul>` : html`<p class="hint">당사 경력 7년 이상 직원 중에서 운영책임자가 등록합니다.</p>`}</section>
        <section class="box"><div class="bh"><h3>멘토 (현장별 안전보건책임자)</h3>${(L || mgr) && html`<button class="btn sm" data-act="mentorSet">수정</button>`}</div><ul class="rows">${CFG.order.map(k => html`<li><div class="evr">${chip(k)}<span><b>${mentors()[k] || '미지정'}</b></span></div></li>`)}</ul></section></div></div>
      ${cols.length > 0 && html`<section class="box"><h3>순환표</h3><div class="rot" tabindex="0" role="region" aria-label="멘토 순환표"><table class="need"><thead><tr><th scope="col">멘티</th>${cols.map(d => html`<th scope="col" class="${d === nd && 'on'}">${+d.slice(5, 7)}/${+d.slice(8)}</th>`)}</tr></thead><tbody>${ms.map(m => html`<tr><td>${m.name}<small>${site(m.site).name}</small></td>${cols.map(d => { const t = a.find(x => x.mid === m.id && x.date === d); return html`<td class="${d === nd && 'on'}">${t && html`<button data-act="turnSee" data-id="${t.id}" aria-label="${dName(d)} 멘토 ${whoOf(t)}, ${turnSt(t)[0]}">${t.who || site(t.from).name}${tlogs[t.id] && html`<i aria-hidden="true">✓</i>`}</button>`}</td>`; })}</tr>`)}</tbody></table></div><p class="hint">칸은 그날 방문하는 멘토입니다. ✓는 기록을 남긴 방문입니다.</p></section>`}`;
  }

  const once = path => new Promise((ok, no) => { const off = DB.on(path, v => { ok(v); setTimeout(() => off()); }, no); });
  const picOk = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
  const pics = async id => Object.values(await once('turnPic/' + id) || {}).filter(picOk);
  function turnSee(id) {
    const t0 = (turns || {})[id]; if (!t0) return; const t = { ...t0, id }, g = tlogs[id], q = LQ[t.kind], own = canLog(t), L = lead();
    openDlg(html`<div class="how"><h2>${LN[t.kind]} ${t.kind === 'S' ? '일지' : '방문 기록'}</h2>
      <dl class="hd"><dt>방문일</dt><dd>${dName(t.date)} ${t.time}</dd><dt>${t.kind === 'S' ? '학습자' : '멘토'}</dt><dd>${whoOf(t)} (${site(t.from).name})</dd>${t.kind === 'M' && html`<dt>멘티</dt><dd>${t.mname}</dd>`}<dt>방문 현장</dt><dd>${site(t.to).name}</dd><dt>상태</dt><dd>${turnSt(t)[0]}${g && g.ok && ` · ${g.ok.name} ${when(g.ok.at)}`}</dd></dl>
      ${g ? html`${g.saw && html`<p class="saw">${g.saw.split(', ').map(x => html`<span class="cntp">${x}</span>`)}</p>`}${['learn', 'apply', 'result'].map((k, i) => g[k] && html`<div><h3>${q[i]}</h3>${lines(g[k]).map(x => html`<p>${x}</p>`)}</div>`)}<div id="tp" class="pics"></div><p class="hint">${when(g.at)} ${g.byName} 작성</p>`
        : html`<p class="hint">${t.date > today() ? '방문한 날부터 일지를 쓸 수 있습니다.' : own ? '아직 일지가 없습니다.' : `${site(t.from).name}에서 일지를 쓰면 여기에 나옵니다.`}</p>`}
      ${g && !g.ok && L && html`<button type="button" class="btn main" id="tok">실적 확인</button>`}
      ${own && t.date <= today() && html`<button type="button" class="btn ${!g && 'main'}" id="tlog">${g ? '일지 수정' : '일지 쓰기'}</button>`}
      ${own && t.kind === 'S' && html`<button type="button" class="btn" id="twho">${t.who ? '학습자 변경' : '학습자 지정'}</button>`}
      ${L && html`<button type="button" class="btn" id="ted">방문 일정 수정·삭제</button>`}<p class="err" role="alert"></p><button type="button" class="btn" data-close>닫기</button></div>`);
    const on = (s, f) => { const b = $(s); if (b) b.onclick = f; };
    on('#tlog', () => logForm(t)); on('#twho', () => whoForm(t)); on('#ted', () => turnForm(id, t.kind));
    on('#tok', async e => { const b = e.currentTarget; b.disabled = true; try { need(); await DB.update({ [`turnLog/${id}/ok`]: { name: me.name, at: DB.now() } }); dlg.close(); toast('실적을 확인했습니다.'); } catch (x) { b.disabled = false; $('.err', dlg).textContent = x.say || why(x); } });
    if (g) { const box = $('#tp'); pics(id).then(a => { if (box.isConnected) put(box, a.map((s, i) => html`<img src="${s}" alt="현장 활동 사진 ${i + 1}">`)); }).catch(e => { console.error(e); if (box.isConnected) put(box, html`<p class="hint">사진을 불러오지 못했습니다.</p>`); }); }
  }
  async function logForm(t) {
    const g = tlogs[t.id] || {}, q = LQ[t.kind], had = g.saw ? g.saw.split(', ') : []; let a = [], ch = false;
    if (g.at) try { a = await pics(t.id); } catch (e) { console.error(e); return toast('사진을 불러오지 못해 수정할 수 없습니다. 잠시 뒤 다시 해 주세요.', true); }
    openDlg(html`<form id="f"><h2>${LN[t.kind]} ${t.kind === 'S' ? '일지' : '방문 기록'}</h2><p>${chip(t.from)} ${whoOf(t)} → ${chip(t.to)}${t.kind === 'M' && ` 멘티 ${t.mname}`}<br><span class="hint">${dName(t.date)} ${t.time}</span></p>
      <fieldset class="saws"><legend class="lb">${t.kind === 'S' ? '본 것' : '다룬 내용'}</legend>${SAW[t.kind].map((s, i) => html`<label class="check"><input type="checkbox" name="s${i}" ${had.includes(s) && new Raw('checked')}><span>${s}</span></label>`)}</fieldset>
      <label>${q[0]}<textarea name="learn" rows="4" maxlength="1000" required>${g.learn}</textarea></label>
      <label>${q[1]}${t.kind === 'M' && html` <small>(선택)</small>`}<textarea name="apply" rows="3" maxlength="1000" ${t.kind === 'S' && new Raw('required')}>${g.apply}</textarea></label>
      <label>${q[2]} <small>${t.kind === 'S' ? '(적용한 뒤 나중에 적어도 됩니다)' : '(선택)'}</small><textarea name="result" rows="2" maxlength="1000">${g.result}</textarea></label>
      <div class="lb">현장 활동 사진 <small>(4장까지)</small></div><div id="tp" class="pics"></div><label class="btn up" id="padd">사진 추가<input type="file" id="pf" accept="image/*" multiple></label>
      <p class="hint">승인된 모든 이용자에게 보입니다.${t.kind === 'M' ? ' 개인 사정이나 인사 평가는 적지 마세요.' : ''}${g.ok && ' 저장하면 운영책임자 확인을 다시 받아야 합니다.'}</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    const f = $('#f'), er = $('.err', f), draw = () => { put($('#tp'), a.map((s, i) => html`<div><img src="${s}" alt="올릴 사진 ${i + 1}"><button type="button" class="btn sm" data-x="${i}" aria-label="사진 ${i + 1} 빼기">빼기</button></div>`)); $('#padd').hidden = a.length >= 4; };
    draw(); $('#tp').onclick = e => { const x = e.target.dataset.x; if (x != null) { a.splice(+x, 1); ch = true; draw(); } };
    $('#pf').onchange = async e => {
      const fs = [...e.target.files], sb = f.querySelector('[type=submit]'); e.target.value = ''; er.textContent = fs.length > 4 - a.length ? '사진은 4장까지 올릴 수 있어 나머지는 뺐습니다.' : ''; sb.disabled = true;
      for (const x of fs.slice(0, 4 - a.length)) try { a.push((await shrink(x, 1200, 3e5)).img); ch = true; } catch (z) { console.error(z); er.textContent = '열 수 없는 사진이 있습니다. JPG나 PNG 사진으로 올려 주세요.'; }
      sb.disabled = false; if (f.isConnected) draw();
    };
    onSubmit(f, async d => {
      need(); const v = k => (d[k] || '').trim() || null; if (!v('learn') || (t.kind === 'S' && !v('apply'))) throw say(`${q[0]}${t.kind === 'S' ? `과 ${q[1]}` : ''}을 적어 주세요.`);
      await DB.update({ ['turnLog/' + t.id]: { saw: SAW[t.kind].filter((_, i) => d['s' + i]).join(', ') || null, learn: v('learn'), apply: v('apply'), result: v('result'), by: authUser.uid, byName: me.name, at: DB.now() }, ...(ch && { ['turnPic/' + t.id]: a.length ? Object.fromEntries(a.map((s, i) => ['p' + (i + 1), s])) : null }) });
      dlg.close(); toast('저장했습니다. 운영책임자가 확인합니다.');
    });
  }
  function whoForm(t) {
    const w = (t.who || '').split(', ');
    openDlg(html`<form id="f"><h2>학습자 지정</h2><p>${chip(t.from)} → ${chip(t.to)} ${dName(t.date)} ${t.time}</p><div class="two"><label>학습자 1<input name="a" value="${w[0]}" maxlength="20" required></label><label>학습자 2 <small>(선택)</small><input name="b" value="${w[1]}" maxlength="20"></label></div>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    onSubmit($('#f'), async d => { need(); const n = [d.a, d.b].map(x => x.replace(/,/g, ' ').trim()).filter(Boolean); if (!n.length) throw say('학습자 이름을 적어 주세요.'); await DB.update({ [`turns/${t.id}/who`]: n.join(', ') }); dlg.close(); toast('학습자를 저장했습니다.'); });
  }
  const turnRec = t => ({ kind: t.kind, date: t.date, time: t.time, from: t.from, to: t.to, who: t.who || null, mid: t.mid || null, mname: t.mname || null, by: authUser.uid, at: DB.now() });
  const siteOpts = (v, a = CFG.order) => a.map(k => html`<option value="${k}" ${k === v && new Raw('selected')}>${site(k).name}</option>`);
  const turnGone = ids => Object.fromEntries(ids.flatMap(i => [['turns/' + i, null], ['turnLog/' + i, null], ['turnPic/' + i, null]]));
  function turnForm(id, kind) {
    const S = kind === 'S', t = id ? turns[id] : { date: today(), time: '15:00', from: mySite(), to: CFG.order.find(k => k !== mySite()) }, ms = mentees(), w = (t.who || '').split(', '); if (!t) return;
    if (!S && !id && !ms.length) return toast('멘티를 먼저 등록해 주세요.', true);
    openDlg(html`<form id="f"><h2>${LN[kind]} 방문 ${id ? '수정' : '추가'}</h2>
      ${S ? html`<div class="two"><label>가는 현장<select name="from">${siteOpts(t.from)}</select></label><label>방문할 현장<select name="to">${siteOpts(t.to)}</select></label></div><div class="two"><label>학습자 1 <small>(선택)</small><input name="a" value="${w[0]}" maxlength="20"></label><label>학습자 2 <small>(선택)</small><input name="b" value="${w[1]}" maxlength="20"></label></div>`
        : html`<div class="two"><label>멘티<select name="mid">${id ? html`<option value="${t.mid}">${t.mname} (${site(t.to).name})</option>` : ms.map(m => html`<option value="${m.id}">${m.name} (${site(m.site).name})</option>`)}</select></label><label>멘토<select name="from">${CFG.order.map(k => html`<option value="${k}" ${k === t.from && new Raw('selected')}>${mentors()[k] || '미지정'} (${site(k).name})</option>`)}</select></label></div>`}
      <div class="two"><label>날짜<input name="date" type="date" value="${t.date}" required></label><label>시간<input name="time" type="time" value="${t.time}" required></label></div>
      ${id && tlogs[id] && html`<p class="hint">삭제하면 이 방문의 일지와 사진도 함께 지워집니다.</p>`}${formEnd(id)}</form>`);
    const f = $('#f'); bindDel(f, id && turnGone([id]));
    onSubmit(f, async d => {
      need(); const m = !S && !id && ms.find(x => x.id === d.mid), to = S ? d.to : m ? m.site : t.to; if (d.from === to) throw say(S ? '다른 현장을 골라 주세요.' : '멘티와 다른 현장의 멘토를 골라 주세요.');
      const who = S ? [d.a, d.b].map(x => x.replace(/,/g, ' ').trim()).filter(Boolean).join(', ') : mentors()[d.from];
      await DB.update({ ['turns/' + (id || DB.key())]: turnRec({ kind, date: d.date, time: d.time, from: d.from, to, who, mid: S ? null : m ? m.id : t.mid, mname: S ? null : m ? m.name : t.mname }) });
      F.lm = d.date.slice(0, 7); showOn(d.date); dlg.close(); render(); toast('저장했습니다. 스케줄 달력에도 나옵니다.');
    });
  }
  /* 돌아가며 방문: i번째 현장은 주마다 다음 현장으로 한 칸씩 더 밀림. 공휴일과 이미 있는 방문은 건너뜀 */
  function planForm(kind) {
    const S = kind === 'S', ms = mentees(), ready = CFG.order.filter(k => mentors()[k]);
    if (!S && (!ms.length || !ms.some(m => ready.some(k => k !== m.site)))) return toast('멘토와 멘티를 먼저 등록해 주세요.', true);
    let d0 = plus(today(), 1); while (dt(d0).getDay() !== (S ? 5 : 2)) d0 = plus(d0, 1);
    openDlg(html`<form id="f"><h2>${S ? '선행학습 한 달 편성' : '멘토 순환표 만들기'}</h2>
      <div class="two"><label>첫 방문일<input name="date" type="date" value="${d0}" required></label><label>시간<input name="time" type="time" value="15:00" required></label></div>
      <label>횟수 (매주 같은 요일)<select name="n">${[1, 2, 3, 4, 5, 6, 8, 10].map(n => html`<option value="${n}" ${n === (S ? 4 : 3) && new Raw('selected')}>${n}회</option>`)}</select></label>
      ${S && html`<fieldset class="saws"><legend class="lb">함께할 현장</legend>${CFG.order.map(k => html`<label class="check"><input type="checkbox" name="k${k}" checked><span>${site(k).name}</span></label>`)}</fieldset>`}
      <div id="pv" class="pv" aria-live="polite"></div><p class="hint">${S ? '저장한 뒤 각 현장에서 학습자 1~2명을 정합니다.' : '멘토를 선정한 멘티는 그 멘토로 계속 편성합니다.'} 한 건씩 고칠 수도 있습니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    const f = $('#f'), make = () => {
      const old = turnList(kind), ks = CFG.order.filter(k => S ? f['k' + k].checked : true), out = [], skip = []; if (!f.date.value || !f.time.value) return { out, skip };
      let step = new Set(old.map(t => t.date)).size;
      for (let w = 0; w < +f.n.value; w++) {
        const date = plus(f.date.value, w * 7); if (HOL[date]) { skip.push(`${dName(date)} ${HOL[date]}`); continue; }
        const add = t => { if (!old.some(o => o.date === date && (S ? o.from === t.from : o.mid === t.mid))) out.push({ kind, date, time: f.time.value, ...t }); };
        if (S) { if (ks.length > 1) ks.forEach((k, i) => add({ from: k, to: ks[(i + 1 + step % (ks.length - 1)) % ks.length] })); }
        else ms.forEach(m => { const i = CFG.order.indexOf(m.site), c = CFG.order.slice(1).map((_, j) => CFG.order[(i + j + 1) % CFG.order.length]).filter(k => mentors()[k]), from = m.pick && mentors()[m.pick] ? m.pick : c[step % c.length]; if (from) add({ from, to: m.site, who: mentors()[from], mid: m.id, mname: m.name }); });
        step++;
      }
      return { out, skip };
    };
    const show = () => { const { out, skip } = make(); put($('#pv'), html`${byDay(out).map(([d, g]) => html`<p><b>${dName(d)}</b> ${g.map(t => S ? `${site(t.from).name} → ${site(t.to).name}` : `${t.who} → ${t.mname}`).join(', ')}</p>`)}${skip.length > 0 && html`<p class="hint">공휴일은 건너뜁니다: ${skip.join(', ')}</p>`}${!out.length && html`<p class="hint">새로 만들 방문이 없습니다. 날짜와 현장을 확인해 주세요.</p>`}`); };
    f.addEventListener('change', show); show();
    onSubmit(f, async () => { need(); const { out } = make(); if (!out.length) throw say('새로 만들 방문이 없습니다.'); await DB.update(Object.fromEntries(out.map(t => ['turns/' + DB.key(), turnRec(t)]))); F.lm = out[0].date.slice(0, 7); showOn(out[0].date); dlg.close(); render(); toast(`방문 ${out.length}건을 만들었습니다. 스케줄 달력에도 나옵니다.`); });
  }
  function mentorForm() {
    const ks = CFG.order.filter(k => lead() || k === mySite());
    openDlg(html`<form id="f"><h2>멘토 지정</h2><p class="hint">현장별 안전보건책임자의 이름을 적습니다.</p>${ks.map(k => html`<label>${site(k).name}<input name="m${k}" value="${mentors()[k]}" maxlength="20"></label>`)}
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    onSubmit($('#f'), async d => {
      need(); const m = {}; for (const k of ks) { const v = d['m' + k].trim() || null; if (v === (mentors()[k] || null)) continue; m['council/mentors/' + k] = v; turnList('M').filter(t => t.from === k && t.date >= today() && !tlogs[t.id]).forEach(t => { m[`turns/${t.id}/who`] = v; }); }
      if (Object.keys(m).length) await DB.update(m); dlg.close(); toast('멘토를 저장했습니다.');
    });
  }
  function menteeForm(id) {
    const m = id ? (council.mentees || {})[id] : { site: mySite(), batch: 1 }; if (!m) return; const ahead = id ? turnList('M').filter(t => t.mid === id && !tlogs[t.id]).map(t => t.id) : [];
    openDlg(html`<form id="f"><h2>${id ? '멘티 관리' : '멘티 등록'}</h2>
      <div class="two"><label>이름<input name="name" value="${m.name}" maxlength="20" required></label><label>현장<select name="site" ${id && new Raw('disabled')}>${siteOpts(m.site)}</select></label></div>
      <label>육성 차수<select name="batch">${[1, 2, 3].map(n => html`<option value="${n}" ${n === m.batch && new Raw('selected')}>${n}차</option>`)}</select></label>
      ${id ? html`<p class="hint">지금 단계: ${stage({ ...m, id })[1]}</p><label>운영책임자 면담일 <small>(${ROUND}~3회 순환 뒤)</small><input name="meet" type="date" value="${m.meet}"></label><label>선정한 멘토 <small>(면담 뒤)</small><select name="pick"><option value="">아직 선정하지 않음</option>${CFG.order.filter(k => k !== m.site && (mentors()[k] || k === m.pick)).map(k => html`<option value="${k}" ${k === m.pick && new Raw('selected')}>${mentors()[k] || '미지정'} (${site(k).name})</option>`)}</select></label><p class="hint">삭제하면 기록이 없는 방문 일정 ${ahead.length}건도 함께 지워집니다. 남긴 기록은 그대로 있습니다.</p>`
        : html`<label class="check"><input type="checkbox" required><span>당사 경력 7년 이상임을 확인했습니다</span></label>`}${formEnd(id)}</form>`);
    const f = $('#f'); bindDel(f, id && { ['council/mentees/' + id]: null, ...turnGone(ahead) });
    onSubmit(f, async d => {
      need(); const name = d.name.trim(); if (!name) throw say('이름을 적어 주세요.'); if (d.pick && !d.meet) throw say('멘토를 선정하기 전에 면담일을 적어 주세요.');
      await DB.update({ ['council/mentees/' + (id || DB.key())]: { name, site: id ? m.site : d.site, batch: +d.batch, meet: d.meet || null, pick: d.pick || null, at: DB.now() }, ...Object.fromEntries(name !== m.name ? ahead.map(t => [`turns/${t}/mname`, name]) : []) }); const nw = d.meet && d.meet !== m.meet; if (nw) showOn(d.meet); dlg.close(); toast(nw ? '저장했습니다. 면담일은 스케줄 달력에도 나옵니다.' : '저장했습니다.');
    });
  }
  function headForm() {
    const us = list(users).filter(u => u.status === 'approved' && u.site !== HQ).sort((a, b) => CFG.order.indexOf(a.site) - CFG.order.indexOf(b.site) || a.name.localeCompare(b.name)), h = council.head || {};
    openDlg(html`<form id="f"><h2>운영책임자 지정</h2><p class="hint">일정을 편성하고 일지를 확인하는 사람입니다. 가입이 승인된 이용자 중에서 고릅니다.</p><label>운영책임자<select name="u"><option value="">지정하지 않음</option>${us.map(u => html`<option value="${u.id}" ${u.id === h.uid && new Raw('selected')}>${u.name} (${site(u.site).name}${u.title && ` ${u.title}`})</option>`)}</select></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    onSubmit($('#f'), async d => { need(); const u = users[d.u]; await DB.update({ 'council/head': u ? { uid: d.u, name: u.name, site: u.site } : null }); dlg.close(); toast('운영책임자를 저장했습니다.'); });
  }
  const LEARN_ACT = {
    lk: k => { F.lk = k; keep(viewLearn); }, lmon: n => { const x = dt(F.lm + '-01'); x.setMonth(x.getMonth() + +n); F.lm = x.toLocaleDateString('sv-SE').slice(0, 7); keep(viewLearn); },
    learnGo: k => { F.lk = k[0]; F.lm = k.slice(1, 8); goTab('learn'); }, turnSee, planS: () => planForm('S'), planM: () => planForm('M'), turnNewS: () => turnForm(null, 'S'), turnNewM: () => turnForm(null, 'M'),
    headSet: headForm, mentorSet: mentorForm, menteeAdd: () => menteeForm(), menteeSet: id => menteeForm(id),
  };

  /* ===== 전문강사 =====
     분기마다 현장별 1명. 자료 이름이 '2027Q1_7' 이라 한 현장에 두 명이 들어갈 수 없음.
     지정·주제는 총괄 관리자, 일정·자료·Q&A는 그 분기 강사 본인도(서버 규칙도 같음). 파일 내용은 teachFile 에 나눠 담고 받을 때만 읽음 */
  let teach = null, upBusy = false;
  const TK = { A: '안전관리자', H: '보건관리자' }, STEP = ['자료조사', '강의 자료 작성', '발표 및 Q&A'];
  /* [주제, 근거, 어울리는 분기]. 분기를 적은 주제는 그 분기에만 자동으로 넣음 */
  const TOPIC = {
    A: [['위험성평가와 TBM 전파', '산업안전보건법 제36조, 본사 점검표(위험성 평가)'], ['작업계획서 작성과 변경 관리', '안전보건기준규칙 제38조, 본사 점검표'], ['굴착·흙막이 붕괴 예방', '안전보건기준규칙(굴착작업), 본사 점검표(고위험작업)'],
      ['추락 예방: 작업발판·개구부·안전대', '안전보건기준규칙 제42조·제43조'], ['안전작업허가(PTW) 절차와 이행 점검', '본사 점검표(사전작업허가서)'], ['크레인 양중작업과 신호', '안전보건기준규칙 제38조·제146조'],
      ['건설기계 부딪힘·끼임 예방', '안전보건기준규칙(차량계 건설기계)'], ['용접·용단 화재 예방과 화재감시자', '안전보건기준규칙 제241조', '14'], ['비계·시스템동바리 조립과 점검', '안전보건기준규칙(비계·동바리), 본사 안전시설 표준화 지침'],
      ['낙하물 방지와 안전시설 표준화', '안전보건기준규칙 제14조, 본사 안전시설 표준화 지침'], ['장마철 침수·붕괴·감전 예방', '안전보건기준규칙(굴착·전기), 본사 점검표', '2'], ['임시전기와 감전 예방', '안전보건기준규칙(전기)'],
      ['산업안전보건관리비 사용 기준', '산업안전보건법 제72조'], ['도급인 의무: 협의체·순회점검·합동점검', '산업안전보건법 제64조, 본사 점검표(법규준수)'], ['관리감독자 업무와 평가', '산업안전보건법 제16조, 본사 점검표'],
      ['근로자 안전교육과 특별교육', '산업안전보건법 제29조, 본사 점검표'], ['유해위험방지계획서 이행 관리', '산업안전보건법 제42조'], ['작업중지와 재해 발생 보고', '산업안전보건법 제51조·제52조·제57조'],
      ['재해 사례 분석과 재발방지대책', '본사 점검표(재발방지대책 수립 및 이행)'], ['절대준수 5대 항목 현장 적용', '본사 점검표(당사지침)']],
    H: [['밀폐공간 질식 재해 예방', '안전보건기준규칙 제619조, 본사 점검표(질식/중독)'], ['온열질환 예방과 작업·휴식 관리', '안전보건기준규칙 제562조·제566조, 본사 점검표(계절별 계획)', '2'], ['한랭질환 예방과 동절기 보건관리', '안전보건기준규칙 제563조, 본사 점검표(계절별 계획)', '4'],
      ['콘크리트 양생 일산화탄소 중독 예방', '안전보건기준규칙 제619조, 본사 점검표(질식/중독)', '14'], ['건강진단과 사후관리', '산업안전보건법 제129조·제130조, 본사 점검표(보건관리)'], ['작업환경측정과 결과 활용', '산업안전보건법 제125조, 본사 점검표(보건관리)'],
      ['물질안전보건자료(MSDS)와 화학물질 관리', '산업안전보건법 제110조·제114조, 본사 점검표(질식/중독)'], ['근골격계질환 예방과 유해요인조사', '안전보건기준규칙 제657조'], ['소음 노출 관리와 청력보존 프로그램', '안전보건기준규칙 제517조'],
      ['분진 작업과 호흡용 보호구', '안전보건기준규칙 제617조'], ['뇌심혈관질환 예방과 취약근로자 관리', '본사 점검표(보건관리: 취약근로자)'], ['응급조치와 응급이송 체계', '안전보건기준규칙 제82조'],
      ['특별관리물질 취급 관리', '안전보건기준규칙 제440조, 본사 점검표(질식/중독)'], ['휴게시설 설치·관리 기준', '산업안전보건법 제128조의2'], ['진동 작업 건강장해 예방', '안전보건기준규칙 제518조'], ['직무스트레스와 마음건강 관리', '안전보건기준규칙(직무스트레스)']],
  };
  const qOf = d => `${d.slice(0, 4)}Q${Math.ceil(+d.slice(5, 7) / 3)}`, qName = q => `${q.slice(0, 4)}년 ${q[5]}분기`;
  const qStep = (q, n) => { const i = +q.slice(0, 4) * 4 + +q[5] - 1 + n; return `${Math.floor(i / 4)}Q${i % 4 + 1}`; };
  const qMon = (q, i) => `${q.slice(0, 4)}-${String((+q[5] - 1) * 3 + i + 1).padStart(2, '0')}`;
  const monEnd = m => { const x = dt(m + '-01'); x.setMonth(x.getMonth() + 1); x.setDate(0); return x.toLocaleDateString('sv-SE'); };
  const workday = d => { while (HOL[d] || [0, 6].includes(dt(d).getDay())) d = plus(d, -1); return d; };
  const teachList = () => list(teach).map(x => ({ ...x, q: x.id.slice(0, 6), site: x.id.slice(7), files: Object.entries(x.files || {}).sort().map(([s, f]) => ({ s, ...f })) })).sort((a, b) => a.id.slice(0, 6).localeCompare(b.id.slice(0, 6)) || CFG.order.indexOf(a.site) - CFG.order.indexOf(b.site));
  const teachOf = id => teachList().find(x => x.id === id);
  const mineT = x => !hq() && x.uid === authUser.uid, canTeach = x => admin || mineT(x);
  /* 고르기 전에는 이번 분기, 이번 분기가 비어 있으면 앞으로 편성된 분기나 다음 분기 */
  const nowQ = () => { const q = qOf(today()), a = teachList().map(x => x.q); return F.tq || (a.includes(q) ? q : a.find(x => x > q) || qStep(q, 1)); };
  function teachSt(x) {
    const d = today(), p = x.plan, f = x.files.length > 0;
    if (p && f && p.d3 < d) return ['발표 완료', 'good'];
    if (f) return ['자료 공유', 'good'];
    if (!p) return ['일정 미등록', d >= qMon(x.q, 0) + '-01' ? 'bad' : ''];
    if (d > p.d2) return ['자료 미등록', 'bad'];
    return [d < qMon(x.q, 0) + '-01' ? '예정' : d <= p.d1 ? '자료조사' : '자료 작성', ''];
  }
  function teachTodo() {
    const d = today(), a = teachList().filter(mineT);
    return { plan: a.filter(x => !x.plan && plus(qMon(x.q, 0) + '-01', -14) <= d).length, file: a.filter(x => x.plan && !x.files.length && x.plan.d2 <= d).length };
  }
  const whoT = x => `${site(x.site).name} ${TK[x.kind]} ${x.name}`;
  /* 달력에 자동으로 나옴. 같은 날 같은 단계는 한 줄로 묶고, 발표는 모든 현장이 듣는 일정이라 '공통'으로 표시 */
  function teachEv() {
    const g = {};
    for (const x of teachList()) if (x.plan) ['d1', 'd2', 'd3'].forEach((k, i) => {
      if (i < 2 && F.view !== 'all' && x.site !== F.view) return;
      const id = `${x.q}|${k}|${x.plan[k]}|${i === 2 ? x.plan.tm || '' : ''}`, e = g[id] = g[id] || { id: x.q, teach: true, kind: TKT, at: 0, i, date: x.plan[k], time: i === 2 ? x.plan.tm : '', site: i === 2 ? 'A' : x.site, rows: [] };
      if (e.site !== x.site) e.site = 'A';
      e.rows.push(`${whoT(x)} · ${x.topic}${i === 2 && x.plan.place ? ` · ${x.plan.place}` : ''}`);
    });
    return Object.values(g).map(e => ({ ...e, title: `전문강사 ${['자료조사 마감', '강의 자료 완성', '발표'][e.i]}${e.rows.length > 1 ? ` ${e.rows.length}명` : ''}` }));
  }

  function viewTeach() {
    const q = nowQ(), a = teachList(), now = a.filter(x => x.q === q), show = CFG.order.filter(k => F.view === 'all' || k === F.view), lib = a.filter(x => x.files.length && show.includes(x.site)).reverse(), m = today().slice(0, 7);
    put($('#main'), html`<div class="mhead"><h2>전문강사</h2><div class="ac">${viewPick()}</div></div>
      <div class="lbar"><div class="ac left"><button class="btn sm" data-act="tq" data-id="-1" aria-label="이전 분기">◀</button><b class="mlabel">${qName(q)}</b><button class="btn sm" data-act="tq" data-id="1" aria-label="다음 분기">▶</button></div>${admin && html`<div class="ac"><button class="btn main sm" data-act="teachPlan">분기 편성</button></div>`}</div>
      <ol class="stp">${STEP.map((s, i) => html`<li class="${qMon(q, i) === m && 'on'}" ${qMon(q, i) === m && new Raw('aria-current="step"')}><b>${i + 1}</b><span><strong>${+qMon(q, i).slice(5)}월 ${s}</strong><small>${['법령·본사기준과 현장 사례를 모읍니다', '강의 자료를 만들어 등록합니다', '발표하고 질문과 답을 공유합니다'][i]}</small></span></li>`)}</ol>
      ${teach === null ? html`<p class="empty" role="status">불러오는 중입니다…</p>` : html`<section class="box"><h3>${qName(q)} 전문강사 <span class="cntp">${now.filter(x => show.includes(x.site)).length}명</span></h3><ul class="rows">${show.map(k => { const x = now.find(y => y.site === k); if (!x) return html`<li><div class="evr">${chip(k)}<span><b>미지정</b></span>${admin && html`<button class="btn sm" data-act="teachSet" data-id="${q}_${k}">지정</button>`}</div></li>`; const [s, c] = teachSt(x); return html`<li><button data-act="teachSee" data-id="${x.id}">${chip(k)}<span><b>${x.name} <small class="in">${TK[x.kind]}</small></b><small>${x.topic}</small>${x.plan && html`<small>발표 ${dName(x.plan.d3)}${x.plan.tm && ` ${x.plan.tm}`}</small>`}</span><em class="${c}">${s}</em></button></li>`; })}</ul></section>
      <section class="box"><h3>공유된 강의 자료 <span class="cntp">${lib.length}건</span></h3>${lib.length ? html`<ul class="rows">${lib.map(x => html`<li><button data-act="teachSee" data-id="${x.id}">${chip(x.site)}<span><b>${x.topic}</b><small>${qName(x.q)} · ${TK[x.kind]} ${x.name}</small></span><em>파일 ${x.files.length}개</em></button></li>`)}</ul>` : html`<p class="hint">전문강사가 자료를 등록하면 여기에 모입니다. 승인된 모든 이용자가 내려받을 수 있습니다.</p>`}</section>`}
      <p class="hint">분기마다 현장별로 한 명씩 맡습니다. 안전관리자는 안전, 보건관리자는 보건 주제입니다. 등록한 날짜는 스케줄 달력에도 나옵니다.</p>`);
  }
  const FN = { a: '강의 자료', b: '참고 자료' }, mb = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))}KB` : `${(n / 1048576).toFixed(1)}MB`;
  function teachSee(id) {
    const x = teachOf(id); if (!x) return; const own = canTeach(x), p = x.plan;
    openDlg(html`<div class="how"><h2>전문강사</h2><h3>${x.topic}</h3>${x.base && html`<p class="hint">근거: ${x.base}</p>`}
      <dl class="hd"><dt>분기</dt><dd>${qName(x.q)}</dd><dt>강사</dt><dd>${whoT(x)}</dd><dt>상태</dt><dd>${teachSt(x)[0]}</dd>${p ? html`<dt>자료조사</dt><dd>${dName(p.d1)}까지</dd><dt>자료 작성</dt><dd>${dName(p.d2)}까지</dd><dt>발표</dt><dd>${dName(p.d3)}${p.tm && ` ${p.tm}`}${p.place && ` · ${p.place}`}</dd>` : html`<dt>일정</dt><dd>${own ? '아직 등록하지 않았습니다' : '강사가 등록하면 나옵니다'}</dd>`}</dl>
      <h3>자료</h3>${['a', 'b'].map(s => { const f = x.files.find(y => y.s === s); return (f || own) && html`<div class="tf"><span><b>${FN[s]}</b><small>${f ? `${f.name} · ${mb(f.size)} · ${when(f.at)}` : '없음'}</small></span>${f && html`<button type="button" class="btn sm main" data-dn="${s}">내려받기</button>`}${own && html`<label class="btn sm up">${f ? '교체' : '등록'}<input type="file" data-up="${s}" accept="${TEXT.map(e => '.' + e).join()}"></label>`}${f && own && html`<button type="button" class="btn sm danger" data-rm="${s}">삭제</button>`}</div>`; })}${!x.files.length && !own && html`<p class="hint">아직 등록된 자료가 없습니다.</p>`}
      ${own && html`<p class="hint">PDF·PPTX·DOCX·XLSX·HWP·HWPX, 파일마다 10MB까지. 승인된 모든 이용자가 봅니다. 다친 사람이나 근로자의 개인정보는 빼고 올려 주세요.</p>`}
      ${x.qa && html`<h3>발표 Q&A</h3><div>${lines(x.qa.text).map(l => html`<p>${l}</p>`)}</div><p class="hint">${when(x.qa.at)} ${x.qa.byName} 작성</p>`}
      <p class="err" role="alert" aria-live="polite"></p>
      ${own && html`<button type="button" class="btn ${!p && 'main'}" id="tpl">${p ? '일정 수정' : '일정 등록'}</button><button type="button" class="btn" id="tqa">Q&A ${x.qa ? '수정' : '작성'}</button>`}${admin && html`<button type="button" class="btn" id="tset">강사·주제 변경</button>`}<button type="button" class="btn" data-close>닫기</button></div>`);
    const box = $('.how', dlg), er = $('.err', box), on = (s, f) => { const b = $(s, box); if (b) b.onclick = f; };
    on('#tpl', () => teachDate(id)); on('#tqa', () => teachQa(id)); on('#tset', () => teachSet(id));
    const tell = t => { if (box.isConnected) er.textContent = t; }, fail = e => { console.error(e); tell(e.say || why(e)); if (!box.isConnected) toast(e.say || why(e), true); };
    box.onclick = async e => {
      const d = e.target.dataset, b = e.target; if (!d.dn && !d.rm) return;
      if (d.rm && !d.sure) { d.sure = 1; b.textContent = '정말 삭제'; return tell('지우면 되돌릴 수 없습니다. 한 번 더 누르면 지워집니다.'); }
      b.disabled = true;
      try {
        need(); const f = x.files.find(y => y.s === (d.dn || d.rm));
        if (d.dn) { await getFile(id, f, n => tell(`받는 중입니다… ${n}%`)); tell(''); }
        else { if (upBusy) throw say('자료를 올리는 중입니다. 끝난 뒤 지워 주세요.'); await DB.update({ [`teach/${id}/files/${f.s}`]: null, [`teachFile/${id}/${f.k}`]: null }); toast('자료를 삭제했습니다.'); teachSee(id); }
      } catch (z) { fail(z); } b.disabled = false;
    };
    box.onchange = async e => {
      const s = e.target.dataset.up, f = e.target.files && e.target.files[0]; if (!s || !f) return; e.target.value = '';
      try { need(); await putFile(id, s, f, n => tell(`올리는 중입니다… ${n}%. 끝날 때까지 앱을 닫지 마세요.`)); toast(`${FN[s]}를 등록했습니다. 모든 이용자가 볼 수 있습니다.`); if (box.isConnected) teachSee(id); } catch (z) { fail(z); }
    };
  }
  /* ----- 파일: 확장자와 실제 내용이 맞는지 보고, 60만 자씩 나눠 올림. 다 올라간 뒤에만 목록에 나옴 ----- */
  const TEXT = ['pdf', 'pptx', 'docx', 'xlsx', 'hwp', 'hwpx'], PART = 600000, FMAX = 10485760;
  const HEAD = { pdf: '25504446', hwp: 'd0cf11e0' };   // 나머지는 모두 zip(504b0304)
  const read64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  async function putFile(id, s, f, tell) {
    const ext = f.name.split('.').pop().toLowerCase();
    if (upBusy) throw say('다른 자료를 올리는 중입니다. 끝난 뒤 다시 해 주세요.');
    if (!TEXT.includes(ext)) throw say('PDF, PPTX, DOCX, XLSX, HWP, HWPX 파일만 올릴 수 있습니다.');
    if (f.size > FMAX) throw say(`파일이 ${mb(f.size)}입니다. 10MB 이하로 줄여 주세요. PPT는 사진을 압축하거나 PDF로 저장하면 작아집니다.`);
    const top = [...new Uint8Array(await f.slice(0, 4).arrayBuffer())].map(b => b.toString(16).padStart(2, '0')).join('');
    if (top !== (HEAD[ext] || '504b0304')) throw say('파일을 확인할 수 없습니다. 암호나 문서보안이 걸려 있으면 풀고 올려 주세요.');
    upBusy = true; const k = DB.key(), old = (((teach || {})[id] || {}).files || {})[s]; let sent = 0;
    try {
      const t = await read64(f), n = Math.ceil(t.length / PART); tell(0);
      for (let i = 0; i < n; i++) { need(); await DB.update({ [`teachFile/${id}/${k}/c${i}`]: t.slice(i * PART, (i + 1) * PART) }); sent++; tell(Math.round((i + 1) / n * 100)); }
      await DB.update({ [`teach/${id}/files/${s}`]: { k, name: f.name.slice(0, -ext.length - 1).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().slice(0, 90) + '.' + ext, size: f.size, n, by: authUser.uid, at: DB.now() }, ...(old && { [`teachFile/${id}/${old.k}`]: null }) });
    } catch (e) { if (sent) DB.update({ [`teachFile/${id}/${k}`]: null }).catch(() => {}); throw e; } finally { upBusy = false; }
  }
  async function getFile(id, f, tell) {
    const a = []; let size = 0;
    for (let i = 0; i < f.n; i++) { const c = await once(`teachFile/${id}/${f.k}/c${i}`); if (typeof c !== 'string') throw say('자료가 바뀌었습니다. 창을 닫고 다시 열어 주세요.'); const b = Uint8Array.from(atob(c), z => z.charCodeAt(0)); a.push(b); size += b.length; tell(Math.round((i + 1) / f.n * 100)); }
    if (size !== f.size) throw say('자료를 끝까지 받지 못했습니다. 다시 눌러 주세요.');
    const u = URL.createObjectURL(new Blob(a, { type: 'application/octet-stream' })), l = document.createElement('a');   // 브라우저 안에서 열지 않고 저장만
    l.href = u; l.download = f.name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  addEventListener('beforeunload', e => { if (upBusy) e.preventDefault(); });

  function teachDate(id) {
    const x = teachOf(id), p = x.plan || { d1: workday(monEnd(qMon(x.q, 0))), d2: workday(monEnd(qMon(x.q, 1))), d3: workday(qMon(x.q, 2) + '-20'), tm: '15:00' }, lo = qMon(x.q, 0) + '-01', hi = monEnd(qMon(x.q, 2));
    const day = (k, t) => html`<label>${t}<input name="${k}" type="date" value="${p[k]}" min="${lo}" max="${hi}" required></label>`;
    openDlg(html`<form id="f"><h2>전문강사 일정</h2><p>${chip(x.site)} ${x.name}<br><span class="hint">${qName(x.q)} · ${x.topic}</span></p>${day('d1', '자료조사 마감')}${day('d2', '강의 자료 완성')}<div class="two">${day('d3', '발표일')}<label>발표 시간<input name="tm" type="time" value="${p.tm}" required></label></div>
      <label>발표 장소 <small>(선택)</small><input name="place" value="${p.place}" maxlength="60" placeholder="예: 9단지 안전교육장"></label><p class="hint">저장하면 스케줄 달력에 자동으로 나옵니다.</p>${formEnd()}</form>`);
    onSubmit($('#f'), async d => {
      need(); if (d.d1 >= d.d2 || d.d2 >= d.d3) throw say('자료조사 마감, 강의 자료 완성, 발표일 순서로 날짜를 정해 주세요.'); const h = ['d1', 'd2', 'd3'].find(k => HOL[d[k]]); if (h) throw say(`${dName(d[h])}은 ${HOL[d[h]]}입니다. 다른 날로 정해 주세요.`);
      await DB.update({ [`teach/${id}/plan`]: { d1: d.d1, d2: d.d2, d3: d.d3, tm: d.tm, place: d.place.trim() || null, by: authUser.uid, byName: me.name, at: DB.now() } }); showOn(d.d3); dlg.close(); toast('일정을 저장했습니다. 스케줄 달력에도 나옵니다.');
    });
  }
  function teachQa(id) {
    const x = teachOf(id);
    openDlg(html`<form id="f"><h2>발표 Q&A</h2><p>${x.topic}</p><label>질문과 답<textarea name="text" rows="9" maxlength="2000" required placeholder="질문: &#10;답: ">${x.qa && x.qa.text}</textarea></label><p class="hint">승인된 모든 이용자에게 보입니다. 질문한 사람의 이름은 적지 마세요.</p>${formEnd(x.qa && id)}</form>`);
    const f = $('#f'); bindDel(f, `teach/${id}/qa`);
    onSubmit(f, async d => { need(); if (!d.text.trim()) throw say('질문과 답을 적어 주세요.'); await DB.update({ [`teach/${id}/qa`]: { text: d.text.trim(), by: authUser.uid, byName: me.name, at: DB.now() } }); dlg.close(); toast('Q&A를 저장했습니다.'); });
  }
  const kindT = u => u.title === TK.H ? 'H' : 'A';
  const teachers = k => list(users).filter(u => u.status === 'approved' && u.site === k && OKT.includes(u.title)).sort((a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name));
  function teachSet(id) {
    const x = teachOf(id), q = id.slice(0, 6), k = id.slice(7), us = teachers(k); if (x && !us.some(u => u.id === x.uid)) us.unshift({ id: x.uid, name: x.name, title: TK[x.kind] });
    if (!us.length) return toast(`${site(k).name}에 승인된 안전·보건관리자가 없습니다.`, true);
    openDlg(html`<form id="f"><h2>전문강사 ${x ? '변경' : '지정'}</h2><p>${chip(k)} ${qName(q)}</p><label>강사<select name="u">${us.map(u => html`<option value="${u.id}" ${x && u.id === x.uid && new Raw('selected')}>${u.name} (${u.title})</option>`)}</select></label>
      <label>주제<select name="t"></select></label><label class="t2">주제 직접 입력<input name="own" maxlength="80"></label><p class="hint" id="tb"></p>${x && html`<p class="hint">지정을 삭제하면 이 강사의 일정, 자료, Q&A도 함께 지워집니다.</p>`}${formEnd(x && id)}</form>`);
    const f = $('#f'), who = () => us.find(u => u.id === f.u.value), pool = () => TOPIC[kindT(who())], line = () => { const o = !f.t.value; f.own.closest('label').hidden = !o; f.own.required = o; const t = pool().find(y => y[0] === f.t.value); $('#tb').textContent = t ? `근거: ${t[1]}` : who().title === TK.H ? '보건 관련 주제로 적어 주세요.' : '보건을 뺀 안전 주제로 적어 주세요.'; };
    const fill = v => { put(f.t, html`${pool().map(y => html`<option ${y[0] === v && new Raw('selected')}>${y[0]}</option>`)}<option value="" ${v != null && !pool().some(y => y[0] === v) && new Raw('selected')}>직접 입력</option>`); line(); };
    if (x && !TOPIC[x.kind].some(y => y[0] === x.topic)) f.own.value = x.topic;
    fill(x ? x.topic : null); f.u.onchange = () => { f.own.value = ''; fill(null); }; f.t.onchange = line;
    bindDel(f, { ['teach/' + id]: null, ['teachFile/' + id]: null });
    onSubmit(f, async d => {
      need(); const u = who(), topic = (d.t || d.own).trim(), t = pool().find(y => y[0] === topic); if (!topic) throw say('주제를 적어 주세요.');
      if (!x && teachOf(id)) throw say('방금 다른 창에서 지정했습니다. 닫고 다시 확인해 주세요.');
      const swap = !x || u.id !== x.uid; if (x && swap && (x.files.length || x.qa)) throw say('이미 등록한 자료나 Q&A가 있어 강사를 바꿀 수 없습니다.');
      const p = `teach/${id}/`; await DB.update({ ...(swap && { [p + 'uid']: u.id, [p + 'name']: u.name, [p + 'kind']: kindT(u) }), [p + 'topic']: topic, [p + 'base']: t ? t[1] : null, [p + 'by']: authUser.uid, [p + 'at']: DB.now() });
      F.tq = q; dlg.close(); toast('전문강사를 저장했습니다.'); render();
    });
  }
  /* 분기 편성: 현장마다 적게 맡은 사람부터, 한 분기 안에서 안전·보건이 고르게, 주제는 적게 쓴 것부터 */
  function makeTeach(ids, q0, n) {
    const old = teachList(), all = [...old], out = [], cnt = (f, a = all) => a.filter(f).length, last = u => (all.filter(x => x.uid === u.id).map(x => x.q).sort().pop() || '');
    for (let i = 0; i < n; i++) { const q = qStep(q0, i); for (const k of CFG.order) {
      if (all.some(x => x.q === q && x.site === k)) continue;
      const same = c => cnt(x => x.q === q && x.kind === c), u = teachers(k).filter(y => ids.has(y.id)).sort((a, b) => cnt(x => x.uid === a.id) - cnt(x => x.uid === b.id) || last(a).localeCompare(last(b)) || same(kindT(a)) - same(kindT(b)))[0]; if (!u) continue;
      const c = kindT(u), used = t => cnt(x => x.topic === t[0]), t = TOPIC[c].filter(y => (!y[2] || y[2].includes(q[5])) && !all.some(x => x.q === q && x.topic === y[0])).sort((a, b) => used(a) - used(b) || !!b[2] - !!a[2])[0];
      const r = { id: `${q}_${k}`, q, site: k, uid: u.id, name: u.name, kind: c, topic: t[0], base: t[1] }; out.push(r); all.push(r);
    } }
    return { out, left: CFG.order.flatMap(teachers).filter(u => ids.has(u.id) && !all.some(x => x.uid === u.id)) };
  }
  function teachPlan() {
    const q0 = nowQ(), q = qOf(today()), us = CFG.order.map(k => [k, teachers(k)]), none = us.filter(([, a]) => !a.length).map(([k]) => site(k).name);
    openDlg(html`<form id="f"><h2>전문강사 분기 편성</h2><div class="two"><label>시작 분기<select name="q">${[0, 1, 2, 3, 4].map(i => qStep(q, i)).map(v => html`<option value="${v}" ${v === q0 && new Raw('selected')}>${qName(v)}</option>`)}</select></label><label>편성할 분기 수<select name="n">${[1, 2, 3, 4, 5, 6, 8, 12].map(n => html`<option value="${n}" ${n === 4 && new Raw('selected')}>${n}개 분기</option>`)}</select></label></div>
      ${us.filter(([, a]) => a.length).map(([k, a]) => html`<fieldset class="saws"><legend class="lb">${site(k).name}</legend>${a.map(u => html`<label class="check"><input type="checkbox" name="p" value="${u.id}" checked><span>${u.name} <small>${u.title}</small></span></label>`)}</fieldset>`)}
      <p class="hint">제외할 사람은 체크를 푸세요. 직책이 안전관리자·보건관리자인 승인된 이용자만 나옵니다. 이미 지정한 자리는 그대로 둡니다.${none.length > 0 && ` 대상자가 없는 현장: ${none.join(', ')}`}</p><div id="pv" class="pv" aria-live="polite"></div>${formEnd()}</form>`);
    const f = $('#f'), make = () => makeTeach(new Set([...f.querySelectorAll('[name=p]:checked')].map(c => c.value)), f.q.value, +f.n.value);
    const show = () => { const { out, left } = make(); put($('#pv'), html`${[...new Set(out.map(x => x.q))].map(v => html`<p><b>${qName(v)}</b></p>${out.filter(x => x.q === v).map(x => html`<p>${site(x.site).name} ${x.name} (${x.kind === 'H' ? '보건' : '안전'}): ${x.topic}</p>`)}`)}${!out.length && html`<p class="hint">새로 지정할 자리가 없습니다.</p>`}${left.length > 0 && html`<p class="hint">이번에 들어가지 못한 사람 ${left.length}명: ${left.map(u => u.name).join(', ')}. 분기 수를 늘리면 들어갑니다.</p>`}`); };
    f.addEventListener('change', show); show();
    onSubmit(f, async () => { need(); const { out } = make(); if (!out.length) throw say('새로 지정할 자리가 없습니다.'); await DB.update(Object.fromEntries(out.map(x => ['teach/' + x.id, { uid: x.uid, name: x.name, kind: x.kind, topic: x.topic, base: x.base, by: authUser.uid, at: DB.now() }]))); F.tq = out[0].q; dlg.close(); render(); toast(`전문강사 ${out.length}명을 편성했습니다.`); });
  }
  const TEACH_ACT = { tq: n => { F.tq = qStep(nowQ(), +n); keep(viewTeach); }, teachGo: q => { F.tq = q; goTab('teach'); }, teachSee, teachSet, teachPlan };

  /* ===== SOS 지원 요청 =====
     요청·회신·해제는 관리자 권한을 받은 사람만. 일반 이용자는 우리 현장 요청을 보고 지원 취소만 함(서버 규칙도 같음). 사고 내용은 받지 않음: 인원·물자·모일 위치만 */
  const chief = () => admin || mgr;
  const sosList = () => list(sos).sort((a, b) => b.at - a.at);
  const sosTodo = () => !chief() ? [] : sosList().filter(s => !s.end && s.site !== mySite() && !(s.help || {})[mySite()]);
  const goodsOf = s => Object.entries(s.goods || {}).map(([k, g]) => ({ k, ...g }));
  /* 물자는 이름만 주고받음. 인원·수량이 적힌 것은 버전 54까지의 옛 기록 */
  const needText = s => [s.people > 0 && `인원 ${s.people}명`, ...goodsOf(s).map(g => g.qty ? `${g.name} ${g.qty}${g.unit}` : g.name)].filter(Boolean).join(', ');
  const helpText = (s, h) => [h.people > 0 && `인원 ${h.people}명`, ...goodsOf(s).filter(g => (h.goods || {})[g.k]).map(g => h.goods[g.k] === true ? g.name : `${g.name} ${h.goods[g.k]}${g.unit || ''}`)].filter(Boolean).join(', ') || '지원 어려움';
  const noChief = () => CFG.order.filter(k => k !== mySite() && !Object.keys(mgrs[k] || {}).length);   // 알림을 받을 관리자가 없는 현장
  function watchSos() {
    if (offSos) offSos(); offSos = null; sos = null; if (!admin) mgrs = {};
    const lost = e => console.error(e);
    const a = DB.on('sos', v => { const old = sos; sos = v || {}; if (old) sosAlert(old); render(); }, lost, chief() || hq() ? 100 : { by: 'site', eq: mySite() });
    if (!chief() && !hq()) { offSos = a; return; }
    const b = DB.on('managers', v => {
      mgrs = v || {}; render();
      /* 총괄 관리자도 자기 현장 관리자로 적어 둠: 다른 현장이 '관리자 없음'으로 보지 않게 */
      if (admin && me.status === 'approved' && !(mgrs[mySite()] || {})[authUser.uid]) DB.update({ [`managers/${mySite()}/${authUser.uid}`]: true }).catch(lost);
    }, lost);
    offSos = () => { a(); b(); };
  }
  function sosAlert(old) {
    if (hq()) return;
    for (const s of list(sos)) {
      const o = old[s.id], n = site(s.site).name;
      if (s.site !== mySite()) {
        if (!o && !s.end) alertMe(`[SOS] ${n} 지원 요청`, needText(s), 'sos-' + s.id, 'sos', true);
        if (o && !o.end && s.end) alertMe(s.end.kind === 'end' ? `${n} 상황 해제` : `${n} 지원 요청 취소`, '지원을 멈추고 복귀해 주세요', 'sos-' + s.id, 'sos', true);
      } else if (o && !o.end && s.end) { if (s.end.by !== authUser.uid) alertMe(`우리 현장 ${s.end.kind === 'end' ? '상황 해제' : '지원 취소'}`, `${person(s.site, s.end.title, s.end.name)} 처리`, 'sos-' + s.id, 'sos'); }
      else if (chief()) for (const [k, h] of Object.entries(s.help || {})) {
        const p = o && (o.help || {})[k]; if (o && (!p || p.at !== h.at)) alertMe(`${site(k).name} 지원 회신`, helpText(s, h), 'sos-' + s.id + k, 'sos');
      }
    }
  }
  function sosCard(s) {
    const own = s.site === mySite(), mine = (s.help || {})[mySite()], who = f => CFG.order.filter(k => (s.help || {})[k] && f(s.help[k])).map(k => site(k).name).join(', ');
    const need = [s.people > 0 && [`인원 ${s.people}명`, who(h => h.people > 0)], ...goodsOf(s).map(g => [g.qty ? `${g.name} ${g.qty}${g.unit}` : g.name, who(h => (h.goods || {})[g.k])])].filter(Boolean);
    return html`<li class="loan ${!s.end && 'urgent'}"><div class="lh">${chip(s.site)}<b>지원 요청</b><span class="st ${s.end ? 'done' : 'no'}">${!s.end ? '진행 중' : s.end.kind === 'end' ? '상황 해제' : '지원 취소'}</span></div>
      <table class="need nm"><thead><tr><th>필요 물자</th><th>지원하는 현장</th></tr></thead><tbody>${need.map(([n, w]) => html`<tr><td>${n}</td><td class="${w ? 'full' : 'short'}">${w || '아직 없음'}</td></tr>`)}</tbody></table>
      <p class="ld">${s.place && html`<b>모일 위치: ${s.place}</b><br>`}요청 ${when(s.at)} ${person(s.site, s.byTitle, s.byName)} ${tel(s.byPhone)}
        ${s.end && html`<br>${s.end.kind === 'end' ? '상황 해제' : '지원 취소'} ${when(s.end.at)} ${person(s.site, s.end.title, s.end.name)}`}</p>
      <ul class="help">${CFG.order.filter(k => k !== s.site).map(k => { const h = (s.help || {})[k]; return html`<li>${chip(k)} <div>${h ? html`<b>${helpText(s, h)}</b>${h.memo && html`<br>${h.memo}`}<small>${when(h.at)} ${h.title || ''} ${h.name} ${tel(h.phone)}</small>` : html`<span class="hint">${s.end ? '회신 없음' : (chief() || hq()) && k !== mySite() && !Object.keys(mgrs[k] || {}).length ? '지정된 관리자 없음. 전화로 연락해 주세요' : '회신 대기'}</span>`}</div></li>`; })}</ul>
      ${!s.end && !hq() && html`<div class="ac">${own ? html`${chief() && html`<button class="btn main sm" data-act="sosEnd" data-id="${s.id}">상황 해제</button>`}<button class="btn danger sm" data-act="sosCancel" data-id="${s.id}">지원 취소</button>` : html`<button class="btn ${!mine && 'main'} sm" data-act="sosHelp" data-id="${s.id}">${mine ? '지원 내용 수정' : '지원 내용 작성'}</button>`}</div>`}</li>`;
  }
  function viewSos() {
    const boss = chief(), see = boss || hq();
    const note = html`<div class="card"><p><b>지원 요청은 현장 관리자가 보냅니다.</b></p><p>물자 지원이 필요하면 ${site(mySite()).name} 현장 관리자에게 바로 알려 주세요. 우리 현장이 보낸 요청은 여기에서 보고 취소할 수 있습니다.</p></div>`;
    const a = sosList(), on = a.filter(s => !s.end), old = a.filter(s => s.end), wasOpen = !!$('#sosOld[open]'), to = on.filter(s => s.site !== mySite()), my = on.filter(s => s.site === mySite());
    put($('#main'), html`<div class="mhead"><h2>SOS 지원 요청</h2>${boss && html`<button class="btn sosb" data-act="sosNew">지원 요청하기</button>`}</div>
      ${hq() ? html`<p class="hint">모든 현장의 지원 요청과 회신을 봅니다. 본사 담당자에게는 휴대폰 알림이 가지 않습니다.</p>` : boss ? html`<p class="hint">다른 현장 관리자에게 바로 알림이 갑니다. 현장 관리자와 우리 현장 이용자, 본사 담당자만 볼 수 있습니다. 119 신고가 필요하면 먼저 신고하세요.</p>` : note}
      ${sos === null ? html`<p class="empty" role="status">불러오는 중입니다…</p>` : html`
      ${my.length > 0 && html`<section><h3>우리 현장 요청</h3><ul class="loans">${my.map(sosCard)}</ul></section>`}
      ${see && html`<section><h3>${boss ? '다른 현장의 요청' : '진행 중인 요청'}</h3>${to.length ? html`<ul class="loans">${to.map(sosCard)}</ul>` : html`<p class="empty">진행 중인 지원 요청이 없습니다.</p>`}</section>`}
      ${!see && !my.length && html`<p class="empty">우리 현장에서 진행 중인 지원 요청이 없습니다.</p>`}
      ${old.length > 0 && html`<details id="sosOld" ${wasOpen && new Raw('open')}><summary>지난 요청 ${old.length}건</summary><ul class="loans">${old.map(sosCard)}</ul></details>`}`}`);
  }
  const sosSent = (kind, id) => DB.ping(kind, id).catch(e => { console.error(e); toast('저장했지만 휴대폰 알림을 보내지 못했습니다. 전화로도 알려 주세요.', true); });
  const signer = () => ({ by: authUser.uid, name: me.name, title: me.title || null, at: DB.now() });
  function sosNew() {
    const miss = noChief();
    const line = () => html`<input class="gd" maxlength="60" placeholder="예: 들것" aria-label="필요 물자 이름">`;
    openDlg(html`<form id="f"><h2>SOS 지원 요청</h2><p>${chip(mySite())}</p>
      <p class="note">사고 내용과 다친 사람 정보는 적지 마세요. 필요한 물자 이름만 보냅니다.</p>
      ${miss.length > 0 && html`<p class="err2" role="alert">${miss.map(k => site(k).name).join(', ')}에는 지정된 관리자가 없어 알림이 가지 않습니다. 전화로도 연락해 주세요.</p>`}
      <fieldset><legend>필요 물자 <small>한 칸에 하나씩 적습니다</small></legend><div id="gds"></div></fieldset><button type="button" class="btn" id="more">물자 추가</button>
      <label>모일 위치 <small>(선택)</small><input name="place" maxlength="80" placeholder="예: 2번 게이트 앞"></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn sosb">요청 보내기</button></div></form>`);
    const f = $('#f'), box = $('#gds'), add = () => { box.insertAdjacentHTML('beforeend', esc(line())); $('#more').hidden = box.children.length >= 10; };
    add(); $('#more').onclick = () => { add(); box.lastElementChild.focus(); };
    onSubmit(f, async d => {
      need(); const names = [...new Set([...box.children].map(r => r.value.trim()).filter(Boolean))];
      if (!names.length) throw say('필요한 물자를 적어 주세요.');
      const goods = Object.fromEntries(names.map((name, i) => ['g' + i, { name }]));
      const k = DB.key(), g = signer();
      await DB.update({ ['sos/' + k]: { site: mySite(), by: g.by, byName: g.name, byTitle: g.title, byPhone: me.phone || null, at: g.at, goods, place: d.place.trim() || null } });
      dlg.close(); toast('지원을 요청했습니다. 회신이 늦으면 전화로도 연락해 주세요.'); sosSent('sos', k);
    });
  }
  function sosHelp(id) {
    const s = sos[id], h = (s.help || {})[mySite()] || {}, have = n => list(items).some(i => i.site === mySite() && i.name === n && free(i) > 0);
    openDlg(html`<form id="f"><h2>지원 내용 작성</h2><p>${chip(s.site)} ${needText(s)}${s.place && html`<br><span class="hint">모일 위치: ${s.place}</span>`}</p>
      ${goodsOf(s).length > 0 && html`<fieldset class="saws"><legend class="lb">지원할 수 있는 물자</legend>${goodsOf(s).map(g => html`<label class="check"><input type="checkbox" name="${g.k}" ${(h.goods || {})[g.k] && new Raw('checked')}><span>${g.name}${have(g.name) && html` <small>우리 현장 자재에 있음</small>`}</span></label>`)}</fieldset>`}
      <label>전달 사항 <small>(선택)</small><input name="memo" maxlength="100" value="${h.memo}" placeholder="예: 10분 뒤 도착"></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="button" class="btn" id="cant">지원 어려움</button><button type="submit" class="btn main">보내기</button></div></form>`);
    const f = $('#f'), send = async (goods, memo) => {
      need(); await DB.update({ [`sos/${id}/help/${mySite()}`]: { ...signer(), phone: me.phone || null, goods: Object.keys(goods).length ? goods : null, memo: memo || null } });
      dlg.close(); toast(`${site(s.site).name}에 회신했습니다.`); sosSent('sosHelp', id);
    };
    onSubmit(f, async d => {
      const goods = Object.fromEntries(goodsOf(s).filter(g => d[g.k]).map(g => [g.k, true]));
      if (!Object.keys(goods).length) throw say('지원할 물자를 고르거나 ‘지원 어려움’을 눌러 주세요.');
      await send(goods, d.memo.trim());
    });
    $('#cant').onclick = async e => { e.target.disabled = true; try { await send({}, f.memo.value.trim()); } catch (x) { $('.err', f).textContent = x.say || why(x); e.target.disabled = false; } };
  }
  function sosEnd(id, kind) {
    const s = sos[id], t = kind === 'end' ? '상황 해제' : '지원 취소';
    openDlg(html`<form id="f"><h2>${t}</h2><p>${chip(s.site)} ${needText(s)}</p><p>${kind === 'end' ? '상황이 끝났을 때 누릅니다.' : '지원이 필요 없어졌거나 잘못 요청했을 때 누릅니다.'} 다른 현장 관리자에게 지원을 멈추라는 알림이 갑니다. 되돌릴 수 없습니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn sosb">${t}</button></div></form>`);
    onSubmit($('#f'), async () => { need(); await DB.update({ [`sos/${id}/end`]: { kind, ...signer() } }); dlg.close(); toast(`${t} 처리했습니다.`); sosSent('sosEnd', id); });
  }

  /* ===== 가입 승인(관리자) ===== */
  const editList = () => Object.entries(edits || {}).flatMap(([uid, o]) => list(o).map(e => ({ ...e, uid }))).sort((a, b) => b.at - a.at);
  const editText = e => [['휴대폰', 'phone'], ['직책', 'title']].filter(([, k]) => e[k + 0] !== e[k + 1]).map(([t, k]) => `${t} ${e[k + 0] || '없음'} → ${e[k + 1] || '없음'}`).join(', ');
  const editRow = e => {
    const u = users[e.uid] || { name: '지운 이용자' }, same = ['phone', 'title'].every(k => u[k] === e[k + 1]);
    return html`<li class="er"><div class="nm"><b>${u.name}</b>${u.site && html`<span class="sub">사번 ${u.sabun}</span>`}</div><div class="pl">${editText(e)}<small>${u.site && `${site(u.site).name} · `}${when(e.at)}${e.ok && ` · ${e.ok === 'ok' ? '확인함' : '되돌림'}`}</small></div>
      <div class="ac">${!e.ok && html`<button class="btn main sm" data-act="edOk" data-id="${e.uid}/${e.id}">확인</button>${same && html`<button class="btn sm" data-act="edBack" data-id="${e.uid}/${e.id}">되돌리기</button>`}`}</div></li>`;
  };
  function userForm(id) {
    const u = users[id];
    openDlg(html`<form id="f"><h2>이용자 정보 수정</h2><p>${chip(u.site)} 사번 ${u.sabun}</p><label>이름<input name="name" minlength="2" maxlength="20" value="${u.name}" required></label>
      <label>휴대폰 번호<input name="phone" type="tel" pattern="[0-9\\-]{9,14}" value="${u.phone}" required></label>${titleField(u.title)}
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    bindTitle($('#f'));
    onSubmit($('#f'), async d => { need(); await DB.update({ [`users/${id}/name`]: d.name.trim(), [`users/${id}/phone`]: d.phone.trim(), [`users/${id}/title`]: readTitle(d) }); dlg.close(); toast('저장했습니다.'); });
  }
  /* 총괄 관리자만: 임시 비밀번호는 이 창에 한 번만 나옴 */
  function pwReset(id) {
    const u = users[id];
    openDlg(html`<form id="f"><h2>비밀번호 초기화</h2><p>${chip(u.site)} <b>${u.name}</b> · 사번 ${u.sabun}</p><p>먼저 ${tel(u.phone)}로 전화해 본인이 맞는지 확인하세요.</p>
      <p class="hint">누르면 지금 비밀번호는 쓸 수 없게 되고 임시 비밀번호가 나옵니다. 가입 정보와 권한, 기록은 그대로입니다.</p>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">초기화</button></div></form>`);
    onSubmit($('#f'), async () => {
      need(); let pw; const f = $('#f');
      try { pw = await DB.resetPw(id); } catch (e) { console.error(e); throw say('초기화하지 못했습니다. 잠시 뒤 다시 해 주세요.'); }
      if (!f.isConnected) toast('초기화했지만 창이 닫혀 임시 비밀번호를 보여 주지 못했습니다. 다시 초기화해 주세요.', true); else
      openDlg(html`<div class="how"><h2>임시 비밀번호</h2><p>${chip(u.site)} <b>${u.name}</b> · 사번 ${u.sabun}</p><p class="tpw">${pw}</p>
        <p>본인에게만 알려 주세요. 가운데 줄(-)도 함께 적습니다. 로그인하면 새 비밀번호를 정하게 됩니다.</p><p class="hint">이 창을 닫으면 다시 볼 수 없습니다. 잊었으면 한 번 더 초기화하세요.</p>
        <div class="btns"><button type="button" class="btn" id="cp">복사</button><button type="button" class="btn main" data-close>닫기</button></div></div>`);
      if ($('#cp')) $('#cp').onclick = () => navigator.clipboard.writeText(pw).then(() => toast('복사했습니다.'), () => toast('복사하지 못했습니다. 직접 적어 주세요.', true));
    });
  }
  function viewAdmin() {
    const ed = editList(), news = ed.filter(e => !e.ok), old = ed.filter(e => e.ok).slice(0, 30), wasOpen = !!$('#edOld[open]');
    const all = list(users).sort((a, b) => a.site.localeCompare(b.site) || a.name.localeCompare(b.name, 'ko'));
    const info = u => html`<div class="nm"><b>${u.name}</b><span class="sub">${u.title}</span></div><div class="pl"><span class="sb">사번 ${u.sabun}</span>${tel(u.phone)}<small>신청 ${when(u.at)}${u.okBy && ` · ${u.status === 'rejected' ? '거절' : '승인'} ${u.okBy}`}</small></div>`, lead = u => !!(mgrs[u.site] || {})[u.id];
    const mover = u => html`<select data-move="${u.id}" aria-label="${u.name} 소속">${[...CFG.order, HQ].map(k => html`<option value="${k}" ${k === u.site && new Raw('selected')}>${k === HQ ? '본사 담당자 (보기 전용)' : site(k).name}</option>`)}</select>`;
    const w = pending(), rest = all.filter(u => u.status !== 'pending');
    /* 이용자는 현장별로 묶음: 현장 관리자 먼저, 이용 중지·거절은 뒤로. 접어 둔 현장은 다시 그려도 접힌 채로 */
    const shutG = [...document.querySelectorAll('.site-users:not([open])')].map(e => e.dataset.k);
    const groups = [...CFG.order, HQ].map(k => ({ k, a: rest.filter(u => u.site === k).sort((a, b) => (b.status === 'approved') - (a.status === 'approved') || lead(b) - lead(a)) })).filter(g => admin || g.a.length);
    put($('#main'), html`<div class="mhead"><h2>${admin ? '가입자' : `${nameW(mySite())} 가입자`}</h2></div>
      ${admin && html`<p class="hint">소속을 ‘본사 담당자’로 두면 모든 현장의 자료를 볼 수 있고, 등록과 수정은 할 수 없습니다.</p>`}${!admin && html`<p class="hint">우리 현장에 가입한 사람이 모두 나옵니다. 안전관리자, 보건관리자, 안전보건책임자의 가입은 여기에서 승인합니다.</p>`}
      ${(admin || w.length > 0) && html`<section><h3>승인 대기${w.length > 0 && html` <span class="num">${w.length}</span>`}</h3>
      ${w.length ? html`<ul class="users">${w.map(u => html`<li class="pd">${info(u)}<div class="ac">${admin && mover(u)}${canOk(u) ? html`<button class="btn main sm" data-act="ok" data-id="${u.id}">${u.site === HQ ? '본사 담당자로 승인' : '승인'}</button><button class="btn sm" data-act="reject" data-id="${u.id}">거절</button>` : html`<span class="hint">${CFG.approver} 승인 대상</span>`}</div></li>`)}</ul>` : html`<p class="empty">기다리는 신청이 없습니다.</p>`}</section>`}
      ${news.length > 0 && html`<section><h3>정보를 수정한 사람 <span class="num">${news.length}</span></h3><ul class="users">${news.map(editRow)}</ul></section>`}
      <section><h3>${admin ? '이용자' : '가입자 명단'} <span class="num">${rest.filter(u => u.status === 'approved').length}</span></h3>
      ${groups.map(({ k, a }) => { const n = a.filter(u => u.status === 'approved').length; return html`<details class="sc site-users" data-k="${k}" ${!shutG.includes(k) && new Raw('open')}><summary><b><i class="sw s${k}"></i>${k === HQ ? '본사 담당자' : nameW(k)}</b><small>이용 중 ${n}명${a.length > n && ` · 중지·거절 ${a.length - n}명`}</small></summary>
      ${a.length ? html`<ul class="users">${a.map(u => !admin ? html`<li class="${u.status !== 'approved' && 'dim'}">${info(u)}<div class="ac">${lead(u) && u.status === 'approved' ? html`<b class="lead">현장 관리자</b>` : html`<span class="hint">${{ approved: '이용 중', blocked: '이용 중지', rejected: '거절' }[u.status]}</span>`}</div></li>` : html`<li class="${u.status !== 'approved' && 'dim'}">${info(u)}<div class="ac">${u.id === authUser.uid && html`<b class="lead">총괄 관리자</b>`}${lead(u) && u.id !== authUser.uid && html`<b class="lead">현장 관리자</b>`}${u.site === HQ && html`<b class="lead">본사 담당자</b>`}
        ${mover(u)}
        ${u.id === authUser.uid ? '' : u.status === 'approved' ? html`${u.site !== HQ && html`<button class="btn sm" data-act="${lead(u) ? 'mgrOff' : 'mgrOn'}" data-id="${u.id}">${lead(u) ? '관리자 권한 해제' : '관리자 권한 부여'}</button>`}<button class="btn sm" data-act="userEdit" data-id="${u.id}">정보 수정</button><button class="btn sm" data-act="block" data-id="${u.id}">이용 중지</button><button class="btn sm" data-act="pwReset" data-id="${u.id}">비밀번호 초기화</button>` : html`<span class="hint">${u.status === 'blocked' ? '이용 중지' : '거절함'}</span><button class="btn sm" data-act="ok" data-id="${u.id}">승인</button><button class="btn danger sm" data-act="erase" data-id="${u.id}">정보 삭제</button>`}</div></li>`)}</ul>` : html`<p class="hint">이용자가 없습니다.</p>`}</details>`; })}</section>
      ${old.length > 0 && html`<details id="edOld" ${wasOpen && new Raw('open')}><summary>지난 정보 수정 내역 ${old.length}건</summary><ul class="users">${old.map(editRow)}</ul></details>`}`);
  }
  async function setUser(id, status, m) {
    /* 이용을 멈추면 현장 관리자 권한도 같이 거둠 */
    await DB.update({ [`users/${id}/status`]: status, ...(status === 'blocked' ? { [`managers/${users[id].site}/${id}`]: null } : { [`users/${id}/okBy`]: me.name }) }); toast(m);
    if (status === 'approved') DB.ping('user', id).catch(() => {});
  }

  /* ===== 내 정보 =====
     한 화면에 다 보이게: 내 카드 + 우리 현장 요약 + 앱·알림. 가끔 쓰는 입력은 창으로 띄움 */
  const VER = 58;   // sw.js 의 CACHE 번호와 같게
  let devs = 0;
  function viewMe() {
    const ls = loanList(), s = mySite(), stat = hq() ? [
      ['등록된 자재', list(items).length, '종', 'mine'],
      ['대여 중', ls.filter(isOut).length, '건', 'loans'],
      ['승인·인계 대기', ls.filter(l => l.status === 'req' || l.status === 'ok').length, '건', 'loans'],
      ['기한 경과', ls.filter(late).length, '건', 'loans']] : [
      ['등록한 자재', list(items).filter(i => i.site === s).length, '종', 'mine'],
      ['대여', ls.filter(l => l.from === s && isOut(l)).length, '건', 'loans'],
      ['차용', ls.filter(l => l.to === s && isOut(l)).length, '건', 'loans'],
      ['기한 경과', ls.filter(l => late(l) && (l.from === s || l.to === s)).length, '건', 'loans']];
    const push = Notification_ok() && DB.pushOn(), half = Notification_ok() && !DB.pushReady(), denied = 'Notification' in window && Notification.permission === 'denied';
    put($('#main'), html`<div class="mhead"><h2>내 정보</h2><button class="btn sm" data-act="logout">로그아웃</button></div>
      <div class="mine">
        <section class="pcard s${s}">
          <div class="pname"><b>${me.name}</b> <span>${me.title || '직책 없음'}</span></div>
          <p class="psite">${site(s).full}${admin ? ' · 총괄 관리자' : mgr ? ' · 현장 관리자' : hq() && ' 담당자 · 보기 전용'}</p>
          <dl class="kv"><dt>사번</dt><dd>${me.sabun}</dd><dt>휴대폰</dt><dd>${telNo(me.phone) || '없음'}</dd></dl>
          <div class="ac"><button class="btn sm" data-act="myEdit">연락처·직책 수정</button><button class="btn sm" data-act="myPw">비밀번호 변경</button></div>
        </section>
        <section class="pbox"><h3>${hq() ? '전체 현장 현황' : '우리 현장 현황'}</h3>
          <div class="stats">${stat.map(([t, n, u, to]) => html`<button data-act="${to === 'mine' ? 'mine' : 'toLoans'}" class="${t === '기한 경과' && n > 0 && 'warn'}"><span>${t}</span><b>${n}<small>${u}</small></b></button>`)}</div></section>
        <section class="pbox"><h3>휴대폰 앱·알림 <small class="sub" style="display:inline">등록 기기 ${devs}대 · 버전 ${VER}</small></h3>
          ${!hq() && html`<div class="line"><span>알림 <small>${pushBusy ? '다른 메뉴로 옮겨도 계속 진행됩니다' : push ? '대여 요청이 오면 울립니다' : half ? '앱을 열어 둘 때만 울립니다' : denied ? '이 기기 설정에서 막혀 있습니다' : '꺼져 있으면 긴급 요청을 놓칩니다'}</small></span>${pushBusy ? html`<b role="status">등록 중…</b>` : push ? html`<b class="on">켜짐</b>` : half ? html`<button class="btn sm" data-act="reload">새로고침</button>` : html`<button class="btn sm ${!denied && 'main'}" data-act="${denied || (IOS && !installed()) || !('Notification' in window) ? 'howNotify' : 'notify'}">${denied || (IOS && !installed()) ? '켜는 방법' : '알림 켜기'}</button>`}</div>`}
          ${pushErr && !push && !pushBusy && html`<p class="err" role="alert">${pushErr}</p>`}
          ${SAM && !push && !pushBusy && !hq() && html`<div class="line"><span>삼성 인터넷 사용 중 <small>알림이 안 켜지면 Chrome으로 여세요</small></span>${toChrome()}</div>`}
          <div class="line"><span>앱 설치 <small>홈 화면에서 바로 엽니다</small></span>${installed() ? html`<b class="on">설치됨</b>` : html`<button class="btn sm" data-act="${installEvt ? 'install' : 'howInstall'}">${installEvt ? '설치' : '설치 방법'}</button>`}</div>
          ${guideLines()}
          ${admin && html`<div class="line"><span>이용자 접근 <small>${shut() ? `수정 중 · ${hm(maint.until)}에 자동으로 열림` : '플랫폼을 수정하는 동안 막습니다'}</small></span>${shut() ? html`<button class="btn sm main" data-act="shutOff">다시 열기</button>` : html`<button class="btn sm" data-act="shutOn">막기</button>`}</div>`}</section>
      </div>`);
  }
  function myEdit() {
    openDlg(html`<form id="f"><h2>연락처·직책 수정</h2><label>휴대폰 번호<input name="phone" type="tel" pattern="[0-9\\-]{9,14}" value="${me.phone}" required></label>${titleField(me.title)}
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">저장</button></div></form>`);
    bindTitle($('#f'));
    onSubmit($('#f'), async d => {
      need();
      const p = 'users/' + authUser.uid, phone = d.phone.trim(), title = readTitle(d) || null, m = { [p + '/phone']: phone, [p + '/title']: title };
      if (phone === (me.phone || null) && title === (me.title || null)) return dlg.close();
      /* 바꾸기 전·후를 관리자만 보는 내역에 같이 남김(규칙이 강제) */
      if (!admin) { const k = DB.key(); m[p + '/ed'] = k; m[`edits/${authUser.uid}/${k}`] = { at: DB.now(), phone0: me.phone || null, phone1: phone, title0: me.title || null, title1: title }; }
      await DB.update(m); if (!admin) DB.ping('edit', authUser.uid).catch(() => {});
      dlg.close(); viewMe(); toast('저장했습니다.'); });
  }
  function myPw() {
    openDlg(html`<form id="f"><h2>비밀번호 변경</h2><input type="text" autocomplete="username" value="${me.sabun}" hidden><label>지금 비밀번호<input name="a" type="password" autocomplete="current-password" required></label>
      <label>새 비밀번호 <small>8자 이상, 사번은 쓸 수 없음</small><input name="b" type="password" autocomplete="new-password" minlength="8" required></label><label>새 비밀번호 확인<input name="c" type="password" autocomplete="new-password" minlength="8" required></label>
      <p class="err" role="alert"></p><div class="btns"><button type="button" class="btn" data-close>닫기</button><button type="submit" class="btn main">변경</button></div></form>`);
    onSubmit($('#f'), async d => {
      await newPw(d); dlg.close(); toast('비밀번호를 바꿨습니다.');
    });
  }
  const how = (t, body) => openDlg(html`<div class="how"><h2>${t}</h2>${body}<button type="button" class="btn main" data-close>확인</button></div>`);
  const howInstall = () => how('휴대폰에 앱으로 설치', IOS ? html`<ol><li>Safari에서 이 주소를 엽니다.</li><li>공유 버튼을 누릅니다.</li><li>‘홈 화면에 추가’를 고릅니다.</li></ol>`
    : html`<ol><li>휴대폰에서 이 주소를 엽니다. 안드로이드는 Chrome, 아이폰은 Safari를 쓰세요.</li><li>안드로이드는 오른쪽 위 점 세 개 메뉴, 아이폰은 공유 버튼을 누릅니다.</li><li>‘홈 화면에 추가’ 또는 ‘앱 설치’를 고릅니다.</li></ol>`);

  /* ===== 누름 처리 ===== */
  const ACT = {
    ...PLAN_ACT, ...LEARN_ACT, ...TEACH_ACT, ideaAdd, ideaSee, ideaAll,
    reload: () => location.reload(), myEdit, myPw, howInstall, howNotify: () => how('알림 켜는 방법', notifyBox()), toLoans: () => { F.loan = 'open'; goTab('loans'); }, mine: () => { F.site = hq() ? 'all' : mySite(); goTab('items'); },
    bulk: () => bulkForm(admin && F.site !== 'all' && !draft ? F.site : ''), add: () => itemForm(null, admin && F.site !== 'all' ? F.site : ''), edit: id => itemForm(id), move: moveForm, hist, gateSee: id => gateCard(...id.split('|')), gateAdd: k => { const go = !gateAt; gateAt = null; placing = false; if (go) { if (off(k) && !photos[k]) return toast('현장 전경사진을 먼저 등록해야 게이트를 표시할 수 있습니다.', true); gateAt = { site: k }; F.map = k; spotKey = null; } viewMap(); }, place: () => { gateAt = null; placing = !placing; spotKey = null; if (placing && !admin) F.map = mySite(); if (placing && off(F.map) && !photos[F.map]) { placing = false; toast('현장 전경사진을 먼저 등록해야 자리를 표시할 수 있습니다. 자재 등록은 ‘자재’에서 할 수 있습니다.', true); } viewMap(); },
    fit: id => fitForm(id), spotMove: id => { gateAt = null; placing = id; F.map = id.split('|')[0]; viewMap(); scrollTo(0, 0); }, layer: id => { layer = id; placing = false; viewMap(); },
    mgrOn: async id => { await DB.update({ [`managers/${users[id].site}/${id}`]: true }); DB.ping('mgr', id).catch(() => {}); toast(`${users[id].name} 님에게 ${site(users[id].site).name} 관리자 권한을 부여했습니다.`); },
    mgrOff: async id => { await DB.update({ [`managers/${users[id].site}/${id}`]: null }); toast('관리자 권한을 해제했습니다.'); }, csv, print: () => window.print(), borrow, borrowNew: () => borrow(), sosNew, sosHelp, sosEnd: id => sosEnd(id, 'end'), sosCancel: id => sosEnd(id, 'cancel'), lend, give, deny: id => deny(id), done,
    where: id => { const i = locOf({ ...items[id] }), g = gateAs(i.site, i.place); if (dlg.open) dlg.close(); spotKey = i.site + '|' + (g ? g.name : i.place); F.map = i.site; layer = i.px != null ? 'photo' : 'air'; goTab('map'); },
    ret: async id => { await setLoan(id, { status: 'ret', retAt: DB.now(), retName: me.name, retTitle: me.title || null }); toast('반납 처리했습니다. 대여 현장이 회수를 확인하면 완료됩니다.'); },
    cancel: async id => { await setLoan(id, { status: 'cancel' }); toast('요청을 취소했습니다.'); },
    userEdit: userForm, pwReset,
    edOk: async k => { await DB.update({ [`edits/${k}/ok`]: 'ok' }); toast('확인했습니다.'); },
    edBack: async k => { const [u, i] = k.split('/'), e = edits[u][i]; await DB.update({ [`users/${u}/phone`]: e.phone0 || null, [`users/${u}/title`]: e.title0 || null, [`edits/${k}/ok`]: 'back' }); toast('바꾸기 전으로 되돌렸습니다.'); },
    ok: id => setUser(id, 'approved', '승인했습니다.'), reject: id => setUser(id, 'rejected', '거절했습니다.'), block: id => setUser(id, 'blocked', '이용을 중지했습니다.'),
    erase: async (id, b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 삭제'; return; } await DB.update({ ['users/' + id]: null, ['edits/' + id]: null, [`managers/${users[id].site}/${id}`]: null, ...Object.fromEntries(Object.keys(ideaBy).filter(k => ideaBy[k].uid === id).flatMap(k => [['ideas/' + k, null], ['ideaBy/' + k, null]])) }); toast('이용자 정보를 지웠습니다.'); },
    shutOn: () => shutForm(), shutOff: async () => { need(); await DB.update({ maint: null }); toast('이용자 접근을 다시 열었습니다.'); },
    notify: () => pushGo('ask'), logout: () => { tab = 'dash'; history.replaceState(null, '', location.pathname); return DB.logout(); },
    install: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; viewMe(); },
  };
  app.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) return goTab(d.tab);
    if (d.site) { F.site = d.site; press(b); return drawItems(); }
    if (d.spot) return spotCard(rows.find(s => s.key === d.spot));
    if (d.led) { F.led = d.led; F.ledM = ''; return viewLedger(); }
    if (d.loan) { F.loan = d.loan; return viewLoans(); }
    if (d.focus) { F.map = d.focus; spotKey = null; if (d.focus === 'all' && typeof placing === 'string') placing = false; if (d.focus !== 'all' && d.focus !== (typeof placing === 'string' ? placing.split('|')[0] : admin ? d.focus : mySite())) placing = false; viewMap(); return $(`[data-focus="${d.focus}"]`).focus(); }
    if (!ACT[d.act]) return;
    b.disabled = true;
    try { await ACT[d.act](d.id, b); } catch (x) { toast(x.say || why(x), true); if (!x.say) console.error(x); }
    b.disabled = false;
  });
  const press = b => b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { dlg.close(); goTab(b.dataset.go); } });
  app.addEventListener('toggle', e => { const id = e.target.dataset && e.target.dataset.h; if (id) openHz[e.target.open ? 'add' : 'delete'](id); }, true);
  app.addEventListener('change', async e => {
    if (e.target.matches('[data-view]')) { F.view = e.target.value; keep(tab === 'dash' ? viewDash : tab === 'sched' ? viewSched : tab === 'learn' ? viewLearn : tab === 'teach' ? viewTeach : viewHaz); return; }
    if (e.target.matches('[data-hdate]')) { if (e.target.value) { F.hd = e.target.value; keep(viewHaz); } return; }
    const id = e.target.dataset.move; if (!id) return;
    const v = e.target.value; e.target.blur();
    try { await DB.update({ [`users/${id}/site`]: v, [`managers/${users[id].site}/${id}`]: null, ...((council.head || {}).uid === id && { 'council/head': v === HQ ? null : { ...council.head, site: v } }) }); toast(v === HQ ? `본사 담당자로 지정했습니다. ${users[id].status === 'approved' ? '모든 자료를 볼 수 있고 수정은 할 수 없습니다.' : '승인하면 모든 자료를 볼 수 있습니다.'}` : `${site(v).name} 소속으로 바꿨습니다. 현장 관리자 권한은 다시 부여해야 합니다.`); } catch (x) { toast(why(x), true); }
    render();
  });

  /* ===== 시작 ===== */
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (tab === 'me' && $('#main')) viewMe(); });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.tab && $('#main') && TABS().some(t => t[0] === e.data.tab)) goTab(e.data.tab); });
    /* 앱을 닫지 않고 오래 켜 둔 휴대폰도 새 버전으로 바뀌게. 적는 중이면 건드리지 않음 */
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !pushBusy && !dlg.open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) location.reload(); had = true; });
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => {
      reg = r;
      pushAuto();
    }).catch(e => console.warn('sw', e));
  }
  if (!CFG.firebase.apiKey && !window.LOCAL_TEST) return put(app, html`<main class="gate">${head}<div class="card"><h2>아직 서버가 연결되지 않았습니다</h2><p>설치_안내.md 순서대로 config.js를 채우면 열립니다.</p></div></main>`);
  guideLoad();
  let maintSub = false;
  DB.init(u => {
    authUser = u; if (!signing) enter(u);
    if (!maintSub) { maintSub = true; DB.on('maint', v => { maint = v; gateMaint(); }, e => console.error(e)); }
  });
  DB.onConn(v => { connected = v; if (v) everConnected = true; drawBars(); });
  /* 무료 요금제는 동시 접속 100개까지. 꺼져 있을 때 알림을 받는 기기는 화면을 안 볼 때 접속을 끊음 */
  let idle;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(idle);
    if (!document.hidden) { DB.online(true); pushAuto(); guideLoad(); if (reg) reg.update().catch(() => {}); } else if (DB.pushOn()) idle = setTimeout(() => DB.online(false), 60000);
  });
})();
