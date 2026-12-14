/* Offline cache so the installed laptop app opens without internet. AI calls are never cached. */
const CACHE = 'dawai-dost-v13';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/backup.js', 'js/version.js', 'js/google-config.js', 'js/gdrive.js', 'js/i18n.js', 'js/i18n-apply.js', 'js/theme.js', 'js/platform.js', 'js/ai-providers.js', 'js/build-config.js', 'js/mode.js', 'js/crypto.js', 'js/firebase-config.js', 'js/cloud.js', 'js/carelink.js', 'js/carelink-ui.js', 'manifest.webmanifest',
  'vendor/pdfjs/pdf.min.js', 'vendor/tweetnacl/nacl-fast.min.js', 'vendor/qr/qrcode.js', 'vendor/qr/jsQR.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/mukta/mukta.css', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
