// 앱 화면 파일만 저장해 인터넷이 없어도 열리게 한다. 넣은 신청서는 여기를 거치지 않고, 저장되지도 않는다.
// 같은 주소의 다른 앱과 캐시 저장소를 같이 쓰므로 내 접두어 캐시만 지운다.
const CACHE = 'school-free-v12';
const CACHE_PREFIX = 'school-free-v';
const CORE = ['./', './index.html', './style.css', './home.css', './results.css', './inspection.css', './icons/plane.svg', './fonts/PretendardVariable.woff2', './fonts/OFL.txt', './icons/folder.svg',
  './js/reader.js', './js/extract.js', './js/criteria.js', './js/cohort.js', './js/committee.js', './js/rules.js', './js/results.js', './js/app.js', './js/policy.js', './js/schools.js', './js/xlsx.js', './js/sheets.js', './js/review.js', './js/flow.js', './js/inspection.js', './js/checkform.js', './js/checkprint.js', './js/checkview.js', './js/records.js', './js/templates.js', './js/vault.js', './js/letters.js', './js/reports.js', './js/desk.js',
  './manifest.webmanifest', './ys-install.js', './ys-qr.js', './qr.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './icons/favicon-32.png', './icons/apple-touch-icon.png'];
// 새 버전에 이전 버전의 HTTP 캐시가 섞이면 오프라인에서 화면과 버튼 동작이 어긋난다.
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE)
  .then((c) => c.addAll(CORE.map((path) => new Request(path, { cache: 'reload' }))))
  .then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
// 인터넷이 되면 항상 새 파일을 쓰고, 끊겼을 때만 저장본을 쓴다. ?v= 숫자는 떼고 저장해 옛 파일이 쌓이지 않게 한다.
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  if (!CORE.some(path=>new URL(path,self.registration.scope).href===key)) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
    return res;
  }).catch(async () => {
    const c = await caches.open(CACHE);
    return (await c.match(key)) || (req.mode === 'navigate' && (await c.match('./index.html'))) || Response.error();
  }));
});
