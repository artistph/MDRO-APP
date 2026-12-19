// ═══════════════════════════════════════════════════════════
// MDRO App – Service Worker (Caching + Firebase Messaging)
// ═══════════════════════════════════════════════════════════
// ── Caching ────────────────────────────────────────────────
const CACHE_VERSION = 'mdro-v209';
const CACHE = CACHE_VERSION;

// يعتمد على أصل الموقع الحالي (Firebase Hosting أو أي مضيف آخر) بدل تثبيت
// روابط GitHub Pages القديمة. هذا يضمن أن الكاش والـ offline يخصان نفس
// النسخة التي يفتحها المستخدم فعلاً.
const APP_BASE = new URL('./', self.location.href).href;

// ── Firebase Messaging (اختياري) ───────────────────────────
// SDK محلي داخل الموقع: بعض الشبكات/المتصفحات تمنع importScripts من gstatic
// داخل الـ Service Worker. أي فشل هنا لا يجب أن يمنع تثبيت SW أو الكاش.
try {
  importScripts(APP_BASE + 'vendor/firebase-app.js', APP_BASE + 'vendor/firebase-messaging.js');

  firebase.initializeApp({
    apiKey: "AIzaSyDttIrm6BxTtW2e20vGWS2Mqxitwxp6J7I",
    authDomain: "mdro-379fd.firebaseapp.com",
    projectId: "mdro-379fd",
    storageBucket: "mdro-379fd.firebasestorage.app",
    messagingSenderId: "409523753719",
    appId: "1:409523753719:web:06b09908f23a3f6ec1f9f2"
  });

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const { title, body, icon, badge } = payload.notification || {};
    self.registration.showNotification(title || 'MDRO', {
      body: body || '',
      icon: icon || (APP_BASE + 'icon-192.png'),
      badge: badge || (APP_BASE + 'icon-192.png'),
      dir: 'rtl',
      lang: 'ar',
      requireInteraction: true,
    });
  });
} catch (err) {
  console.warn('[SW] Firebase messaging unavailable; caching continues:', err);
}
const CORE_FILES = [
  APP_BASE,
  APP_BASE + 'index.html',
  APP_BASE + 'install.html',
  APP_BASE + 'manifest.json',
  APP_BASE + 'icon-192.png',
  APP_BASE + 'icon-512.png',
  APP_BASE + 'sw.js',
  APP_BASE + 'js/qrcode.js',
  APP_BASE + 'logo.png',
  APP_BASE + 'fonts/cairo-arabic.woff2',
  APP_BASE + 'fonts/cairo-latin.woff2',
  APP_BASE + 'fonts/cairo-latin-ext.woff2',
  APP_BASE + 'fonts/tajawal-arabic.woff2',
  APP_BASE + 'fonts/tajawal-latin.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE_FILES))
      .catch(err => console.warn('[SW] Install cache failed:', err))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames
          .filter(name => name !== CACHE)
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.url.startsWith('chrome-extension://')) return;
  if (req.url.includes('firestore.googleapis.com')) return;
  if (req.url.includes('firebase')) return;
  if (req.url.includes('gstatic.com')) return;

  // صفحات HTML تُجلب من الشبكة أولاً (network-first) حتى يصلك أي تحديث ننشره
  // فوراً بدل بقاء نسخة قديمة في الكاش للقرون (سبب شائع لعدم ظهور بيانات/تحديثات).
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE).then(cache => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() =>
          caches.match(req).then(cached => cached || caches.match(APP_BASE + 'index.html'))
        )
    );
    return;
  }

  const isAppFile = req.url.startsWith(APP_BASE);

  if (isAppFile) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE).then(cache => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() => {
          return caches.match(req).then(cached => {
            return cached || caches.match(APP_BASE + 'index.html');
          });
        })
    );
  } else {
    event.respondWith(
      caches.match(req).then(cached => {
        if (cached) return cached;
        return fetch(req).then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE).then(cache => cache.put(req, clone));
          }
          return networkRes;
        }).catch(() => new Response('', { status: 504, statusText: 'Offline' }));
      })
    );
  }
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
