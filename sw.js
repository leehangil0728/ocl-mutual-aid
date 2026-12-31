/* 휴대폰 앱 동작: 화면 파일 보관(인터넷이 약해도 열림) + 꺼져 있을 때 알림 받기 */
const CACHE = 'ocl-share-58';
const FILES = ['./', 'app.css', 'config.js', 'mapdata.js', 'map.js', 'photofit.js', 'weather.js', 'db.js', 'app.js', 'manifest.json', 'icon-192.png', 'logo.png', 'logo-w.png', 'slogan.png', 'slogan-w.png'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))))); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ocl-share-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

/* 새 파일을 먼저 받고, 안 되면 보관해 둔 것을 씀 */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || /\.pdf$/.test(new URL(e.request.url).pathname)) return;   // 안내서 PDF 는 보관하지 않고 늘 새로 받음
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json().data || {}; } catch (_) { /* 내용이 없으면 기본 문구 */ }
  e.waitUntil(self.registration.showNotification(d.title || '현장 공조 알림', {
    body: d.body || '앱을 열어 확인하세요.', tag: d.tag || 'ocl', renotify: true,
    icon: 'icon-192.png', badge: 'badge.png', requireInteraction: d.urgent === '1', vibrate: [300, 120, 300],
    data: { tab: d.tab || 'loans' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = (e.notification.data || {}).tab || 'loans';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    if (list.length) { list[0].postMessage({ tab }); return list[0].focus(); }
    return self.clients.openWindow('./#n-' + tab);
  }));
});
