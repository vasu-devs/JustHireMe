// The same public, version-pinned files for every candidate. No query, body,
// referrer, credentials, tracking or profile-dependent path is allowed.
export function modelAsset(request, url) {
  const asset = new URL(request.url());
  return asset.origin === new URL(url).origin && request.method() === "GET" && !request.postData() &&
    !asset.search && !asset.hash && !request.headers().cookie && !request.headers().referer &&
    /^\/models\/minilm\/(?:model\.onnx|tokenizer(?:_config)?\.json|ort-wasm-simd-threaded\.wasm)$/.test(asset.pathname);
}

export function feedAsset(request, url) {
  const asset = new URL(request.url());
  return asset.origin === new URL(url).origin && asset.pathname === "/api/openings" &&
    !asset.hash && request.method() === "GET" && !request.postData() && !request.headers().cookie && !request.headers().referer &&
    !asset.search;
}

// Chromium reports Cache.addAll() as fetches by the service worker. Its
// own fixed script URL can appear as the referrer, never a candidate URL.
export function offlineAsset(request, url) {
  const worker = new URL("/webtest-sw.js",url);
  const asset = new URL(request.url());
  const {cookie,referer} = request.headers();
  if (request.serviceWorker()?.url() !== worker.href || request.method() !== "GET" ||
      asset.origin !== worker.origin || asset.search || asset.hash || request.postData() ||
      cookie || (referer && referer !== worker.href)) return false;
  // Chromium attributes the initial installation request to the worker too.
  if (asset.href === worker.href) return true;
  return [
    /^\/$/,
    /^\/pageviews\.js$/,
    /^\/webtest(?:\/(?:index\.html)?)?$/,
    /^\/(?:(?:favicon|justhireme|shortlist(-icon)?)\.svg|favicon\.ico|site\.webmanifest|(?:apple-touch-icon|icon-(?:32|96|192|512))\.png)$/,
    /^\/fonts\/(?:jhm-bazaar|dm-sans)\.woff2$/,
    /^\/ios\/fonts\/Instrument(?:Sans-(?:Regular|Bold)|Serif-Regular)\.ttf$/,
    /^\/assets\/main-[\w-]{8}\.(?:js|css)$/, // The board's entry is now the root index.
    /^\/assets\/(?:client|webtest|rolldown-runtime|exportPdf|EmployerLogo|ProfileGraph|browser|resume|docx|pdf|street|word)-[\w-]{8}\.(?:js|css|webp)$/,
    /^\/webtest\/assets\/(?:fit-worker-[\w-]{8}\.js|pdf\.worker\.min-[\w-]{8}\.mjs)$/,
    /^\/models\/minilm\/(?:model\.onnx|tokenizer(?:_config)?\.json|ort-wasm-simd-threaded\.(?:wasm|mjs))$/,
  ].some(allowed => allowed.test(asset.pathname));
}
