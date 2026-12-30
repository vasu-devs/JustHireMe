// Supply a local copy of Vercel's production analytics script. All requests
// are fulfilled in memory, including those addressed to the production host.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

assert.ok(process.argv[2], "Pass the path to the Vercel analytics script");
const client = await readFile(process.argv[2], "utf8");
const source = file => readFile(new URL("../" + file, import.meta.url), "utf8");
const loader = await source("public/pageviews.js");
const origin = "https://justhireme.ai";
const pages = {
  "/": "index.html", "/desktop/": "desktop/index.html", "/ios/": "ios/index.html",
  "/about/": "public/about/index.html", "/how-it-works/": "public/how-it-works/index.html",
  "/web-privacy/": "public/web-privacy/index.html",
};
const browser = await chromium.launch();
try {
  // The production client ignores automated browsers. Simulate an ordinary
  // visit only in this isolated context, with no access to live endpoints.
  const context = await browser.newContext({ serviceWorkers: "block", userAgent: "Local analytics test" });
  await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
  const page = await context.newPage();
  const errors = [], posts = [], scripts = [];
  let html;
  page.on("pageerror", error => errors.push(error.message));
  await context.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: html });
    if (request.method() !== "GET") {
      posts.push({ url: request.url(), method: request.method(), referer: request.headers().referer, body: request.postDataJSON() });
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/pageviews.js") return route.fulfill({ contentType: "text/javascript", body: loader });
    if (url.pathname === "/_vercel/insights/script.js") {
      scripts.push([request.url(), request.headers().referer]);
      return route.fulfill({ contentType: "text/javascript", body: client });
    }
    // Isolate the HTML integration from unrelated app code and styling.
    return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
  });

  for (const [path, file] of Object.entries(pages)) {
    html = await source(file);
    assert.equal(html.match(/src="\/pageviews\.js"/g)?.length, 1, path);
    assert.ok(!html.includes("/_vercel/insights/"), "Do not load a second, unfiltered tracker");
    await page.goto(origin + path + "?search=PrivateQuery#job/PrivateID", { referer: "https://example.org/" });
    await page.evaluate(() => {
      history.pushState(null, "", "#profile");
      window.va("event", { name: "PrivateAction", data: { name: "PrivateName" } });
      history.pushState(null, "", "/openings/PrivateID");
    });
    await page.waitForLoadState("networkidle");
    assert.deepEqual(scripts.splice(0), [[origin + "/_vercel/insights/script.js", undefined]]);
    assert.equal(posts.length, 1, path);
    const post = posts.pop();
    assert.equal(post.url, origin + "/_vercel/insights/view");
    assert.equal(post.method, "POST");
    assert.ok(!post.referer || post.referer === origin + "/");
    assert.match(post.body.sv, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(post.body, { o: origin + path, sv: post.body.sv, r: "https://example.org/" });
    console.log("PASS one anonymous page view", path);
  }

  html = await source("index.html");
  for (const url of ["http://localhost:5175/", "https://preview.vercel.app/", origin + "/?demo=1",
    origin + "/openings/private-job", origin + "/jobs/"]) await page.goto(url);
  await page.goto(origin, { referer: "https://example.org/private?q=secret" });
  await page.evaluate(() => localStorage.setItem("__va_attribution", '{"userId":"PrivateUser"}'));
  await page.reload();
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", { value: false }));
  await page.reload();
  assert.deepEqual(scripts, []);
  assert.deepEqual(posts, []);
  assert.deepEqual(errors, []);
  console.log("PASS local, preview, demo, unlisted paths, private referral, identity and offline exclusions");
} finally {
  await browser.close();
}
