/* 서버(Firebase) 연결. 화면(app.js)은 이 DB 객체만 씁니다. 시험용 서버는 이 파일을 localdb.js로 바꿔 끼웁니다. */
(function () {
  const mail = s => s.toLowerCase() + '@' + CFG.domain;
  let auth, rtdb, msg, token = null, starting = null;

  window.DB = {
    init(onUser) {
      firebase.initializeApp(CFG.firebase);
      auth = firebase.auth();
      rtdb = firebase.database();
      auth.onAuthStateChanged(u => onUser(u ? { uid: u.uid, sabun: u.email.split('@')[0] } : null));
    },
    login: (sabun, pw) => auth.signInWithEmailAndPassword(mail(sabun), pw),
    signup: async (sabun, pw) => (await auth.createUserWithEmailAndPassword(mail(sabun), pw)).user.uid,
    async logout() {
      await DB.pushOff().catch(() => {}); await caches.delete('ocl-photo').catch(() => {});
      return auth.signOut();
    },
    async changePw(oldPw, newPw) {
      const u = auth.currentUser;
      await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, oldPw));
      return u.updatePassword(newPw);
    },
    /* pick: 숫자면 최근 몇 건, { by, eq }면 그 값과 같은 것만 */
    on(path, cb, err, pick) {
      const all = rtdb.ref(path), ref = !pick ? all : pick.by ? all.orderByChild(pick.by).equalTo(pick.eq) : all.limitToLast(pick);
      const f = ref.on('value', s => cb(s.val()), e => err && err(e));
      return () => ref.off('value', f);
    },
    update: map => rtdb.ref().update(map),
    key: () => rtdb.ref().push().key,
    inc: n => firebase.database.ServerValue.increment(n),
    now: () => firebase.database.ServerValue.TIMESTAMP,
    online: v => (v ? rtdb.goOnline() : rtdb.goOffline()),
    onConn: cb => rtdb.ref('.info/connected').on('value', s => cb(!!s.val())),

    /* 앱이 꺼져 있을 때도 오는 알림 */
    pushReady: () => !!(CFG.vapidKey && CFG.pushUrl && 'Notification' in window && 'PushManager' in window && firebase.messaging.isSupported()),
    pushOn: () => !!token,
    pushStart(reg) {
      if (starting) return starting;   // 앱 시작과 버튼이 겹쳐도 한 번만
      let step = '';
      const run = async () => {
        msg = msg || firebase.messaging();
        const get = () => msg.getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
        let t; step = '알림 키 받기';
        try { t = await get(); }
        catch (e) {   // 이 기기에 남은 옛 등록을 지우고 한 번 더
          console.warn('push retry', e);
          step = '옛 등록 지우고 다시';
          const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe();
          t = await get();
        }
        step = '서버에 저장';
        await rtdb.ref('tokens/' + auth.currentUser.uid + '/' + t).set(DB.now());
        token = t;   // 서버에 등록까지 끝나야 '켜짐'
      };
      let timer;
      const late = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('60초 동안 응답 없음 (' + step + ')'), { code: 'timeout' })), 60000); });
      starting = Promise.race([run().catch(e => { throw Object.assign(new Error('(' + step + ') ' + (e.message || e)), { code: e.code || e.name }); }), late]).finally(() => { clearTimeout(timer); starting = null; });
      return starting;
    },
    pushLog: v => rtdb.ref('pushLog/' + auth.currentUser.uid).set(v),
    async pushOff() {
      if (!token) return;
      await rtdb.ref('tokens/' + auth.currentUser.uid + '/' + token).remove();
      await msg.deleteToken();
      token = null;
    },
    /* 비밀번호 초기화(총괄 관리자만, 서버가 다시 확인). 임시 비밀번호를 돌려받음 */
    async resetPw(id) {
      const t = await auth.currentUser.getIdToken();
      const r = await fetch(CFG.pushUrl, { method: 'POST', body: JSON.stringify({ t, kind: 'pwReset', id }) });
      const v = await r.json().catch(() => ({}));
      if (!v.pw) throw new Error('pwReset ' + (v.err || r.status));
      return v.pw;
    },
    /* 알림 서버에 '이 건이 바뀌었다'고만 알림. 누구에게 무엇을 보낼지는 서버가 DB를 읽어 정함 */
    async ping(kind, id) {
      if (!CFG.pushUrl) return;
      const t = await auth.currentUser.getIdToken();
      return fetch(CFG.pushUrl, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ t, kind, id }) });
    },
  };
})();
