// أول ما التطبيق يفتح بنجيب الجديد من النت، ولو مفيش نت بنفتح آخر نسخة محفوظة.
const CACHE = "yala-v1";
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.json", "launchericon-192x192.png", "launchericon-512x512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // بيانات Firestore بتتعامل لوحدها، منقربش منها
  if (e.request.method !== "GET" || !(url.origin === location.origin || url.hostname === "www.gstatic.com")) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
