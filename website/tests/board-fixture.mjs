// A small, made-up board for browser tests, read and stored by the real
// collector. Employers are ones we list, so links pass the usual checks. The
// jobs themselves don't exist, and nothing here ever leaves the test.
import { brotliDecompressSync } from "node:zlib";
import { collect } from "../server/catalog.js";
import { splitFeed } from "../server/feed.js";
import { listingFacts } from "../server/listingFacts.js";
import { minePhrases } from "../server/phrases.js";
import { normalize, sources } from "../server/sources.js";
import { withFacts } from "../src/jobs/facts.js";
import { reader } from "../src/jobs/fit.js";

const list = lines => "<ul>" + lines.map(line => "<li>" + line + "</li>").join("") + "</ul>";
const post = (duties, needs, pay = "") => "<p>We build things people use every day.</p><h3>What you'll do</h3>" + list(duties) +
  "<h3>What you'll bring</h3>" + list(needs) + "<h3>Benefits</h3>" + list(["Health insurance", "Paid leave"]) + (pay && "<p>Pay range: " + pay + "</p>");

const kinds = [
  ["Frontend Engineer", ["Build accessible interfaces in React and TypeScript", "Improve page speed"], ["4+ years of experience with React", "TypeScript and testing"]],
  ["Senior Frontend Engineer", ["Lead our design system in React", "Mentor two engineers"], ["6+ years of frontend experience", "React, TypeScript and GraphQL"]],
  ["Backend Engineer", ["Run payment services in Go", "Design PostgreSQL schemas"], ["Experience with Go and PostgreSQL", "Docker and AWS"]],
  ["Data Analyst", ["Build dashboards in Tableau", "Answer product questions with SQL"], ["SQL and Excel", "Clear writing"]],
  ["Product Designer", ["Prototype in Figma", "Interview customers"], ["A portfolio of shipped work", "Figma"]],
  ["Registered Nurse", ["Care for patients on a medical ward", "Give medication safely"], ["Current RN licence", "BLS certification"]],
  ["Account Executive", ["Close mid-market deals", "Keep Salesforce up to date"], ["3+ years in SaaS sales", "Negotiation"]],
  ["Recruiting Coordinator", ["Schedule interviews", "Interact with proactive hiring teams"], ["Organised and kind", "Greenhouse experience is a plus"]],
];
const cities = ["Bengaluru, India", "Chicago, IL", "London, United Kingdom", "Remote - India", "Remote - US", "Hybrid - Mumbai, India"];

// `facts:false` is a list from before it said what the jobs ask for.
export async function fixture(now = Date.now(), change, revision = "00000000-1111-4222-8333-444444444444", facts = true) {
  const boards = sources.filter(source => source.provider === "greenhouse").slice(0, 16);
  const rows = new Map(boards.map(board => [board.slug, []]));
  let id = 5000000;
  for (const [k, [title, duties, needs]] of kinds.entries()) for (const [c, city] of cities.entries()) {
    const at = kinds.length * c + k, board = boards[at % boards.length];
    rows.get(board.slug).push({ id:++id, title, location:{ name:city }, absolute_url:"https://job-boards.greenhouse.io/" + board.slug + "/jobs/" + id,
      first_published:new Date(now - (at + 1) * 3 * 3600000).toISOString(), content:post(duties, needs, at % 2 ? "$120,000 - $150,000" : "") });
  }
  change?.(rows, post);
  const snapshot = await collect(null, now, async source => rows.get(source.slug).map(row => normalize(source, row, now)).filter(Boolean), boards);
  const jobs = snapshot.jobs.map(listingFacts);
  const feed = { ...snapshot, revision, total:jobs.length, jobs };
  // 24 jobs in India, 16 in the United States and 8 in Britain: the first two have a part of their own.
  const { list, parts, rows:inOrder } = splitFeed(facts ? withFacts(feed, reader()) : feed, 6, 10), text = body => brotliDecompressSync(body).toString(), at = part => "/api/openings?part=" + part + "&revision=" + revision;
  return { jobs, site:new Map([["/api/openings", text(list)], ...parts.map((part, i) => [at(i), text(part)]), ...facts ? [[at("skills"), JSON.stringify({ revision, phrases:minePhrases(inOrder) })]] : []]) };
}
