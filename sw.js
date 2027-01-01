// İnternetsiz çalışma: program dosyaları telefona bir kez iner, sonra hep oradan açılır.
const SURUM = 'nokta-al-3.0.0';
const DOSYALAR = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'font/b612-rakam.woff2', 'js/ag.js', 'js/app.js', 'js/cizim.js', 'js/depo.js', 'js/dosya.js', 'js/jeoit-tr.js', 'js/kestirme.js', 'js/konum.js', 'js/koordinat.js', 'js/metre.js', 'js/olcum.js', 'js/sira.js', 'simge/simge-180.png', 'simge/simge-192.png', 'simge/simge-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(SURUM).then(c => c.addAll(DOSYALAR.map(d => new Request(d, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(a => Promise.all(a.filter(k => k.startsWith('nokta-al-') && k !== SURUM).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'gec') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(SURUM).then(async c => (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request)));
});
