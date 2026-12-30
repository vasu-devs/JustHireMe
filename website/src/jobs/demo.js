import { isPublicId } from "./openingLinks.js";
import { deviceStore, notifyNotebook } from "./storage.js";
import { arriving, forgetCatalog } from "./catalog.js";
import { forgetRanking, rankedCatalog } from "./ranking.js";
import { profileGraph } from "./fit.js";
import { indiaWorkAreas, isInternship, isRemote, locationMatcher, remoteLocationMatcher, searchLocationMatcher } from "./intent.js";
import { checkRemoteLocation, guidedRows, placeAsked } from "./questions.js";
import { hasWord, mentions } from "./terms.js";
import { plain } from "./names.js";
import { allows, beginsName, newcomer, rankJob, readSearch, spelled, vocabulary } from "./seek.js";
import { jobCategory, jobLevel } from "./facets.js";
import { merge, restrictedIndiaLabel } from "./gist.js";
import { payLabel, paysAtLeast } from "./pay.js";
import { placeName, readPlaces } from "./places.js";
// The browser board shares its saved device profile across the old and new routes.
const samples = [
  ["Product Designer", "Papertrail", "Bengaluru, India", "Hybrid", "Full-time", "₹18–26 lakh / year", 18,
    "Design the tools independent bookstores use to manage orders, from a reader’s first request to the moment they collect their book.\n\nYou’ll spend time with shop owners, prototype in Figma and work with two engineers to ship the new ordering flow. We meet in Indiranagar on Tuesdays and Thursdays.\n\nShare one project where talking to customers changed your design. We’ll discuss it in a portfolio review followed by a conversation with the team."],
  ["Frontend Engineer", "Canopy Works", "India", "Remote", "Full-time", "₹24–34 lakh / year", 83,
    "Build a React and TypeScript workspace for mapping urban tree cover. Your first project will make our maps usable on slow connections and with a keyboard.\n\nWe’d like to see a web app you’ve shipped and hear how you measured its performance. Our team works across India and meets online from 11 am to 3 pm IST."],
  ["Data Analyst", "Relay Transit", "Mumbai, India", "On-site", "Full-time", "₹12–17 lakh / year", 170,
    "Help planners see which bus routes need more frequent service. Use SQL and Python to turn ticket and vehicle data into weekly recommendations.\n\nYou’ll work alongside the operations team in Lower Parel. Bring an example of a decision you influenced with data."],
  ["Brand Designer", "Field Notes Studio", "Pune, India", "Remote", "Contract", "₹90,000–1.2 lakh / month", 385,
    "Create the identity for a new series of city guides. Take the visual direction from a few cover sketches through to the final print and digital editions.\n\nThis is a four-month contract with flexible hours. Send two examples of editorial or identity work."],
  ["Backend Engineer", "Northline", "Hyderabad, India", "Hybrid", "Full-time", "₹20–32 lakh / year", 870,
    "Make order tracking reliable for small manufacturers. Work in Go and PostgreSQL to reconcile shipments, handle retries and improve monitoring.\n\nWe’re looking for experience running production services. Our interview includes a collaborative debugging session."],
  ["UX Research Intern", "Papertrail", "Bengaluru, India", "Hybrid", "Internship", "₹35,000 / month", 1530,
    "Spend twelve weeks learning how to plan interviews, observe booksellers at work and turn notes into practical recommendations. A researcher will mentor you throughout.\n\nStudents and recent graduates are welcome. Tell us about a question you’ve explored in depth."],
  ["Customer Success Associate", "Clay Desk", "India", "Remote", "Part-time", "₹32,000–40,000 / month", 2400,
    "Help independent ceramics studios set up online classes. Run short onboarding calls and write clear answers to common questions.\n\nWork twenty hours a week, Monday to Friday. We’ll ask you to explain a tool you use every day to a first-time customer."],
  ["Product Manager", "Relay Transit", "Mumbai, India", "Hybrid", "Full-time", "", 5700,
    "Lead the next release of our commuter app. Work with riders and transit partners to make transfers easier to plan.\n\nExperience shipping a consumer product is helpful. Bring an example of how you decided which feature to cut."],
  ["Full Stack Engineer", "Clay Desk", "India", "Remote", "Full-time", "₹17–24 lakh / year", 12800,
    "Build a booking calendar for local artists with Node.js, React and PostgreSQL. Handle waiting lists, refunds and last-minute cancellations.\n\nYou’ll own features from early sketches to release. The interview includes a pairing session with a future teammate."],
];

// The example pipeline is separate from a visitor’s own job history.
function sampleTracker() {
  const entries = [
    ["Juniper", "Product Designer", "Interview", 1, "Prepare portfolio walkthrough"],
    ["Common Ground", "Interaction Designer", "Applied", 3, "Follow up with the design lead"],
    ["Daybreak", "Visual Designer", "Offer", 5, "Review offer details"],
    ["Kite", "Design Systems Lead", "Interview"],
    ["Forma", "Product Designer", "Applied"],
    ["Bloom", "Research Associate", "Applied"],
    ["Arc Press", "Brand Designer", "Interested"],
    ["Corner Shop", "Design Lead", "Interested"],
    ["Plume", "UX Designer", "Interested"],
    ["Signal House", "Product Designer", "Interested"],
  ];
  return new Map(entries.map(([company, title, stage, days, note = ""], index) => {
    const id = "sample-" + index;
    const due = new Date();
    due.setDate(due.getDate() + (days || 0));
    const deadline = days ? [due.getFullYear(), String(due.getMonth() + 1).padStart(2, "0"), String(due.getDate()).padStart(2, "0")].join("-") : "";
    return [id, { id, company, title, stage, note, deadline, sample: true }];
  }));
}

// Title, company and type of each sample, for the demo's filter counts.
export const sampleJobs = samples.map(([title, company, , , commitment]) => ({ title, company, commitment }));

function exampleBoard() {
  const jobs = samples.map(([title, company, location, workplace, commitment, pay, minutes, description], i) => ({
    id: String(i + 1), revision: 1, title, company, location, workplace, commitment, pay, description,
    posted: new Date(Date.now() - minutes * 60000).toISOString(), is_open: true,
  }));
  const profile = {
    full_name: "Mira Shah", goal: "Designer", region: "Bengaluru", workplace: "Hybrid",
    skills: "Figma, Interviews, Prototyping", portfolio: "",
    projects: "Bookshop checkout — Tested a Figma prototype with six independent booksellers.",
    introduction: "I design ordering tools for independent shops. My last project began with interviews at six bookstores and a prototype we tested at the checkout counter.",
  };

  return { jobs, profile, tracker: sampleTracker(), saved: new Set(), applications: new Map(), searches: new Map(), drafts: new Map() };
}

const temporary = exampleBoard();

function matching(profile, job) {
  if (!profile) return [];
  const { goal, region, workplace, skills } = profile;
  const description = (job.title + " " + job.description).toLowerCase();
  const terms = new Map(skills.split(",").map(s => [s.trim().toLowerCase(), s.trim()]));
  return [
    job.title.toLowerCase().includes(goal.toLowerCase()) && goal,
    job.location.toLowerCase().includes(region.toLowerCase()) && region,
    job.workplace === workplace && workplace,
    ...[...terms].filter(([key]) => mentions(description, key)).map(([, value]) => value),
  ].filter(Boolean);
}

// A public row is immutable for its snapshot. Let old rows and their text
// go together when a new collection or ranking replaces them.
const searchText = new WeakMap();
const postedTimes = new WeakMap();
function textOf(job, live = true) {
  let parts = searchText.get(job);
  if (!parts) {
    let text;
    parts = { title:plain(job.title || ""), company:plain(job.company || ""), name:[job.title, job.company, job.location, job.workplace, job.commitment].join(" ").toLowerCase(),
      get text() { return text ??= (job.description || "").toLowerCase(); } };
    // The example board’s own jobs can be edited.
    if (live) searchText.set(job, parts);
  }
  return parts;
}
// The words a misspelt one could have been: read once for each list of jobs.
const spellings = new WeakMap();
function wordsOf(jobs, key) {
  if (!spellings.has(key)) spellings.set(key, vocabulary(jobs.map(job => job.title + " " + job.company + " " + job.location)));
  return spellings.get(key);
}
// Warm the search when someone enters the box. Leave time for typing and paint
// without paying a nested timer delay for every fixed batch of descriptions.
export async function prepareSearch(jobs) {
  for (let i = 0, since = performance.now(); i < jobs.length; i++) {
    void textOf(jobs[i]).text;
    if ((i + 1) % 16 === 0 && i + 1 < jobs.length && performance.now() - since >= 4) {
      await pause();
      since = performance.now();
    }
  }
}
const pause = () => new Promise(done => setTimeout(done));
function postedTime(job) {
  if (!postedTimes.has(job)) postedTimes.set(job, Date.parse(job.posted));
  return postedTimes.get(job);
}
// One employer can post thirty openings in a minute. Keep at most two of them
// in any nine cards while others from about the same time are waiting. Someone
// who hasn't asked for anything gets three at most in the first 24, however old
// the next ones are, but never a job further from home instead.
function mixEmployers(rows, alike, near) {
  const out = [], held = [], recent = new Map(), first = new Map(), count = (counts, job, by) => counts.set(job.company, (counts.get(job.company) || 0) + by);
  const add = job => {
    out.push(job);
    count(recent, job, 1);
    count(first, job, 1);
    if (out.length > 8) count(recent, out[out.length - 9], -1);
  };
  const often = job => recent.get(job.company) > 1, crowds = job => near && out.length < 24 && first.get(job.company) > 2;
  const release = when => {
    for (let at; (at = held.findIndex(when)) >= 0;) add(held.splice(at, 1)[0]);
  };
  for (const job of rows) {
    release(item => near && !near(item, job) || !crowds(item) && (held.length > 80 || !alike(item, job)));
    if (often(job) || crowds(job)) held.push(job);
    else add(job);
    release(item => !often(item) && !crowds(item));
  }
  return out.concat(held);
}
// The jobs whose descriptions have the words, read a few milliseconds at a time so nothing on the page stalls.
async function mentioning(unread, signal) {
  const found = [];
  await pause();
  for (let i = 0, since = performance.now(); i < unread.length && !signal?.aborted; i++) {
    const [job, plan] = unread[i];
    if (rankJob(plan, textOf(job), job) && allows(plan, job)) found.push(job);
    if (performance.now() - since > 8) { await pause(); since = performance.now(); }
  }
  return found;
}
// How many tiles these make: a role open in nine cities is one.
const tiles = rows => merge(rows).length;
// The highest first. Each value is worked out once, not at every comparison.
function highest(rows, value) {
  const values = rows.map(value);
  return rows.map((_, i) => i).sort((a, b) => values[b] - values[a]).map(i => rows[i]);
}
function listings(board, filters, live) {
  const { jobs, profile, saved, drafts, applications } = board;
  const { view_name, search_text, region, work_filter, job_type, with_pay, posted_days, oldest_first, page_start, category, level } = filters;
  const hiring = view_name === "hiring";
  const terms = search_text.trim(), byRemote = work_filter === "Remote" || filters.guide?.place && !filters.guide.any;
  const inRegion = region && searchLocationMatcher(region, byRemote || readSearch(terms).place === "Remote");
  const regionMatches = new Map();
  const cutoff = Date.now() - posted_days * 86400000;
  const pool = jobs.filter(job => {
    if (live && filters.sharedId && job.id !== filters.sharedId) return false;
    if (filters.employer && job.company !== filters.employer) return false;
    if (live && filters.since && !(job.firstSeen > filters.since)) return false;
    if (live && filters.adjacent && !job.fit?.adjacent) return false;
    if (view_name === "find" && !filters.reading && (!job.is_open || job.awaited)) return false;
    if (view_name === "saved" && !saved.has(job.id)) return false;
    if (view_name === "applications") {
      if (filters.stage_filter === "Draft") {
        if (!drafts.has(job.id)) return false;
      } else if (!applications.has(job.id) || filters.stage_filter && applications.get(job.id).stage !== filters.stage_filter) return false;
    }
    if (work_filter && (work_filter === "Remote" ? !isRemote(job) : work_filter !== job.workplace)) return false;
    if (job_type && (job_type === "Internship" ? !isInternship(job) : job_type !== job.commitment)) return false;
    if (with_pay && !job.pay || posted_days && postedTime(job) < cutoff) return false;
    if (category && jobCategory(job) !== category || level && jobLevel(job) !== level) return false;
    if (!inRegion) return true;
    const where = inRegion(job);
    if (where) regionMatches.set(job.id, where);
    return Boolean(where);
  });
  let ranks = new Map(), silent = new Map(), asked, elsewhere;
  // Someone asking for lakhs means India, and someone asking for pounds means Britain.
  const spent = { "₹":locationMatcher("India"), "£":locationMatcher("United Kingdom") };
  // "unread" collects the jobs whose title, employer and place don't answer, without reading their descriptions.
  const seek = (typed, loose, unread) => {
    // "Marketing in London" is a role and a place. Employers write the place in many ways, so it's compared as one.
    const { place, others } = live ? placeAsked(typed) : { others:typed };
    const plan = readSearch(others), remoteFrom = place && (byRemote || plan.place === "Remote") ? place : undefined;
    const there = place && searchLocationMatcher(place, Boolean(remoteFrom));
    // Whether a job asks for a skill is in its description, so those have to be read.
    if (unread && (plan.pay || plan.words.some(term => term.skill))) return;
    const found = new Map(), silent = new Map(), away = [], places = new Map();
    let started = 0, meant = 0;
    for (const job of pool) {
      if (there) {
        const where = there(job);
        if (!where) { if (!plan.empty) away.push(job); continue; }
        places.set(job.id, where);
      }
      let rank = 3;
      if (!plan.empty) {
        const parts = textOf(job, live), { title, company, name } = parts;
        rank = rankJob(plan, unread ? { title, company, name, text:"" } : parts, job, loose);
      }
      if (!rank && unread) unread.push([job, plan]);
      if (!rank || !allows(plan, job)) continue;
      if (rank && plan.pay && !paysAtLeast(job.pay, plan.pay)) {
        if (rank < 2 || payLabel(job.pay) || spent[plan.pay.sign] && !spent[plan.pay.sign](job.location)) continue;
        silent.set(job, "pay");
      } else if (rank > 1 && plan.early && newcomer(plan, job) < 1) silent.set(job, "years");
      if (silent.has(job)) rank = Math.min(rank, 1);
      if (rank) { found.set(job, rank); if (rank === 1.5) started++; else meant++; }
    }
    // "Excel" is a word of its own, not the start of Excellence. "Engin" is only a start.
    if (started && !beginsName(plan.said)) {
      if (meant >= started) { for (const [job, rank] of found) if (rank === 1.5) found.delete(job); }
      else if (unread) return;
    }
    return { found, silent, place, remoteFrom, plan, away, unread, places };
  };
  const named = answer => [...answer.found.values()].filter(rank => rank > 1).length;
  // From the names alone, or undefined when the descriptions have to decide.
  const answer = names => {
    const list = () => names ? [] : undefined;
    let asked = seek(search_text, false, list());
    if (!asked) return;
    // Nothing yet can mean the last word is only half typed, or that one is misspelt.
    if (names ? !named(asked) : !asked.found.size) {
      const half = seek(search_text, true, list());
      if (names && (!half || named(half))) return;
      if (half.found.size) asked = half;
    }
    if (live && jobs.length && named(asked) < 3) {
      const used = word => { let times = 0; pool.some(job => hasWord(textOf(job).text, word, true) && ++times > 7); return times; };
      const fixed = spelled(search_text, wordsOf(jobs, board.catalog || jobs), used), better = fixed && seek(fixed, false, list());
      if (names && fixed && !better) return;
      // An employer can misspell a word too.
      const sameLimits = better && (!asked.place || asked.place === better.place) &&
        ["years", "place", "hours", "school", "humble", "intern", "noIntern", "fresher", "early", "checkPosting"].every(key => better.plan[key] === asked.plan[key]) &&
        better.plan.pay?.said === asked.plan.pay?.said;
      if (sameLimits && (named(better) > named(asked) * 9 || !asked.found.size && better.found.size)) asked = { ...better, fixed };
    }
    if (!names || named(asked) && !asked.silent.size) return asked;
  };
  let rows = pool;
  if (terms) {
    // Titles, employers and places nearly always decide what is shown. The descriptions then only say how many
    // more jobs mention the words, and that can wait until the page is up.
    asked = live && filters.wall && !filters.wide && !filters.guide && answer(true) || answer();
    silent = asked.silent;
    ranks = asked.found;
    rows = pool.filter(job => ranks.has(job));
    if (asked.place && !asked.remoteFrom && !region && !filters.guide?.place && !asked.plan.empty && ![...ranks.values()].some(rank => rank > 1)) {
      const others = asked.away.filter(job => rankJob(asked.plan, textOf(job, live), job) > 1 && allows(asked.plan, job) &&
        (!asked.plan.pay || paysAtLeast(job.pay, asked.plan.pay)));
      if (others.length) elsewhere = { place:asked.place, words:asked.plan.typed.replace(/ (?:in|at|near|from|around)$/i, ""), count:tiles(others) };
    }
  }
  const timestamp = view_name === "applications"
    ? job => Date.parse(applications.get(job.id)?.submitted || drafts.get(job.id).updated) : postedTime;
  rows = highest(rows, job => oldest_first ? -timestamp(job) : timestamp(job));
  // Within one company the score already accounts for location. Rank before grouping
  // cities so the strongest opening represents each role. Newer postings win ties.
  const companyFit = live && view_name === "find" && filters.employer && filters.best_match && rows.some(job => job.fit?.score > 0);
  if (companyFit) rows = highest(rows, job => job.fit?.score ?? -1);
  else if (filters.best_match) {
    const worth = live ? job => job.fit?.score || 0 : job => matching(profile, job).length;
    // Asking for a role by name puts it first, unless the person can't take it.
    const named = job => job.fit?.band === "conflict" ? 0 : Math.min(ranks.get(job) || 1, job.fit ? 4 : 6);
    const order = new Map(rows.map(job => [job, [named(job), worth(job)]]));
    rows.sort((a, b) => order.get(b)[0] - order.get(a)[0] || order.get(b)[1] - order.get(a)[1]);
  }
  // The board shows jobs that are what was asked for. The ones that only mention the words, or
  // don't say what they pay, are counted and wait for the person to ask.
  let rest = [];
  if (filters.wall && asked && !filters.wide) {
    const named = rows.filter(job => ranks.get(job) > 1);
    // Asked for a figure nobody gives, the page shows the jobs that don't give one, and says so.
    if (!named.length && silent.size) { rest = rows.filter(job => !silent.has(job)); rows = rows.filter(job => silent.has(job)); }
    else if (named.length || asked.plan.role || asked.plan.pay) { rest = rows.filter(job => ranks.get(job) <= 1); rows = named; }
  }
  // Without a résumé or a place in the search, the jobs someone can take from where they are come first.
  const guidePlace = live && filters.guide?.place !== "Anywhere" && filters.guide?.place;
  const home = live && !companyFit && filters.near && !asked?.place && !region && !guidePlace ? remoteLocationMatcher(filters.near) : null;
  // A job that arrived among another country's is in that country, and needs no reading.
  const country = home && readPlaces(filters.near).places[0]?.country, abroad = job => { const place = board.catalog?.places?.[job.part]; return place && place !== country && place !== "any" && place !== "other"; };
  const close = new Map(home && rows.map(job => [job, !abroad(job) && ["local", "remote", "global"].includes(home(job)) ? 1 : 0]));
  let near = 0, shown;
  // A role open in nine cities is shown by the one that's nearest.
  if (home) rows = highest(rows, job => close.get(job));
  const inGuide = guidePlace && searchLocationMatcher(guidePlace, !filters.guide.any);
  const locationOf = job => {
    const typed = asked?.places.get(job.id), region = regionMatches.get(job.id), guided = inGuide && inGuide(job);
    return [typed, region, guided].includes("check") ? "check" : guided || region || typed;
  };
  const locationRank = { local:.3, remote:.3, global:.2, check:.1 };
  if (live && view_name === "find" && !oldest_first && !filters.employer && !rows.some(job => job.fit)) {
    // A role open in nine cities is one of its employer's cards, not nine. Among a
    // day's jobs, the ones that say what they pay come first.
    const newest = rows.reduce((last, job) => Math.max(last, postedTime(job)), 0), rank = job => {
      const here = close.get(job) || 0;
      near += here;
      const location = locationRank[locationOf(job)] || 0;
      if (!filters.best_match || !asked) return here * 100 + location;
      const named = ranks.get(job) || 0;
      return (named >= 3.5 ? 4 : Math.floor(named)) * 1000 + here * 100 + named * 10 + (asked.plan.early || asked.plan.intern ? newcomer(asked.plan, job) : 0) + location;
    };
    const roles = new Map(merge(rows).map(role => [role.job, role.openings]));
    const listed = [...roles.keys()].map(job => [job, rank(job), -Math.floor((newest - postedTime(job)) / 86400000), +!!payLabel(job.pay)])
      .sort(([, r, d, p], [, s, e, q]) => s - r || e - d || q - p);
    // With words typed, jobs wait only for others that answer them as well, from the same day. Without, for a day.
    const at = new Map(listed.map(([job, rank, day, pays]) => [job, { rank, day, pays }]));
    const alike = (a, b) => (a = at.get(a), b = at.get(b), a.rank === b.rank && (asked ? a.day === b.day && a.pays === b.pays : a.day - b.day < 2));
    rows = mixEmployers(listed.map(([job]) => job), alike, asked ? undefined : (a, b) => at.get(a).rank === at.get(b).rank).flatMap(job => roles.get(job));
    shown = roles.size;
  }
  const requestedPlaces = [asked?.place, region, guidePlace].filter(Boolean).flatMap(place => readPlaces(place).places);
  const page = results => results.slice(page_start, filters.all ? undefined : page_start + 21).map(job => {
    const application = applications.get(job.id);
    const searchLocation = locationOf(job), guidance = [...job.guidance || []];
    const areas = (searchLocation === "local" || searchLocation === "remote") && indiaWorkAreas(job);
    const remoteLocationLabel = areas && restrictedIndiaLabel(areas, requestedPlaces);
    if (remoteLocationLabel && !guidance.some(reason => reason.proof === areas))
      guidance.push({ label:"Eligible locations", proof:areas.replaceAll("; ", " · ") });
    if (searchLocation === "check" && !guidance.some(reason => reason.label === "Check remote location")) guidance.push(checkRemoteLocation(job));
    if (searchLocation === "global") {
      const places = readPlaces(job.location).places.filter(place => place.region !== "global").map(placeName).filter(Boolean);
      if (places.length) guidance.push({ label:"Other listed locations", proof:[...new Set(places)].join(" · ") });
    }
    return {
      ...job, total: results.length, mine: hiring,
      ...(remoteLocationLabel ? { remoteLocationLabel } : {}),
      ...(searchLocation ? { searchLocation } : {}), ...(guidance.length ? { guidance } : {}),
      ...(hiring ? { applicants: application ? 1 : 0 } : {
        draft: drafts.get(job.id), matches: live ? job.matches : filters.best_match && profile ? matching(profile, job) : null,
        saved: saved.has(job.id), stage: application?.stage, submitted: application?.submitted, my_note: application?.note,
      }),
    };
  });
  // How many more tiles they would add, not how many openings.
  const more = (rows, rest) => rest.length ? tiles([...rows, ...rest]) - tiles(rows) : 0;
  // What the page has to say about how the words were read.
  const closest = near > 0 && near < shown ? filters.near : undefined;
  const read = !asked ? { near:closest } : { near:closest, fixed:asked.fixed, elsewhere, pays:asked.plan.pay?.said,
    years:asked.plan.years, remoteFrom:asked.remoteFrom, checkPosting:asked.plan.checkPosting, silent:silent.get(rest[0]),
    only:rows.length > 0 && rows.every(job => ranks.get(job) <= 1) && (silent.get(rows[0]) || true) };
  if (live && view_name === "find" && filters.guide) {
    return guidedRows(rows, filters.guide, filters.signal).then(async ({ matches, excluded }) => ({ rows:page(matches), excluded, read,
      mentioned:more(matches, rest.length ? (await guidedRows(rest, filters.guide, filters.signal)).matches : rest) }));
  }
  return filters.wall ? { rows:page(rows), mentioned:asked?.unread ? mentioning(asked.unread, filters.signal).then(others => more(rows, [...rest, ...others])) : more(rows, rest), read } : page(rows);
}

const emptyProfile = { full_name: "", goal: "", region: "", workplace: "", skills: "", projects: "", introduction: "", portfolio: "" };

// The profile has no dependency on the catalog. Don't sort listings, start
// the matching worker or expose the demo person's fields while editing.
function profileSnapshot(record, unavailable = false) {
  const personal = Boolean(record.personal);
  return {
    live: true, profileOnly: true, personal, unavailable,
    stored: personal || Boolean(record.revision), revision: record.revision,
    original: personal ? asFile(record.original) : undefined,
    profile: personal ? record.profile : emptyProfile,
  };
}

function run(board, session, name, data) {
  const { saved, applications, searches, drafts } = board;
  const { live, catalog } = session;
  const profile = live && !board.personal ? emptyProfile : board.profile;
  const jobs = live ? [...catalog.jobs] : board.jobs;
  if (live && board.retained?.size) {
    const current = new Set(jobs.map(item => item.id));
    // Only a complete list can tell us that a job has gone.
    const complete = catalog.of || catalog.checked && !catalog.preview;
    for (const archived of board.retained.values()) {
      if (!current.has(archived.id)) jobs.push({ ...archived, is_open: !complete && archived.is_open !== false, awaited: !complete, matches: [] });
    }
  }
  const id = data.job_id;
  const job = jobs.find(item => item.id === id);
  // On the live board every job someone saved, followed or wrote for is one of theirs.
  const kept = live ? new Set([...saved, ...board.tracker?.keys() || [], ...[...board.documents?.keys() || []].map(key => key.slice(0, key.lastIndexOf(":")))]) : saved;
  if (live && ["post", "open", "edit", "apply", "draft", "stage", "withdraw"].includes(name)) {
    throw new Error("Apply directly on the employer’s site.");
  }
  if (live && job && ["save", "track", "document"].includes(name)) {
    board.retained ??= new Map();
    if (name === "save" && !data.keep && !board.tracker?.has(id)) board.retained.delete(id);
    else {
      const { fit, matches, part, n, facts, ...snapshot } = job;
      board.retained.set(id, snapshot);
    }
  }
  if (["edit", "draft", "apply"].includes(name) && (!job || job.revision !== data.expected_revision ||
      applications.has(id) || (name !== "edit" && !job.is_open))) throw new Error("This job changed. Reopen it and try again.");
  switch (name) {
    case "overview": {
      const roles = listings({ ...board, jobs, saved:kept, catalog }, { ...data, all: true }, live);
      const tracker = new Map(board.tracker);
      for (const item of catalog?.manual || []) {
        tracker.set(item.id, { ...tracker.get(item.id), fit: item.fit, matches: item.matches });
      }
      for (const [key, item] of tracker) {
        if (live ? item.sample || /^\d+$/.test(key) : isPublicId(key)) tracker.delete(key);
      }
      for (const role of jobs) {
        const stage = applications.get(role.id)?.stage;
        if (!stage && !kept.has(role.id) && !drafts.has(role.id) && !tracker.has(role.id)) continue;
        const record = tracker.get(role.id);
        const status = stage === "Declined" ? "Closed" : stage === "Reviewing" ? "Applied" : stage;
        tracker.set(role.id, { ...record, id: role.id, company: role.company, title: role.title,
          stage: record?.stage || status || "Interested", linked: true, kept: !!record || saved.has(role.id), url: role.is_open ? role.url : undefined });
      }
      if (live) for (const { id, title, company } of board.documents?.values() || []) if (!tracker.has(id)) tracker.set(id, { id, title, company, stage:"Interested", kept:true });
      return {
        live, profile, graph: session.graph, personal: Boolean(board.personal), original: asFile(board.original),
        revision: board.revision, stored: Boolean(board.personal || board.revision),
        unavailable: session.unavailable, saved: live ? tracker.size : jobs.filter(item => saved.has(item.id)).length, drafts: drafts.size,
        applications: applications.size, searches: searches.size, roles,
        matches: roles.filter(row => row.matches?.length).slice(0, 4),
        tracker: [...tracker.values()], events: board.events ?? [], documents: board.documents ?? new Map(),
        contacts: board.contacts ?? new Map(), passed: board.passed ?? new Set(),
      };
    }
    case "track": {
      const key = data.id || crypto.randomUUID();
      const prior = board.tracker?.get(key);
      const company = (job?.company || data.company || "").trim();
      const title = (job?.title || data.title || "").trim();
      if (!company || !title) throw new Error("Add a company and a job title.");
      board.tracker ??= new Map();
      // A listed job keeps its own words. One that has gone since keeps what the person saw.
      const { description, location, workplace, url } = job ? {} : data;
      board.tracker.set(key, { id: key, company, title, stage: data.stage, deadline: data.deadline,
        description: description?.trim() || "", location: location?.trim(), workplace,
        note: data.note.trim(), url: url?.trim(), sample: prior?.sample });
      return key;
    }
    case "untrack":
      // A saved job is always in the pipeline, so taking it out unsaves it.
      board.tracker?.delete(data.id);
      board.contacts?.delete(data.id);
      saved.delete(data.id);
      // Everything about a job is on its own page now, so its drafts go with it.
      if (live) for (const key of [...board.documents?.keys() || []]) if (key.slice(0, key.lastIndexOf(":")) === data.id) board.documents.delete(key);
      if (![...(board.documents?.keys() || [])].some(key => key.startsWith(data.id + ":"))) board.retained?.delete(data.id);
      return;
    case "hiringContact":
      if (!job && !board.tracker?.has(id)) throw new Error("This job is unavailable.");
      board.contacts ??= new Map();
      if (data.contact) board.contacts.set(id, data.contact);
      else board.contacts.delete(id);
      return;
    case "document": {
      const target = job || board.tracker?.get(id) || board.documents?.get(id + ":" + data.kind);
      if (!target) throw new Error("This job is unavailable.");
      board.documents ??= new Map();
      board.documents.set(id + ":" + data.kind, { title: target.title, company: target.company,
        kind: data.kind, id, text: data.text, subject: data.subject, lead: data.lead, time: Date.now() });
      return;
    }
    case "removeDocument":
      board.documents?.delete(id + ":" + data.kind);
      return;
    case "profile": return profile;
    case "setprofile":
      if (!board.personal) {
        for (const [key, record] of board.tracker || []) if (record.sample) board.tracker.delete(key);
      }
      board.profile = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value.trim()]));
      return;
    // A role someone said isn't for them stays out of their rows. Everyone's jobs still have it.
    case "pass":
      if (data.role) (board.passed ??= new Set()).add(data.role);
      else board.passed = undefined;
      return;
    case "clearprofile":
      board.profile = null;
      board.passed = undefined;
      return;
    case "draft":
      drafts.set(id, { full_name: data.full_name, message: data.message, revision: job.revision, updated: new Date().toISOString() });
      return;
    case "discard":
      drafts.delete(id);
      return;
    case "jobs": return listings({ ...board, jobs, saved:kept, catalog }, data, live);
    case "save":
      if (data.keep) saved.add(id);
      else saved.delete(id);
      return;
    case "searches": return [...searches.values()].reverse();
    case "pin": {
      const { keep, ...filters } = data;
      filters.search_text = filters.search_text.trim();
      filters.region = filters.region.trim();
      const key = JSON.stringify(filters);
      if (keep) searches.set(key, filters);
      else searches.delete(key);
      return;
    }
    case "edit":
    case "post": {
      const fields = Object.fromEntries(Object.entries(data).filter(([key]) => !["job_id", "expected_revision"].includes(key)).map(([key, value]) => [key, value.trim()]));
      if (!fields.title || !fields.company || !fields.location || fields.description.length < 20) {
        throw new Error("Fill in the required fields and include at least 20 characters in the description.");
      }
      if (name === "edit") {
        Object.assign(job, fields, { revision: job.revision + 1 });
        return;
      }
      const postedJob = { ...fields, revision: 1, id: String(jobs.length + 1), posted: new Date().toISOString(), is_open: true };
      jobs.unshift(postedJob);
      return postedJob.id;
    }
    case "open":
      jobs.find(job => job.id === id).is_open = data.accepting;
      return;
    case "apply":
      if (!data.full_name.trim() || data.message.trim().length < 10) throw new Error("Include a name and a short note.");
      drafts.delete(id);
      if (board.tracker?.has(id)) board.tracker.get(id).stage = "";
      applications.set(id, {
        id, name: data.full_name.trim(), email: session.email, note: data.message.trim(),
        stage: "Applied", submitted: new Date().toISOString(),
      });
      return;
    case "withdraw":
      applications.delete(id);
      return;
    case "applicants": return applications.has(id) && (!data.stage_filter || applications.get(id).stage === data.stage_filter) ? [applications.get(id)] : [];
    case "stage":
      if (board.tracker?.has(data.application_id)) board.tracker.get(data.application_id).stage = "";
      applications.get(data.application_id).stage = data.new_stage;
      return;
    default: throw new Error("This action is unavailable in the demo.");
  }
}

// A single transaction reads the current board and commits one user action.
// In particular a stale tab must never write back a deleted device profile.
const readOnly = new Set(["overview", "profile", "jobs", "searches", "applicants"]);
function changeBoard(board, session, name, data) {
  const { live } = session, stage = board.tracker?.get(data.id)?.stage || "Interested";
  const result = run(board, session, name, data);
  if (!readOnly.has(name) && name !== "pass") {
    const events = {
      track: live ? !data.id ? "Added a job" : data.stage !== stage ? "Moved to " + (data.stage === "Interested" ? "To apply" : data.stage) : "Updated your notes" : data.id ? "Updated tracking" : "Added to pipeline", untrack: live ? "Removed from My jobs" : "Removed from pipeline",
      document: "Saved " + data.kind, removeDocument: "Removed " + data.kind,
      hiringContact: data.contact ? "Saved hiring contact" : "Removed hiring contact",
      setprofile: "Saved profile", draft: "Saved a draft", discard: "Discarded a draft",
      save: data.keep ? "Saved job" : live ? "Removed from My jobs" : "Removed bookmark", pin: data.keep ? "Saved search" : "Removed search",
      apply: "Submitted demo application", withdraw: "Withdrew demo application", stage: "Changed status to " + data.new_stage,
      post: "Created demo job", open: data.accepting ? "Reopened job" : "Closed job", edit: "Edited job",
    };
    const role = (session.live ? session.catalog.jobs : board.jobs).find(item => item.id === (data.application_id || data.job_id || result));
    board.events ??= [];
    const event = { action: events[name], title: role?.title || data.title, company: role?.company || data.company,
      time: Date.now(), sample: data.id?.startsWith("sample-") };
    // Notes are kept as they are typed. One sitting is one line in the history.
    const last = live && name === "track" && data.id && board.events[0];
    if (last && last.action === event.action && last.title === event.title && last.company === event.company && event.time - last.time < 1800000) board.events.shift();
    board.events.unshift(event);
    if (name === "setprofile") board.events = board.events.filter(event => !event.sample);
    board.events.length = Math.min(board.events.length, 200);
  }
  return result;
}

// Never wait for a worker inside an IndexedDB transaction. Read one snapshot,
// close the transaction, then rank it off the main thread.
const patience = 2500;
async function readBoard(board, session, name, data) {
  if (session.live && name === "overview" && data.profileOnly) return profileSnapshot(board, session.unavailable);
  if (session.live && board.personal && ["jobs", "overview"].includes(name)) {
    const graph = profileGraph(board.profile);
    if (arriving(session.catalog)) return run(board, { ...session, graph }, name, data);
    if (!session.catalog.checked && !session.catalog.failed && !session.catalog.jobs.length) {
      return run(board, { ...session, graph, catalog: { jobs: [] } }, name, data);
    }
    const manual = [...(board.tracker?.values() || [])]
      .filter(item => !item.sample && !isPublicId(item.id) && !/^\d+$/.test(item.id))
      .map(({ id, title, description, location, workplace }) => ({ id, title, description: description || "",
        location: location || "Not listed", workplace: workplace || "Not listed" }));
    // A slow phone can take a while. Everyone's jobs are there meanwhile, and the page asks again when the matches are in.
    const ranking = rankedCatalog(session.catalog, board.profile, manual), catalog = await Promise.race([ranking, new Promise(done => setTimeout(done, patience))]);
    if (catalog) return run(board, { ...session, graph, catalog }, name, data);
    ranking.then(() => window.dispatchEvent(new Event("jhm-ranking")));
    const result = await run(board, { ...session, graph }, name, data);
    return name === "overview" ? { ...result, waiting:true } : result;
  }
  return run(board, session, name, data);
}

// A job can be saved before its description is here. Its copy is completed when
// it arrives. Nothing the person wrote changes, so open forms stay valid.
export async function completeSaved(filled) {
  const db = await deviceStore();
  if (!db) return;
  const store = db.transaction("notebook", "readwrite").objectStore("notebook"), read = store.get("local");
  read.onsuccess = () => {
    const bare = [...read.result?.retained?.values() || []].filter(job => !job.description && filled.get(job.id)?.description);
    for (const job of bare) job.description = filled.get(job.id).description;
    if (bare.length) store.put(read.result, "local");
  };
}

// Safari keeps no files in a private window, only their bytes.
const asFile = kept => kept && !(kept instanceof Blob) ? new File([kept.bytes], kept.name, { type:kept.type }) : kept;

export async function demoRequest(session, name, data, signal) {
  if (name === "jobs") data = {...data, signal};
  if (!session.device) return run(temporary, session, name, data);
  const db = await deviceStore();
  if (!db) {
    if (!readOnly.has(name)) throw new Error("Couldn’t save changes. Allow site storage in this browser and try again.");
    return readBoard(temporary, { ...session, unavailable: true }, name, data);
  }
  return new Promise((resolve, reject) => {
    const writing = !readOnly.has(name);
    const tx = db.transaction("notebook", writing ? "readwrite" : "readonly");
    const store = tx.objectStore("notebook");
    const read = store.get("local");
    let result, refused;
    tx.onabort = () => !refused && data.original instanceof Blob ? resolve(data.original.arrayBuffer().then(bytes =>
      demoRequest(session, name, { ...data, original:{ name:data.original.name, type:data.original.type, bytes } }))) : reject(new Error("Couldn’t update this browser’s storage. Check available space and retry."));
    tx.oncomplete = () => {
      if (!writing) return resolve(readBoard(read.result ?? temporary, session, name, data));
      if (name === "erase" || name === "setprofile") forgetRanking(name === "erase");
      if (name === "erase") forgetCatalog().catch(() => {});
      notifyNotebook(name === "erase");
      resolve(result);
    };
    if (!writing) return;
    read.onsuccess = () => {
      try {
        // The editor may still be open when another tab replaces or erases its data.
        if ("expectedRevision" in data && data.expectedRevision !== read.result?.revision) {
          throw new Error("Your data changed in another tab. Reopen this form to see the latest version.");
        }
        if (name === "erase") {
          store.clear();
          return;
        }
        if (name === "setprofile" && Boolean(read.result?.personal) !== data.editing) {
          throw new Error("The profile changed in another tab. Reopen My profile.");
        }
        const board = read.result ?? structuredClone(temporary);
        result = changeBoard(board, session, name, name === "setprofile" ? data.fields : data);
        if (name === "setprofile") {
          board.personal = true;
          if (data.original !== undefined) board.original = data.original;
        }
        board.revision = crypto.randomUUID();
        // Return the exact written revision, and only after tx.oncomplete.
        if (session.live && name === "setprofile") result = profileSnapshot(board);
        store.put(board, "local");
      } catch (error) {
        refused = true;
        reject(error);
        tx.abort();
      }
    };
  });
}
