// Build injects build, version and modelVersion. Only allowlisted static GETs
// are stored here. The app commits validated public job pages separately.
const prefix = "justhireme-webtest-";
const shell = prefix + "app-" + version;
const model = prefix + "model-" + modelVersion;
const assets = new Map([...build.app.map(([url]) => [url,shell]), ...build.models.map(([url]) => [url,model])]);

async function installFiles(key, files) {
  const cache = await caches.open(key);
  const missing = [];
  for (const [url, integrity] of files) {
    if (!await cache.match(url)) missing.push(new Request(url, {
      integrity, credentials:"omit", referrerPolicy:"no-referrer", cache:"no-cache", redirect:"error",
    }));
  }
  // addAll commits the group atomically, including integrity verification.
  if (missing.length) await cache.addAll(missing);
}

// A visitor who is only looking at jobs downloads the page and nothing more.
const install = () => installFiles(shell, build.app.filter(([url]) => build.start.includes(url)));
const everything = () => Promise.allSettled([installFiles(shell, build.app), installFiles(model, build.models)]);

self.addEventListener("install", event => event.waitUntil(install()));

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== shell && key !== model)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function navigate(request) {
  if (self.navigator.onLine !== false) {
    try {
      const response = await fetch(request);
      if (response.status < 500) return response;
    } catch { /* Return the HTML that corresponds to this cache version. */ }
  }
  return new Response(build.html, {headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"}});
}

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never serve the job board as a fallback for desktop, iOS or API routes.
  if (request.mode === "navigate" && ["/", "/index.html", "/webtest", "/webtest/", "/webtest/index.html"].includes(url.pathname)) {
    event.respondWith(navigate(request));
    return;
  }
  const cacheName = assets.get(url.pathname);
  if (url.search || !cacheName || request.headers.has("Range")) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    const hit = await cache?.match(url.pathname);
    if (hit) return hit;
    const response = await fetch(request);
    // These addresses never change content, so keep the one just used.
    if (cache && response.ok && response.type === "basic") event.waitUntil(cache.put(url.pathname, response.clone()).catch(() => {}));
    return response;
  })());
});

self.addEventListener("message", event => {
  if (event.data === "webtest-repair") return event.waitUntil(install().catch(() => {}));
  if (event.data === "webtest-keep") return event.waitUntil(everything());
  if (event.data !== "webtest-offline-status" || !event.ports[0]) return;
  event.waitUntil((async () => {
    const complete = async (key, files) => {
      const cache = await caches.open(key);
      const urls = new Set((await cache.keys()).map(req => new URL(req.url).pathname));
      return files.every(([url]) => urls.has(url));
    };
    const pageReady = await complete(shell,build.app.filter(([url]) => build.start.includes(url)));
    const appReady = await complete(shell,build.app);
    const modelReady = await complete(model,build.models);
    event.ports[0].postMessage({pageReady,appReady,modelReady});
  })());
});
