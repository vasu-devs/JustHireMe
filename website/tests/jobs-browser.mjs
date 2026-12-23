import { modelAsset } from "./model-assets.mjs";
// Run against an isolated local cluster only. Auth and PostgREST are replaced
// inside Playwright. The browser uses the real React page and PostgreSQL functions.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "..");
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
const fill = (page, name, value) => page.getByLabel(name, { exact: true }).fill(value);

async function pick(page, name, option) {
  await page.getByRole("combobox", { name, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function login(page, number) {
  await fill(page, "Email address", "user" + number + "@example.org");
  await click(page, "Email me a code");
  await fill(page, "Sign-in code", "123456");
  await click(page, "Verify code");
  await page.getByRole("button", { name: "Account", exact: true }).waitFor();
}

function database(t) {
  const socket = mkdtempSync(join(tmpdir(), "jhm-jobs-"));
  const data = join(socket, "data");
  const env = { PATH: process.env.PATH, PGHOST: socket, PGDATABASE: "postgres", LC_ALL: "C" };
  execFileSync("initdb", ["-D", data, "-A", "trust", "-E", "UTF8"], { env });
  execFileSync("pg_ctl", ["-D", data, "-l", join(socket, "postgres.log"), "-o",
    "-c listen_addresses='' -k " + socket + " -c shared_buffers=16MB -c max_connections=10", "-w", "start"], { env });
  t.after(() => execFileSync("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"], { env }));
  t.diagnostic("Test database in " + socket);
  const args = ["-XAtq", "-v", "ON_ERROR_STOP=1"];
  execFileSync("psql", [...args, "-f", join(root, "tests/jobs.sql")], { env });
  return input => execFileSync("psql", args, { input, encoding: "utf8", env }).trim();
}

async function connect(page, sql) {
  // Never expose test authentication or SQL execution through a listening endpoint.
  const sessions = new Map();
  await page.route("**/local-test/**", async route => {
    const req = route.request();
    const body = req.postDataJSON();
    const path = new URL(req.url()).pathname;
    const token = req.headers().authorization?.slice(7);
    const send = json => route.fulfill({ json });
    if (path.endsWith("/otp")) return send({});
    if (path.endsWith("/verify")) {
      assert.match(body.email, /^user[1234]@example\.org$/);
      const access_token = randomUUID();
      sessions.set(access_token, body.email[4]);
      return send({ user: { email: body.email }, access_token, expires_in: 3600 });
    }
    if (path.endsWith("/logout")) {
      sessions.delete(token);
      return send({});
    }
    const id = sessions.get(token);
    const role = id ? "set role authenticated; set test.uid='00000000-0000-0000-0000-00000000000" + id + "';" : "set role anon;";
    const fn = path.split("/rpc/")[1];
    assert.match(fn, /^notebook_[a-z]+$/);
    const args = Object.entries(body).map(([name, value]) => {
      assert.match(name, /^[a-z_]+$/);
      const literal = typeof value === "string" ? "'" + value.replaceAll("'", "''") + "'" : JSON.stringify(value);
      return name + " => " + literal;
    });
    const result = sql(role + "select to_json(" + fn + "(" + args.join(",") + "));");
    const rows = result ? result.split("\n").map(line => JSON.parse(line)) : [];
    return send(["notebook_jobs", "notebook_applicants"].includes(fn) ? rows : rows[0] ?? null);
  });
}

test("one employer and two candidates share a job, with separate private views", async t => {
  const sql = database(t);
  const server = await createServer({
    root, envFile: false,
    define: {
      "import.meta.env.VITE_JOBS_SUPABASE_URL": JSON.stringify("/local-test"),
      "import.meta.env.VITE_JOBS_PUBLISHABLE_KEY": JSON.stringify("sb_publishable_test"),
    },
    optimizeDeps: { entries: ["jobs/index.html"], include: ["onnxruntime-web/wasm", "@huggingface/tokenizers"] },
    server: { host: "127.0.0.1", port: 5274, strictPort: true, hmr: false },
  });
  t.after(() => server.close());
  await server.listen();
  const url = server.resolvedUrls.local[0] + "jobs/";
  t.diagnostic("Test server " + url + " pid " + process.pid + " at " + new Date().toISOString());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const errors = [];
  async function open(width) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(6000);
    page.on("pageerror", error => errors.push(error.message));
    await connect(page, sql);
    await page.goto(url, { waitUntil: "networkidle" });
    return page;
  }

  const owner = await open(1440);
  await click(owner, "Hiring");
  await login(owner, 1);
  await click(owner, "＋ Post a job");
  await fill(owner, "Company", "Orchard");
  await fill(owner, "Job title", "School Librarian");
  await fill(owner, "Location or eligible region", "Wellington, NZ");
  await pick(owner.getByRole("dialog"), "Workplace", "On-site");
  await fill(owner, "Job description", "Help students discover stories in our bilingual school library.");
  await click(owner, "Publish job");
  await owner.getByText("No applications yet.").waitFor();

  await t.test("demo uses sample data even in a signed-in tab", async () => {
    const session = () => owner.evaluate(() => sessionStorage.getItem("justhireme.jobs.session"));
    const original = await session();
    assert.ok(original);
    const requests = [];
    const record = request => { if (request.url().includes("/local-test/")) requests.push(request.url()); };
    owner.on("request", record);
    await owner.goto(new URL("/webtest/?demo=1", url).href);
    await owner.getByRole("heading", { name: "Who’s hiring?" }).waitFor();
    await owner.locator(".street .city").waitFor();
    await click(owner, "Tools");
    await owner.keyboard.press("Escape");
    assert.equal(await owner.getByRole("button", { name: "Tools" }).getAttribute("aria-expanded"), "false");
    await owner.getByRole("article", { name: "Product Designer" }).waitFor();
    assert.equal(await owner.locator("select").count(), 0);
    const workplace = owner.getByRole("combobox", { name: "Workplace" });
    await workplace.press("Enter");
    await owner.getByRole("option", { name: "All workplaces", selected: true }).waitFor();
    await workplace.press("End");
    await workplace.press("Escape");
    assert.equal(await workplace.textContent(), "All workplaces");
    await workplace.press("r");
    await workplace.press("Enter");
    await owner.getByRole("heading", { name: "Remote jobs" }).waitFor();
    await pick(owner, "Workplace", "All workplaces");
    await click(owner, "Filters");
    await owner.getByRole("combobox", { name: "Date posted" }).click();
    await owner.keyboard.press("Escape");
    await owner.getByRole("dialog", { name: "Filter jobs" }).waitFor();
    await owner.getByRole("listbox").waitFor({ state: "hidden" });
    await click(owner, "Close");
    await click(owner, "Save job");
    await owner.getByText("Job saved.").waitFor();
    await click(owner, "My profile");
    await owner.locator(".storage-note").filter({ hasText: "Example profile" }).waitFor();
    assert.equal(new URL(owner.url()).hash, "#profile");
    await click(owner, "Create my profile");
    assert.equal(await owner.getByLabel("Full name").inputValue(), "");
    await click(owner, "Close");
    const file = owner.locator('input[type="file"]');
    await file.setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await owner.getByRole("alert").filter({ hasText: "JSON Résumé" }).waitFor();
    const resume = { basics: { name: "Asha Patel", label: "Engineer", summary: "An example for local testing." },
      projects: [{name: "React mapping client"}], skills: [{ name: "React", keywords: ["TypeScript"] }] };
    await file.setInputFiles({ name: "profile.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(resume)) });
    await owner.getByText("Review imported profile").waitFor();
    assert.equal(await owner.getByLabel("Skills").inputValue(), "React, TypeScript");
    await click(owner, "Save on this device");
    await owner.getByRole("heading", { name: "Asha Patel" }).waitFor();
    await owner.reload({ waitUntil: "networkidle" });
    await owner.getByRole("heading", { name: "Asha Patel" }).waitFor();
    await owner.getByRole("button", { name: "Saved jobs 1" }).waitFor();
    await click(owner, "React");
    await owner.getByRole("heading", {name: "Projects mentioning React"}).waitFor();
    assert.equal(await owner.getByRole("button", { name: "React", exact: true }).getAttribute("aria-pressed"), "true");
    await owner.getByRole("button", { name: /^Open Frontend Engineer/ }).click();
    await owner.getByRole("article", { name: "Frontend Engineer" }).waitFor();
    await click(owner, "Apply for free");
    assert.equal(await owner.getByLabel("Your name").inputValue(), "Asha Patel");
    await click(owner, "Save draft");
    await owner.getByText("Private draft").waitFor();
    await click(owner, "My profile");
    await owner.getByRole("button", { name: "Drafts 1" }).click();
    await owner.getByRole("button", { name: "Resume draft" }).waitFor();
    await click(owner, "My profile");
    await click(owner, "Edit profile");
    await fill(owner, "Full name", "Asha Kapoor");
    await click(owner, "Save on this device");
    await owner.getByRole("heading", { name: "Asha Kapoor" }).waitFor();
    const download = owner.waitForEvent("download");
    await click(owner, "Export profile");
    const exported = await download;
    assert.equal(exported.suggestedFilename(), "justhireme-profile.json");
    await click(owner, "Tools");
    await click(owner, "Pipeline");
    assert.equal(await owner.locator(".due").count(), 0);
    await click(owner, "Add job");
    await fill(owner, "Company", "Local testing");
    await fill(owner, "Job title", "Software Engineer");
    await pick(owner, "Stage", "Interview");
    await fill(owner, "Notes", "Prepare for a first interview");
    await fill(owner, "Follow-up date", "2030-03-05");
    await click(owner, "Save to pipeline");
    await owner.locator(".record:has(.due)").filter({ hasText: "Local testing" }).waitFor();
    const searchPipeline = owner.getByRole("searchbox",{name:"Search roles, companies or notes"});
    await searchPipeline.fill("first interview");
    assert.equal(await owner.locator(".record").count(),1);
    await searchPipeline.fill("not a matching note");
    await click(owner,"Show all jobs");
    await owner.locator(".totals button").filter({ hasText: "Interview" }).click();
    await owner.locator(".record").filter({ hasText: "Local testing" }).waitFor();
    assert.equal(await owner.locator(".record").count(), 1);
    await owner.reload({ waitUntil: "networkidle" });
    await owner.locator(".record").filter({ hasText: "Prepare for a first interview" }).waitFor();
    await click(owner, "Tools");
    await click(owner, "Documents");
    await pick(owner, "Target job", "Software Engineer · Local testing");
    await click(owner, "Cover letter");
    assert.match(await owner.locator('.writer [name="text"]').inputValue(), /Asha Kapoor/);
    await owner.getByRole("button",{name:"Edit draft",exact:true}).click();
    await fill(owner, "Document text", "A private cover letter.");
    await click(owner, "Save document");
    await owner.locator(".doc-line").waitFor();
    await owner.reload({ waitUntil: "networkidle" });
    await owner.locator(".doc-line .plain").click();
    assert.equal(await owner.locator('.writer [name="text"]').inputValue(), "A private cover letter.");
    await click(owner, "Close");
    await click(owner, "Tools");
    await click(owner, "Activity");
    await owner.getByRole("searchbox",{name:"Search activity"}).fill("Cover letter");
    await owner.getByText("Saved Cover letter").waitFor();
    await owner.setViewportSize({ width: 390, height: 840 });
    await click(owner, "Tools");
    await click(owner, "Skill gaps");
    await owner.getByRole("heading", { name: "Worth exploring" }).waitFor();
    assert.equal(await owner.locator(".skill-columns details button").count(),0);
    await owner.getByRole("searchbox",{name:"Search skills"}).fill("React");
    await owner.locator("summary").filter({ hasText: "React" }).click();
    await owner.getByRole("button", { name: /Frontend Engineer.*Canopy Works/ }).waitFor();
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 390);
    await click(owner, "My profile");
    await owner.setViewportSize({ width: 1320, height: 900 });
    await click(owner, "Delete local data");
    await click(owner, "Delete from this browser");
    await owner.locator(".storage-note").filter({ hasText: "Example profile" }).waitFor();
    await owner.reload({ waitUntil: "networkidle" });
    await owner.getByRole("button", { name: "Drafts 0" }).waitFor();
    await owner.getByRole("button", { name: "Saved jobs 0" }).waitFor();
    // Playwright's temporary path is a UUID. Use the actual downloaded filename.
    await file.setInputFiles({ name: exported.suggestedFilename(), mimeType: "application/json",
      buffer: readFileSync(await exported.path()) });
    await owner.getByText("Review imported profile").waitFor();
    assert.equal(await owner.getByLabel("Full name").inputValue(), "Asha Kapoor");
    await click(owner, "Close");
    assert.equal(await session(), original);
    assert.deepEqual(requests, []);
    await owner.goto(url + "?demo=1");
    await owner.getByRole("article", { name: "Product Designer" }).waitFor();
    await owner.keyboard.press("Control+k");
    const keywords = owner.getByLabel("Search jobs", { exact: true });
    assert(await keywords.evaluate(input => document.activeElement === input));
    await owner.keyboard.type("analyst");
    await owner.keyboard.press("Enter");
    await owner.locator(".listing:focus").filter({ hasText: "Data Analyst" }).waitFor();
    await fill(owner, "Location", "Mumbai");
    await click(owner, "Clear keywords");
    assert.equal(await owner.getByLabel("Location", { exact: true }).inputValue(), "Mumbai");
    assert(await keywords.evaluate(input => document.activeElement === input));
    await owner.getByText("2 roles found").waitFor();
    await click(owner, "Clear location");
    await owner.getByRole("article", { name: "Product Designer" }).waitFor();
    assert(await owner.getByRole("button", { name: "Previous job" }).isDisabled());
    await click(owner, "Next job");
    await owner.getByRole("article", { name: "Frontend Engineer" }).waitFor();
    await owner.locator(".current .listing").filter({ hasText: "Frontend Engineer" }).waitFor();
    await owner.getByRole("button", { name: "Next job" }).focus();
    await owner.keyboard.press("Enter");
    await owner.getByRole("article", { name: "Data Analyst" }).waitFor();
    assert.equal(await owner.evaluate(() => document.activeElement.getAttribute("aria-label")), "Next job");
    await click(owner, "Previous job");
    await click(owner, "Compare");
    await pick(owner, "Compare with", "Data Analyst at Relay Transit");
    await click(owner, "View second job");
    await owner.getByRole("article", { name: "Data Analyst" }).waitFor();
    await click(owner, "Apply for free");
    await click(owner, "Submit demo application");
    await click(owner, "Hiring");
    await owner.locator(".listing").filter({ hasText: "Data Analyst" }).click();
    await pick(owner, "Status for Mira Shah", "Interview");
    await click(owner, "Applications");
    await owner.locator(".listing").filter({ hasText: "Interview" }).waitFor();
    await click(owner, "Demo");
    await click(owner, "Reset demo");
    await owner.getByRole("article", { name: "Product Designer" }).waitFor();
    await click(owner, "Applications");
    await owner.getByText("Your applications and their status will appear here.").waitFor();
    assert.deepEqual(requests, []);
    assert.equal(await session(), original);
    owner.off("request", record);
    await owner.goto(url);
    await click(owner, "Hiring");
    await owner.getByRole("article", { name: "School Librarian" }).waitFor();
  });

  await t.test("webtest ranks a shared catalog privately and retains unavailable saved roles", async () => {
    const page = await browser.newPage({ viewport: {width: 390, height: 850} });
    page.setDefaultTimeout(9000);
    page.on("pageerror", error => errors.push(error.message));
    const requests = [];
    page.on("request", request => {
      if (["fetch", "xhr"].includes(request.resourceType()) && !modelAsset(request, url) || request.method() !== "GET" ||
          request.url().includes("private-marker")) requests.push([request.method(), request.url()]);
    });
    const openings = ["Reporting Specialist", "Backend Engineer"].map((title, i) => ({
      id: "ashby:" + i, title, company: "Example", description: i ? "Java and Go" : "Use SQL, Python and Tableau.",
      posted: "2026-01-01T00:00:00Z", workplace: "Remote", commitment: "Full-time", location: "India",
      url: "https://jobs.ashbyhq.com/example/50fb2790-5cf3-4025-9d52-2f31b112fbc" + i,
    }));
    const feed = new URL("/api/openings", url).href;
    await page.route(feed, route => route.fulfill({ json: { jobs: openings, checked: new Date().toISOString() } }));
    await page.goto(new URL("/webtest/", url).href);
    await page.getByText("2 roles found").waitFor();
    await click(page, "My profile");
    await click(page, "Create my profile");
    await fill(page, "Full name", "private-marker");
    await fill(page, "Target role", "Data analyst");
    await fill(page, "Projects", "Built Tableau charts from SQL queries.");
    await click(page, "Save on this device");
    await page.getByRole("heading",{name:"private-marker"}).waitFor();
    await click(page, "My matches");
    await click(page, "Beyond my title");
    await page.getByText("1 role found").waitFor();
    await page.locator(".listing").click();
    await page.locator(".fit-notes summary").click();
    await page.getByText("Built Tableau charts from SQL queries.").waitFor();
    assert.match(await page.locator(".fit-notes").innerText(), /Python/);
    assert.equal(await page.getByRole("link", {name:"View opening"}).getAttribute("href"), openings[0].url);
    await click(page, "Save job");
    await page.getByRole("button", {name: "Remove from saved"}).waitFor();
    openings.shift();
    await page.reload({waitUntil: "networkidle"});
    await page.getByText("1 role found").waitFor();
    await click(page, "Saved");
    await page.locator(".listing").filter({ hasText: "Unavailable" }).click();
    await page.getByText("Unavailable in the latest feed").waitFor();
    assert.equal(await page.locator(".employer-link").count(), 0);
    await click(page, "My profile");
    await page.getByRole("heading",{name:"private-marker"}).waitFor();
    await click(page, "Delete local data");
    await click(page, "Delete from this browser");
    await page.getByRole("button", {name: "Create my profile"}).waitFor();
    assert.deepEqual(requests, [["GET", feed], ["GET", feed]]);
    await page.close();
  });

  const reader = await open(390);
  await fill(reader, "Search jobs", "Wellington");
  await pick(reader, "Workplace", "Remote");
  await reader.getByText("No roles match your search.").waitFor();
  await reader.getByLabel("Search jobs").press("Enter");
  await reader.locator(".empty button:focus").waitFor();
  await pick(reader, "Workplace", "On-site");
  await reader.locator(".listing").click();
  await click(reader, "Save job");
  await login(reader, 2);
  await reader.getByText("Job saved.").waitFor();
  await click(reader, "Saved");
  await reader.locator(".listing").waitFor();
  await click(reader, "Find jobs");
  await reader.getByRole("article", { name: "School Librarian" }).waitFor();
  await click(reader, "Find jobs");
  await reader.locator(".listing").waitFor();
  assert.equal(await reader.getByLabel("Search jobs").inputValue(), "Wellington");
  await click(reader, "Saved");
  await reader.locator(".listing").click();
  await click(reader, "Apply for free");
  await fill(reader, "Your name", "Sam Green");
  await fill(reader, "Application note", "I run a bilingual reading group every Saturday.");
  await click(reader, "Send application");
  await reader.getByText("Application sent to Orchard.").waitFor();
  await click(owner, "Hiring");
  await pick(owner, "Status for Sam Green", "Interview");
  await owner.waitForFunction(() => document.querySelector(".applicant .picker")?.textContent === "Interview");
  await click(owner, "Close job");
  await owner.getByText("Job closed.").waitFor();

  await reader.reload({ waitUntil: "networkidle" });
  await click(reader, "Applications");
  await reader.locator(".listing").filter({ hasText: "Interview" }).click();
  await reader.getByRole("article").getByText("Closed", { exact: true }).waitFor();
  assert(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await reader.getByText("Your application").click();
  await click(reader, "Withdraw application");
  await click(reader, "Confirm withdrawal");
  await reader.getByText(/Your applications and their status/).waitFor();
  await click(owner, "Hiring");
  await owner.getByText("No applications yet.").waitFor();
  await click(owner, "Reopen job");
  await owner.getByText("Job reopened.").waitFor();

  // The default selection changes while the candidate is signing in.
  const next = await open(1200);
  await click(next, "Apply for free");
  sql("set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004';" +
    "select notebook_post('Fresh','New role','Oslo','Remote','Contract','','This is the new top role.');");
  await login(next, 3);
  await next.locator(".listing").filter({ hasText: "New role" }).waitFor();
  await next.locator("dialog").getByText("School Librarian").waitFor();
  await fill(next, "Your name", "A Reader");
  await fill(next, "Application note", "My application goes to Orchard.");
  await click(next, "Send application");
  await next.getByText("Application sent to Orchard.").waitFor();
  await click(owner, "Hiring");
  await owner.getByText("A Reader").waitFor();
  // Compare never submits an application. Filters apply to the full query.
  sql("set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004';" +
    "select notebook_post('Moss','Editor','Wellington','Hybrid','Contract','NZ$40 per hour','Edit a local nature magazine.');");
  await click(next, "Find jobs");
  await next.getByText("3 roles found").waitFor();
  await next.getByRole("article", { name: "School Librarian" }).waitFor();
  await next.locator(".listing").filter({ hasText: "Editor" }).click();
  await click(next, "Compare");
  await next.getByRole("dialog").getByText("NZ$40 per hour").waitFor();
  await next.getByRole("dialog").getByText("Not listed").waitFor();
  await click(next, "View second job");
  await next.getByRole("article", { name: "New role" }).waitFor();
  await pick(next, "Sort jobs", "Oldest first");
  await next.getByRole("article", { name: "School Librarian" }).waitFor();
  await fill(next, "Location", "Wellington");
  await next.getByText("2 roles found").waitFor();
  await click(next, "Filters");
  await pick(next, "Employment type", "Contract");
  await pick(next, "Date posted", "Past week");
  await next.getByLabel("Only show jobs with pay listed").check();
  await click(next, "Show results");
  await next.getByText("1 role found").waitFor();
  await click(next, "Save Editor at Moss");
  await next.getByText("Job saved.").waitFor();
  await click(next, "Find jobs");
  await next.getByText("1 role found").waitFor();
  assert.equal(await next.getByLabel("Location", { exact: true }).inputValue(), "Wellington");
  await click(next, "Saved");
  await next.getByRole("article", { name: "Editor" }).waitFor();
  await click(next, "Find jobs");
  await next.getByText("1 role found").waitFor();
  assert.equal(await next.getByLabel("Location", { exact: true }).inputValue(), "Wellington");

  await click(next, "Clear all");
  await next.getByText("3 roles found").waitFor();
  const first = next.locator(".listing").first();
  await first.focus();
  await next.keyboard.press("ArrowDown");
  await next.getByRole("article", { name: "New role" }).waitFor();
  await next.keyboard.press("ArrowUp");
  await next.getByRole("article", { name: "Editor" }).waitFor();
  await next.getByRole("heading", { level: 1, name: "Who’s hiring?" }).waitFor();
  await click(next, "Remote");
  await next.getByRole("heading", { level: 1, name: "Remote jobs" }).waitFor();
  await next.getByText("1 role found").waitFor();
  assert.equal(await next.getByRole("combobox", { name: "Workplace" }).textContent(), "Remote");
  await click(next, "Full-time");
  await next.getByText("No roles match your search.").waitFor();
  await click(next, "Clear all");
  await next.getByRole("heading", { level: 1, name: "Who’s hiring?" }).waitFor();

  // A signed-out reader can save a search after verification, even on a phone.
  await click(reader, "Account");
  await reader.getByText("user2@example.org").waitFor();
  await reader.keyboard.press("Escape");
  await reader.getByRole("dialog").waitFor({ state: "hidden" });
  await click(reader, "Account");
  await click(reader, "Sign out");
  await fill(reader, "Search jobs", "Hybrid editor");
  await fill(reader, "Location", "Wellington");
  await click(reader, "Past 24h");
  await click(reader, "Pay listed");
  await reader.getByText("1 role found").waitFor();
  await click(reader, "Save search");
  await login(reader, 2);
  await reader.getByText("Search saved.").waitFor();
  await click(next, "Saved searches");
  await next.getByText(/Enter a keyword or choose a filter/).waitFor();
  await click(next, "Close");
  sql("set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004';" +
    "select notebook_post('Fern','Science Editor','Wellington','Hybrid','Part-time','NZ$60 per hour','Work on science publications.');");
  await reader.reload({ waitUntil: "networkidle" });
  await click(reader, "Saved searches");
  const saved = reader.getByRole("dialog").getByRole("button", { name: /^Hybrid editor/ });
  await saved.click();
  await reader.getByText("2 roles found").waitFor();
  assert.equal(await reader.getByLabel("Search jobs").inputValue(), "Hybrid editor");
  assert.equal(await reader.getByLabel("Location", { exact: true }).inputValue(), "Wellington");
  assert.equal(await reader.locator(".quick-filters [aria-pressed=true]").count(), 2);
  assert(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await reader.locator(".listing").last().click();
  await click(reader, "← Back to list");
  await reader.waitForFunction(() => document.activeElement === [...document.querySelectorAll(".listing")].at(-1));
  await click(reader, "Saved searches");
  await reader.getByRole("button", { name: /^Remove search/ }).click();
  await reader.getByText(/Enter a keyword or choose a filter/).waitFor();
  await click(reader, "Close");
  await click(reader, "Saved searches");
  await reader.getByText(/Enter a keyword or choose a filter/).waitFor();

  sql("set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004';" +
    "select notebook_post('City','Planner '||i,'Paris','Hybrid','Contract','','Plan the next tram route.') " +
    "from generate_series(1,22) i;");
  await fill(next, "Search jobs", "Paris planner");
  await next.getByText("22 roles found").waitFor();
  await next.locator(".listing").nth(9).click();
  const viewed = await next.getByRole("article").getAttribute("aria-label");
  const scroll = await next.evaluate(() => window.scrollY);
  assert(scroll > 0);
  await click(next, "Saved");
  await next.getByRole("article", { name: "Editor" }).waitFor();
  await click(next, "Find jobs");
  await next.getByRole("article", { name: viewed }).waitFor();
  await next.waitForFunction(y => Math.abs(window.scrollY - y) <= 1, scroll);
  await click(next, "Next");
  await next.getByText("Page 2").waitFor();
  await click(next, "Saved");
  await click(next, "Find jobs");
  await next.getByText("Page 2").waitFor();
  assert.equal(await next.locator(".listing").count(), 2);

  // Browse across the page boundary without losing the detail or the active row.
  await next.setViewportSize({ width: 390, height: 844 });
  await next.locator(".listing").first().click();
  const pageTwo = await next.getByRole("article").getAttribute("aria-label");
  await click(next, "Previous job");
  await next.getByText("20 of 22").waitFor();
  await click(next, "Next job");
  await next.getByRole("article", { name: pageTwo }).waitFor();
  await click(next, "Next job");
  await next.getByText("22 of 22").waitFor();
  assert(await next.getByRole("button", { name: "Next job" }).isDisabled());
  await click(next, "← Back to list");
  await next.waitForFunction(() => document.activeElement === [...document.querySelectorAll(".listing")].at(-1));

  // Reopening a tab must not resurrect a position that's no longer available.
  await next.locator(".listing").last().click();
  const removed = await next.getByRole("article").getAttribute("aria-label");
  assert.match(removed, /^Planner [0-9]+$/);
  await click(next, "Saved");
  await next.locator(".listing").first().waitFor();
  sql("update hiring.jobs set is_open=false where title='" + removed + "';");
  await click(next, "Find jobs");
  await next.getByText("21 roles found").waitFor();
  assert.equal(await next.locator(".listing").count(), 1);
  assert.equal(await next.getByRole("article", { name: removed }).count(), 0);
  await next.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  assert(await next.evaluate(() => document.querySelector(".pages").getBoundingClientRect().bottom <=
    document.querySelector("nav").getBoundingClientRect().top));
  await t.test("profile, ranked jobs, saved drafts and employer edits across sessions", async () => {
    const candidate = await open(390);
    await click(candidate, "My profile");
    await login(candidate, 2);
    await candidate.getByRole("button", { name: "Save profile" }).waitFor();
    assert(await candidate.getByRole("button", { name: "Save profile" }).evaluate(el =>
      el.getBoundingClientRect().bottom <= window.innerHeight));
    await fill(candidate, "Full name", "Sam Green");
    await fill(candidate, "Target role", "Librarian");
    await fill(candidate, "Preferred location", "Wellington");
    await pick(candidate, "Preferred workplace", "On-site");
    await fill(candidate, "Skills", "bilingual, storytelling");
    await fill(candidate, "Introduction", "I run a Saturday reading group.");
    await fill(candidate, "Résumé or portfolio link", "https://example.org/sam");
    await click(candidate, "Save profile");
    await candidate.locator(".listing").first().filter({ hasText: "School Librarian" }).waitFor();
    await candidate.locator(".listing").first().click();
    await candidate.getByText("Matches your profile").waitFor();
    await click(candidate, "Apply for free");
    assert.equal(await candidate.getByLabel("Your name").inputValue(), "Sam Green");
    await click(candidate, "Write from my profile");
    const note = await candidate.getByLabel("Application note").inputValue();
    assert.match(note, /School Librarian/);
    assert.match(note, /Saturday reading group/);
    assert.match(note, /https:\/\/example.org\/sam/);
    await click(candidate, "Save draft");
    await click(candidate, "Resume draft");
    await click(candidate, "Close");

    // The owner can change a job before the first submission, including when
    // a candidate has a draft. The private draft must not be visible to them.
    const employer = await open(1240);
    await click(employer, "Hiring");
    await login(employer, 1);
    await click(employer, "＋ Post a job");
    await fill(employer, "Company", "City Library");
    await fill(employer, "Job title", "Weekend Coordinator");
    await fill(employer, "Location or eligible region", "Wellington");
    await fill(employer, "Job description", "Organize activities for local families on Saturdays.");
    await click(employer, "Publish job");
    await employer.getByText("No applications yet.").waitFor();
    await click(candidate, "Find jobs");
    await click(candidate, "Find jobs");
    await fill(candidate, "Search jobs", "Weekend Coordinator");
    await candidate.locator(".listing").filter({ hasText: "Weekend Coordinator" }).click();
    await click(candidate, "Apply for free");
    await fill(candidate, "Application note", "My private work in progress.");
    await candidate.keyboard.press("Escape");
    await click(candidate, "Keep editing");
    assert.equal(await candidate.getByLabel("Application note").inputValue(), "My private work in progress.");
    await click(candidate, "Save draft");
    await candidate.getByText("Private draft").waitFor();
    await click(employer, "Hiring");
    await employer.getByText("No applications yet.").waitFor();
    assert.equal(await employer.getByText("My private work in progress.").count(), 0);
    await click(employer, "Edit job");
    await fill(employer, "Pay range and currency (optional)", "NZ$45 per hour");
    await click(employer, "Save changes");
    await employer.getByText("Job updated.").waitFor();

    await candidate.reload({ waitUntil: "networkidle" });
    await click(candidate, "Applications");
    await pick(candidate, "Application status", "Drafts");
    await candidate.locator(".listing").filter({ hasText: "Weekend Coordinator" }).click();
    await candidate.getByText("NZ$45 per hour").last().waitFor();
    await click(candidate, "Resume draft");
    await candidate.getByRole("alert").filter({ hasText: "job changed" }).waitFor();
    assert.equal(await candidate.getByLabel("Application note").inputValue(), "My private work in progress.");
    await candidate.getByRole("textbox", { name: "Application note" }).fill("I’ve planned three Saturday festivals.");
    await click(candidate, "Send application");
    await candidate.getByText("Application sent to City Library.").waitFor();
    await click(employer, "Hiring");
    await employer.getByText("I’ve planned three Saturday festivals.").waitFor();
    assert.equal(await employer.getByRole("button", { name: "Edit job" }).count(), 0);
    await pick(employer, "Filter applicants", "Applied");
    await pick(employer, "Status for Sam Green", "Interview");
    await employer.getByText("No applicants at this stage.").waitFor();
    await pick(employer, "Filter applicants", "Interview");
    await employer.getByText("Sam Green").waitFor();
    await click(candidate, "Applications");
    await pick(candidate, "Application status", "Interview");
    await candidate.locator(".listing").filter({ hasText: "Weekend Coordinator" }).waitFor();
    await pick(candidate, "Application status", "Drafts");
    await candidate.locator(".listing").filter({ hasText: "School Librarian" }).click();
    await candidate.getByText("Private draft").click();
    await click(candidate, "Discard draft");
    await click(candidate, "Confirm discard");
    await candidate.getByText(/No drafts yet/).waitFor();
    await click(candidate, "Find jobs");
    await click(candidate, "My profile");
    await click(candidate, "Delete profile");
    await click(candidate, "Confirm deletion");
    await candidate.getByText(/Profile deleted/).waitFor();
    await click(candidate, "My profile");
    await candidate.getByLabel("Full name").waitFor();
    assert.equal(await candidate.getByLabel("Full name").inputValue(), "");
    await fill(candidate, "Full name", "Unsaved name");
    await click(candidate, "Close");
    await click(candidate, "Discard changes");
    await candidate.getByRole("dialog").waitFor({ state: "hidden" });
    await candidate.close();
    await employer.close();
  });
  assert.deepEqual(errors, []);
});
