// A browser with the add-on in it, saved copies of real forms, and no way out to the internet.
// FORMS is a folder of <employer>-<job>.har and .json pairs, and QUESTIONS one of the questions each employer published, under the same
// names. They hold employers' own pages, so they aren't in this repo.
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const addon = new URL("..", import.meta.url).pathname;
export const forms = (folder, questions) => readdirSync(folder).filter(name => name.endsWith(".json")).map(name => ({ ...JSON.parse(readFileSync(join(folder, name))), har:join(folder, name.replace(/json$/, "har")), posting:questions && JSON.parse(readFileSync(join(questions, name))) }));
export const id = "cfhomgpeolopohghfnnghblnimnffnad";
export const file = { name:"Mira-Solberg-Resume.pdf", type:"application/pdf", data:Buffer.from("%PDF-1.4 an invented résumé").toString("base64") };
// Greenhouse's own lists of schools, degrees and subjects, cut short.
const learned = { schools:["Christ University, Bangalore", "Universidade de Lisboa", "University of Illinois", "University of Illinois at Chicago", "University of Illinois at Springfield", "University of Massachusetts", "University of Massachusetts Boston"],
  degrees:["Associate's Degree", "Bachelor's Degree", "Doctor of Medicine (M.D.)", "Doctor of Philosophy (Ph.D.)", "Engineer's Degree", "High School", "Juris Doctor (J.D.)", "Master of Business Administration (M.B.A.)", "Master's Degree", "Other"],
  disciplines:["Accounting", "Computer Science", "Design", "Design & Applied Arts", "Nursing", "Other"] };
// The place finder's reply, for a handful of cities and their namesakes.
const cities = text => ({ type:"FeatureCollection", features:[["Chicago", "Illinois", "IL", "United States", "USA", "US"], ["Chicago Heights", "Illinois", "IL", "United States", "USA", "US"], ["Boston", "Massachusetts", "MA", "United States", "USA", "US"], ["Boston", "England", "ENG", "United Kingdom", "GBR", "GB"],
  ["Lisbon", "Lisboa", "LI", "Portugal", "PRT", "PT"], ["Lisbon", "Iowa", "IA", "United States", "USA", "US"], ["Bengaluru", "Karnataka", "KA", "India", "IND", "IN"]].filter(([name]) => name.toLowerCase().startsWith((text || "").toLowerCase()))
  .map(([name, region, region_a, country, country_a, country_code]) => { const label = [name, region_a, country_a].join(", "); return { type:"Feature", geometry:{ type:"Point", coordinates:[0, 0] }, properties:{ label, name, country_a, country, country_code, region, region_a, locality:name, layer:"locality", gid:label, id:label } }; }) });

export async function rig({ playwright, site, confirmation, bare, width = 1180, height = 900 }) {
  const { chromium } = createRequire(playwright)("playwright");
  const work = mkdtempSync(join(process.env.SCRATCH || tmpdir(), "jhm-addon-")), pack = join(work, "addon");
  cpSync(addon, pack, { recursive:true, filter:path => !path.includes("/tests") });
  // The real add-on answers justhireme.ai alone. This copy also answers this computer.
  const manifest = JSON.parse(readFileSync(join(pack, "manifest.json")));
  manifest.externally_connectable.matches.push("http://127.0.0.1/*");
  writeFileSync(join(pack, "manifest.json"), JSON.stringify(manifest));
  const server = site ? null : createServer((_, answer) => answer.end("<!doctype html><title>Stand-in for the site</title>")).listen(0, "127.0.0.1");
  if (server) await new Promise(done => server.once("listening", done));
  const home = site || `http://127.0.0.1:${server.address().port}/`;
  // Started plainly and joined afterwards, so a tab knows when someone looks away from it, as it would for a person.
  const browser = spawn(process.env.BROWSER_PATH || chromium.executablePath(), ["--headless=new", "--disable-features=DisableLoadExtensionCommandLineSwitch", `--window-size=${width},${height}`, "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + join(work, "browser"),
    ...bare ? [] : [`--disable-extensions-except=${pack}`, `--load-extension=${pack}`], "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "about:blank"], { stdio:["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, failed) => {
    let heard = "";
    browser.stderr.on("data", part => { heard += part; const found = /ws:\/\/\S+/.exec(heard); if (found) done(found[0]); });
    browser.once("exit", () => failed(new Error("The browser didn't start. " + heard.slice(-400))));
  });
  const joined = await chromium.connectOverCDP(address, { noDefaults:true }), [context] = joined.contexts();
  const saved = new Map(), postings = new Map(), log = { uploads:0, sent:[], refused:new Set() };
  const learn = har => { for (const { request, response } of JSON.parse(readFileSync(har)).log.entries) if (request.method === "GET" && response.status > 0 && !saved.has(request.url)) saved.set(request.url, response); };
  const open = { "access-control-allow-origin":"*", "access-control-allow-headers":"*" };
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.hostname === "127.0.0.1") return route.continue();
    if (url.protocol === "chrome-extension:") return route.continue();
    if (/\.amazonaws\.com$/.test(url.host)) { if (log.noStorage) return route.abort(); log.uploads += request.method() === "POST"; return route.fulfill({ status:204, headers:open }); }
    // The page asks Google whether it's a person before it sends anything. Here the answer is made up, and goes nowhere.
    if (url.host === "www.recaptcha.net") return route.fulfill({ contentType:"text/javascript", body:"window.grecaptcha = { enterprise:{ ready:done => done(), execute:async () => 'stand-in' } };" });
    if (url.host.startsWith("api-geocode")) return route.fulfill({ json:cities(url.searchParams.get("text")), headers:open });
    if (request.method() === "GET" && url.pathname === "/embed/job_app" && log.closed) return route.fulfill({ contentType:"text/html", body:`<script>location.replace("/embed/job_board?for=${url.searchParams.get("for")}&error=true")</script>` }); // Greenhouse redirects; an intercepted request can't.
    if (request.method() === "GET" && url.pathname === "/embed/job_board") return route.fulfill({ contentType:"text/html", body:"<!doctype html><title>Jobs</title><h1>Current openings</h1>" });
    if (request.method() === "GET" && url.pathname.endsWith("/confirmation") && confirmation) return route.fulfill({ contentType:"text/html", body:readFileSync(confirmation) });
    if (request.method() === "POST" && url.host.startsWith("boards.greenhouse.io") || request.method() === "POST" && url.host.startsWith("job-boards.")) { log.sent.push({ url:request.url(), body:request.postData() }); return route.fulfill({ json:{}, headers:open }); }
    const lists = /\/education\/(schools|degrees|disciplines)$/.exec(url.pathname)?.[1];
    if (lists) {
      const items = learned[lists].filter(text => text.toLowerCase().includes((url.searchParams.get("term") || "").toLowerCase())).map((text, id) => ({ id, text }));
      return route.fulfill({ json:{ items, meta:{ total_count:items.length, per_page:100 } }, headers:open });
    }
    const published = /^\/v1\/boards\/([\w-]+)\/jobs\/(\d+)$/.exec(url.pathname);
    if (url.host === "boards-api.greenhouse.io" && published && postings.has(published[1] + ":" + published[2])) return route.fulfill(log.closed ? { status:404, json:{}, headers:open } : { json:postings.get(published[1] + ":" + published[2]), headers:open });
    if (route.request().url().startsWith("https://openrouter.ai/") && log.writer) return log.writer(route, open);
    const found = request.method() === "GET" && saved.get(request.url());
    if (!found) { log.refused.add(request.method() + " " + url.host + (process.env.LOUD ? url.pathname : "")); return route.abort(); }
    const headers = Object.fromEntries(found.headers.filter(({ name }) => !/^:|^(?:content-(?:encoding|length)|transfer-encoding|set-cookie)$/i.test(name)).map(({ name, value }) => [name, value]));
    // Greenhouse's two addresses share their scripts, and each was saved with permission for the one that asked first.
    if (headers["access-control-allow-origin"] || headers["Access-Control-Allow-Origin"]) { delete headers["Access-Control-Allow-Origin"]; headers["access-control-allow-origin"] = request.headers().origin || "*"; }
    const { text = "", encoding } = found.content;
    return route.fulfill({ status:found.status, headers, body:encoding ? Buffer.from(text, encoding) : text });
  });
  // A request answered here never reaches the network, so the browser reports no upload progress, and the page waits for that.
  await context.addInitScript(() => {
    const { send } = XMLHttpRequest.prototype;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData) this.addEventListener("load", () => this.upload.dispatchEvent(new ProgressEvent("progress", { lengthComputable:true, loaded:1, total:1 })));
      return send.call(this, body);
    };
  });
  const ours = worker => worker.url().startsWith("chrome-extension://" + id), worker = bare ? null : context.serviceWorkers().find(ours) || await context.waitForEvent("serviceworker", { predicate:ours, timeout:8000 });
  const page = context.pages()[0];
  await page.goto(home);
  return { id, context, page, worker, log, learn, home,
    publish:({ source, posting }) => postings.set(source + ":" + posting.id, posting),
    apply:message => page.evaluate(([id, message]) => chrome.runtime.sendMessage(id, message), [id, { type:"apply", ...message }]),
    close:async () => { const gone = new Promise(done => browser.once("exit", done)); await (await joined.newBrowserCDPSession()).send("Browser.close").catch(() => browser.kill()); await gone; server?.close(); rmSync(work, { recursive:true, force:true, maxRetries:8, retryDelay:120 }); } };
}
// The strip is sealed inside the page, so its words are read with the browser's own tools.
export async function strip(tab) {
  const tools = await tab.context().newCDPSession(tab), { root } = await tools.send("DOM.getDocument", { depth:-1, pierce:true });
  await tools.detach();
  const words = node => node.nodeName === "STYLE" ? [] : [node.nodeType === 3 ? node.nodeValue : "", ...[...node.children || [], ...node.shadowRoots || []].flatMap(words)].filter(Boolean);
  const html = root.children.find(({ nodeName }) => nodeName === "HTML");
  return html.children.filter(({ shadowRoots }) => shadowRoots?.[0]?.shadowRootType === "closed").flatMap(words).join(" | ");
}
export const settled = async tab => {
  // A new tab can ask for its page before we're listening. The browser tries again by itself, but only while someone's looking.
  await tab.waitForTimeout(150);
  if (await tab.evaluate(() => location.protocol === "chrome-error:")) await tab.reload();
  await tab.waitForLoadState("load");
  await tab.waitForFunction(() => document.querySelector("[data-jhm]") && !document.querySelector("html > [aria-busy]"), null, { timeout:25000, polling:100 });
};
