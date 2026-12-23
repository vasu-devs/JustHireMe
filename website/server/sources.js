import { workdayPath, workdaySites } from "../src/jobs/employerLinks.js";
import { postingKey, publicId } from "../src/jobs/openingLinks.js";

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
    .replace(/<[^>]*>/g, "")).replace(/[ \t]+/g, " ").trim();
}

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

export function normalize({ provider, slug, company }, job, now) {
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
    url = job.absolute_url;
    published = job.first_published;
    description = plain(job.content);
    places = [job.location?.name];
    workplace = places[0]?.match(/\b(hybrid|remote|on[- ]?site)\b/i)?.[1];
    commitment = title?.match(/\b(internship|intern|contract|part[- ]time|full[- ]time|temporary)\b/i)?.[1];
  } else if (provider === "workday") {
    if (!job.posted || !job.canApply) return;
    url = job.externalUrl;
    published = job.startDate;
    description = plain(job.jobDescription || "");
    places = [job.location,...(job.additionalLocations || [])];
    commitment = job.timeType;
    workplace = job.location?.match(/\b(remote|hybrid|on[- ]?site)\b/i)?.[1];
  } else if (provider === "smartrecruiters") {
    if (job.visibility !== "PUBLIC" || job.company?.identifier !== slug || job.location?.country !== "in") return;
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
    workplace = job.workplaceType;
    commitment = job.categories?.commitment;
    description = [
      job.descriptionPlain?.trim() || plain(job.description || job.descriptionBody || ""),
      ...(job.lists || []).flatMap(list => [list.text, plain(list.content || "")]),
      job.additionalPlain?.trim() || plain(job.additional || ""),
    ].filter(Boolean).join("\n\n");
    pay = job.salaryDescriptionPlain;
  }
  else return;
  if (expires && (!Number.isFinite(Date.parse(expires)) || Date.parse(expires) <= now)) return;
  const key = postingKey(url);
  const date = published && new Date(published);
  if (key?.provider !== provider || key.slug !== slug || key.id !== String(provider === "recruitee" ? job.slug : job.id) || !title?.trim() || !description?.trim() ||
    !date || !Number.isFinite(date.getTime()) || date.getTime() > now + 3600000) return;
  return {
    id: publicId(key),
    provider, source: slug, company, title: title.trim(), url, posted: date.toISOString(),
    ...(expires ? { expires: new Date(expires).toISOString() } : {}),
    location: [...new Set(places.filter(Boolean))].join(" · ") || "Not listed",
    workplace: workplaces[token(workplace)] || "Not listed", commitment: types[token(commitment)] || "Other",
    pay: pay?.trim().slice(0, 350) || "",
    description: description.trim().replace(/\r/g, "").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").slice(0, 14000),
  };
}

// Read only the public listing APIs. No redirects to employer-supplied URLs.
// Give the scheduler enough information to distinguish an outage from a
// successful empty board, including silent pagination and format changes.
function failure(code, retry = false) {
  return Object.assign(new Error(code), { code, retry });
}
async function json(url, signal, options = {}) {
  const response = await fetch(url, { ...options, redirect:"error", signal:AbortSignal.any([signal,AbortSignal.timeout(9000)]) });
  if (!response.ok) {
    const status = response.status;
    throw failure(status === 429 ? "rate-limited" : status === 404 ? "not-found" : "http", status >= 500);
  }
  return response.json();
}

// India listings on these boards require one detail request per recent job.
// Never follow 'ref' or 'applyUrl' from a listing. Verify company, job and
// publication again on the detail response. Deleted jobs may race the list.
async function smartRows(source, now, signal, days) {
  const recent = new Map();
  let offset = 0, total;
  do {
    const page = await json(source.url + "?limit=100&country=in&offset=" + offset,signal);
    if (!Array.isArray(page.content) || !Number.isInteger(page.totalFound) || page.totalFound < 0 ||
        page.totalFound > 1000 || total !== undefined && total !== page.totalFound ||
        (!page.content.length && offset < page.totalFound)) throw failure("incomplete-list");
    total = page.totalFound;
    for (const row of page.content) {
      if (row.visibility !== "PUBLIC" || row.location?.country !== "in") continue;
      if (!/^\d+$/.test(row.id) || row.company?.identifier !== source.slug ||
          !Number.isFinite(Date.parse(row.releasedDate))) throw failure("invalid-listing");
      if (Date.parse(row.releasedDate) > now - days * 86400000) recent.set(row.id,row);
    }
    offset += page.content.length;
  } while (offset < total);
  if (offset !== total || recent.size > 80) throw failure("board-budget");
  const jobs = [];
  for (const id of recent.keys()) {
    try {
      const detail = await json(source.url + "/" + id,signal);
      if (detail.id !== id || detail.company?.identifier !== source.slug) throw failure("invalid-detail");
      if (detail.visibility === "PUBLIC") jobs.push(detail);
    } catch (error) {
      if (error.code !== "not-found") throw error;
    }
  }
  return jobs;
}

// Workday lists can include pinned older openings before newer ones. Walk
// every page and use the detail's absolute date rather than a relative label.
async function workdayRows(source, signal) {
  const paths = new Set(), jobs = [];
  let total, offset = 0;
  do {
    const page = await json(source.url + "/jobs",signal,{
      method:"POST", headers:{"Content-Type":"application/json",Accept:"application/json"},
      body:JSON.stringify({appliedFacets:{},limit:20,offset,searchText:""}),
    });
    if (!offset) total = page.total;
    if (!Number.isInteger(total) || total < 0 || total > 500 || !Array.isArray(page.jobPostings) ||
        (!page.jobPostings.length && offset < total)) throw failure("incomplete-list");
    for (const row of page.jobPostings) {
      if (/^Posted 30\+ Days Ago$/i.test(row.postedOn)) continue;
      if (!workdayPath.test(row.externalPath) || row.externalPath.includes("..")) throw failure("invalid-listing");
      paths.add(row.externalPath);
    }
    offset += page.jobPostings.length;
  } while (offset < total);
  if (offset !== total || paths.size > 60) throw failure("board-budget");
  for (const path of paths) {
    let detail;
    try { detail = await json(source.url+path,signal); }
    catch (error) { if (error.code === "not-found") continue; throw error; }
    const job=detail.jobPostingInfo;
    if (!job || job.externalUrl !== "https://" + workdaySites[source.slug] + path) throw failure("invalid-detail");
    if (job.canApply && job.posted) jobs.push({...job,id:workdayPath.exec(path)[1]});
  }
  return jobs;
}

export async function readBoard(source, now, signal, stats = {}, days = 30) {
  let raw;
  if (source.provider === "workday") raw = await workdayRows(source,signal);
  else if (source.provider === "smartrecruiters") raw = await smartRows(source,now,signal,days);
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
