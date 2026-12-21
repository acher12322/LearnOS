const STATIC_CACHE = "learnos-static-v3";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("learnos-static-") && k !== STATIC_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("authorization")) return;
  const url = new URL(req.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/downloads/")
  ) {
    return;
  }

  // Cache-First for immutable Next.js hashed assets & PWA icons (instant repeat loads!)
  const isImmutableStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/icon-512.png" ||
    url.pathname === "/apple-touch-icon.png";

  if (isImmutableStatic) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) {
          cache.put(req, fresh.clone());
        }
        return fresh;
      })
    );
    return;
  }

  // Never cache authenticated HTML or private data on a shared device.
  if (req.mode === "navigate" && !url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(req).catch(() => new Response(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LearnOS 离线</title><main style="max-width:30rem;margin:15vh auto;padding:24px;font:16px system-ui;color:#115e59"><h1>LearnOS 暂时离线</h1><p>当前无法读取云端排期。请检查网络后重试。</p><a href="">重新连接</a></main></html>',
      {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}
    )));
    return;
  }
  // Always network-fresh for API routes and HTML navigations
  event.respondWith(fetch(req));
});
