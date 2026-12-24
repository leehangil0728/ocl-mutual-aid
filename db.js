/* 서버(Firebase) 연결. 화면(app.js)은 이 DB 객체만 씁니다. 시험용 서버는 이 파일을 localdb.js로 바꿔 끼웁니다. */
(function () {
  const mail = s => s.toLowerCase() + '@' + CFG.domain;
  let auth, rtdb, msg, token = null;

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
      await DB.pushOff().catch(() => {});
      return auth.signOut();
    },
    async changePw(oldPw, newPw) {
      const u = auth.currentUser;
      await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, oldPw));
      return u.updatePassword(newPw);
    },
    on(path, cb, err, last) {
      const ref = last ? rtdb.ref(path).limitToLast(last) : rtdb.ref(path);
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
    async pushStart(reg) {
      msg = msg || firebase.messaging();
      const t = await msg.getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
      await rtdb.ref('tokens/' + auth.currentUser.uid + '/' + t).set(DB.now());
      token = t;   // 서버에 등록까지 끝나야 '켜짐'
    },
    async pushOff() {
      if (!token) return;
      await rtdb.ref('tokens/' + auth.currentUser.uid + '/' + token).remove();
      await msg.deleteToken();
      token = null;
    },
    /* 알림 서버에 '이 건이 바뀌었다'고만 알림. 누구에게 무엇을 보낼지는 서버가 DB를 읽어 정함 */
    async ping(kind, id) {
      if (!CFG.pushUrl) return;
      const t = await auth.currentUser.getIdToken();
      return fetch(CFG.pushUrl, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ t, kind, id }) });
    },
  };
})();
