import { workdayPath, workdaySites } from "../src/jobs/employerLinks.js";
import { postingKey, publicId } from "../src/jobs/openingLinks.js";
import { placeMode, readPlaces } from "../src/jobs/places.js";
import { structuredPay } from "./payFacts.js";

export { sources } from "./boards.js";
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", bull: "•" };
function decode(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (full, key) => {
    if (!key.startsWith("#")) return Object.hasOwn(entities, key) ? entities[key] : full;
    const n = Number(key.slice(1).replace(/^x/i, "0x"));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

function plain(html = "") {
  return decode(decode(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "").replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<(?:br\b|\/(?:p|div|li|h[1-6])\b)[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")).replace(/[ \t]+/g, " ").replace(/• *(?:\n\s*)+(?!•)/g, "• ").replace(/•\s*(?=•|$)/g, "")
    .replace(/^(• .*)\n\s*\n(?=• )/gm, "$1\n").trim();
}

// Some feeds call text plain that still has codes, images or the same address
// twice: "R&amp;D", "acme.com http://acme.com".
const tidy = text => decode(text).replace(/<(?:img|br|hr)\b[^>]*>/gi, " ").replace(/\b([\w.-]+\.[a-z]{2,}) \(?https?:\/\/\1\/?\)?(?=[\s.,;)-]|$)/gi, "$1").replace(/[ \t]{2,}/g, " ");

// "SW_TypeScript_NodeJS_Developer" and "Engineer ( Web Full Stack)".
const tidyTitle = text => decode(text).replace(/(?<=[\p{L}\d)])_+(?=[\p{L}\d(])/gu, " ").replace(/([([])\s+/g, "$1").replace(/\s+([)\],])/g, "$1").replace(/\s+/g, " ").trim();

// "Hybrid" and "In-Office" are ways of working, not places. Some employers
// keep the city in a separate field or in their list of offices.
const placeless = text => !readPlaces(text).places.some(place => place.city || place.area || place.country || place.region);
function greenhousePlaces(job) {
  const name = job.location?.name;
  if (name && !placeless(name)) return [name];
  const stated = (job.metadata || []).filter(item => /^job (?:posting )?locations?$/i.test(item?.name || "")).flatMap(item => item.value || []);
  const offices = (job.offices || []).map(office => [office.name, office.location].find(text => text && !placeless(text)));
  const places = [stated, offices].map(list => list.filter(text => typeof text === "string" && !placeless(text))).find(list => list.length) || [];
  return places.length <= 8 ? places : [];
}
// "Contract Manager" and "Smart Contract Engineer" are permanent jobs.
const titleTerms = /\b(internship|intern|part[- ]time|full[- ]time|temporary)\b|\b(?:fixed[- ]term|\d+[- ]months?) (contract)\b|[([]\s*(contract)\b|[,–—-]\s*(contract)(?:or)?\s*\)?$/i;

const regions = new Intl.DisplayNames(["en"], { type:"region" });
function locationName(place) {
  const postal = place.address?.postalAddress;
  const label = place.location?.trim();
  const name = !postal?.addressLocality || /remote|hybrid/i.test(label) ? label : postal.addressLocality;
  const country = postal?.addressCountry;
  return [name, country && !name?.includes(country) ? country : null].filter(Boolean).join(", ");
}

const workplaces = { onsite: "On-site", remote: "Remote", hybrid: "Hybrid" };
const types = { fulltime: "Full-time", parttime: "Part-time", intern: "Internship", internship: "Internship", contract: "Contract", temporary: "Temporary" };
const token = text => String(text || "").toLowerCase().replace(/[\s-]/g, "");

export function normalize({ provider, slug, company, countries, home }, job, now) {
  let expires, title = job.title, url, description, published, places, workplace, commitment, pay;
  if (provider === "ashby") {
    if (job.isListed !== true) return;
    url = job.jobUrl;
    published = job.publishedAt;
    description = job.descriptionPlain;
    places = [job, ...(job.secondaryLocations || [])].map(locationName);
    commitment = job.employmentType;
    workplace = job.workplaceType || (job.isRemote ? "remote" : "");
    if (job.shouldDisplayCompensationOnJobPostings) pay = job.compensation?.compensationTierSummary;
  } else if (provider === "greenhouse") {
    if (Date.parse(job.application_deadline) <= now) return;
    expires = job.application_deadline;
    // Greenhouse forwards its own address to the employer's careers page.
    url = postingKey(job.absolute_url) ? job.absolute_url : "https://job-boards.greenhouse.io/" + slug + "/jobs/" + job.id;
    published = job.first_published;
    description = plain(job.content);
    places = greenhousePlaces(job);
    workplace = placeMode(job.location?.name);
    commitment = title?.match(titleTerms)?.slice(1).find(Boolean);
    pay = structuredPay(job.pay_input_ranges);
  } else if (provider === "workday") {
    if (!job.posted || !job.canApply) return;
    url = job.externalUrl;
    published = job.startDate;
    description = plain(job.jobDescription || "");
    places = [job.location,...(job.additionalLocations || [])];
    if (places.length === 1 && places[0] && job.country?.descriptor && !readPlaces(places[0]).places.some(place => place.country))
      places = [places[0] + ", " + job.country.descriptor];
    commitment = job.timeType;
    workplace = placeMode(job.location);
  } else if (provider === "smartrecruiters") {
    if (job.visibility !== "PUBLIC" || job.company?.identifier !== slug || !(countries || ["in"]).includes(job.location?.country)) return;
    title = job.name;
    url = job.postingUrl;
    published = job.releasedDate;
    const sections = job.jobAd?.sections;
    // Some employers publish the entire role under qualifications. A
    // company blurb or application instructions alone are not a job.
    const sectionText = section => {
      const body = plain(section?.text || "");
      return body ? [section.title,body].filter(Boolean).join("\n") : "";
    };
    const role = sectionText(sections?.jobDescription);
    const requirements = sectionText(sections?.qualifications);
    if (!role && plain(sections?.qualifications?.text || "").length < 120) return;
    description = [role, requirements, sectionText(sections.additionalInformation)].filter(Boolean).join("\n\n");
    places = [job.location.fullLocation?.replace(/,\s*,/g,",") || job.location.city || "India"];
    workplace = job.location.hybrid ? "hybrid" : job.location.remote ? "remote" : "";
    commitment = job.typeOfEmployment?.label;
  } else if (provider === "recruitee") {
    if (job.status !== "published") return;
    url = job.careers_url;
    published = job.published_at;
    expires = job.close_at;
    places = [job.location];
    workplace = job.hybrid ? "hybrid" : job.remote ? "remote" : job.on_site ? "onsite" : "";
    commitment = job.employment_type_code?.split("_")[0];
    description = [plain(job.description || ""),job.requirements && "Requirements\n" + plain(job.requirements)].filter(Boolean).join("\n\n");
  } else if (provider === "lever") {
    title = job.text;
    url = job.hostedUrl;
    published = job.createdAt;
    places = job.categories?.allLocations?.length ? job.categories.allLocations : [job.categories?.location];
    // "Ambad" alone says little; Lever names the country beside it.
    if (places.length === 1 && places[0] && /^[A-Z]{2}$/.test(job.country || "") && !readPlaces(places[0]).places.some(place => place.country))
      places = [places[0] + ", " + regions.of(job.country)];
    workplace = job.workplaceType;
    commitment = job.categories?.commitment;
    description = [
      job.descriptionPlain?.trim() || plain(job.description || job.descriptionBody || ""),
      ...(job.lists || []).flatMap(list => [list.text, plain(list.content || "")]),
      job.additionalPlain?.trim() || plain(job.additional || ""),
    ].filter(Boolean).join("\n\n");
    // Some employers put a paragraph about benefits here. Keep only an amount.
    pay = job.salaryDescriptionPlain?.trim();
    if (pay && (pay.length > 120 || !/[$€£₹]\s?\d|\b(?:USD|EUR|GBP|INR|CAD|AUD|SGD)\s?\d|\d\s?(?:USD|EUR|GBP|INR|CAD|AUD|SGD)\b/i.test(pay))) pay = "";
  }
  else return;
  // "Cambridge" is in Massachusetts too, unless the employer is a British one.
  // "Remote - US" says where it is. "Postcodes CM, SS, CO" isn't Colorado.
  if (home) places = places.map(place => {
    if (!place || place.includes(home)) return place;
    if (/^postcodes\b/i.test(place)) return place.replace(/[\s,-]+/g, " ") + ", " + home;
    const { places:known, stated } = readPlaces(place);
    return known.some(({ region }) => region) || known.length && stated ? place : place + ", " + home;
  });
  if (expires && (!Number.isFinite(Date.parse(expires)) || Date.parse(expires) <= now)) return;
  const key = postingKey(url);
  const date = published && new Date(published);
  if (key?.provider !== provider || key.slug !== slug || key.id !== String(provider === "recruitee" ? job.slug : job.id) || !title?.trim() || !description?.trim() ||
    !date || !Number.isFinite(date.getTime()) || date.getTime() > now + 3600000) return;
  return {
    id: publicId(key),
    provider, source: slug, company, title: tidyTitle(title), url, posted: date.toISOString(),
    ...(expires ? { expires: new Date(expires).toISOString() } : {}),
    location: [...new Set(places.filter(Boolean).map(place => place.trim()))].filter(place => !/^n\/?a$/i.test(place)).join(" · ") || "Not listed",
    workplace: workplaces[token(workplace)] || placeMode(places.filter(Boolean).join("; ")) || "Not listed", commitment: types[token(commitment)] || "Other",
    pay: pay?.trim().slice(0, 350) || "",
    description: tidy(description).trim().replace(/\r/g, "").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").slice(0, 14000),
  };
}

// Read only the public listing APIs. No redirects to employer-supplied URLs.
// Give the scheduler enough information to distinguish an outage from a
// successful empty board, including silent pagination and format changes.
function failure(code, retry = false) {
  return Object.assign(new Error(code), { code, retry });
}
async function json(url, signal, options = {}) {
  const response = await fetch(url, { ...options, redirect:"error", signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]) });
  if (!response.ok) {
    const status = response.status;
    throw failure(status === 429 ? "rate-limited" : status === 404 ? "not-found" : "http", status >= 500);
  }
  return response.json();
}

// Boards without descriptions in their list need one request per job. Ask only
// for jobs we have not read yet, a few at a time, newest first. When time runs
// out keep what arrived: tomorrow starts from there.
const newest = 150;
async function details(rows, known, signal, stats, read) {
  const found = [], queue = rows.values();
  async function lane() {
    for (const row of queue) {
      const prior = known?.get(row.uid);
      if (prior && (!row.posted || prior.posted === row.posted)) {
        found.push({ row, prior });
        continue;
      }
      try {
        signal.throwIfAborted();
        const job = await read(row);
        if (job) found.push({ row, job });
      } catch (error) {
        if (signal.aborted) {
          stats.limited = true;
          return;
        }
        // Removed since the list was read.
        if (error.code !== "not-found") throw error;
      }
    }
  }
  await Promise.all(Array.from({ length:3 }, lane));
  return found.sort((a, b) => rows.indexOf(a.row) - rows.indexOf(b.row)).map(({ prior, job }) => prior ? { prior } : job);
}

// Never follow 'ref' or 'applyUrl' from a listing. Verify company, job and
// publication again on the detail response. Deleted jobs may race the list.
async function smartRows(source, now, signal, days, stats, known) {
  const recent = new Map(), oldest = now - days * 86400000;
  for (const country of source.countries || ["in"]) {
    let offset = 0, total, current = true;
    // Newest first, so stop at the first page that reaches past the window.
    do {
      const page = await json(source.url + "?limit=100&country=" + country + "&offset=" + offset,signal);
      if (!Array.isArray(page.content) || !Number.isInteger(page.totalFound) || page.totalFound < 0 ||
          (!page.content.length && offset < page.totalFound)) throw failure("incomplete-list");
      total = page.totalFound;
      for (const row of page.content) {
        if (row.visibility !== "PUBLIC" || row.location?.country !== country) continue;
        const time = Date.parse(row.releasedDate);
        if (!/^\d+$/.test(row.id) || row.company?.identifier !== source.slug || !Number.isFinite(time)) throw failure("invalid-listing");
        if (time > oldest) recent.set(row.id, { id:row.id, time, posted:new Date(time).toISOString(), uid:publicId({ ...source, id:row.id }) });
        else current = false;
      }
      offset += page.content.length;
    } while (current && offset < total && offset < 1000);
  }
  const rows = [...recent.values()].sort((a, b) => b.time - a.time);
  if (rows.length > newest) stats.limited = true;
  return details(rows.slice(0, newest), known, signal, stats, async ({ id }) => {
    const detail = await json(source.url + "/" + id,signal);
    if (detail.id !== id || detail.company?.identifier !== source.slug) throw failure("invalid-detail");
    return detail.visibility === "PUBLIC" && detail;
  });
}

// A large employer's list can be cut to our countries. Some name the country
// in a filter; others only list sites such as "Pune, India".
function countryFilter(facets, wanted) {
  const leaves = [], walk = list => (list || []).forEach(facet => facet.values?.some(value => value.facetParameter) ? walk(facet.values) : leaves.push(facet));
  walk(facets);
  const inside = value => { const { places } = readPlaces(value.descriptor); return places.length === 1 && wanted.includes(places[0].country) && places[0]; };
  const whole = leaves.map(({ facetParameter, values = [] }) => [facetParameter, values.filter(value => { const place = inside(value); return place && !place.city && !place.area; })]).find(([, values]) => values.length);
  const sites = leaves.filter(facet => /^locations?$/i.test(facet.facetParameter)).map(({ facetParameter, values = [] }) => [facetParameter, values.filter(inside)]).find(([, values]) => values.length);
  const [name, values] = whole || sites || [];
  return name && { [name]:values.map(value => value.id) };
}

// Newest first, but older openings can be pinned above newer ones. Stop at
// the first page with nothing recent, and trust only the date on the posting.
async function workdayRows(source, signal, days, stats, known) {
  const search = async (appliedFacets, offset) => {
    const page = await json(source.url + "/jobs",signal,{
      method:"POST", headers:{"Content-Type":"application/json",Accept:"application/json"},
      body:JSON.stringify({appliedFacets,limit:20,offset,searchText:""}),
    });
    if (!Array.isArray(page.jobPostings) || (!offset && !Number.isInteger(page.total)) || (!page.jobPostings.length && offset < total)) throw failure("incomplete-list");
    return page;
  };
  let total = 0, offset = 0, applied = {}, page = await search(applied, 0);
  if (source.countries && page.total) {
    applied = countryFilter(page.facets, source.countries);
    if (!applied) return [];
    page = await search(applied, 0);
  }
  total = page.total;
  const rows = new Map(), size = source.countries ? 80 : newest;
  let odd = 0;
  while (page.jobPostings.length) {
    let recent = false;
    for (const row of page.jobPostings) {
      const age = /^Posted (\d+)(\+)? Days? Ago$/i.exec(row.postedOn || "");
      if (age && (age[2] || Number(age[1]) > days)) continue;
      recent = true;
      const id = workdayPath.exec(row.externalPath)?.[1];
      if (!id || row.externalPath.includes("..")) odd++;
      else rows.set(row.externalPath, { path:row.externalPath, id, uid:publicId({ ...source, id }) });
    }
    offset += page.jobPostings.length;
    if ((!recent && offset > 20) || rows.size > size || offset >= total) break;
    page = await search(applied, offset);
  }
  if (odd && !rows.size) throw failure("invalid-listing");
  if (rows.size > size) stats.limited = true;
  return details([...rows.values()].slice(0, size), known, signal, stats, async ({ path, id }) => {
    const job = (await json(source.url+path,signal)).jobPostingInfo;
    if (!job || job.externalUrl !== "https://" + workdaySites[source.slug] + path) throw failure("invalid-detail");
    return job.canApply && job.posted && { ...job, id };
  });
}

// `known` maps the ids this board had last time to the jobs already read.
export async function readBoard(source, now, signal, stats = {}, days = 30, known) {
  let raw;
  if (source.provider === "workday") raw = await workdayRows(source,signal,days,stats,known);
  else if (source.provider === "smartrecruiters") raw = await smartRows(source,now,signal,days,stats,known);
  else {
    const result = await json(source.url,signal);
    raw = source.provider === "lever" ? result : source.provider === "recruitee" ? result.offers : result.jobs;
    if (source.provider === "greenhouse" && result.meta?.total !== undefined && result.meta.total !== raw?.length)
      throw failure("incomplete-list");
  }
  if (!Array.isArray(raw)) throw failure("invalid-feed");
  stats.received = raw.length;
  const jobs = [];
  let rejected = 0;
  for (const row of raw) {
    if (row?.isListed === false || Date.parse(row?.application_deadline || row?.close_at) <= now) continue;
    if (row?.prior) {
      const { stale, staleUntil, expires, ...job } = row.prior;
      jobs.push(job);
      continue;
    }
    let job;
    try { if (row) job = normalize(source,row,now); } catch { /* isolate a malformed posting */ }
    if (!job) { rejected++; continue; }
    if (/\b(?:talent (?:community|pool|network)|general application|open application|join our talent|expression of interest|future opportunities)\b/i.test(job.title)) continue;
    jobs.push(job);
  }
  stats.rejected = rejected;
  if (rejected && !jobs.length) throw failure("unrecognized-feed");
  return jobs;
}
