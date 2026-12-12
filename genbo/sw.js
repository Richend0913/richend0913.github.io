/* 原簿チェッカー：電波が弱いところでも開けるように、アプリの部品だけを端末に置いておく。
   置くのはこのフォルダの部品（画面・アイコン・バーコードと地図の部品）と、一度見た場所の地図のデータ（国土地理院のベクトルタイルと番地。最大3000枚、古いものから消す）だけ。
   原簿・履歴・設定・AIとのやりとりは置かない。 */
const VER = 'gc-1.9.2';   /* vendor などの部品を差し替えたときは、ここの番号を上げる（画面はいつも最新を取りにいく） */
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png',
  './vendor/barcode/ponyfill.js', './vendor/barcode/zxing-exported.js', './vendor/barcode/zxing_reader.wasm', './vendor/qr/qrcode.js',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css', './vendor/protomaps/protomaps-leaflet.js'];
const TILES = 'gct-1', TILE_MAX = 3000, TILE_RE = /^https:\/\/cyberjapandata\.gsi\.go\.jp\/xyz\/(optimal_bvmap-v1\/\d+\/\d+\/\d+\.pbf|experimental_jhj\/18\/\d+\/\d+\.geojson)$/;
const BASE = new URL('./', self.location).href;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(FILES.map(f => new Request(new URL(f, BASE).href, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gc-') && k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* 画面（index.html）はいつも最新を取りにいく。4秒で返事がないか、つながらないときだけ端末に置いたものを使う */
function fresh(req) {
  return new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match(new URL('./index.html', BASE).href)).then(r => { if (!done && r) { done = true; resolve(r); } return r; });
    const t = setTimeout(fallback, 4000);
    fetch(req).then(res => {
      clearTimeout(t);
      if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VER).then(c => c.put(new URL('./index.html', BASE).href, copy)); }
      if (!done) { done = true; resolve(res); }
    }).catch(() => { clearTimeout(t); fallback().then(r => { if (!done) { done = true; resolve(r || Response.error()); } }); });
  });
}
/* 地図のデータ：端末にあればそれを使い、なければ取りにいって残す。数が増えたら古いものから消す */
let trimAt = 0;
function tile(req) {
  return caches.open(TILES).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && res.ok && (res.type === 'cors' || res.type === 'basic')) {
      const copy = res.clone();
      c.put(req, copy).then(() => { if (Date.now() - trimAt > 60000) { trimAt = Date.now(); c.keys().then(ks => { const over = ks.length - TILE_MAX; for (let i = 0; i < over; i++) c.delete(ks[i]); }); } }).catch(() => {});
    }
    return res;
  })));
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (TILE_RE.test(req.url)) { e.respondWith(tile(req)); return; }
  if (u.origin !== self.location.origin || !req.url.startsWith(BASE)) return;   /* ほかのサイト（AIなど）には手を出さない */
  if (req.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')) { e.respondWith(fresh(req)); return; }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(res => {
    if (res && res.ok && res.type === 'basic' && FILES.some(f => new URL(f, BASE).href === u.origin + u.pathname)) { const copy = res.clone(); caches.open(VER).then(c => c.put(req, copy)); }
    return res;
  })));
});
