import test from "node:test";
import assert from "node:assert/strict";
import { Worker as NodeWorker } from "node:worker_threads";
import { listingFacts } from "../server/listingFacts.js";
import { demoRequest } from "../src/jobs/demo.js";
import { withFacts } from "../src/jobs/facts.js";
import { openIndex, reader } from "../src/jobs/fit.js";
import { terms } from "../src/jobs/gist.js";
import { compareIntent, isRemote, remoteLocationMatcher, remoteWorkPlace, searchIntent } from "../src/jobs/intent.js";
import { asksYears, guideFor, parseQuestion } from "../src/jobs/questions.js";
import { forgetRanking, rankedCatalog } from "../src/jobs/ranking.js";
import { allows, readSearch } from "../src/jobs/seek.js";

const base = { title:"Software Engineer", company:"Example", location:"Remote, India", workplace:"Remote", commitment:"Full-time",
  is_open:true, posted:"2026-12-20T00:00:00Z", description:"Build reporting services.", matches:[] };
const make = (id, fields) => ({ ...base, id, company:id, ...fields });
const compact = ({ description, ...job }) => job;
const filters = { search_text:"", region:"", work_filter:"", job_type:"", posted_days:0, with_pay:false, oldest_first:false,
  category:"", level:"", view_name:"find", best_match:true, wall:true, all:true, page_start:0 };
const search = (jobs, changes) => demoRequest({ live:true, device:false, catalog:{ jobs, checked:"2026-12-24" } }, "jobs", { ...filters, ...changes });

test("experience guidance works with compact, rich, and earlier listings", () => {
  const range = listingFacts(make("range", { description:"Requirements\n1–3 years of experience in software engineering." }));
  const zero = listingFacts(make("no experience", { description:"No previous experience required. Training is provided." }));
  const detailed = listingFacts(make("over", { description:"Requirements\n2+ years of experience in Python.\n5+ years of total work experience." }));
  const previous = make("previous", { description:"", years:2 });
  const packedEarlier = make("packed earlier", { description:"", facts:[[], 2] });
  const unknown = make("unknown", { description:"", years:null });
  const guide = years => guideFor({ place:"", years });
  assert.deepEqual([range.years, range.yearsMax, detailed.years, zero.years], [1, 3, 5, 0]);
  assert.equal(asksYears({ ...compact(range), get title() { assert.fail("the search uses compact facts"); } }), 1);
  for (const job of [range, compact(range), previous, packedEarlier]) assert.ok(guide(2)(job).reasons, job.id);
  for (const job of [range, compact(range)]) assert.equal(guide(4)(job).skip, "Above the listed range");
  for (const job of [detailed, compact(detailed)]) assert.equal(guide(2)(job).skip, "Below the listed experience");
  assert.equal(guide(2)(unknown).skip, "No clear experience range");
  assert.equal(guide(0)(compact(zero)).reasons[0].label, "No experience required");
  assert.equal(parseQuestion("Which jobs in India with 0–2 years?").guide.years, 2);
  assert.equal(parseQuestion("Which jobs with 3 yoe?").guide.years, 3);
  assert.equal(parseQuestion("Which jobs in India with two years of experience or fewer?").guide.years, 2);
});

test("a legacy search cannot use an old low minimum when the advert states a higher one", async () => {
  const description = years => "Requirements\n" + years + "+ years of experience in Java.";
  const junior = make("current", { title:"Junior Software Engineer", years:2, description:description(2) });
  const stale = make("stale", { title:junior.title, years:2, description:description(5) });
  const packedStale = { ...stale, id:"packed stale", facts:[[], 2], description:description("fourteen") };
  for (const query of ["junior software engineer", "software engineer 2 years", "junior software engineer in India 2 years"]) {
    assert.equal(allows(readSearch(query), junior), true);
    assert.equal(allows(readSearch(query), stale), false);
    assert.equal(allows(readSearch(query), packedStale), false);
    const { rows } = await search([junior, stale, packedStale], { search_text:query, wide:true });
    assert.deepEqual(rows.map(job => job.id), [junior.id]);
  }
  const guide = guideFor({ place:"", years:2 });
  assert.ok(guide(junior).reasons);
  assert.equal(guide(stale).skip, "Below the listed experience");
  assert.equal(guide(packedStale).skip, "Below the listed experience");
});

test("remote scope distinguishes residence requirements, lists and nationality", async () => {
  const world = { location:"Remote, Worldwide", only:null };
  const titles = ["Software Engineer - US only", "Software Engineer (Remote US only)"];
  const addTravel = make("travel", { ...world, description:"Must reside in the US and be able to travel." });
  const canTravel = make("can travel", { ...world, description:"Must reside in the US and can travel." });
  const addCountry = listingFacts(make("countries", { ...world, description:"Must reside in the US and Canada." }));
  const moreCountries = listingFacts(make("more countries", { ...world, description:"Must reside in the U.S., Canada, or Portugal." }));
  const openList = make("open list", { ...world, description:"Must reside in the US or elsewhere with regular travel." });
  const nationality = make("nationality", { ...world, description:"Applicants must be US citizens." });
  const apac = make("APAC only India", { location:"Remote, APAC", only:"in" });
  const regional = make("APAC country list", { title:"Software Engineer (Japan, Singapore) - Remote", location:"Remote, APAC", only:null });
  const matcher = place => remoteLocationMatcher(place);
  for (const job of [...titles.map(title => make(title, { ...world, title })), addTravel, canTravel, compact(addCountry), compact(moreCountries)]) {
    assert.equal(matcher("India")(job), "restricted", job.title);
    assert.equal(matcher("US")(job), "remote", job.title);
  }
  assert.equal(matcher("Canada")(addTravel), "restricted");
  assert.equal(matcher("Canada")(canTravel), "restricted");
  assert.equal(matcher("Canada")(compact(addCountry)), "remote");
  assert.equal(addCountry.onlyCountries, "us; ca");
  assert.equal(matcher("Portugal")(compact(moreCountries)), "remote");
  assert.equal(matcher("India")(openList), "global");
  assert.equal(matcher("India")(nationality), "global");
  assert.equal(matcher("India")(regional), "abroad");
  assert.equal(matcher("Japan")(regional), "local");
  assert.equal(matcher("Singapore")(regional), "local");
  const picks = (place, job) => guideFor({ place, years:null })(job).reasons[0];
  assert.deepEqual(picks("India", apac), { label:"Remote in India", proof:"The employer limits locations to India." });
  assert.match(picks("Canada", compact(addCountry)).label, /United States or Canada/);
  assert.match(picks("Singapore", regional).label, /Japan or Singapore/);
  const { rows } = await search([addTravel, compact(addCountry), regional], { search_text:"remote from Canada", wide:true });
  assert.deepEqual(rows.map(job => job.id), [addCountry.id]);
});

test("an explicit country list means the whole list in every spelling and order", async () => {
  const matches = (job, place) => ["local", "remote", "global"].includes(remoteLocationMatcher(place)(job));
  const examples = [
    ["Engineer (Malaysia or Singapore only)", "Malaysia", "Singapore"],
    ["Engineer (Singapore or Malaysia only)", "Singapore", "Malaysia"],
    ["Engineer - New Zealand or Australia only", "New Zealand", "Australia"],
    ["Engineer - Australia or New Zealand only", "Australia", "New Zealand"],
  ];
  const jobs = examples.map(([title]) => compact(listingFacts(make(title, { title, location:"Remote, Worldwide", only:null }))));
  const residence = compact(listingFacts(make("either", { location:"Remote, Worldwide", description:"Applicants must reside in either Japan or Singapore." })));
  for (const [i, [, first, second]] of examples.entries()) {
    assert.ok(matches(jobs[i], first), first);
    assert.ok(matches(jobs[i], second), second);
    assert.equal(matches(jobs[i], "India"), false);
  }
  assert.equal(matches(residence, "India"), false);
  assert.ok(matches(residence, "Japan"));
  assert.ok(matches(residence, "Singapore"));
  for (const title of ["Engineer (Unknown Region or Singapore only)", "Engineer - Australia or Unknown Region only", "Engineer - Malaysia market only", "Engineer - Singapore citizens only"]) {
    const job = make(title, { title, location:"Remote, Worldwide" });
    assert.equal(remoteLocationMatcher("India")(job), "global", title);
  }
  const found = await search([...jobs, residence], { search_text:"remote from Malaysia", wide:true });
  assert.deepEqual(found.rows.map(job => job.id).sort(), [jobs[0].id, jobs[1].id].sort());
});

test("remote classification uses arrangement, explicit countries and territorial hints", async () => {
  const india = make("India eligible");
  const global = make("Worldwide", { location:"Worldwide" });
  const regional = make("Open APAC", { location:"Remote, APAC" });
  const narrow = make("Japan and Singapore", { title:"Software Engineer (Japan, Singapore)", location:"Remote, APAC" });
  const town = make("Dallas territory", { title:"Software Engineer – Dallas, TX", location:"Worldwide" });
  const residence = listingFacts(make("US only", { description:"Applicants must reside in the United States." }));
  const hybrid = make("Office days", { title:"Software Engineer – 4 days in clinic, 1 day remote", workplace:"Not listed" });
  const inferred = make("Remote title", { title:"Software Engineer (Remote)", location:"India", workplace:"Not listed" });
  for (const title of ["Software Engineer (not remote)", "Remote Sensing Engineer", "Engineer - Hybrid, 2 days remote", "Engineer - 60% remote"])
    assert.equal(isRemote({ ...inferred, title }), false, title);
  const at = remoteLocationMatcher("India");
  assert.equal(isRemote(hybrid), false);
  assert.equal(isRemote(inferred), true);
  assert.equal(at(global), "global");
  assert.equal(at(town), "check");
  assert.equal(at(narrow), "abroad");
  assert.equal(at(compact(residence)), "restricted");
  assert.equal(remoteLocationMatcher("Singapore")(narrow), "local");
  assert.equal(remoteLocationMatcher("APAC")(narrow), "local");
  assert.equal(remoteWorkPlace(narrow), "Japan; Singapore");
  assert.equal(remoteWorkPlace(global), undefined);
  const intent = searchIntent({ goal:"Software Engineer", region:"India", workplace:"Remote" });
  assert.equal(compareIntent(intent, town).where, "check");
  assert.equal(compareIntent(intent, town).blocked, false);
  assert.equal(compareIntent(intent, narrow).blocked, true);

  const jobs = [india, global, regional, narrow, town, compact(residence), hybrid, inferred];
  for (const changes of [{ search_text:"remote from India" }, { region:"India", work_filter:"Remote" },
    { guide:{ place:"India", years:null } }, { search_text:"remote from India", wide:true }]) {
    const { rows } = await search(jobs, changes);
    assert.deepEqual(rows.map(job => job.id).sort(), ["Dallas territory", "India eligible", "Open APAC", "Remote title", "Worldwide"], JSON.stringify(changes));
    assert.ok(rows.find(job => job.id === town.id).guidance.some(reason => reason.label === "Check remote location"));
    assert.ok(!rows.find(job => job.id === global.id).guidance?.some(reason => reason.label === "Check remote location"));
  }
  const fromAPAC = await search(jobs, { region:"APAC", work_filter:"Remote" });
  assert.ok(fromAPAC.rows.some(job => job.id === narrow.id));
  assert.ok(!fromAPAC.rows.some(job => job.id === residence.id));
});

test("equally relevant remote results prefer explicit eligibility before worldwide or check", async () => {
  const ambiguous = make("territory", { title:"Software Engineer – Dallas, TX", location:"Remote, Worldwide" });
  const worldwide = make("abroad cities and global", { location:"Sofia, Bulgaria; Zurich, Switzerland; Remote, Worldwide" });
  const confirmed = make("local", { location:"Remote, India" });
  const excluded = make("wrong country", { location:"Remote, Japan" });
  const jobs = [ambiguous, worldwide, confirmed, excluded];
  for (const changes of [{ search_text:"remote from India" }, { guide:{ place:"India", years:null } }, { region:"India", work_filter:"Remote" }]) {
    const { rows } = await search(jobs, changes);
    assert.deepEqual(rows.map(job => job.id), [confirmed.id, worldwide.id, ambiguous.id], JSON.stringify(changes));
    assert.deepEqual(rows.map(job => job.searchLocation), ["local", "global", "check"]);
    assert.match(rows[1].guidance.find(reason => reason.label === "Other listed locations")?.proof || "", /Sofia.*Zurich/);
  }
});

test("only explicit Indian work areas survive in compact listings", async () => {
  const limited = listingFacts(make("limited", { description:"This role will be remote, and based in India (only in Maharashtra)." }));
  const nationwide = listingFacts(make("nationwide", { description:"This role can be performed anywhere in India." }));
  const detailNotLimit = listingFacts(make("context", { description:"Our support team is based in India (Maharashtra)." }));
  assert.equal(limited.indiaAreas, "Maharashtra");
  assert.equal(nationwide.indiaAreas, undefined);
  assert.equal(detailNotLimit.indiaAreas, undefined);
  assert.equal(remoteWorkPlace(compact(limited)), "Maharashtra");
  for (const shape of [job => job, compact]) {
    const jobs = [limited, nationwide, detailNotLimit].map(shape);
    const [maharashtra, india] = jobs;
    assert.equal(remoteLocationMatcher("Bengaluru")(maharashtra), "restricted");
    assert.equal(remoteLocationMatcher("Pune")(maharashtra), "remote");
    assert.equal(remoteLocationMatcher("Bengaluru")(india), "remote");
    const pick = place => guideFor({ place, years:null });
    assert.match(pick("Bengaluru")(maharashtra).skip, /employer’s list/);
    assert.match(pick("Pune")(maharashtra).reasons[0].label, /Maharashtra/);
    assert.ok(pick("Bengaluru")(india).reasons);
    const result = await search(jobs, { search_text:"software engineer remote from Bengaluru", wide:true });
    assert.deepEqual(result.rows.map(job => job.id).sort(), ["context", "nationwide"]);
  }
});

test("required residence in Indian cities and states applies with or without the description", async () => {
  const cities = listingFacts(make("city list", { description:"Location: Remote - India\nTo be considered for this position, you must reside in one of the following cities:\n\n- Karnataka: Bangalore/Bengaluru\n\n- Delhi: Delhi\n- Harayana: Gurugram\n- Chennai: Chennai\n- Maharashtra: Mumbai\n- Maharashtra: Pune\n\nAbout the role:\nYou’ll work alongside teams in Hyderabad." }));
  const state = listingFacts(make("state", { description:"Candidates must be based in Maharashtra only, with occasional travel to Hyderabad." }));
  const inline = listingFacts(make("inline", { description:"You must live in one of these cities: Bengaluru or Hyderabad. You will travel to Pune." }));
  const context = listingFacts(make("context", { description:"Our remote support team is based in Maharashtra only. We have offices in Bengaluru and Pune." }));
  const open = listingFacts(make("open alternatives", { description:"Applicants must reside in Pune or be able to work from anywhere else in India." }));
  assert.equal(cities.indiaAreas, "Bengaluru; Delhi; Gurugram; Chennai; Mumbai; Pune");
  assert.equal(state.indiaAreas, "Maharashtra");
  assert.equal(inline.indiaAreas, "Bengaluru; Hyderabad");
  assert.equal(context.indiaAreas, undefined);
  assert.equal(open.indiaAreas, undefined);
  for (const description of ["Ideally based in Maharashtra.", "We have offices in Maharashtra only.",
    "You must reside in one of the following cities:\n- Pune\n- Somewhere else", "Our managers must reside in Maharashtra only."])
    assert.equal(listingFacts(make("not a residency condition", { description })).indiaAreas, undefined, description);
  for (const [description, allow, deny] of [
    ["Candidates must live in Mumbai or Bengaluru.", ["Mumbai", "Bangalore"], ["Pune", "Hyderabad"]],
    ["You must be based in Maharashtra or Telangana.", ["Pune", "Hyderabad"], ["Bengaluru", "Chennai"]],
    ["You must currently be based in either Maharashtra or Telangana.", ["Pune", "Hyderabad"], ["Bengaluru", "Chennai"]],
  ]) {
    const job = compact(listingFacts(make("residency", { description })));
    for (const place of allow) assert.equal(remoteLocationMatcher(place)(job), "remote", description);
    for (const place of deny) assert.equal(remoteLocationMatcher(place)(job), "restricted", description);
  }
  for (const shape of [job => job, compact]) {
    const jobs = [cities, state, inline, context, open].map(shape);
    assert.equal(remoteLocationMatcher("Hyderabad")(jobs[0]), "restricted");
    assert.equal(remoteLocationMatcher("Jaipur")(jobs[0]), "restricted");
    assert.equal(remoteLocationMatcher("Bangalore")(jobs[0]), "remote");
    assert.equal(remoteLocationMatcher("Bengaluru")(jobs[1]), "restricted");
    assert.equal(remoteLocationMatcher("Pune")(jobs[1]), "remote");
    assert.ok(guideFor({ place:"Pune", years:null })(jobs[1]).reasons);
    assert.ok(guideFor({ place:"Bengaluru", years:null })(jobs[1]).skip);
    const result = await search(jobs, { search_text:"software engineer remote from Hyderabad", wide:true });
    assert.deepEqual(result.rows.map(job => job.id).sort(), ["context", "inline", "open alternatives"]);
    const either = await search(jobs, { search_text:"software engineer remote from Hyderabad or Pune", wide:true });
    assert.deepEqual(either.rows.map(job => job.id).sort(), ["city list", "context", "inline", "open alternatives", "state"]);
  }
});

test("remote cards name the requested eligible city and keep the original opening", async () => {
  const places = "Bengaluru; Delhi; Gurugram; Chennai; Mumbai; Pune";
  const cities = make("six cities", { description:"", indiaAreas:places, url:"https://example.com/opening" });
  const state = make("one state", { description:"", indiaAreas:"Maharashtra" });
  const worldwide = make("worldwide", { location:"Remote, Worldwide" });
  const country = make("two countries", { title:"Software Engineer (Japan, Singapore)", location:"Remote, APAC" });
  const ones = [cities, state, worldwide, country];
  const get = async (id, changes) => (await search(ones, changes)).rows.find(job => job.id === id);
  const placeOnCard = job => terms({ job, openings:[job] }).place;
  for (const changes of [{ search_text:"software engineer remote from Pune" }, { search_text:"software engineer remote from Hyderabad or Pune", wide:true },
    { guide:{ place:"Pune", years:null } }, { region:"Pune", work_filter:"Remote" }]) {
    const job = await get(cities.id, changes);
    assert.equal(placeOnCard(job), "in Pune +5 cities");
    assert.equal(job.location, cities.location);
    assert.equal(job.url, cities.url);
    assert.ok(job.guidance.some(reason => /Bengaluru.*Pune/.test(reason.proof)));
  }
  for (const from of ["India", "Bengaluru or Pune"])
    assert.equal(placeOnCard(await get(cities.id, { search_text:"remote from " + from })), "in 6 Indian cities");
  assert.equal(await get(cities.id, { search_text:"remote from Hyderabad" }), undefined);
  for (const [id, search_text, where] of [[cities.id, "software engineer", undefined], [state.id, "remote from Pune", "remote"],
    [worldwide.id, "remote from Pune", "global"], [country.id, "remote from Japan", "local"]]) {
    const job = await get(id, { search_text });
    assert.equal(job.searchLocation, where);
    assert.equal(job.remoteLocationLabel, undefined);
  }
});

test("ranking fallback keeps compact India areas and experience when it omits descriptions", async t => {
  forgetRanking(true);
  t.after(() => forgetRanking(true));
  t.mock.method(globalThis, "fetch", () => assert.fail("ranking must keep the profile and postings local"));
  const text = "This role will be remote, and based in India (only in Maharashtra).\nRequirements\n2+ years of experience in Java.";
  const job = listingFacts(make("Maharashtra", { description:text }));
  const packed = withFacts({ jobs:[job] }, reader()).jobs.map(compact);
  const legacy = make("Legacy minimum", { years:5, description:"" });
  const jobs = [packed[0], legacy];
  const catalog = { facts:true, jobs };
  const result = row => ({ band:row.fit.band, local:row.fit.local, concerns:row.fit.concerns, minimum:row.fit.requirement?.minimum });
  for (const [region, local] of [["Pune", true], ["Bengaluru", false]]) {
    const profile = { goal:"Software Engineer", region, workplace:"Remote", years:"2", skills:"Java" };
    const direct = openIndex(jobs).rank(profile);
    const ranked = await rankedCatalog(catalog, profile, []);
    for (const row of ranked.jobs) assert.deepEqual(result(row), result(direct.find(other => other.id === row.id)), region + " " + row.id);
    assert.equal(ranked.jobs[0].fit.local, local);
    assert.equal(ranked.jobs[0].fit.band === "conflict", !local);
    assert.equal(ranked.jobs[0].fit.concerns.includes("Remote work restricted to Maharashtra"), !local);
    assert.equal(ranked.jobs[1].fit.requirement.minimum, 5);
  }
});

test("ranking corrects stale packed experience on hydration within one revision", async t => {
  forgetRanking(true);
  t.after(() => forgetRanking(true));
  t.mock.method(globalThis, "fetch", () => assert.fail("ranking uses the local catalog"));
  const describe = years => "Requirements\n" + years + "+ years of experience in Java.";
  const raw = listingFacts(make("Analyst", { title:"Software Engineer", description:describe(2) }));
  const [packed] = withFacts({ jobs:[raw] }, reader()).jobs.map(compact);
  Object.freeze(packed.facts);
  const profile = { goal:"Software Engineer", region:"India", workplace:"Remote", years:"2", skills:"Java" };
  const catalog = { revision:"00000000-1111-4222-8333-444444444444", facts:true, jobs:[packed] };
  const fit = async job => (await rankedCatalog({ ...catalog, jobs:[job] }, profile, [])).jobs[0].fit;
  const before = await fit(packed);
  assert.equal(before.requirement.minimum, 2);
  assert.strictEqual(await fit({ ...packed, description:describe(2) }), before, "agreement reuses the warm ranking");
  const hydrated = await fit({ ...packed, description:describe(5) });
  assert.equal(hydrated.requirement.minimum, 5);
  assert.ok(hydrated.concerns.includes("Posting mentions 5 years of experience"));
  assert.equal(hydrated.sameLevel, false);
  assert.ok(hydrated.score < before.score);
  assert.equal(packed.years, 2);
  assert.equal(packed.facts[1], 2);

  forgetRanking(true);
  const known = { ...packed, years:5 };
  assert.equal((await fit(known)).requirement.minimum, 5);
  assert.equal(openIndex([known]).rank(profile)[0].fit.requirement.minimum, 5);
});

test("the same revision reranks only when detail adds an eligibility constraint", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  const errors = [], payloads = [], stopping = [];
  class RankingWorker {
    constructor(url) {
      const code = `import { parentPort } from "node:worker_threads";
        globalThis.fetch = () => { throw new Error("Ranking asks no service"); };
        globalThis.self = { postMessage:message => parentPort.postMessage(message) };
        await import(${JSON.stringify(url.href)});
        parentPort.on("message", data => self.onmessage({ data }));`;
      this.thread = new NodeWorker(new URL("data:text/javascript," + encodeURIComponent(code)));
      this.thread.on("message", data => this.onmessage({ data }));
      this.thread.on("error", error => { errors.push(error); this.onerror({ preventDefault() {} }); });
    }
    postMessage(message) {
      if (message.jobs) payloads.push(message.jobs);
      this.thread.postMessage(message);
    }
    terminate() { stopping.push(this.thread.terminate()); }
  }
  async function reset() {
    forgetRanking(true);
    await Promise.all(stopping.splice(0));
  }
  await reset();
  t.after(async () => {
    await reset();
    if (previous) Object.defineProperty(globalThis, "Worker", previous);
    else delete globalThis.Worker;
  });
  t.mock.method(globalThis, "fetch", () => assert.fail("ranking stays local"));
  const description = "Requirements\n2+ years of experience in Java.";
  const profile = { goal:"Software Engineer", region:"Bengaluru", workplace:"Remote", years:"2", skills:"Java" };
  const revision = "00000000-1111-4222-8333-444444444444";
  const row = fields => {
    const [packed] = withFacts({ jobs:[listingFacts(make("engineer", { description, ...fields }))] }, reader()).jobs.map(compact);
    return Object.freeze(packed);
  };
  const fit = async job => (await rankedCatalog({ revision, facts:true, jobs:[job] }, profile, [])).jobs[0].fit;
  for (const worker of [undefined, RankingWorker]) {
    Object.defineProperty(globalThis, "Worker", { configurable:true, value:worker });
    const packed = row();
    const examples = [
      ["This role will be remote, and based in India (only in Maharashtra).", "Remote work restricted to Maharashtra"],
      ["Must reside in either Japan or Singapore.", "Remote work restricted to Japan or Singapore"],
    ];
    for (const [detail, concern] of examples) {
      await reset();
      const initial = await fit(packed);
      assert.notEqual(initial.band, "conflict");
      assert.strictEqual(await fit({ ...packed, description:description + "\nBuild services with our team." }), initial);
      assert.strictEqual(await fit({ ...packed, description:description + "\nApplicants must reside in India." }), initial);
      const hydrated = { ...packed, description:description + "\n" + detail };
      const warm = await fit(hydrated);
      assert.equal(warm.band, "conflict");
      assert.ok(warm.concerns.includes(concern));
      await reset();
      const cold = await fit(hydrated);
      assert.equal(cold.band, warm.band);
      assert.equal(cold.local, warm.local);
      assert.deepEqual(cold.concerns, warm.concerns);
    }
    await reset();
    const title = row({ title:"Software Engineer (Japan, Singapore)", location:"Remote, APAC" });
    const initial = await fit(title), loads = payloads.length;
    assert.equal(initial.band, "conflict");
    assert.strictEqual(await fit({ ...title, description:description + "\nMust reside in either Singapore or Japan." }), initial);
    assert.equal(payloads.length, loads, "equivalent descriptions keep the worker's feed");
  }
  assert.deepEqual(errors, []);
  assert.ok(payloads.some(([job]) => job.indiaAreas === "Maharashtra"));
  assert.ok(payloads.some(([job]) => job.onlyCountries === "jp; sg"));
  assert.ok(payloads.every(jobs => jobs.every(job => !("description" in job))));
});
