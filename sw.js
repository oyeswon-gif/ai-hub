/* AI Hub v0.9 Service Worker — 캐시 목록은 배포 파일과 동기화(tools/check_sw.py로 검사) */
const VERSION = 'v0.9.2';
const CACHE = 'ai-hub-' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/main.js',
  './js/util.js',
  './js/store.js',
  './js/seed.js',
  './js/limits.js',
  './js/gateway.js',
  './js/planner.js',
  './js/orchestrator.js',
  './js/memory.js',
  './js/automation.js',
  './js/notify.js',
  './js/adapters/index.js',
  './js/adapters/manual.js',
  './js/adapters/deeplink.js',
  './js/adapters/email.js',
  './js/adapters/api.js',
  './js/adapters/webhook.js',
  './js/adapters/mcp.js',
  './js/adapters/messaging.js',
  './js/ui/core.js',
  './js/ui/nav.js',
  './js/ui/home.js',
  './js/ui/chat.js',
  './js/ui/jobs.js',
  './js/ui/agents.js',
  './js/ui/memory.js',
  './js/ui/settings-screen.js',
  './js/ui/automation-screen.js',
  './js/ui/notices.js',
  './assets/icons/app-180.png',
  './assets/icons/app-192.png',
  './assets/icons/app-512.png',
  './assets/icons/favicon-64.png',
  './assets/icons/pickle.png',
  './assets/icons/cue.png',
  './assets/icons/dots.png',
  './assets/icons/muse.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(err => { console.warn('precache partial', err); return self.skipWaiting(); })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('ai-hub-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // GAS·외부 API는 캐시하지 않음

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(async () => (await caches.match('./index.html')) || new Response('오프라인', { status: 503 }))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      const isCode = /\.(?:js|css)$/.test(url.pathname);
      if (isCode) {
        // 코드는 network-first: 새 배포가 바로 반영되고, 오프라인일 때만 캐시를 쓴다
        return fetch(req, { cache: 'reload' })
          .then(res => {
            if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
            return res;
          })
          .catch(() => hit || new Response('', { status: 503 }));
      }
      const net = fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
