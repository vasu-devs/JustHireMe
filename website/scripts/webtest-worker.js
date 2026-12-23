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

self.addEventListener("install", event => {
  event.waitUntil(Promise.all([
    installFiles(shell, build.app),
    // Failure to download the model must not disable the graph or editor.
    installFiles(model, build.models).catch(() => {}),
  ]));
});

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
  event.respondWith(caches.open(cacheName).then(cache => cache.match(url.pathname))
    .then(hit => hit || fetch(request)));
});

self.addEventListener("message", event => {
  if (event.data === "webtest-repair") {
    event.waitUntil(Promise.allSettled([installFiles(shell,build.app),installFiles(model,build.models)]));
    return;
  }
  if (event.data !== "webtest-offline-status" || !event.ports[0]) return;
  event.waitUntil((async () => {
    const complete = async (key, files) => {
      const cache = await caches.open(key);
      const urls = new Set((await cache.keys()).map(req => new URL(req.url).pathname));
      return files.every(([url]) => urls.has(url));
    };
    const appReady = await complete(shell,build.app);
    const modelReady = await complete(model,build.models);
    event.ports[0].postMessage({appReady,modelReady});
  })());
});
