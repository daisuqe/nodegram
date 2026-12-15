// nodegram のサービスワーカー。一度開いたあとはオフラインでも起動できるようにする。
// 読み込みは「ネットワーク優先」：オンラインなら毎回最新版を取りに行き、取れたら保存し直す。
// 取れなかった（オフライン）ときだけ保存した版を返すので、更新はこれまでどおり届く。
// 外部のサーバー（?url= で読むプロジェクトの JSON など）への通信には一切手を出さない。
// ビルド（build/obfuscate.js）では難読化せずにそのままコピーする。
const CACHE = "nodegram-offline-v1";

// 最初に開いたときに保存しておくもの。voice.js / poly3d.js / languages.js / フォントは
// 使うときにだけ読み込まれるので、ここで先に取っておかないとオフラインで初めて使えない
const PRECACHE = [
  "./", "index.html", "style.css", "app.js", "vendor_matterjs.js",
  "languages.js", "voice.js", "poly3d.js", "manifest.webmanifest",
  "icons/favicon-16.png", "icons/favicon-32.png", "icons/apple-touch-icon.png",
  "fonts/bebasneue.woff2", "fonts/lato.woff2", "fonts/merriweather.woff2", "fonts/montserrat.woff2",
  "fonts/opensans.woff2", "fonts/pressstart2p.woff2", "fonts/roboto.woff2", "fonts/robotomono.woff2",
  "fonts/yodaka.woff"
];

// 保存のキーは ?v= などを除いたパス。ビルドごとに ?v= が変わっても同じ場所に上書きされ、
// オフライン時もバージョン指定に関係なく見つかる
function keyOf(url){ const u = new URL(url, self.location.href); return u.origin + u.pathname; }

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(PRECACHE.map(path =>
    // 1つ取れなくても他は保存する（addAll は1つの失敗で全部やめてしまう）
    fetch(path, { cache: "no-cache" })
      .then(res => { if (res.status === 200) return cache.put(keyOf(path), res); })
      .catch(() => {})
  ))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("nodegram-offline-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // 外部のサーバーはブラウザに任せる
  event.respondWith(
    fetch(req).then(res => {
      // 部分応答(206)やエラーは保存しない
      if (res.status === 200 && res.type === "basic") {
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(keyOf(req.url), copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.open(CACHE).then(cache =>
      cache.match(keyOf(req.url)).then(hit => {
        if (hit) return hit;
        // ページ本体は "./" でも "index.html" でも同じものを返す（?url= 付きで開いた場合も含む）
        if (req.mode === "navigate") return cache.match(keyOf("./")).then(h => h || cache.match(keyOf("index.html")));
        return undefined;
      })
    ).then(hit => hit || Response.error()))
  );
});
