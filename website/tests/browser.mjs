// Every main journey, in a real browser, against the production build:
//   npm run test:browser                     the built site with a small made-up board
//   BOARD_URL=<url> npm run test:browser     any running copy, with its own jobs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { chromium } from "playwright";
import { preview } from "vite";
import { localApi } from "../scripts/local-api.mjs";
import { providers } from "../src/jobs/generation.js";
import { fixture } from "./board-fixture.mjs";
import { offlineAsset } from "./offline-assets.mjs";

const root = resolve(import.meta.dirname, "..");
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive:true });
let url = process.env.BOARD_URL, server, browser, down = false, slow = false, latest;

before(async () => {
  if (!url) {
    const { site:first } = await fixture();
    server = await preview({ root, configFile:false, appType:"mpa", logLevel:"error", preview:{ host:"127.0.0.1", port:0, open:false },
      plugins:[{ name:"made-up-board", configurePreviewServer(app) {
        app.middlewares.use((req, res, next) => {
          if (!/^\/api\/openings(?:\?part=.*)?$/.test(req.url)) return next();
          const body = (latest || first).get(req.url);
          res.statusCode = down ? 503 : body ? 200 : 404;
          res.setHeader("Content-Type", "application/json");
          if (down || !body || !slow || !req.url.includes("?")) return res.end(down || !body ? "{}" : body);
          // The whole list first, and its descriptions when `slow` ends.
          const wait = setInterval(() => { if (!slow) { clearInterval(wait); res.end(body); } }, 50);
        });
      } }, localApi()] });
    url = "http://127.0.0.1:" + server.httpServer.address().port + "/";
  }
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await server?.close(); });

// A clean visitor. Everything they ask the network for is checked: only this
// site, only reading, and never a word from the résumé.
const secret = /Riya|Sharma|98765|riya\.example/i;
async function visitor(t, { path = "", width = 1440, height = 900, allow = () => false, start, front = false, ...options } = {}) {
  const context = await browser.newContext({ timezoneId:"Asia/Kolkata", viewport:{ width, height }, acceptDownloads:true, permissions:["clipboard-read", "clipboard-write"],
    ...options });
  const page = await context.newPage(), wrong = [], parts = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => wrong.push("page error: " + error.message));
  page.on("console", message => { if (/violates.*policy/i.test(message.text())) wrong.push(message.text()); });
  context.on("request", request => {
    const target = request.url();
    if (/^(?:blob|data):/.test(target) || allow(request) || request.serviceWorker() && offlineAsset(request, url)) return;
    // Asking for descriptions says which country's, and never anything else. The file about skills is the same for everyone.
    if (/\/api\/openings\?/.test(target)) /\?part=(?:\d+|skills)&revision=[\da-f-]{36}$/.test(target) ? /part=\d/.test(target) && parts.push(+/part=(\d+)/.exec(target)[1]) : wrong.push(target);
    if (new URL(target).origin !== new URL(url).origin || request.method() !== "GET" || secret.test(decodeURIComponent(target) + JSON.stringify(request.headers()) + request.postData()))
      wrong.push(request.method() + " " + target);
  });
  await start?.(context, page);
  t.after(async () => {
    if (shots && t.passed === false) await page.screenshot({ path:join(shots, "failed " + t.name.replace(/\W+/g, " ") + ".png") }).catch(() => {});
    await context.close();
  });
  await page.goto(url + path);
  // Most journeys are about the wall of every job. It's one press away from the front page.
  if (!path && !front) await everyJob(page);
  const button = (name, within = page) => within.getByRole("button", typeof name === "string" ? { name, exact:true } : { name });
  return { context, page, wrong, parts, button, cards:page.locator(".job .job-top, .kept-cards .card-face"), paper:page.locator(".paper"), sheet:page.locator("dialog[open]").last(),
    search:page.getByLabel("Search jobs", { exact:true }), count:page.locator(".asking output"),
    // Whatever isn't on the header's one line is in its menu.
    async go(key, press = "click") {
      const line = page.locator(".head"), target = button({ saved:/^My jobs/, profile:"My profile" }[key], line).filter({ visible:true });
      if (!await target.count()) await button("More", line)[press]();
      await target[press]();
    },
    shot:name => shots && page.screenshot({ path:join(shots, name + ".png"), animations:"disabled" }) };
}

async function addResume(me, file = join(root, "tests/resumes/classic.pdf")) {
  await me.page.locator("input[type=file]").first().setInputFiles(file);
  await me.sheet.getByRole("button", { name:/save/i }).last().waitFor();
  await me.button(/^Save (?:& see matches|on this device|profile)/, me.sheet).click();
  await me.page.locator("dialog[open]").waitFor({ state:"detached" });
}
// With a résumé the front page is that person's own, and browsing has a page beside it.
async function everyJob(page) {
  const all = page.locator(".head").getByRole("button", { name:"All jobs", exact:true });
  await page.locator(".head, .front").first().waitFor();
  if (await all.count()) await all.click();
  await page.getByRole("button", { name:/^See all [\d,]+ jobs$/ }).click();
}
const ranked = async me => {
  const wall = me.page.getByRole("heading", { name:"Closest to you first." });
  await me.page.locator(".rows.mine, .welcome[data-state=goal]").or(wall).first().waitFor({ timeout:60000 });
  if (!await wall.count()) await everyJob(me.page);
  await wall.waitFor({ timeout:60000 });
};
const names = page => page.locator(".job-name > b").evaluateAll(list => list.map(item => item.textContent.replace(/\s+/g, " ")));
const text = locator => locator.innerText().then(value => value.trim());

test("typed, filtered and saved search respect stated limits while details wait", async t => {
  if (!server) return t.skip("needs the made-up board");
  const examples = [
    ["Software Engineer", "Bengaluru, India", "2 years of experience in software engineering."],
    ["Senior Software Engineer", "Bengaluru, India", "5+ years of experience in software engineering."],
    ["Software Engineer, Data", "Bengaluru, India", "Ability to work with large data sets."],
    ["Business Analyst", "Bengaluru, India", "1 year of experience in analytics."],
    ["Senior Business Analyst", "Bengaluru, India", "5+ years of experience in analytics."],
    ["Worldwide Writer", "Remote, Worldwide; Sofia, Bulgaria; Zurich, Switzerland", "2 years of experience in copywriting."],
    ["APAC Analyst (Japan, Singapore)", "Remote, APAC", "2 years of experience in analytics."],
    ["Territory Writer - Dallas, TX", "Remote, Worldwide", "2 years of experience in copywriting."],
    ["State-only Writer", "Remote, India", "2 years of experience in copywriting."],
    ["City-list Writer", "Remote, India", "2 years of experience in copywriting."],
  ];
  const { site } = await fixture(Date.now(), (rows, post) => {
    let at = 0;
    for (const [slug, list] of rows) {
      if (at >= examples.length) { rows.set(slug, []); continue; }
      const [title, location, years] = examples[at++];
      const duties = /Business Analyst/.test(title) ? ["Work with a software engineer on product reporting."] : ["Help the team make the product easier to use."];
      const limit = title === "State-only Writer" ? "<p>This role is remotely based in India (only in Maharashtra).</p>" :
        title === "City-list Writer" ? "<p>Applicants must live in Bengaluru, Delhi, Gurugram, Chennai, Mumbai or Pune.</p>" : "";
      rows.set(slug, [{ ...list[0], title, location:{ name:location }, content:post(duties, [years]) + limit }]);
    }
  });

  for (const width of [1366, 390]) {
    let allowDetail = false;
    const me = await visitor(t, { width, height:850, isMobile:width === 390, hasTouch:width === 390, serviceWorkers:"block", start:async context => {
      await context.addInitScript(() => Object.defineProperty(navigator, "connection", { value:{ saveData:true } }));
      await context.route(/\/api\/openings(?:\?|$)/, route => {
        const { pathname, search } = new URL(route.request().url());
        if (!allowDetail && /part=\d/.test(search)) return route.abort();
        const body = site.get(pathname + search);
        return route.fulfill({ contentType:"application/json", body, status:body ? 200 : 404 });
      });
    } });
    const { page, search, button, cards, paper } = me;
    const exact = title => cards.filter({ has:page.getByText(title, { exact:true }) });
    const q = "software engineer in India 2 years experience";
    const interpretation = page.getByText(/listed minimum of 2 years of experience or less/);
    await cards.first().waitFor();
    await search.fill(q);
    await interpretation.waitFor();
    assert.deepEqual(await names(page), ["Software Engineer"]);
    await search.press("Enter");
    assert.equal(await search.inputValue(), q);
    assert.deepEqual(await names(page), ["Software Engineer"]);
    assert.deepEqual(me.parts, [], "typing and submitting in data saver requests no descriptions");
    await me.shot("years-search-" + width);

    await button(/^Filters/).click();
    await button("Save search").click();
    await page.getByText("Search saved.", { exact:true }).waitFor();
    await button("Clear keywords").click();
    await button(/^Filters/).click();
    await button("Saved searches").click();
    await button(q).click();
    await interpretation.waitFor();
    assert.equal(await search.inputValue(), q);
    assert.deepEqual(await names(page), ["Software Engineer"]);

    allowDetail = true;
    await exact("Software Engineer").click();
    await button("The whole posting", paper).click();
    await paper.getByText("We build things people use every day.", { exact:true }).waitFor();
    await button("Close this job", paper).click();
    await button("Show 1 more that only mention it").click();
    await exact("Business Analyst").waitFor();
    assert.deepEqual((await names(page)).sort(), ["Business Analyst", "Software Engineer"]);
    assert.equal(me.parts.length, 1, "only the job’s public description part was requested");

    await search.fill("remote from India");
    await exact("State-only Writer").waitFor();
    assert.equal(await exact("APAC Analyst (Japan, Singapore)").count(), 0);
    await exact("Territory Writer - Dallas, TX").click();
    await paper.getByText("Check remote location", { exact:true }).first().waitFor();
    await button("Close this job", paper).click();
    await exact("Worldwide Writer").click();
    await paper.locator(".over-head p").filter({ hasText:/Remote\s*in any country/ }).waitFor();
    await paper.getByText(/Other listed locations.*Sofia.*Zurich/).waitFor();
    assert.equal(await paper.getByText("Check remote location", { exact:true }).count(), 0);
    await button("Close this job", paper).click();

    await search.fill("remote from Hyderabad or Pune");
    await page.getByText("Remote from Hyderabad or Pune.", { exact:true }).waitFor();
    const city = exact("City-list Writer"), pune = /Remote\s+in Pune \+5 cities/;
    if (width === 390) await city.locator("em").filter({ hasText:pune }).waitFor();
    await city.click();
    await paper.locator(".over-head p").filter({ hasText:pune }).waitFor();
    await paper.getByText(/Eligible locations.*Bengaluru.*Delhi.*Gurugram.*Chennai.*Mumbai.*Pune/).waitFor();
    await button("Close this job", paper).click();

    await search.fill("remote from Japan");
    await exact("APAC Analyst (Japan, Singapore)").click();
    await paper.locator(".over-head p").filter({ hasText:/Remote\s+in Japan or Singapore/ }).waitFor();
    await button("Close this job", paper).click();

    await button("Clear keywords").click();
    await button(/^Filters/).click();
    await page.getByLabel("Location", { exact:true }).fill("Bengaluru");
    await page.getByLabel("Your years of experience", { exact:true }).fill("2");
    await page.getByRole("combobox", { name:"Workplace", exact:true }).click();
    await page.getByRole("option", { name:"Remote", exact:true }).click();
    await button("Show results").click();
    await button("Remove filter: Remote from Bengaluru").waitFor();
    await exact("State-only Writer").waitFor({ state:"detached" });
    await exact("Worldwide Writer").waitFor();
    assert.equal(await exact("APAC Analyst (Japan, Singapore)").count(), 0);
    assert.deepEqual(me.wrong, [], "all traffic stayed on the local public site and carried no private data");
  }
});

test("someone browsing: search, filter, open, go back, refresh and save", async t => {
  const me = await visitor(t), { page, cards, paper, search, count, button } = me;
  await cards.nth(5).waitFor();
  await page.waitForTimeout(500);
  const all = await text(count);
  await search.fill("engineer");
  await page.waitForFunction(before => document.querySelector(".asking output").innerText !== before, all);
  assert.ok((await names(page)).length > 5);
  for (const title of await names(page)) assert.match(title, /engineer/i);
  // The heading and its number always belong to the jobs under it, even halfway through a word.
  await page.evaluate(() => {
    window.seen = new Set();
    new MutationObserver(() => seen.add(document.querySelector(".find h1").innerText)).observe(document.querySelector(".find"), { subtree:true, childList:true, characterData:true });
  });
  await search.fill("react");
  await page.waitForTimeout(400);
  assert.ok(!(await names(page)).some(title => /Recruiting/.test(title)), "react is not interact");
  const [before, after] = [[...await page.evaluate(() => [...seen])], await text(page.locator(".find h1"))];
  assert.deepEqual(before.filter(line => line.includes("react") && line !== after), [], "no other count was ever shown for these words");
  await search.fill("engineer");
  await page.waitForTimeout(400);
  const found = await text(count);
  await page.evaluate(() => scrollTo(0, 300));
  const place = await page.evaluate(() => scrollY), title = (await names(page))[3];
  await cards.nth(3).click();
  await paper.waitFor();
  assert.equal((await paper.getAttribute("aria-label")).replace(/\s+/g, " "), title);
  assert.ok(!new URL(page.url()).href.includes("job"), "the address never names the job someone is reading");
  // Every role one employer has is a press away, and Back leads to where they were.
  const employer = await text(paper.locator(".over-head b").first());
  await button("More at " + employer, paper).click();
  await button("Remove filter: " + employer).waitFor();
  await page.waitForFunction(name => [...document.querySelectorAll(".job-name > span > span:first-child")].every(item => item.innerText === name), employer, { timeout:1000 });
  await page.goBack();
  await page.waitForFunction(count => document.querySelector(".asking output").innerText === count, found);
  await paper.waitFor({ state:"detached" });
  await page.evaluate(() => scrollTo(0, 300));
  await cards.nth(3).click();
  await paper.waitFor();
  await me.shot("job");
  await page.reload();
  await paper.waitFor();
  assert.equal((await paper.getAttribute("aria-label")).replace(/\s+/g, " "), title);
  await page.goBack();
  await paper.waitFor({ state:"detached" });
  assert.equal(await search.inputValue(), "engineer");
  assert.equal(await text(count), found);
  await page.waitForFunction(y => Math.abs(scrollY - y) < 60, place);
  await cards.nth(1).focus();
  await page.keyboard.press("Enter");
  await button("Save", paper).click();
  await paper.locator('.save-job[aria-pressed="true"]').waitFor();
  await page.locator(".toast[data-shown]").waitFor();
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  await page.waitForFunction(() => document.activeElement.className === "job-top");
  await button("Clear keywords").click();
  await button("Filters").click();
  await page.getByLabel("Location", { exact:true }).fill("Chicago");
  await button("Show results").click();
  await button("Remove filter: Chicago").waitFor();
  await page.waitForFunction(before => document.querySelector(".asking output").innerText !== before, all);
  await button("Remove filter: Chicago").click();
  await page.waitForFunction(before => document.querySelector(".asking output").innerText === before, all);
  await search.fill("zzqx");
  await button("Show every job").click();
  await page.waitForFunction(before => document.querySelector(".asking output").innerText === before, all);
  await me.go("saved");
  await page.waitForFunction(() => document.querySelector(".kept h1")?.innerText === "My jobs" && document.querySelectorAll(".kept-cards .card-face").length === 1);
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".kept h1")?.innerText === "My jobs" && document.querySelectorAll(".kept-cards .card-face").length === 1);
  await cards.first().click();
  await paper.waitFor();
  await page.goBack();
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll(".job").length > 3);
  assert.deepEqual(me.wrong, []);
});

test("pointing at a job shows what matters in place, and moving on puts it back", async t => {
  const me = await visitor(t), { page, cards, paper, button } = me, tile = page.locator('.job[data-at="1"]'), more = tile.locator(".job-more");
  await cards.nth(5).waitFor();
  await me.search.fill("frontend");
  await page.waitForFunction(() => /frontend/i.test(document.querySelector(".job-name > b").textContent));
  await page.waitForTimeout(400);
  const spot = await tile.boundingBox(), named = () => tile.locator(".job-name > b").boundingBox(), before = await named(), next = await page.locator('.job[data-at="2"]').boundingBox();
  await page.mouse.move(spot.x + 90, spot.y - 60);
  await page.mouse.move(spot.x + 90, spot.y + 40, { steps:8 });
  await tile.and(page.locator("[data-on]")).waitFor();
  await more.getByText("They want").waitFor();
  assert.match(await text(more), /React/);
  assert.deepEqual([await named(), await page.locator('.job[data-at="2"]').boundingBox()], [before, next], "what was already read stays under the eye");
  // The way to its buttons stays open, and saving here opens nothing.
  await button(/^Save /, more).click();
  await page.locator(".toast[data-shown]").waitFor();
  await button(/^My jobs 1/).waitFor();
  assert.equal(await paper.count(), 0);
  await page.mouse.move(4, spot.y + 40);
  await page.waitForFunction(() => !document.querySelector("[data-on], [data-lit]"));
  // Opening it, and a menu inside it, close one at a time.
  await cards.nth(1).click();
  await paper.waitFor();
  await button("More job actions", paper).click();
  await page.keyboard.press("Escape");
  await button("Copy job link").waitFor({ state:"detached" });
  assert.equal(await paper.count(), 1, "Escape closes the menu before the job");
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  assert.deepEqual(me.wrong, []);
});

test("tiles make room for the open one, never cover each other, and never leave the pointer behind", async t => {
  const me = await visitor(t), { page, cards } = me;
  await cards.nth(5).waitFor();
  await page.waitForTimeout(700);
  const at = n => page.locator(`.job[data-at="${n}"]`), box = n => at(n).locator(".job-card").boundingBox();
  const across = await page.evaluate(() => getComputedStyle(document.querySelector(".jobs")).gridTemplateColumns.split(" ").length);
  const rest = await Promise.all([0, 1, across, 2 * across].map(box)), credits = (await page.locator(".board-links").boundingBox()).y;
  // Watch every frame while the pointer goes down a column and back.
  await page.evaluate(across => {
    window.seen = { covered:0, lost:0, frames:0 };
    let y = 0;
    addEventListener("pointermove", event => { y = event.clientY; }, true);
    (function look() {
      const open = document.querySelector(".job[data-on]"), card = open?.querySelector(".job-card").getBoundingClientRect();
      if (card) {
        seen.frames++;
        const beside = by => document.querySelector(`.job[data-at="${+open.dataset.at + by}"] .job-card`)?.getBoundingClientRect(), below = beside(across), above = beside(-across);
        seen.covered = Math.max(seen.covered, below ? card.bottom - below.top : 0, above ? above.bottom - card.top : 0);
        if (window.still && (y < card.top || y > card.bottom)) seen.lost++;
      }
      requestAnimationFrame(look);
    })();
  }, across);
  const go = async n => {
    const { x, y, width } = await box(n);
    await page.evaluate(() => { window.still = false; });
    await page.mouse.move(x + width / 2, y + 42, { steps:12 });
    await at(n).and(page.locator("[data-on]")).waitFor();
    await page.evaluate(() => { window.still = true; });
    await page.waitForTimeout(500);
  };
  await go(0);
  const open = await box(0), pushed = await box(across);
  assert.ok(open.height > rest[0].height + 80);
  assert.ok(Math.abs(pushed.y - rest[2].y - (open.height - rest[0].height)) < 1, "the one below makes exactly enough room");
  assert.deepEqual(await box(1), rest[1], "the next column stays put");
  if (server) assert.ok((await page.locator(".board-links").boundingBox()).y > credits + 80, "what stands under the last row makes room too");
  await go(across);
  assert.deepEqual(await box(0), rest[0], "the one left behind closes in its own place");
  await go(2 * across);
  await go(across);
  await go(0);
  // From the foot of the window, where the column moves up instead, one step up ends on the tile that was aimed at.
  const last = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".job")].filter(node => { const { top, bottom } = node.getBoundingClientRect(); return top < innerHeight - 60 && bottom > innerHeight - 100; }).map(node => +node.dataset.at)));
  if (last > across) {
    await go(last);
    const { y, height } = await box(last);
    assert.ok(y + height < 900 && (await box(last - across)).y < y);
    await go(last - across);
    assert.equal(await page.locator(".job[data-on]").getAttribute("data-at"), String(last - across));
  }
  await page.mouse.move(4, 4);
  await page.waitForTimeout(600);
  assert.deepEqual(await Promise.all([0, 1, across, 2 * across].map(box)), rest, "everything goes back");
  const { covered, lost, frames } = await page.evaluate(() => seen);
  assert.ok(frames > 60);
  assert.ok(covered <= 0, `one tile covered another by ${covered}px`);
  assert.equal(lost, 0, "the open card stays under the pointer");
  assert.deepEqual(me.wrong, []);
});

test("jobs that open and close while someone is reading leave the one in hand alone", async t => {
  if (!server) return t.skip("needs the made-up board");
  t.after(() => { latest = undefined; });
  const me = await visitor(t, { serviceWorkers:"block" }), { page, cards, count } = me, tile = page.locator('.job[data-at="1"]');
  await cards.nth(5).waitFor();
  await page.waitForTimeout(1500);
  const before = await names(page), total = await text(count), spot = await tile.boundingBox();
  await page.mouse.move(spot.x + 90, spot.y - 60);
  await page.mouse.move(spot.x + 90, spot.y + 40, { steps:8 });
  await page.locator('.job[data-on][data-at="1"]').waitFor();
  // The first opening of the role in hand closes, another role goes altogether, and two new ones arrive.
  latest = (await fixture(Date.now(), (rows, post) => {
    const [held, gone] = [before[1], before[4]], lists = [...rows.values()];
    const from = title => lists.filter(list => list.some(row => row.title === title)).sort((a, b) => Date.parse(b.find(row => row.title === title).first_published) - Date.parse(a.find(row => row.title === title).first_published))[0];
    from(held).splice(from(held).findIndex(row => row.title === held), 1);
    const old = from(gone);
    old.splice(0, old.length, ...old.filter(row => row.title !== gone));
    for (const [i, title] of ["Night Porter", "Harbour Pilot"].entries()) lists[i].push({ id:6000000 + i, title, location:{ name:"Oslo, Norway" }, absolute_url:"https://job-boards.greenhouse.io/" + [...rows.keys()][i] + "/jobs/" + (6000000 + i),
      first_published:new Date(Date.now() - 60000).toISOString(), content:post(["Keep watch"], ["Patience"]) });
  }, "00000000-1111-4222-8333-555555555555")).site;
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await page.waitForFunction(old => document.querySelector(".asking output").innerText !== old, total);
  const after = await names(page);
  assert.deepEqual(after.slice(-2).sort(), ["Harbour Pilot", "Night Porter"], "new jobs wait at the end");
  assert.deepEqual(after.slice(0, -2), before.filter((_, i) => i !== 4), "everything else stays where it was");
  assert.equal((await names(page))[+await page.locator(".job[data-on]").getAttribute("data-at")], before[1]);
  await page.mouse.move(4, 4);
  // They take their own places once the pointer has gone.
  await page.waitForFunction(() => !/Night Porter|Harbour Pilot/.test([...document.querySelectorAll(".job-name > b")].at(-1).textContent), null, { timeout:5000 });
  assert.deepEqual(me.wrong, []);
});

test("a résumé added from inside a job keeps that job open, and the rest is ranked behind it", async t => {
  const me = await visitor(t), { page, cards, paper, button, sheet } = me;
  await cards.nth(5).waitFor();
  const choose = async press => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press()]);
    await chooser.setFiles(join(root, "tests/resumes/classic.pdf"));
    await button(/^Save (?:& see matches|on this device|profile)/, sheet).click();
  };
  await cards.nth(3).click();
  await paper.waitFor();
  const title = await paper.getAttribute("aria-label");
  await choose(() => button(/^Add your résumé to see/, paper).click());
  await page.locator("dialog[open]").waitFor({ state:"detached" });
  await ranked(me);
  assert.equal(await paper.getAttribute("aria-label"), title);
  await paper.getByRole("button", { name:/^Add your résumé/ }).waitFor({ state:"detached" });
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  await page.waitForFunction(() => document.activeElement.closest(".jobs"));
  const other = await visitor(t);
  await other.cards.nth(5).waitFor();
  await other.cards.nth(3).click();
  await other.button("Cover letter", other.paper).click();
  const [chooser] = await Promise.all([other.page.waitForEvent("filechooser"), other.button("Upload résumé", other.sheet).click()]);
  await chooser.setFiles(join(root, "tests/resumes/classic.pdf"));
  await other.button(/^Save (?:& see matches|on this device|profile)/, other.sheet).click();
  await ranked(other);
  await other.button("Save document", other.sheet).waitFor();
  // Behind an open job the tiles hold their places. Once the person moves on, by keyboard alone, they stand as the heading says.
  await other.page.keyboard.press("Escape");
  await other.page.locator("dialog[open]").waitFor({ state:"detached" });
  await other.page.keyboard.press("Escape");
  await other.paper.waitFor({ state:"detached" });
  await other.search.focus();
  await other.page.waitForFunction(() => {
    const reach = [...document.querySelectorAll(".job")].map(item => parseFloat(item.style.getPropertyValue("--f")));
    return reach[0] > 40 && reach.every((value, i) => !i || value <= reach[i - 1]);
  });
  assert.deepEqual([...me.wrong, ...other.wrong], []);
});

test("a role in several places saves, shows and applies to the same opening", async t => {
  const me = await visitor(t), { page, cards, paper, button } = me;
  await cards.nth(5).waitFor();
  await page.waitForTimeout(1000);
  await cards.nth(1).click();
  const apply = paper.getByRole("link", { name:/^Apply/ }), first = await apply.getAttribute("href");
  await paper.getByRole("combobox", { name:"Choose a location" }).click();
  await page.getByRole("option").nth(1).click();
  await page.waitForFunction(old => document.querySelector(".paper .over-do a").href !== old, first);
  const second = await apply.getAttribute("href");
  await button("Save", paper).click();
  await paper.locator('.save-job[aria-pressed="true"]').waitFor();
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  const tile = page.locator('.job[data-at="1"]'), spot = await tile.boundingBox();
  await page.mouse.move(spot.x + 90, spot.y - 40);
  await page.mouse.move(spot.x + 90, spot.y + 40, { steps:8 });
  await tile.and(page.locator("[data-on]")).waitFor();
  assert.equal(await tile.locator(".job-more a").getAttribute("href"), second);
  assert.equal(await button(/^Unsave /, tile).count(), 1);
  assert.deepEqual(me.wrong, []);
});

test("a job that closes while someone is applying is still recorded as sent", async t => {
  if (!server) return t.skip("needs the made-up board");
  t.after(() => { latest = undefined; });
  const outside = request => /greenhouse\.io/.test(request.url());
  const me = await visitor(t, { serviceWorkers:"block", allow:outside, start:context => context.route(/greenhouse\.io/, route => route.fulfill({ contentType:"text/html", body:"<title>Their form</title>" })) }), { page, context, cards, paper, button, count } = me;
  await cards.nth(5).waitFor();
  await page.waitForTimeout(1500);
  const total = await text(count), title = (await names(page))[2];
  await cards.nth(2).click();
  const [form] = await Promise.all([context.waitForEvent("page"), paper.getByRole("link", { name:/^Apply/ }).click()]);
  await form.waitForLoadState();
  latest = (await fixture(Date.now(), rows => rows.forEach((list, slug) => rows.set(slug, list.filter(row => row.title !== title))), "00000000-1111-4222-8333-666666666666")).site;
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await page.waitForFunction(old => document.querySelector(".asking output").innerText !== old, total);
  await page.waitForTimeout(900);
  await form.close();
  await page.bringToFront();
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await button("Yes", page.locator(".did-you")).click();
  await page.locator(".toast[data-shown]").filter({ hasText:"Good luck" }).waitFor();
  await page.keyboard.press("Escape");
  await me.go("saved");
  await page.locator(".kept .lane-head h2").filter({ hasText:"Applied" }).waitFor();
  assert.match(await text(page.locator("main")), new RegExp(title));
  assert.deepEqual(me.wrong, []);
});

test("a link to a job that has closed says so, and Back still works", async t => {
  const me = await visitor(t, { path:"#job/" + encodeURIComponent("greenhouse:nobody:1") }), { page, cards, paper } = me;
  await page.locator(".toast[data-shown]").filter({ hasText:"That job has closed" }).waitFor();
  assert.equal(new URL(page.url()).hash, "#find");
  await everyJob(page);
  await cards.nth(2).click();
  await paper.waitFor();
  await page.goBack();
  await paper.waitFor({ state:"detached" });
  assert.ok(await cards.count() > 5);
  assert.deepEqual(me.wrong, []);
});

test("the keyboard reaches every job, and shows the same as pointing", async t => {
  const me = await visitor(t), { page, cards, paper } = me, at = () => page.evaluate(() => +document.activeElement.closest(".job")?.dataset.at);
  await cards.nth(5).waitFor();
  await me.search.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.className === "job-top");
  assert.equal(await at(), 0);
  await page.keyboard.press("ArrowRight");
  await page.locator('.job[data-at="1"][data-on] .job-more').waitFor();
  const across = await page.evaluate(() => getComputedStyle(document.querySelector(".jobs")).gridTemplateColumns.split(" ").length);
  await page.keyboard.press("ArrowDown");
  assert.equal(await at(), 1 + across);
  assert.equal(await page.locator("[data-on]").count(), 1);
  await page.keyboard.press("Enter");
  await paper.waitFor();
  assert.ok(await page.evaluate(() => document.querySelector(".over").contains(document.activeElement)), "the opened job has the focus");
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  assert.equal(await at(), 1 + across, "and gives it back");
  assert.equal(await page.locator('.job-top[tabindex="0"]').count(), 1, "the jobs are one stop on the way to the rest");
  assert.deepEqual(me.wrong, []);
});

test("someone back from an employer's page is asked once whether they sent it", async t => {
  const outside = request => /greenhouse\.io/.test(request.url());
  const me = await visitor(t, { allow:outside, start:context => context.route(/greenhouse\.io/, route => route.fulfill({ contentType:"text/html", body:"<title>Their form</title>" })) }), { page, context, cards, paper, button } = me;
  await cards.first().waitFor();
  await cards.first().click();
  const asked = page.locator(".did-you"), send = async () => {
    const [form] = await Promise.all([context.waitForEvent("page"), paper.getByRole("link", { name:/^Apply/ }).click()]);
    await form.waitForLoadState();
    assert.equal(await asked.count(), 0, "nobody is asked before they come back");
    await page.waitForTimeout(900);
    await form.close();
    await page.bringToFront();
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await asked.waitFor();
  };
  await send();
  await button("No", asked).click();
  await asked.waitFor({ state:"detached" });
  assert.equal(await button(/^My jobs 1/).count(), 0, "no keeps nothing");
  await send();
  await button("Yes", asked).click();
  await page.locator(".toast[data-shown]").filter({ hasText:"Good luck" }).waitFor();
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  await page.locator(".job-top small").filter({ hasText:"Sent" }).waitFor();
  await me.go("saved");
  await page.locator(".kept .lane-head h2").filter({ hasText:"Applied" }).waitFor();
  assert.deepEqual(me.wrong, []);
});

test("the board is usable before every description has arrived", async t => {
  if (!server) return t.skip("needs the made-up board");
  t.after(() => { slow = false; latest = undefined; });
  slow = true;
  const me = await visitor(t), { page, cards, paper } = me;
  await cards.nth(5).waitFor();
  const title = (await names(page))[0];
  await cards.first().click();
  await me.button("Save", paper).click();
  await page.keyboard.press("Escape");
  await me.search.fill("nurse");
  await page.waitForFunction(() => { const roles = [...document.querySelectorAll(".job-name > b")]; return roles.length && roles.every(title => /nurse/i.test(title.textContent)); });
  await cards.first().click();
  await paper.waitFor();
  await me.button("The whole posting", paper).click();
  slow = false;
  await paper.getByText(/Care for patients/).waitFor();
  await page.goBack();
  assert.equal(await me.search.inputValue(), "nurse");
  await me.go("saved");
  await page.waitForFunction(() => document.querySelector(".kept h1")?.innerText === "My jobs" && document.querySelectorAll(".kept-cards .card-face").length === 1);
  // It was saved before its words were here. They are in the saved copy all the same, for the day the employer closes it.
  await page.waitForTimeout(500);
  latest = (await fixture(Date.now(), rows => rows.forEach((list, slug) => rows.set(slug, list.filter(row => row.title !== title))), "00000000-1111-4222-8333-777777777777")).site;
  await page.reload();
  await cards.first().click();
  await page.getByText(/Here is the copy you saved/).waitFor();
  // We only know that it left our list, so the way to the employer's own page stays.
  assert.match(await page.getByRole("link", { name:/^Check it at/ }).getAttribute("href"), /^https:\/\//);
  await page.getByText("We build things people use every day.").waitFor();
  assert.deepEqual(me.wrong, []);
});

test("someone in India reads what is open to them, and the rest of the world when they reach for it", async t => {
  if (!server) return t.skip("needs the made-up board");
  const settle = page => page.waitForTimeout(900);
  // Nurses and salespeople are only wanted abroad.
  t.after(() => { latest = undefined; });
  latest = (await fixture(Date.now(), rows => rows.forEach((list, slug) => rows.set(slug, list.filter(row => !/India/.test(row.location.name) || !/Nurse|Account/.test(row.title)))), "00000000-1111-4222-8333-888888888888")).site;
  const me = await visitor(t, { width:390, height:420, front:true }), { page, cards, paper } = me;
  await page.locator(".front .card").first().waitFor();
  await settle(page);
  assert.equal(me.parts.length, 1, "only one country is downloaded, not " + me.parts);
  await everyJob(page);
  await cards.nth(5).waitFor();
  assert.match(await text(page.locator('.job[data-at="0"] em')), /India|Bengaluru|Mumbai/);
  assert.match(await text(page.locator(".find .sub")), /The ones you can take from India come first/);
  // Further down are jobs somewhere else. The list says what they ask for, and the posting comes when one is opened.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await settle(page);
  assert.equal(me.parts.length, 1, "looking at a job abroad downloads nothing");
  await cards.last().click();
  await paper.getByText("They want").waitFor();
  await me.button("The whole posting", paper).click();
  await paper.getByText("We build things people use every day.").waitFor();
  assert.equal(me.parts.length, 2);
  assert.equal(new Set(me.parts).size, me.parts.length, "nothing is downloaded twice");
  assert.deepEqual(me.wrong, []);

  // A search looks through every posting, so it brings them all.
  const other = await visitor(t, { width:390, height:420, front:true });
  await other.page.locator(".front .card").first().waitFor();
  await settle(other.page);
  assert.equal(other.parts.length, 1);
  await other.search.click();
  await settle(other.page);
  assert.equal(other.parts.length, 3);

  // With data saver on, a posting comes only when someone opens it.
  const careful = await visitor(t, { front:true, width:390, height:420, start:context => context.addInitScript(() => Object.defineProperty(navigator, "connection", { value:{ saveData:true } })) });
  await careful.page.locator(".front .card").first().waitFor();
  await careful.search.fill("frontend");
  await settle(careful.page);
  assert.ok((await names(careful.page)).every(title => /frontend/i.test(title)));
  assert.equal(careful.parts.length, 0, "nothing they didn’t open: " + careful.parts);
  await careful.cards.first().click();
  await careful.button("The whole posting", careful.paper).click();
  await careful.paper.locator(".posting").waitFor();
  assert.equal(careful.parts.length, 1);

  // What someone keeps from its card includes the posting. A new day's list brings the open job's again.
  const keeper = await visitor(t, { front:true });
  await keeper.page.locator(".front .card").first().waitFor();
  await settle(keeper.page);
  await everyJob(keeper.page);
  await keeper.cards.nth(5).waitFor();
  await keeper.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await keeper.cards.last().hover();
  await keeper.page.locator(".job[data-on]").getByRole("button", { name:/^Save/ }).click();
  await settle(keeper.page);
  assert.equal(keeper.parts.length, 2, "the posting of a saved job wasn’t kept");
  await keeper.cards.last().click();
  await keeper.button("The whole posting", keeper.paper).click();
  await keeper.paper.locator(".posting").waitFor();
  latest = (await fixture(Date.now(), undefined, "00000000-1111-4222-8333-999999999999")).site;
  await keeper.page.evaluate(() => dispatchEvent(new Event("online")));
  await keeper.page.getByText("Showing the latest collection.").waitFor();
  await settle(keeper.page);
  await keeper.paper.locator(".posting").waitFor({ timeout:5000 });
  assert.deepEqual(keeper.wrong, []);
});

test("when descriptions don’t arrive every job is still listed, and opening one tries again", async t => {
  if (!server) return t.skip("needs the made-up board");
  let broken = true;
  const me = await visitor(t, { start:context => context.route(/openings\?part=/, route => broken ? route.fulfill({ status:503, body:"" }) : route.fallback()) }), { page, cards, paper } = me;
  await cards.nth(5).waitFor();
  await page.waitForTimeout(500);
  // The list already says what it asks for. Only the posting itself is missing.
  await cards.first().click();
  await paper.getByRole("heading", { name:"They want" }).waitFor();
  await me.button("The whole posting", paper).click();
  await paper.getByText("It didn’t load. Close this job and open it again to retry.").waitFor();
  assert.ok(await me.button(/^Apply/, paper).or(paper.getByRole("link", { name:/^Apply/ })).count());
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  broken = false;
  await cards.first().click();
  await me.button("The whole posting", paper).click();
  await paper.locator(".posting").waitFor();
  assert.deepEqual(me.wrong, []);
});

test("a job whose posting is not among the ones that came says where to read it", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { start:context => context.route(/openings\?part=\d/, async route => {
    const lines = (await (await route.fetch()).text()).split("\n");
    await route.fulfill({ contentType:"application/json", body:[lines[0], ...lines.slice(-2)].join("\n") });
  }) }), { page, cards, paper } = me;
  await cards.nth(5).waitFor();
  await cards.first().click();
  await me.button("The whole posting", paper).click();
  await paper.getByText(/^It didn’t load\. It’s on .+’s own page\.$/).waitFor();
  assert.deepEqual(me.wrong, []);
});

test("a posting splits into duties and qualifications", async t => {
  const me = await visitor(t), { page, cards, paper } = me;
  await me.search.fill("engineer");
  await page.waitForTimeout(500);
  await cards.first().click();
  await paper.waitFor();
  await me.button("The whole posting", paper).click();
  const tabs = paper.getByRole("group", { name:"Job description" });
  if (!await tabs.count()) return t.skip("the first engineer posting on this board has no headings");
  const whole = (await text(paper.locator(".posting"))).length;
  await tabs.getByRole("button", { name:/^Qualifications/ }).click();
  const part = await text(paper.locator(".posting"));
  // Selecting some of it, and letting go outside the card, isn't a press outside.
  const line = await paper.locator(".posting li, .posting p").first().boundingBox();
  await page.mouse.move(line.x + 30, line.y + 8);
  await page.mouse.down();
  await page.mouse.move(40, line.y + 60, { steps:5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await paper.count(), 1);
  assert.ok(part.length && part.length < whole);
  assert.doesNotMatch(part, /Paid leave|Benefits/);
  assert.deepEqual(me.wrong, []);
});

test("someone with a résumé: matches, every document, exports, edits and offline", async t => {
  const me = await visitor(t), { page, context, cards, paper, button } = me;
  await cards.first().waitFor();
  await addResume(me);
  await ranked(me);
  await page.waitForFunction(() => !/refining/i.test(document.body.innerText), null, { timeout:120000 });
  await me.shot("matches");
  const reach = await page.locator(".job").evaluateAll(list => list.map(item => parseFloat(item.style.getPropertyValue("--f"))));
  assert.ok(reach[0] > 60 && reach.every((value, i) => !i || value <= reach[i - 1]), "the closest job comes first, with the most colour: " + reach);
  await cards.first().click();
  await paper.getByRole("heading", { name:/^You have/ }).waitFor();
  await button("React", paper).click();
  assert.match(await text(paper.locator(".over-proof")), /React/, "their own words, where they said it");
  const company = await text(paper.locator(".over-head b").first());
  const title = (await paper.getAttribute("aria-label")).trim();
  assert.match(title, /front.?end|full.?stack|software|engineer/i);
  const writer = page.locator(".writer"), draft = page.locator('.writer [name="text"]');
  for (const kind of ["Résumé", "CV", "Cover letter", "Cold email", "X DM"]) {
    await button(kind, paper).click();
    await writer.waitFor();
    const words = await draft.inputValue();
    assert.ok(words.length > 80, kind + " is not empty");
    if (kind !== "X DM") assert.match(words, /Riya/, kind);
    if (/letter|email|DM/.test(kind)) assert.ok(words.includes(company), kind + " names the employer");
    assert.doesNotMatch(words, /undefined|null|\[object|NaN|\{\{/, kind);
    if (kind === "X DM") assert.ok([...words].length <= 280);
    if (kind === "Résumé") {
      const [pdf] = await Promise.all([page.waitForEvent("download"), button("Download PDF").click()]);
      assert.equal((await readFile(await pdf.path())).subarray(0, 5).toString(), "%PDF-");
      const [word] = await Promise.all([page.waitForEvent("download"), button("Word file").click()]);
      assert.match(strFromU8(unzipSync(await readFile(await word.path()))["word/document.xml"]), /Riya Sharma/);
      await button("Copy text").click();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Riya Sharma/);
    }
    if (kind === "Cold email") {
      assert.ok((await page.getByLabel("Subject", { exact:true }).inputValue()).length > 8);
      await button("Edit draft").click();
      await draft.fill(words + "\n\nMy own closing line.");
      await button("Close", writer).click();
      await button("Keep editing").click();
      assert.match(await draft.inputValue(), /My own closing line\.$/, "their own edits are never dropped without asking");
      await button("Save document").click();
    } else await button("Close").click();
    await writer.waitFor({ state:"detached" });
  }
  await page.waitForFunction(() => new Promise(done => {
    const line = new MessageChannel();
    line.port1.onmessage = ({ data }) => done(data.pageReady && data.appReady);
    navigator.serviceWorker.controller?.postMessage("webtest-offline-status", [line.port2]);
    setTimeout(() => done(false), 1500);
  }), null, { timeout:120000, polling:1000 });
  await context.setOffline(true);
  await page.reload();
  await paper.waitFor();
  assert.equal((await paper.getAttribute("aria-label")).trim(), title);
  await button(/^Cold email/, paper).first().click();
  assert.match(await draft.inputValue(), /My own closing line\.$/);
  await button("Close").click();
  await page.goBack();
  await ranked(me);
  await me.go("profile");
  await page.getByRole("textbox", { name:"Your name" }).waitFor();
  assert.ok(await page.evaluate(() => document.fonts.load('400 30px "Young Serif"').then(found => found.length > 0)), "the profile keeps its lettering offline");
  assert.deepEqual(me.wrong, []);
});

test("Word, text and JSON résumés import, and an unreadable file says so", async t => {
  const { wordDocument } = await import("../src/jobs/word.js");
  const plain = await readFile(join(root, "tests/resumes/nurse.txt"), "utf8");
  const files = [
    { name:"nurse.txt", mimeType:"text/plain", buffer:Buffer.from(plain), goal:/nurse/i },
    { name:"nurse.docx", mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer:Buffer.from(wordDocument(plain.split("\n").map(text => ({ text, type:"text" })))), goal:/nurse/i },
    { name:"dev.json", mimeType:"application/json", goal:/Backend Engineer/, buffer:Buffer.from(JSON.stringify({ basics:{ name:"Riya Sharma", label:"Backend Engineer", location:{ city:"Pune" } },
      work:[{ position:"Backend Engineer", name:"Acme", startDate:"2021-02", highlights:["Ran payment services in Go"] }], skills:[{ name:"Go" }, { name:"PostgreSQL" }] })) }];
  for (const { goal, ...file } of files) {
    const me = await visitor(t);
    await me.cards.first().waitFor();
    await me.page.locator("input[type=file]").first().setInputFiles(file);
    await me.sheet.getByRole("textbox", { name:"Your name" }).waitFor();
    assert.match(await me.sheet.locator('input[name="goal"]').inputValue(), goal, file.name);
    assert.ok((await me.sheet.getByRole("textbox", { name:"Your name" }).inputValue()).length > 3, file.name);
    assert.deepEqual(me.wrong, []);
  }
  const me = await visitor(t);
  await me.cards.first().waitFor();
  await me.page.locator("input[type=file]").first().setInputFiles({ name:"broken.pdf", mimeType:"application/pdf", buffer:Buffer.from("not a pdf") });
  await me.page.getByRole("alert").first().waitFor();
  // Nobody is stuck with a file we can't read.
  await me.button("Type it in instead").click();
  await me.page.getByRole("dialog", { name:"Create my profile" }).waitFor();
});

test("matching still works without the file about skills, without workers and with a list that doesn’t say what jobs ask for", async t => {
  if (server) t.after(() => { latest = undefined; });
  for (const missing of ["skills", "worker", ...server ? ["facts"] : []]) {
    if (missing === "facts") latest = (await fixture(Date.now(), undefined, "00000000-1111-4222-8333-666666666666", false)).site;
    const me = await visitor(t, { serviceWorkers:"block", start:async (context, page) => missing === "skills" ? context.route(/part=skills/, route => route.abort()) :
      missing === "worker" && page.addInitScript(() => { window.Worker = class { constructor() { throw Error("Unavailable"); } }; }) });
    await me.cards.first().waitFor();
    await addResume(me, join(root, "tests/resumes/developer.txt"));
    await ranked(me);
    assert.ok(await me.page.locator(".jobs[data-fits]").count(), missing);
    assert.deepEqual(me.wrong, []);
  }
});

test("an API key stays in the tab, and only a reviewed request reaches the provider", async t => {
  const calls = [], key = "made-up-key-for-this-test";
  const me = await visitor(t, { serviceWorkers:"block", allow:request => Object.values(providers).some(provider => provider.url === request.url()),
    start:context => context.route(Object.values(providers).map(provider => provider.url)[0].replace(/^(https:\/\/[^/]+).*/, "$1/**"), async route => {
      const headers = { "access-control-allow-origin":"*", "access-control-allow-headers":"*" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status:204, headers });
      calls.push(route.request());
      return route.fulfill(calls.length === 1 ? { status:401, headers, json:{ error:"rejected" } } :
        { headers, json:{ choices:[{ finish_reason:"stop", message:{ content:"A rewritten draft." } }], content:[{ type:"text", text:"A rewritten draft." }], stop_reason:"end_turn" } });
    }) });
  await me.cards.first().waitFor();
  await addResume(me);
  await ranked(me);
  await me.cards.first().click();
  await me.button("Cover letter", me.paper).click();
  await me.button("Use my API key").click();
  await me.page.getByLabel("API key", { exact:true }).fill(key);
  await me.button("Use in this tab").click();
  const draft = me.page.locator('.writer [name="text"]'), before = await draft.inputValue();
  await me.button("Review AI request").click();
  const request = await me.page.getByLabel(/^Text to send/).inputValue();
  assert.doesNotMatch(request, secret, "names and contact details are hidden from the provider");
  assert.deepEqual(calls.map(call => call.url()), [], "nothing is sent before a review");
  await me.button(/^Send to/).click();
  await me.page.getByText(/rejected this key/).waitFor();
  assert.equal(await draft.inputValue(), before);
  await me.button(/^Send to/).click();
  await me.button("Use suggestion").click();
  assert.equal(await draft.inputValue(), "A rewritten draft.");
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => !secret.test(call.postData())), "the request carries no name or contact detail");
  const stored = await me.page.evaluate(async () => {
    const db = await new Promise(done => { const open = indexedDB.open("justhireme.webtest"); open.onsuccess = () => done(open.result); });
    const rows = await new Promise(done => { const all = db.transaction("notebook").objectStore("notebook").getAll(); all.onsuccess = () => done(all.result); });
    db.close();
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, rows], (_, value) => value instanceof Map ? [...value] : value);
  });
  assert.ok(stored.includes("Riya") && !stored.includes(key), "the profile is stored and the key is not");
  assert.deepEqual(me.wrong, []);
});

test("notes, follow-ups, drafts, searches and the original résumé survive a restart", async t => {
  const me = await visitor(t), { page, cards, paper, button } = me, file = join(root, "tests/resumes/classic.pdf");
  await cards.first().waitFor();
  await addResume(me, file);
  await ranked(me);
  await cards.first().click();
  const title = (await paper.getAttribute("aria-label")).trim();
  await button("More job actions", paper).evaluate(menu => menu.scrollIntoView({ block:"end" }));
  await button("More job actions", paper).click();
  const choice = await button("Copy job link").boundingBox();
  assert.ok(choice.y > 0 && choice.y + choice.height <= 900, "a menu at the foot of the window opens upwards");
  // Notes are written beside the job in My jobs, and kept as they're typed.
  await button("Notes and follow-up").click();
  await page.getByRole("textbox", { name:"Notes" }).fill("Ask about the team");
  await page.locator(".progress [role=status]").filter({ hasText:"Saved" }).waitFor();
  await page.getByLabel("Follow up on").fill("2030-12-21");
  await button("Applied", page.locator(".stages")).click();
  await page.locator(".progress [role=status]").filter({ hasText:"Saved" }).waitFor();
  // Back leads to the job, still open, and Escape to the board.
  await page.goBack();
  await paper.waitFor();
  assert.equal(await page.getByRole("textbox", { name:"Notes" }).count(), 0);
  await page.keyboard.press("Escape");
  await paper.waitFor({ state:"detached" });
  await me.search.fill("engineer");
  await button("Filters").click();
  await button("Save search").click();
  await page.waitForTimeout(400);
  await page.reload();
  await cards.first().waitFor();
  await me.go("saved");
  await page.locator(".kept .lane-head h2").filter({ hasText:"Applied" }).waitFor();
  await cards.filter({ hasText:title }).first().click();
  assert.equal(await page.getByRole("textbox", { name:"Notes" }).inputValue(), "Ask about the team");
  assert.equal(await page.getByLabel("Follow up on").inputValue(), "2030-12-21");
  await button("Applied", page.locator(".stages")).and(page.locator("[aria-pressed=true]")).waitFor();
  // What the site says back has to be readable, not only present.
  await button("Remove from My jobs").click();
  await button("Remove").click();
  const toast = page.locator(".toast[data-shown]");
  await toast.waitFor();
  assert.notEqual(await toast.evaluate(node => getComputedStyle(node).color), await toast.evaluate(node => getComputedStyle(node).backgroundColor));
  await page.goBack().catch(() => {});
  await page.locator(".head .brand").click();
  await cards.nth(2).waitFor();
  await button("All jobs").click();
  await button(/^Filters/).click();
  await button("Saved searches").click();
  await page.locator(".saved-search").filter({ hasText:/engineer/i }).first().waitFor();
  await button("Close").click();
  await me.go("profile");
  const [copy] = await Promise.all([page.waitForEvent("download"), button(/^Download original/).first().click()]);
  assert.deepEqual(await readFile(await copy.path()), await readFile(file));
  assert.deepEqual(me.wrong, []);
});

const line = (page, name, exact = true) => page.locator(".cv").last().getByRole("textbox", { name, exact });
const settledName = (page, name) => page.waitForFunction(name => document.querySelector(".cv h1 textarea")?.value === name, name);
const settledIn = page => page.locator(".kept").getByText("Saved", { exact:true }).waitFor();

test("Pay currency follows the device, keeps the posted range and remembers a manual choice", async t => {
  const { site, jobs } = await fixture();
  const job = jobs.find(item => item.pay?.includes("$120,000"));
  const feed = JSON.parse(site.get("/api/openings"));
  feed.exchange = { date:new Date().toISOString().slice(0,10), rates:{ INR:80 } };
  site.set("/api/openings", JSON.stringify(feed));
  const me = await visitor(t, { path:"#job/" + encodeURIComponent(job.id), width:390, isMobile:true, hasTouch:true,
    start:context => context.route(url + "api/openings*", route => {
      const { pathname, search } = new URL(route.request().url());
      return route.fulfill({ contentType:"application/json", body:site.get(pathname + search) });
    }) });
  const { page, button, paper } = me;
  await paper.getByText("≈₹96–120L", { exact:true }).waitFor();
  assert.ok((await paper.locator(".pay-note").innerText()).includes(job.pay));
  await button("Close this job", paper).click();
  await paper.waitFor({ state:"detached" });
  await button("More", page.locator(".head")).click();
  await button("Settings", page.locator(".head")).click();
  const picker = page.getByRole("combobox", { name:"Pay currency" });
  await picker.click();
  await page.getByRole("option", { name:/^USD/ }).click();
  await page.reload();
  assert.match(await picker.innerText(), /USD/);
  await page.goto(url + "#job/" + encodeURIComponent(job.id));
  await paper.getByText("$120–150k", { exact:true }).waitFor();
  assert.equal(await paper.locator(".pay-note").count(), 0);
  await button("Close this job", paper).click();
  await paper.waitFor({ state:"detached" });
  await page.setViewportSize({ width:320, height:720 });
  await everyJob(page);
  const pay = page.locator(".job-top .pay-scrap").first();
  await pay.waitFor();
  assert.equal(await pay.innerText(), "$120–150k");
  assert.ok(await pay.evaluate(node => node.getBoundingClientRect().right <= node.closest(".job-card").querySelector("a").getBoundingClientRect().left));
  assert.deepEqual(me.wrong, []);
});

test("Profile and How it works share the home panel and heading on desktop and mobile", async t => {
  const me = await visitor(t, { front:true, reducedMotion:"reduce" }), { page } = me;
  async function appearance(panel, title) {
    const styles = [];
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height:844 });
      styles.push(await page.locator(panel).evaluate(async (node, title) => {
        await Promise.all(node.getAnimations().map(animation => animation.finished));
        const panel = getComputedStyle(node), heading = getComputedStyle(node.querySelector(title));
        const { left, width } = node.getBoundingClientRect();
        return [left, width, panel.backgroundColor, panel.borderRadius, heading.fontFamily, heading.fontSize, heading.color];
      }, title));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), panel + " fits at " + width);
    }
    return styles;
  }
  const home = await appearance(".welcome", ".say h1");
  await me.go("profile");
  assert.deepEqual(await appearance(".cv-start .welcome", ".say h1"), home);
  await addResume(me, join(root, "tests/resumes/developer.txt"));
  assert.deepEqual(await appearance(".cv-desk", ".cv-title"), home);
  await page.goto(url + "how-it-works/");
  assert.deepEqual(await appearance(".how-intro", "h1"), home);
  assert.deepEqual(me.wrong, []);
});

test("How it works leads from the profile menu to the same four steps and current controls", async t => {
  const me = await visitor(t, { path:"#profile", width:320, isMobile:true, hasTouch:true });
  const { page, button } = me;
  await button("Add your résumé").waitFor();
  await button("More", page.locator(".head")).click();
  await button("How it works").click();
  const guide = page.getByRole("dialog", { name:"How it works" });
  const steps = await guide.locator("li h3").allTextContents();
  assert.equal(steps.length, 4);
  await guide.getByRole("link", { name:"Full guide and example" }).click();
  await page.locator(".how figure").waitFor();
  assert.deepEqual(await page.locator(".how li h2").allTextContents(), steps);
  assert.equal(await page.locator('.how a[href="/#saved"]').count(), 1);
  assert.doesNotMatch(await page.locator("main").innerText(), /Pipeline/);
  await page.locator('.how a[href="/#tools"]').click();
  await page.getByRole("combobox", { name:"Pay currency" }).waitFor();
  await page.setViewportSize({ width:1024, height:768 });
  await button("My profile", page.locator(".head")).tap();
  await button("Add your résumé").waitFor();
  assert.deepEqual(me.wrong, []);
});

test("My profile is one page: fix a line where it stands, add a job, take one off, and undo", async t => {
  const me = await visitor(t, { path:"#profile" }), { page, button } = me, work = page.getByRole("region", { name:"Work", exact:true });
  const said = () => work.getByRole("textbox").evaluateAll(list => list.map(box => box.value));
  await button("Add your résumé").waitFor();
  await addResume(me, join(root, "tests/resumes/developer.txt"));
  const before = await said();
  await line(page, "Line 1 of Frontend Engineer").fill("Built a tracking map in Python for 900 drivers.");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Line 2 of Frontend Engineer", "Enter opens the next line");
  await page.keyboard.type("Ran the launch.");
  await page.keyboard.press("Tab");
  await settledIn(page);
  await page.reload();
  await line(page, "Line 2 of Frontend Engineer").waitFor();
  const at = before.findIndex(text => /^Built a shipment/.test(text)), wanted = before.slice();
  wanted.splice(at, 1, "Built a tracking map in Python for 900 drivers.", "Ran the launch.");
  assert.deepEqual(await said(), wanted, "nothing else moved");
  await me.shot("profile");
  await button("Add a job").click();
  await page.keyboard.type("Barista");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Blue Tokai, Goa");
  await work.getByRole("textbox", { name:"Dates" }).first().fill("june 2024 to now");
  await page.keyboard.press("Tab");
  await settledIn(page);
  await page.reload();
  await work.waitFor();
  assert.deepEqual((await said()).slice(0, 3), ["Barista", "Blue Tokai, Goa", "Jun 2024 – Present"]);
  await work.locator("article").first().hover();
  await button("Remove Barista").click();
  assert.deepEqual(await said(), wanted);
  await button("Undo").click();
  await page.getByText("Put back").waitFor();
  assert.equal((await said())[0], "Barista");
  assert.deepEqual(me.wrong, []);
});

test("Profile pairs the work on the résumé with a responsibility and opens that exact job", async t => {
  const me = await visitor(t, { path:"#profile" }), { page, button, paper } = me;
  const example = page.locator(".work-example"), sentence = "Built sales dashboards in Power BI using SQL.";
  await button("Add your résumé").waitFor();
  await addResume(me, { name:"analyst.txt", mimeType:"text/plain", buffer:Buffer.from(
    "Riya Sharma\nData Analyst\nBengaluru, India\n\nEXPERIENCE\nData Analyst, Hill Farm, Jan 2022 - Present\n• " + sentence + "\n\nSKILLS\nSQL, Power BI, Excel") });
  const toggle = button(/^Show [0-9]+ work match/);
  await toggle.waitFor();
  const resume = button("Résumé", page.getByRole("group", { name:"Résumé views" }));
  assert.equal(await resume.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".cv-desk aside, .work-example, .cv .ink, .cv-counts").count(), 0);
  await toggle.click();
  await example.getByText(/Build dashboards in Tableau/).waitFor();
  const point = page.locator(".cv li:has(.work-example) textarea");
  assert.equal(await point.inputValue(), sentence);
  assert.equal(await page.locator(".cv .ink").getAttribute("data-t"), sentence);
  assert.match(await example.innerText(), /Power BI experience may help.*doesn’t list Tableau/);
  await resume.click();
  assert.equal(await example.count(), 0);
  await toggle.click();
  const employer = (await page.locator(".work-link[aria-expanded=true]").innerText()).split(" · ")[0];
  await button("View job", example).click();
  await paper.locator(".match-story").getByText(/Build dashboards in Tableau/).waitFor();
  assert.ok((await paper.innerText()).includes(employer));
  assert.ok((await paper.locator(".match-story").innerText()).includes(sentence));
  await button("Close this job", paper).click();
  await me.go("profile");
  await toggle.click();
  await example.getByText(/Build dashboards in Tableau/).waitFor();
  await point.fill("Reviewed monthly spending and prepared budgets.");
  await page.keyboard.press("Tab");
  await example.waitFor({ state:"detached" });
  await page.locator(".cv-actions [role=status]").waitFor({ state:"detached" });
  assert.equal(await page.locator(".work-link").count(), 0);
  assert.equal(await example.count(), 0, "an edited sentence cannot keep its old comparison");
  assert.deepEqual(me.wrong, []);
});

test("the résumé is marked where jobs ask for what is written on it, and the marks follow what is typed", async t => {
  const me = await visitor(t, { path:"#profile" }), { page, button } = me, asks = page.locator(".asks button.tag");
  await button("Add your résumé").waitFor();
  await addResume(me, join(root, "tests/resumes/developer.txt"));
  const place = () => page.locator(".cv-actions .pill").evaluate(node => Math.round(node.getBoundingClientRect().top)), before = await place();
  await button("Skill demand and gaps").waitFor({ timeout:90000 });
  assert.equal(await place(), before, "the comparison arrives without moving the upload button");
  await page.evaluate(() => scrollTo(0, 640));
  await button("Skill demand and gaps").click();
  await asks.first().waitFor();
  assert.ok(await asks.first().evaluate(node => {
    const { top, bottom } = node.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  }), "the first skill is in view from lower down the résumé");
  assert.equal(await place(), before, "the upload button returns to its original position");
  const names = await asks.locator("b").allTextContents(), most = await asks.evaluateAll(list => list.map(tag => Number(tag.textContent.match(/([\d,]+) jobs?$/)[1].replace(/,/g, ""))));
  assert.ok(names.length > 1 && names.length <= 5 && most.every((n, i) => n > 0 && (!i || n <= most[i - 1])), names + " " + most);
  // Every skill in the list is marked somewhere on it, in its own colour.
  for (let i = 0; i < names.length; i++) assert.ok(await page.locator(".cv .ink.m" + i).count(), names[i] + " is not marked");
  const written = names.map(name => name.toLowerCase()), missing = await page.locator(".gaps .tag b").allTextContents();
  assert.ok(missing.length && missing.every(name => !written.includes(name.toLowerCase())));
  // The words under the marks are not in the page twice.
  assert.equal(await page.locator(".under").evaluateAll(list => list.map(node => node.textContent).join("")), "");
  // A mark appears under a word as it is typed, and goes with it.
  const box = line(page, "About you"), strokes = page.locator(".cv .intro .ink.m0"), had = await strokes.count(), intro = await box.inputValue();
  await box.fill(intro + " I like " + names[0] + ".");
  assert.equal(await strokes.count(), had + 1);
  await box.fill(intro);
  assert.equal(await strokes.count(), had);
  // Holding a skill leaves only its own marks. Pressing the page lets go.
  await asks.nth(1).click();
  await page.mouse.move(0, 0);
  const seen = () => page.locator(".cv .ink").evaluateAll(list => Promise.all(list.map(async ink => { await Promise.all(ink.getAnimations().map(a => a.finished.catch(() => {}))); return getComputedStyle(ink).backgroundColor === "rgba(0, 0, 0, 0)" ? null : ink.className.match(/m\d/)[0]; })));
  assert.deepEqual([...new Set((await seen()).filter(Boolean))], ["m1"]);
  await page.locator(".cv-sheet").click({ position:{ x:8, y:8 } });
  assert.equal((await seen()).includes(null), false);
  await page.locator(".gaps button").first().click();
  await page.getByRole("heading", { name:"Skill gaps" }).waitFor();
  assert.deepEqual(me.wrong, []);
});

test("skills are one line of names: typing adds one, and taking it out takes it off", async t => {
  const me = await visitor(t, { path:"#profile" }), { page } = me, skills = line(page, "Your skills");
  await page.getByRole("button", { name:"Add your résumé" }).waitFor();
  await addResume(me, join(root, "tests/resumes/developer.txt"));
  const had = await skills.inputValue();
  await skills.fill(had + ",welding ,  " + had.split(", ")[0].toLowerCase());
  await page.keyboard.press("Enter");
  await settledIn(page);
  const now = await skills.inputValue();
  assert.equal(now.split(", ").length, had.split(", ").length + 1, "one name is new, and one was there already");
  assert.ok(now.includes("welding"));
  await page.reload();
  await skills.waitFor();
  assert.equal(await skills.inputValue(), now);
  await skills.fill(Array.from({ length:70 }, (_, i) => "Skill " + i).join(", "));
  await page.keyboard.press("Enter");
  await page.getByRole("alert").filter({ hasText:"all the skills we can keep" }).waitFor();
  await page.reload();
  await skills.waitFor();
  assert.equal(await skills.inputValue(), now, "a list that doesn’t fit never replaces the one that did");
  assert.deepEqual(me.wrong, []);
});

test("a finger never lands on a button it can't see, and Return never saves a résumé that is still being checked", async t => {
  const me = await visitor(t, { path:"#profile", width:320, height:640, hasTouch:true, isMobile:true }), { page, sheet } = me;
  await me.button("Add your résumé").waitFor();
  await page.locator("input[type=file]").first().setInputFiles(join(root, "tests/resumes/developer.txt"));
  await sheet.locator(".cv").waitFor();
  await sheet.locator(".wants").tap();
  const role = sheet.getByLabel("Target role");
  await role.fill("Staff Engineer");
  await role.press("Enter");
  await page.waitForTimeout(500);
  assert.ok(await sheet.isVisible(), "the résumé was saved before anyone said so");
  assert.equal(await page.evaluate(() => document.activeElement.name), undefined, "the keyboard is put away");
  await sheet.getByRole("button", { name:/^Save/ }).tap();
  await sheet.waitFor({ state:"detached" });
  await me.go("profile");
  await page.locator(".cv").waitFor();
  assert.match(await page.locator(".cv .wants").innerText(), /^Staff Engineer/);
  const hidden = await page.evaluate(() => [...document.querySelectorAll(".cv .tools button")].filter(button => {
    button.scrollIntoView({ block:"center" });
    const { left, top, width, height } = button.getBoundingClientRect();
    return [.1, .5, .9].some(part => document.elementFromPoint(left + width / 2, top + height * part) === button);
  }).length);
  assert.equal(hidden, 0);
  await page.getByRole("textbox", { name:"Job title" }).first().tap();
  const remove = page.locator(".cv article:focus-within").getByRole("button", { name:/^Remove / });
  await remove.tap();
  await page.getByRole("button", { name:"Undo", exact:true }).tap();
  await page.getByText("Put back").waitFor();
  assert.deepEqual(me.wrong, []);
});

test("someone using only a keyboard who removes a job has Undo in hand, for as long as they need it", async t => {
  const me = await visitor(t, { path:"#profile" }), { page } = me, titles = page.getByRole("region", { name:"Work", exact:true }).getByRole("textbox", { name:"Job title" });
  await addResume(me, join(root, "tests/resumes/developer.txt"));
  await me.go("profile");
  await titles.first().waitFor();
  const before = await titles.count();
  await page.getByRole("button", { name:/^Remove /, includeHidden:true }).first().focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.textContent === "Undo");
  await page.waitForTimeout(6500);
  assert.equal(await titles.count(), before - 1);
  await page.keyboard.press("Enter");
  await page.getByText("Put back").waitFor();
  assert.equal(await titles.count(), before);
  assert.deepEqual(me.wrong, []);
});

test("a résumé with almost nothing in it can be filled in on the page", async t => {
  const me = await visitor(t, { path:"#profile" }), { page, sheet, button } = me;
  await button("Add your résumé").waitFor();
  await page.locator("input[type=file]").first().setInputFiles({ name:"bare.txt", mimeType:"text/plain", buffer:Buffer.from("Asha Rao\nasha@example.com\n\nI would like to work in a small shop close to home, and I can start straight away.\n") });
  await sheet.locator('input[name="goal"]').fill("Barista");
  await sheet.getByText(/^Barista$/).waitFor();
  await button(/^Save/, sheet).click();
  await page.locator("dialog[open]").waitFor({ state:"detached" });
  await button("Add a job").click();
  await page.keyboard.type("Barista");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Opened the shop six days a week.");
  await page.keyboard.press("Tab");
  await settledIn(page);
  await page.reload();
  assert.equal(await line(page, "Line 1 of Barista").inputValue(), "Opened the shop six days a week.");
  assert.equal(await line(page, "Email").inputValue(), "asha@example.com");
  assert.deepEqual(me.wrong, []);
});

test("what was read is checked on the same page, and every fix in it is kept", async t => {
  const me = await visitor(t, { path:"#profile" }), { page, sheet, button } = me;
  await button("Add your résumé").waitFor();
  await page.locator("input[type=file]").first().setInputFiles(join(root, "tests/resumes/developer.txt"));
  await line(page, "Line 1 of Frontend Engineer").fill("Checked before it was saved.");
  await line(page, "Phone").fill("+91 90000 00001");
  await button(/^Senior Frontend Engineer, /, sheet).click();
  await sheet.locator('input[name="goal"]').fill("Staff Engineer");
  await button("Close", sheet).click();
  await button("Keep editing").click();
  await button(/^Save/, sheet).click();
  await page.locator("dialog[open]").waitFor({ state:"detached" });
  assert.equal(await line(page, "Line 1 of Frontend Engineer").inputValue(), "Checked before it was saved.");
  assert.equal(await line(page, "Phone").inputValue(), "+91 90000 00001");
  await page.getByRole("button", { name:/^Staff Engineer, 6 years/ }).waitFor();
  assert.deepEqual(me.wrong, []);
});

test("an older tab can't overwrite newer edits, and a failed save keeps the last good profile", async t => {
  const me = await visitor(t), { page, button } = me;
  await me.cards.first().waitFor();
  await addResume(me);
  await ranked(me);
  await me.go("profile");
  const other = await me.context.newPage();
  await other.goto(url + "#profile");
  await other.locator(".wants").click();
  await other.getByLabel("Target role").fill("An older goal");
  await line(page, "About you").fill("The newest words.");
  await page.keyboard.press("Tab");
  await settledIn(page);
  await button(/^Save/, other.locator("dialog[open]").last()).last().click();
  await other.getByText(/changed in another tab/).waitFor();
  await other.close();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) { const request = put.apply(this, args); this.transaction.abort(); return request; };
  });
  await line(page, "Your name").fill("Riya Failed");
  await page.keyboard.press("Enter");
  await page.getByText(/Check available space/).waitFor();
  assert.equal(await line(page, "Your name").inputValue(), "Riya Failed", "the words stay on the page");
  page.on("dialog", dialog => dialog.accept());
  await page.reload();
  // They come back with the page, and storage works again.
  await settledName(page, "Riya Failed");
  assert.equal(await line(page, "About you").inputValue(), "The newest words.");
});

test("a browser without storage says so instead of pretending to save", async t => {
  const me = await visitor(t, { start:(context, page) => page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new Error("storage denied"); } });
  }) });
  await me.cards.first().waitFor();
  await me.cards.first().click();
  await me.button("Save", me.paper).click();
  await me.page.getByText(/couldn.t save|storage is unavailable/i).first().waitFor();
  await me.page.waitForFunction(() => !document.querySelector('.save-job[aria-pressed="true"]'));
});

test("every page answers, fits a phone and links only to pages that exist", async t => {
  const me = await visitor(t, { width:390, height:800, allow:() => true }), seen = new Map([["/", 200]]);
  const queue = ["/", "/how-it-works/", "/about/", "/web-privacy/", "/openings", "/desktop/", "/ios/"], pages = queue.length;
  for (let i = 0; i < pages; i++) {
    const answer = await me.page.goto(new URL(queue[i], url).href);
    assert.equal(answer.status(), 200, queue[i]);
    await me.page.waitForTimeout(500);
    const { wide, links, title } = await me.page.evaluate(() => ({ wide:document.documentElement.scrollWidth - innerWidth, title:document.title,
      links:[...document.querySelectorAll("a[href]")].map(link => new URL(link.href)).filter(link => link.origin === location.origin).map(link => link.pathname) }));
    assert.ok(wide <= 1, queue[i] + " is " + wide + "px too wide");
    assert.ok(title.length > 5, queue[i] + " has a title");
    for (const path of new Set(links.slice(0, 60))) if (!seen.has(path)) {
      const { status } = await me.page.request.get(new URL(path, url).href).then(response => ({ status:response.status() }));
      seen.set(path, status);
      assert.ok(status < 400, queue[i] + " links to " + path + ", which answers " + status);
    }
  }
});

test("posting a job writes an email, and never says it has arrived", async t => {
  const me = await visitor(t, { path:"#post-job", allow:request => request.url().startsWith("mailto:pls@justhireme.ai") }), { page } = me, send = me.button("Write the email");
  await send.click();
  assert.ok(await page.locator("form :invalid").count(), "it needs its fields");
  for (const [label, text] of [["Company", "North & Sons"], ["Job title", "Analyst"], ["Location", "Pune"], ["Link to the opening", "https://north.example/jobs/1"]]) await page.getByRole("textbox", { name:label }).fill(text);
  await page.locator(".permission input").check();
  await send.click();
  await page.getByText("Nothing reaches us until you press send there.").waitFor();
  const link = new URL(await page.getByRole("link", { name:"Open the email again" }).getAttribute("href"));
  assert.equal(link.pathname, "pls@justhireme.ai");
  assert.equal(link.searchParams.get("subject"), "A job to post: Analyst at North & Sons");
  assert.match(link.searchParams.get("body"), /Location: Pune\nLink to the opening: https:\/\/north\.example\/jobs\/1/);
  assert.deepEqual(me.wrong, []);
});

test("the front page credits the database and search support without making them ads or job offers", async t => {
  const { page, wrong } = await visitor(t, { front:true, width:320, height:850 });
  const support = page.getByRole("region", { name:"Project support" });
  await support.waitFor();
  for (const [name, href] of [["Powered by Neon", "https://neon.com/"], ["API credits from Exa", "https://exa.ai/"]]) {
    const link = support.getByRole("link", { name, exact:true });
    assert.equal(await link.getAttribute("href"), href);
    assert.match(await link.getAttribute("rel"), /\bnoreferrer\b/);
    await link.locator("img").evaluate(image => image.decode());
  }
  assert.ok(await support.evaluate(el => el.scrollWidth <= el.clientWidth));
  await support.getByRole("button", { name:"Sponsor JustHireMe" }).click();
  await page.getByRole("heading", { name:"Who supports JustHireMe" }).waitFor();
  assert.equal(await page.getByRole("link", { name:/^(Neon|Exa), (sponsor|free for you)$/ }).count(), 0);
  assert.deepEqual(wrong, []);
});

test("a sponsor who comes straight to the page sees how much there is, and every place writes to a person", async t => {
  const me = await visitor(t, { path:"#sponsor" }), { page } = me;
  await page.locator(".sponsor-top dl[data-ready]").waitFor();
  assert.match(await page.locator(".sponsor-top dd").first().innerText(), /^[1-9]/);
  const mails = await page.locator('main a[href^="mailto:"]').evaluateAll(links => links.map(link => { const { pathname, searchParams } = new URL(link.href); return [pathname, searchParams.get("subject")]; }));
  assert.deepEqual(mails, ["", ": Main sponsor", ": Supporter", ": A card between the jobs", ": Something useful, free"].map(end => ["pls@justhireme.ai", "Sponsoring JustHireMe" + end]));
  await me.button("Copy").click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "pls@justhireme.ai");
  await page.getByText("Neon hosts our job listings", { exact:false }).waitFor();
  await page.getByText("Exa gave us search API credits", { exact:false }).waitFor();
  assert.equal(await page.getByText("Nobody yet.", { exact:false }).count(), 0);
  assert.deepEqual(me.wrong, []);
});

test("deleting local data clears this tab and any other", async t => {
  const me = await visitor(t);
  await me.cards.first().waitFor();
  await addResume(me);
  await ranked(me);
  const other = await me.context.newPage();
  await other.goto(url + "#profile");
  await settledName(other, "Riya Sharma");
  await me.go("profile");
  await me.button("Delete local data").first().click();
  await me.button("Delete from this browser").click();
  for (const page of [me.page, other]) await page.locator(".cv").waitFor({ state:"detached" });
  await me.page.reload();
  await me.button("Add your résumé").waitFor();
  assert.equal(await me.page.getByText("Riya").count(), 0);
});

test("unsaved edits are never lost to Back", async t => {
  const me = await visitor(t);
  await me.cards.first().waitFor();
  await me.go("profile");
  await me.button("type it in").click();
  await line(me.page, "Your name").fill("Riya Sharma");
  await me.page.goBack();
  await me.page.getByRole("dialog", { name:"Discard changes?" }).waitFor();
  await me.button(/keep/i).click();
  assert.equal(await line(me.page, "Your name").inputValue(), "Riya Sharma");
});

test("an unavailable server keeps the last board, and a first visit says what to do", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t);
  await me.cards.first().waitFor();
  await me.page.waitForTimeout(1500);
  t.after(() => { down = false; });
  down = true;
  await me.page.reload();
  await me.cards.first().waitFor();
  // Each new try leaves the page as it is, and what someone has open.
  await me.cards.nth(2).click();
  await me.button("The whole posting", me.paper).click();
  await me.paper.locator(".posting").waitFor();
  await me.page.getByRole("alert").filter({ hasText:"This is a saved copy" }).waitFor();
  const reading = await text(me.paper);
  await me.page.evaluate(() => {
    window.first = document.querySelector(".job"); window.moved = [];
    new MutationObserver(list => moved.push(...list.map(change => change.target.className))).observe(document.querySelector(".jobs"), { subtree:true, childList:true });
  });
  let tries = 0;
  me.page.on("response", response => { if (/api\/openings$/.test(response.url())) tries++; });
  while (tries < 2) await me.page.waitForTimeout(250);
  await me.page.waitForTimeout(500);
  assert.deepEqual(await me.page.evaluate(() => [first.isConnected, moved]), [true, []]);
  assert.equal(await text(me.paper), reading);
  const early = await visitor(t, { path:"#profile" });
  await early.button("Add your résumé").waitFor();
  await addResume(early, join(root, "tests/resumes/developer.txt"));
  await line(early.page, "Line 1 of Frontend Engineer").waitFor();
  await early.page.locator(".cv-actions [role=status]").waitFor({ state:"detached" });
  assert.equal(await early.page.locator(".cv-demand, .cv-actions .work-toggle").count(), 0);
  assert.equal(await early.page.locator(".cv .ink").count(), 0, "nothing is counted or marked when there are no jobs to count");
  const stranger = await visitor(t, { front:true });
  await stranger.page.getByRole("button", { name:/try again|retry|refresh/i }).first().waitFor();
  const patient = await visitor(t, { front:true });
  await patient.page.getByRole("button", { name:/try again|retry|refresh/i }).first().waitFor();
  down = false;
  await stranger.page.getByRole("button", { name:/try again|retry|refresh/i }).first().click();
  await stranger.page.locator(".front .card").first().waitFor();
  // Nobody has to press anything. The page goes on asking by itself.
  await patient.page.locator(".front .card").first().waitFor();
  assert.equal(await patient.page.getByRole("alert").filter({ hasText:"Couldn’t reach" }).count(), 0);
});

test("a file that a patchy line drops never takes away what someone is doing, and a new release still starts the page again", async t => {
  let drop = 1, released = false;
  const me = await visitor(t, { front:true, serviceWorkers:"block", start:async context => {
    await context.route(/\/assets\/pdf-/, route => drop-- > 0 ? route.abort("connectionreset") : route.continue());
    // What the site answers once another release is out: the same page, made of other files.
    await context.route(url, route => released && route.request().resourceType() === "fetch" ? route.fulfill({ contentType:"text/html", body:'<script type="module" src="/assets/main-another.js"></script>' }) : route.continue());
  } });
  const same = () => me.page.evaluate(() => window.untouched === true).catch(() => false), file = join(root, "tests/resumes/classic.pdf");
  const choose = () => me.page.locator("input[type=file]").first().setInputFiles(file), save = me.sheet.getByRole("button", { name:/save/i }).last();
  await me.page.locator(".front .card").first().waitFor();
  await me.page.evaluate(() => { window.untouched = true; });
  await choose();
  await me.sheet.or(save).first().waitFor();
  await me.page.waitForTimeout(1500);
  if (!await save.isVisible()) await choose();
  await save.waitFor();
  assert.ok(await same(), "the page started again");

  await me.page.reload();
  await me.page.locator(".front .card").first().waitFor();
  await me.page.evaluate(() => { window.untouched = true; });
  drop = 9; released = true;
  await choose();
  await me.page.waitForFunction(() => window.untouched !== true);
  await me.page.locator(".front .card").first().waitFor();

  // The visitor count can hang for as long as it likes. The page doesn't wait for it.
  await me.context.route("**/pageviews.js", () => {});
  await me.page.goto(url, { waitUntil:"commit" });
  await me.page.locator(".front .card-face").first().waitFor({ timeout:5000 });
  assert.deepEqual(me.wrong, []);
});

test("a dropped line is never blamed on someone's file, and one dropped download goes unnoticed", async t => {
  const drops = { pdf:0, worker:0 };
  const me = await visitor(t, { path:"#profile", serviceWorkers:"block", start:async context => {
    for (const [name, at] of [["pdf", /\/assets\/pdf-/], ["worker", /\/assets\/pdf\.worker/]]) await context.route(at, route => drops[name]-- > 0 ? route.abort("connectionreset") : route.continue());
  } });
  const choose = () => me.page.locator("input[type=file]").first().setInputFiles(join(root, "tests/resumes/classic.pdf")), check = me.sheet.getByText("Check your résumé");
  await me.button("Add your résumé").waitFor();
  drops.worker = 9;
  await choose();
  await me.sheet.getByText("The connection dropped before we could read your résumé. The file is fine. Choose it again.").waitFor();
  drops.worker = 1;
  await choose();
  await check.waitFor();
  assert.ok(drops.worker < 1, "the dropped download was asked for again");
  assert.deepEqual(me.wrong, []);
});

test("a résumé added before the page is ready waits, and is never dropped", async t => {
  const me = await visitor(t, { front:true, start:context => context.addInitScript(() => {
    // The browser's own storage takes two seconds to open.
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...given) => {
      const real = open(...given), late = new Proxy(real, { get:(target, key) => typeof target[key] === "function" ? target[key].bind(target) : target[key],
        set:(target, key, value) => { target[key] = key === "onsuccess" ? event => setTimeout(() => value.call(target, event), 2000) : value; return true; } });
      return late;
    };
  }) });
  await me.page.locator("input[type=file]").first().waitFor({ state:"attached" });
  await me.page.locator("input[type=file]").first().setInputFiles(join(root, "tests/resumes/classic.pdf"));
  await me.sheet.waitFor();
  await me.button(/^Save (?:& see matches|on this device|profile)/, me.sheet).waitFor();
  assert.deepEqual(me.wrong, []);
});

test("nobody is told there are no jobs while the jobs are on their way", async t => {
  const me = await visitor(t, { front:true, start:context => context.addInitScript(() => {
    window.said = false;
    new MutationObserver(() => { window.said ||= /No open roles yet/.test(document.body?.innerText || ""); }).observe(document, { subtree:true, childList:true, characterData:true });
  }) });
  await me.page.locator(".front .card[data-role]").first().waitFor();
  assert.equal(await me.page.evaluate(() => window.said), false);
  assert.deepEqual(me.wrong, []);
});

test("the front page asks for a résumé, then opens it into the jobs that fit, best first", async t => {
  const me = await visitor(t, { front:true }), { page, button, search } = me, lane = page.locator(".rows.mine .lane").first();
  await page.getByRole("heading", { name:"Job hunting is hard enough." }).waitFor();
  // What it does is shown with open jobs before anyone is asked for anything, and one press opens one.
  const found = page.locator(".find-card");
  await found.nth(2).waitFor();
  assert.match(await found.first().innerText(), /You have \w/);
  assert.ok(await page.locator(".example mark").count(), "the words those jobs ask for are marked");
  await page.getByText("A made-up résumé, with jobs that are open today").waitFor();
  const title = await found.first().locator("b").first().innerText();
  await found.first().click();
  await me.paper.getByRole("heading", { name:title }).waitFor();
  await button("Close this job").click();
  await me.paper.waitFor({ state:"detached" });
  await page.locator(".front .card").nth(3).waitFor();
  assert.equal(await page.locator(".rows.mine").count(), 0);
  assert.equal(await button(/isn’t for me$/).count(), 0, "nobody has said yet what is for them");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button("Add your résumé").click()]);
  await chooser.setFiles(join(root, "tests/resumes/classic.pdf"));
  await button(/^Save (?:& see matches|on this device|profile)/, me.sheet).click();
  await page.locator(".page-lines").filter({ hasText:"Riya Sharma" }).waitFor();
  await page.locator(".page-lines mark").first().waitFor({ timeout:60000 });
  await page.getByRole("heading", { name:"Riya, here’s who wants what you’ve done." }).waitFor();
  await page.locator(".opening").waitFor({ state:"detached" });
  assert.match(await page.locator(".narrowing p").innerText(), /best fit first/);
  // Pointing at a card stretches it. Nothing else on the page moves, and the row stays full.
  const measure = () => page.evaluate(() => [...document.querySelectorAll(".lane")].map(item => { const { top, height } = item.getBoundingClientRect(), last = item.querySelector(".cards").lastElementChild.getBoundingClientRect(); return [top, height, Math.round(last.right)]; }));
  const before = await measure(), second = lane.locator(".card").nth(1), id = await second.getAttribute("data-role"), shown = `.rows.mine .card[data-role="${id.replace(/\n/g, "\\a ")}"]`;
  await second.hover();
  await page.waitForFunction(id => document.querySelector(".rows.mine .card[data-on]").dataset.role === id, id);
  await page.waitForTimeout(500);
  assert.deepEqual(await measure(), before);
  assert.equal(await lane.locator(".card[data-on]").count(), 1);
  // Someone says it isn't for them. It stays away after a reload, and can come back. Nothing else changes lanes.
  const seats = () => page.locator(".rows.mine .lane").evaluateAll(list => list.map(item => [...item.querySelectorAll(".card")].map(card => card.dataset.role))), sat = await seats();
  await button(/isn’t for me$/, second).click();
  await button("Bring back the one you passed on").waitFor();
  await page.locator(shown).waitFor({ state:"detached" });
  const now = await seats();
  assert.deepEqual(now[0].slice(0, sat[0].length - 1), sat[0].filter(role => role !== id), "the others in its lane close up");
  assert.deepEqual(now.slice(1).map(lane => lane.slice(0, 1)), sat.slice(1, now.length).map(lane => lane.slice(0, 1)));
  await page.reload();
  await lane.waitFor({ timeout:60000 });
  assert.equal(await page.locator(shown).count(), 0);
  await button("Bring back the one you passed on").click();
  await page.locator(shown).waitFor();
  // This page is theirs alone. Looking around has its own, and a search, all of a row and an open job each lead back.
  assert.deepEqual([await search.count(), await page.locator(".rows.all .lane").count()], [0, 0]);
  await button("All jobs").click();
  await page.locator(".rows.all .lane").first().waitFor();
  assert.equal(await page.locator(".rows.mine").count(), 0);
  await search.click();
  await page.keyboard.type("nurse", { delay:40 });
  await page.waitForFunction(() => /for “nurse”/.test(document.querySelector(".find h1").innerText));
  assert.equal(await page.evaluate(() => document.activeElement.type), "search", "the page changes around the words being typed");
  await page.goBack();
  await page.locator(".rows.all .lane").first().waitFor();
  assert.equal(await search.inputValue(), "");
  await button(/^See all: /, page.locator(".rows:not(.mine)")).first().click();
  await me.cards.first().waitFor();
  await page.goBack();
  await page.locator(".rows.all .lane").first().waitFor();
  await page.goBack();
  await lane.waitFor();
  assert.equal(await page.locator(".head [aria-current]").innerText(), "For you");
  await lane.locator(".card[data-on] .card-face").click();
  await me.paper.waitFor();
  await page.keyboard.press("Escape");
  await me.paper.waitFor({ state:"detached" });
  await page.waitForFunction(() => document.activeElement.className === "card-face");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.activeElement.closest(".card") === document.querySelector(".rows.mine .cards").children[1] && document.activeElement.closest("[data-on]"));
  assert.deepEqual(me.wrong, []);
});

test("the name someone points at stays put, and a click meant for a job never passes on it", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { front:true }), { page } = me, lane = page.locator(".rows.mine .lane").first();
  await page.locator(".front .card").first().waitFor();
  await addResume(me);
  await lane.waitFor({ timeout:60000 });
  await page.locator(".opening").waitFor({ state:"detached" });
  const count = await lane.locator(".card").count(), face = lane.locator(".card-face");
  assert.ok(count > 2);
  for (const [at, wait] of [[1, 150], [count - 1, 250], [count - 1, 400]]) {
    await face.first().hover();
    await page.waitForFunction(() => document.querySelector(".rows.mine .card").matches("[data-on]") && !document.querySelector(".rows.mine .card[style*=width]"));
    const card = await lane.locator(".card").nth(at).boundingBox(), role = await lane.locator(".card").nth(at).getAttribute("data-role"), name = await face.nth(at).boundingBox();
    // Low on the card, where its buttons used to arrive.
    await page.mouse.move(card.x + card.width * .5, card.y + 155, { steps:3 });
    await page.waitForTimeout(wait);
    assert.ok(Math.abs((await face.nth(at).boundingBox()).x - name.x) < 4, "the name moved");
    await page.mouse.down();
    assert.equal(await lane.locator(".card").nth(at).getAttribute("data-press"), "", "a press shows");
    await page.mouse.up();
    await me.paper.waitFor();
    assert.equal(await page.locator(".rows.mine .card[data-press]").count(), 0);
    await page.keyboard.press("Escape");
    await me.paper.waitFor({ state:"detached" });
    assert.equal(await lane.locator(".card").nth(at).getAttribute("data-role"), role, "it is still there");
  }
  assert.deepEqual(me.wrong, []);
});

test("an open job follows a finger down, and its close button stays in reach", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { front:true, width:390, height:640, hasTouch:true, isMobile:true }), { page, context } = me, finger = await context.newCDPSession(page);
  const pull = async (far, steps, rest = 0, from = 300) => {
    const touch = (type, y) => finger.send("Input.dispatchTouchEvent", { type, touchPoints:type === "touchEnd" ? [] : [{ x:195, y }] });
    await touch("touchStart", from);
    for (let i = 1; i <= steps; i++) { await touch("touchMove", from + far * i / steps); await page.waitForTimeout(16); }
    await page.waitForTimeout(rest);
    const at = await page.locator(".over-card").evaluate(card => card.getBoundingClientRect().top);
    await touch("touchEnd");
    return at;
  };
  await page.locator(".front .card-face").first().tap();
  await me.paper.waitFor();
  await page.waitForTimeout(400);
  const top = () => page.locator(".over-card").evaluate(card => card.getBoundingClientRect().top), stood = await top();
  assert.ok(Math.abs(await pull(70, 8, 150) - stood - 70) < 3, "it follows the finger");
  await page.waitForFunction(top => document.querySelector(".over-card").getBoundingClientRect().top === top, stood);
  await me.button("The whole posting").tap();
  await page.locator(".over").evaluate(sheet => sheet.scrollTo(0, sheet.scrollHeight));
  const shut = await me.button("Close this job").boundingBox();
  assert.ok(shut.y >= 0 && shut.y < 60, "it is at " + shut.y);
  const apply = await page.locator(".over-do .pill.black").boundingBox();
  assert.ok(apply.y > 500 && apply.y + apply.height <= 640, "Apply is at " + apply.y);
  // The strip along the top pulls it down from any depth. The words under it only scroll.
  await pull(220, 10, 0, 40);
  await me.paper.waitFor({ state:"detached" });
  assert.deepEqual(me.wrong, []);
});

test("a phone takes a double tap, Return and Back for what they mean", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { front:true, width:320, height:568, hasTouch:true, isMobile:true }), { page } = me, sheet = page.locator("dialog[open]"), cards = page.locator(".rows.mine .card");
  const within = async (found, what) => { const { y, height } = await found.boundingBox(); assert.ok(y >= 0 && y + height <= 568, what + " is at " + y); };
  await page.locator(".front .card").first().waitFor();
  await page.locator("input[type=file]").first().setInputFiles(join(root, "tests/resumes/classic.pdf"));
  const save = sheet.locator(".sheet-actions .primary"), name = sheet.getByRole("textbox", { name:"Your name", exact:true });
  await save.waitFor({ timeout:30000 });
  await name.tap();
  await page.keyboard.press("Enter");
  assert.equal(await sheet.count(), 1, "Return only puts the keyboard away");
  assert.equal(await name.evaluate(input => input === document.activeElement), false);
  await save.tap();
  await cards.first().waitFor({ timeout:60000 });
  await page.waitForTimeout(3500);
  // On a phone the choice is inside the job, and the job goes away with it.
  const count = await cards.count(), pass = me.paper.getByRole("button", { name:"Not for me" });
  assert.equal(await cards.first().locator("button, a").count(), 2, "a card has its own press and Apply");
  await cards.first().locator(".card-face").tap();
  await pass.waitFor();
  await page.waitForTimeout(400);
  const { x, y, width, height } = await pass.boundingBox(), at = [x + width / 2, y + height / 2];
  await page.touchscreen.tap(...at);
  await page.waitForTimeout(120);
  await page.touchscreen.tap(...at);
  await page.getByRole("button", { name:"Bring back the one you passed on" }).waitFor();
  await me.paper.waitFor({ state:"detached" });
  assert.equal(await cards.count(), count - 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name:"All jobs", exact:true }).tap();
  await page.locator(".asking .refine").tap();
  await within(sheet.getByRole("button", { name:"Show results" }), "Show results");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state:"detached" });
  await page.locator(".head .action-list > button").tap();
  await page.locator(".head .action-options").waitFor();
  await page.goBack();
  await page.locator(".head .action-options").waitFor({ state:"detached" });
  assert.deepEqual(me.wrong, []);
});

test("a browser that keeps no files still keeps a résumé, whole", async t => {
  // Safari does this in a private window.
  const me = await visitor(t, { front:true, start:context => context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) { const request = put.call(this, value, key); if (value?.original instanceof Blob) this.transaction.abort(); return request; };
  }) }), { page, button } = me, file = join(root, "tests/resumes/classic.pdf");
  await page.locator(".front .card").first().waitFor();
  await addResume(me, file);
  await page.locator(".rows.mine .card").first().waitFor({ timeout:60000 });
  await page.reload();
  await me.go("profile");
  const [copy] = await Promise.all([page.waitForEvent("download"), button(/^Download original/).first().click()]);
  assert.deepEqual(await readFile(await copy.path()), await readFile(file));
  assert.deepEqual(me.wrong, []);
});

test("Tableau keeps a Looker role for comparable work without claiming Looker", async t => {
  const now = Date.now(), { jobs, site } = await fixture(now, (rows, post) => {
    let i = 0;
    for (const list of rows.values()) {
      const tool = i < 4 ? "Looker" : i < 8 ? "Tableau" : "Excel";
      list.splice(1);
      Object.assign(list[0], { title:"Data Analyst", location:{ name:"Bengaluru, India" }, first_published:new Date(now - ++i * 3600000).toISOString(),
        content:post(["Create interactive reports to track important metrics."], [tool + " and SQL are required."]) });
    }
  });
  const me = await visitor(t, { front:true, serviceWorkers:"block", start:context => context.route(/\/api\/openings(?:\?|$)/, route => {
    const url = new URL(route.request().url()), body = site.get(url.pathname + url.search);
    return route.fulfill({ contentType:"application/json", body, status:body ? 200 : 404 });
  }) });
  const { page, button, paper } = me, company = jobs.find(job => job.description.includes("Looker")).company;
  await page.locator(".front .card").first().waitFor();
  await addResume(me, { name:"analyst.txt", mimeType:"text/plain", buffer:Buffer.from("Riya Sharma\nData Analyst\nBengaluru, India\n\nEXPERIENCE\nData Analyst, Hill Farm, Jan 2022 - Present\n• Built sales dashboards in Tableau using SQL.\n\nSKILLS\nSQL, Tableau, Python, Excel") });
  await button("Filter by skill").click();
  await button("Tableau", page.locator(".skills")).click();
  const related = page.getByLabel("Include related tools"), face = page.locator(".rows.mine .card-face").filter({ hasText:company });
  await face.waitFor();
  assert.ok(await related.isChecked());
  await related.uncheck();
  await face.waitFor({ state:"detached" });
  await page.locator(".narrowing p").filter({ hasText:/^4 jobs/ }).waitFor();
  await related.check();
  await page.locator(".narrowing p").filter({ hasText:/^8 jobs/ }).waitFor();
  await face.click();
  const story = paper.locator(".match-story");
  await story.getByText(/Create interactive reports/).waitFor();
  assert.match(await story.innerText(), /Built sales dashboards in Tableau using SQL[\s\S]*Looker/);
  assert.equal(await paper.locator(".skill:not(.want)").filter({ hasText:"Looker" }).count(), 0);
  assert.deepEqual(me.wrong, []);
});

test("someone's skills narrow their list, and the best jobs still come first", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { front:true }), { page, button } = me, skills = page.locator(".skills");
  await page.locator(".front .card").first().waitFor();
  await addResume(me, { name:"both.txt", mimeType:"text/plain", buffer:Buffer.from("Riya Sharma\nSoftware Engineer\n\nEXPERIENCE\nSoftware Engineer, Hill Farm, 2020 - 2025\nBuilt interfaces in React and TypeScript.\nRan services in Go on PostgreSQL and AWS.\n\nSKILLS\nReact, TypeScript, Go, PostgreSQL, AWS, Docker") });
  await button("Filter by skill").waitFor({ timeout:60000 });
  await page.locator(".opening").waitFor({ state:"detached" });
  assert.equal(await skills.count(), 0);
  await button("Filter by skill").click();
  await skills.waitFor();
  const read = () => page.evaluate(() => [document.querySelector(".narrowing p").innerText, ...[...document.querySelectorAll(".rows.mine .card-face")].map(card => card.getAttribute("aria-label"))]), all = await read();
  assert.ok(all.some(name => /^Backend/.test(name)), all.join());
  await button("React", skills).click();
  await page.waitForFunction(said => document.querySelector(".narrowing p").innerText !== said, all[0]);
  const some = await read();
  assert.ok(some.length > 1 && some.slice(1).every(name => /^(?:Senior )?Frontend/.test(name)), some.join());
  assert.deepEqual(some.slice(1), all.slice(1).filter(name => some.includes(name)), "the order stays");
  assert.equal(await button("React", skills).getAttribute("aria-pressed"), "true");
  assert.match(await page.locator(".rows.mine .card[data-on] .card-why").first().innerText(), /You have React/);
  // Pressing twice in a row lands on the second.
  await button("TypeScript", skills).click();
  await button("All", skills).click();
  await page.waitForFunction(said => document.querySelector(".narrowing p").innerText === said, all[0]);
  assert.deepEqual(await read(), all);
  // However few jobs a row ends with, the open one shows its reasons and all three buttons.
  const sizes = new Set();
  for (const width of [1440, 1280, 1000]) {
    await page.setViewportSize({ width, height:811 });
    for (const skill of await skills.getByRole("button").allInnerTexts()) {
      await skills.getByRole("button", { name:skill, exact:true }).click();
      await page.waitForTimeout(700);
      for (const [cards, buttons, room] of await page.locator(".rows.mine .lane").evaluateAll(rows => rows.map(row => {
        const card = row.querySelector(".card[data-on]"), edge = card.getBoundingClientRect(), pills = [...card.querySelectorAll(".card-foot > *")].map(pill => pill.getBoundingClientRect());
        return [row.querySelectorAll(".card").length, pills.length, Math.min(...pills.flatMap(pill => [edge.right - pill.right, edge.bottom - pill.bottom, pill.left - edge.left]))];
      }))) { sizes.add(cards); assert.ok(buttons === 3 && room >= 8, `${skill} at ${width}: ${cards} in the row, ${buttons} buttons, ${room}px to the edge`); }
    }
  }
  assert.ok(sizes.size > 1, "rows of more than one length were seen: " + [...sizes]);
  assert.deepEqual(me.wrong, []);
});

test("a job that asks for more than someone has comes after the ones they could take, and says so without covering its name", async t => {
  if (!server) return t.skip("needs the made-up board");
  for (const [width, more] of [[1440, {}], [390, { height:780, hasTouch:true, isMobile:true }]]) {
    const me = await visitor(t, { front:true, width, ...more }), { page } = me;
    await page.locator(".front .card").first().waitFor();
    await addResume(me, { name:"early.txt", mimeType:"text/plain", buffer:Buffer.from("Riya Sharma\nFrontend Engineer\nBengaluru, India\n\nEXPERIENCE\nFrontend Engineer, Hill Farm, Jan " + (new Date().getFullYear() - 2) + " - Present\nBuilt interfaces in React, GraphQL and TypeScript.\n\nSKILLS\nReact, TypeScript, GraphQL, testing") });
    await page.locator(".rows.mine .card").first().waitFor({ timeout:60000 });
    await page.locator(".opening").waitFor({ state:"detached" });
    const cards = await page.locator(".rows.mine .card-face").evaluateAll(list => list.map(face => {
      const title = document.createRange(), mark = face.querySelector("small"), at = mark?.getBoundingClientRect();
      title.selectNodeContents(face.querySelector("b"));
      return { name:face.getAttribute("aria-label"), mark:mark?.textContent, over:!!at && [...title.getClientRects()].some(line => line.right > at.left && line.left < at.right && line.bottom > at.top && line.top < at.bottom) };
    })), names = cards.map(card => card.name).join("; "), first = cards.findIndex(card => card.mark);
    assert.ok(first > 0, names);
    assert.ok(cards.slice(first).every(card => card.mark === "Stretch" && card.name.endsWith(", Stretch")), names);
    assert.ok(cards.slice(first).every(card => /^Senior/.test(card.name)) && cards.slice(0, first).every(card => !/^Senior/.test(card.name)), names);
    assert.deepEqual(cards.filter(card => card.over), []);
    assert.deepEqual(me.wrong, []);
  }
});

test("a résumé no job matches gets one question, and the answer is kept", async t => {
  const me = await visitor(t, { front:true }), { page, button } = me;
  await page.locator(".front .card").first().waitFor();
  await page.locator("input[type=file]").first().setInputFiles({ name:"short.txt", mimeType:"text/plain", buffer:Buffer.from("Riya Sharma\n\nEXPERIENCE\nBeekeeper, Hill Farm, 2020 - 2024\nLooked after ninety hives.\n\nSKILLS\nBeekeeping") });
  await button(/^Save (?:& see matches|on this device|profile)/, me.sheet).click();
  await page.locator(".welcome[data-state=goal] input").waitFor({ timeout:60000 });
  await page.locator(".welcome input").fill("Lighthouse keeper");
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name:"Nothing close to Lighthouse keeper today." }).waitFor({ timeout:60000 });
  await page.locator(".welcome input").fill("Registered Nurse");
  await button("Look again").click();
  await page.waitForFunction(() => document.querySelector(".rows.mine") || /Registered Nurse/.test(document.querySelector(".welcome h1")?.innerText), null, { timeout:60000 });
  await me.go("profile");
  await page.getByText("Registered Nurse").first().waitFor();
  assert.deepEqual(me.wrong, []);
});

test("the front page fits a narrow phone, and no button on a card is cut off", async t => {
  for (const width of [390, 320]) {
    const me = await visitor(t, { front:true, width, height:780, hasTouch:true, isMobile:true }), { page } = me;
    const fits = () => page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll(".card .pill")].filter(item => {
      const card = item.closest(".card").getBoundingClientRect(), box = item.getBoundingClientRect(), words = [...item.closest(".card").querySelectorAll("b, p, .card-face > span")].map(part => part.getBoundingClientRect());
      return box.right > card.right || box.bottom > card.bottom || words.some(part => part.right > box.left && part.bottom > box.top && part.top < box.bottom);
    }).map(item => item.closest(".card").innerText)]);
    await page.locator(".front .card").nth(3).waitFor();
    assert.deepEqual(await fits(), [0]);
    await addResume(me);
    await page.locator(".rows.mine .card").first().waitFor({ timeout:60000 });
    assert.deepEqual(await fits(), [0]);
    await page.locator(".rows.mine .card-face").first().tap();
    await me.paper.waitFor();
    assert.deepEqual(me.wrong, []);
  }
});

test("a card says what the list knows, and never that it is still reading", async t => {
  if (!server) return t.skip("needs the made-up list");
  const me = await visitor(t, { front:true, serviceWorkers:"block", start:context => context.route(/part=\d/, () => {}) }), open = me.page.locator(".front .card[data-on]");
  await open.filter({ hasText:"They want" }).first().waitFor();
  assert.equal(await open.filter({ hasText:"Reading the posting" }).count(), 0);
  assert.deepEqual(me.wrong, []);
});

test("their own rows can be slow, and everyone's jobs don't wait for them", async t => {
  if (!server) return t.skip("needs the made-up board");
  const me = await visitor(t, { front:true }), { page, context } = me;
  await page.locator(".front .card").first().waitFor();
  await addResume(me);
  await page.locator(".rows.mine .card").first().waitFor({ timeout:60000 });
  // The matching never answers.
  await context.addInitScript(() => { window.Worker = class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} }; });
  await page.reload();
  await page.locator(".rows:not(.mine) .card-face").first().waitFor({ timeout:15000 });
});

test("nothing overflows on a phone, and every tab opens by touch", async t => {
  for (const width of [390, 320]) {
    const me = await visitor(t, { width, height:780, hasTouch:true, isMobile:true });
    const fits = async name => {
      await me.page.waitForTimeout(350);
      const wide = await me.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 1, name + " is " + wide + "px too wide at " + width);
      await me.shot("phone " + width + " " + name);
    };
    await me.cards.first().waitFor();
    await fits("jobs");
    await addResume(me);
    await ranked(me);
    await fits("matches");
    // A tile has the place and Apply on it, and one touch opens the rest.
    const tile = me.page.locator('.job[data-at="1"]'), apart = await tile.evaluate(node => node.querySelector(".job-name").getBoundingClientRect().right <= node.querySelector(".pill").getBoundingClientRect().left);
    assert.ok(apart, "Apply covers the words at " + width);
    assert.match(await tile.locator("em").innerText(), /\w/);
    await me.cards.nth(1).tap();
    await me.paper.getByText("You have", { exact:false }).first().waitFor();
    await fits("job");
    await me.button("Résumé", me.paper).tap();
    await me.page.locator(".writer").waitFor();
    await fits("document");
    await me.button("Close").tap();
    // With a job kept, the header is still one line with the profile in it, and the icons beside a title have names.
    await me.button("Save", me.paper).tap();
    await me.button("Close this job").tap();
    await me.paper.waitFor({ state:"detached" });
    const line = await me.page.locator(".head").evaluate(node => [...node.children].filter(item => item.getBoundingClientRect().height).map(item => { const { top, height, left, right } = item.getBoundingClientRect(), words = document.createRange(); words.selectNodeContents(item); return { middle:top + height / 2, left, right, words:Math.round(words.getBoundingClientRect().width - (right - left)) }; }));
    assert.ok(Math.max(...line.map(item => item.middle)) - Math.min(...line.map(item => item.middle)) < 6, "the header wraps at " + width);
    assert.ok(line.every((item, i) => item.words <= 0 && (!i || item.left - line[i - 1].right > 5)), "the header runs together at " + width);
    assert.ok(await me.button("My profile", me.page.locator(".head")).isVisible(), "the profile left the header at " + width);
    await me.go("saved", "tap");
    await me.button("Add a job from another site").tap();
    await me.page.getByLabel("Company", { exact:true }).fill("Blue Tokai");
    await me.page.getByLabel("Job title").fill("Brand designer");
    await me.button("Add to My jobs").tap();
    await me.paper.waitFor();
    await fits("added");
    await me.button("Close this job").tap();
    await me.paper.waitFor({ state:"detached" });
    await me.go("profile", "tap");
    await me.page.locator(".wants").tap();
    await me.page.locator("dialog[open]").waitFor();
    await fits("edit");
    await me.button("Close").tap();
    for (const name of ["saved", "profile"]) { await me.go(name, "tap"); await fits(name); }
    await me.page.locator(".head .brand").tap();
    await fits("find");
    assert.deepEqual(me.wrong, []);
  }
});

async function withWriting(t, width, replies) {
  const requests = [];
  const me = await visitor(t, { width, serviceWorkers:"block",
    allow: r => r.url() === url+"api/assist" && r.method() === "POST",
    start: context => context.route(url+"api/assist", async route => {
      const r = route.request();
      assert.equal(r.headers().authorization,undefined);
      assert.equal(r.headers().referer,undefined);
      if (r.method() === "GET") return route.fulfill({json:{enabled:true}});
      const body = r.postDataJSON();
      assert.deepEqual(Object.keys(body).sort(),["kind","source"]);
      assert.doesNotMatch(body.source,secret);
      requests.push(body);
      return route.fulfill(replies[requests.length-1] || {status:503,json:{}});
    }) });
  await me.cards.first().waitFor();
  await addResume(me);
  await ranked(me);
  await me.cards.first().click();
  return {...me,requests};
}

test("sponsored editing sends one reviewed point and leaves the rest of a résumé untouched",async t=>{
  const better = "Led the rebuild of the checkout in React and TypeScript with five engineers across two time zones, raising completed payments 14% in the first quarter after release.";
  const me = await withWriting(t,1240,[{status:429,json:{}},{json:{text:better.replace("14%","24%")}},{json:{text:better}}]);
  await me.button("Résumé",me.paper).click();
  const original = me.page.locator('.writer [name="text"]');
  await me.button("Review with JustHireMe").waitFor();
  const before = await original.inputValue();
  await me.page.getByRole("combobox",{name:"What to improve"}).click();
  const choice = me.page.getByRole("option").nth(1);
  const selected = (await choice.innerText()).replace(/^1\. /,"").trim();
  await choice.click();
  await me.button("Review with JustHireMe").click();
  const source = me.page.getByLabel("Text to send to JustHireMe");
  assert.ok((await source.inputValue()).includes(selected));
  assert.equal(me.requests.length,0);
  await source.fill("My draft:\n"+selected);
  await me.button("Send to JustHireMe").click();
  await me.sheet.getByText(/free writing limit/).waitFor();
  assert.equal(await original.inputValue(),before);
  assert.deepEqual(me.requests,[{kind:"Résumé bullet",source:"My draft:\n"+selected}]);
  await me.button("Send to JustHireMe").click();
  await me.sheet.getByText(/keep the original numbers and percentages/).waitFor();
  assert.equal(await original.inputValue(),before);
  assert.equal(await me.button("Use suggestion").count(),0);
  await me.button("Send to JustHireMe").click();
  await me.button("Use suggestion").waitFor();
  assert.equal(await original.inputValue(),before);
  await me.shot("single-bullet");
  await me.button("Use suggestion").click();
  assert.equal(await original.inputValue(),before.replace(selected,better));
  assert.deepEqual(me.wrong,[]);
});

test("sponsored cover letter review on mobile can be cancelled or declined without changing the local draft",async t=>{
  const me = await withWriting(t,390,[{json:{text:"Hello team,\n\nHere is my short example."}}]);
  await me.button("Cover letter",me.paper).click();
  const original = me.page.locator('.writer [name="text"]'), before=await original.inputValue();
  await me.button("Review with JustHireMe").click();
  await me.shot("writing-review-phone");
  assert.ok(await me.sheet.evaluate(el=>el.scrollWidth <= el.clientWidth+1));
  await me.button("Cancel",me.page.locator(".writing-mode")).click();
  assert.equal(me.requests.length,0);
  await me.button("Review with JustHireMe").click();
  await me.button("Send to JustHireMe").click();
  await me.button("Keep current draft").click();
  assert.equal(await original.inputValue(),before);
  assert.equal(me.requests.length,1);
  assert.equal(me.requests[0].kind,"Cover letter");
  assert.deepEqual(me.wrong,[]);
});

test("explain a requirement sends the selected excerpt without a profile or job ID",async t=>{
  const me=await withWriting(t,1240,[{json:{text:"The team wants experience using React. Ask how they count project work."}}]);
  await me.button("The whole posting",me.paper).click();
  await me.button("Explain a requirement",me.paper).click();
  const area=me.paper.getByLabel("Keep just the requirement you want explained");
  assert.ok((await area.inputValue()).trim());
  assert.equal(me.requests.length,0);
  await area.fill("4+ years of experience with React");
  await me.button("Send to JustHireMe",me.paper).click();
  await me.paper.getByText(/Ask how they count/).waitFor();
  assert.deepEqual(me.requests,[{kind:"Job requirement",source:"4+ years of experience with React"}]);
  await me.shot("explain-requirement");
  await me.button("Done",me.paper).click();
  assert.deepEqual(me.wrong,[]);
});
