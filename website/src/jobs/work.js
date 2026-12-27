// Project both sides onto the same graph. The collector sends only small
// signatures. Re-reading the posting recovers the exact supporting sentence.
import terms from "./workTerms.js";
import { parseWork, sentences } from "./workLanguage.js";
import { standard, vocabulary } from "./skills.js";
import { kin } from "./kinds.js";
import { practiceIn } from "./specialty.js";

const ids = new Map(terms.map(([term], i) => [term, i]));
const neighbours = terms.map(() => new Map());
terms.forEach(([, , ...pairs], i) => {
  for (let k = 0; k < pairs.length; k += 2) {
    const j = pairs[k], similarity = pairs[k+1] / 100;
    neighbours[i].set(j, similarity);
    neighbours[j].set(i, similarity);
  }
});

// One shared tool is already counted by the skill matcher. It cannot also
// turn two unrelated tasks into the same work.
const tools = new Set(vocabulary.filter(([name]) => name !== name.toLowerCase()).flat().map(name => name.toLowerCase()));
// High precision paraphrases where a phrase means more than its words.
// The negative numbers are stable IDs in the feed. Keep this list append-only.
const activities = [
  ["Building dashboards", [0], /\b(?:dashboards?|scorecards?|interactive (?:reports?|charts?|visuali[sz]ations?)|reporting dashboards?)\b/i],
  ["Reducing delays", [1, 12], /\b(?:latency|response times?|page (?:speed|loads?)|load times?|query (?:time|performance)|render(?:ing)? times?)\b/i],
  ["Release automation", [0, 8], /\b(?:ci cd|continuous (?:integration|delivery|deployment)|(?:deployment|release|build) pipelines?|automat\w* (?:software )?(?:deployments?|releases?))\b/i],
  ["Building data pipelines", [0, 8], /\b(?:ETL|ELT|(?:data|ingestion|batch|streaming) pipelines?|data ingestion|data flows?)\b/i],
  ["Handling support issues", [2, 4], /\b(?:(?:customer|user|client|support|help ?desk) (?:requests?|issues?|tickets?|complaints?|inquiries|problems?)|support cases?)\b/i],
  ["Restoring service", [4], /\b(?:(?:production|service|system) (?:incidents?|failures?)|outages?|downtime)\b/i],
  ["Testing with users", [2, 6, 10], /\b(?:usability (?:studies|tests?|testing|sessions?)|user testing|tests? with (?:real )?(?:users|customers))\b/i],
  ["Interviewing users", [3, 10, 2], /\b(?:(?:user|customer|client) interviews?|interview\w* (?:with )?(?:users|customers|clients))\b/i],
  ["Reconciling accounts", [9], /\b(?:reconcil\w* (?:\w+ ){0,3}(?:bank|accounts?|statements?|ledgers?|transactions?)|(?:bank|account) reconciliations?)\b/i],
  ["Winning new customers", [7], /\b(?:new (?:clients?|customers?|business|accounts?|logos?)|enterprise (?:sales )?deals?)\b/i],
  ["Customer retention", [12, 13, 1], /\b(?:reduc\w* (?:\w+ ){0,2}churn|(?:increas|improv|boost|rais|grow)\w* (?:\w+ ){0,2}retention)\b/i],
  ["Interface design", [0], /\b(?:user interfaces?|UI components?|component librar(?:y|ies)|design systems?|front[ -]?end components?)\b/i],
  ["API development", [0], /\b(?:APIs?|RESTful endpoints?|HTTP endpoints?|REST endpoints?)\b/i],
  ["Running experiments", [0, 2, 10, 6], /\b(?:A B tests?|A B testing|split tests?|controlled experiments?)\b/i],
  ["Sourcing candidates", [0, 3, 5], /\b(?:candidate pipelines?|talent pools?|recruiting pipelines?|sourc\w* (?:qualified )?candidates?)\b/i],
  ["Inventory control", [2, 3, 6], /\b(?:stock levels?|inventory (?:levels?|counts?|accuracy)|cycle counts?)\b/i],
  ["Financial forecasting", [3, 9, 0], /\b(?:(?:revenue|cash flow|financial|sales) forecasts?|forecast\w* (?:sales|revenue|cash flow))\b/i],
  ["Campaign management", [2, 10, 0], /\b(?:marketing|advertising|paid media|ad|paid search|digital|email) campaigns?\b/i],
  ["Hiring coordination", [2, 10], /\b(?:(?:candidate|interview) scheduling|schedul\w* (?:\w+ ){0,3}interviews?|interview logistics)\b/i],
  ["Product planning", [0, 2, 10], /\b(?:roadmaps?|product priorities|feature prioritization)\b/i],
  ["User research", [2, 3, 10], /\b(?:user research|customer research|UX research|customer discovery)\b/i],
  ["Managing sales accounts", [2, 13], /\b(?:(?:strategic|enterprise|client|customer|key) accounts?|book of business)\b/i],
  ["Automating tests", [0, 8], /\b(?:automated tests?|test automation|automat\w* (?:\w+ ){0,2}testing|automated test suites?)\b/i],
];
function signature(line) {
  // "Build a client using an API" is different from "build an API".
  // Exclude the tool clause from both the named and learned comparisons.
  const object = line.replace(/\b(front|back)[ -]end\b/gi, "$1end")
    .split(/\b(?:using|via|through|consuming|with(?! (?:users|clients|customers)))\b/i)[0];
  const parsed = parseWork(object);
  if (!parsed) return;
  const { action, objects, phrase } = parsed;
  const activity = activities.findIndex(([, allowed, pattern]) => allowed.includes(action) && pattern.test(phrase));
  const words = [...new Set(objects.filter(word => !tools.has(word)).map(word => ids.get(word)).filter(id => id !== undefined))];
  return [action, -1 - activity, ...words.slice(0, 5)];
}

export function dutiesOf(role) {
  const duties = [], lines = [];
  for (const line of sentences(role)) {
    const part = signature(line);
    if (!part || !part[1] && part.length < 4) continue;
    duties.push(part);
    lines.push(line);
    if (duties.length === 10) break;
  }
  return { duties, lines };
}

// Compare action and object together. Outside a named activity require two
// distinct anchors. A single loose association (e.g. frontend/backend) can
// never earn credit. Don't reuse one word to explain two different objects.
const frontend = ids.get("frontend"), backend = ids.get("backend");
function similarity(own, theirs) {
  // These are close in the corpus even when the role explicitly calls
  // for the other side of the stack. A full-stack example can cover both.
  if (own.includes(frontend, 2) && !own.includes(backend, 2) && theirs.includes(backend, 2) && !theirs.includes(frontend, 2) ||
      own.includes(backend, 2) && !own.includes(frontend, 2) && theirs.includes(frontend, 2) && !theirs.includes(backend, 2)) return 0;
  if (own[1] && own[1] === theirs[1]) return 1;
  if (own[0] !== theirs[0] || own[1] && theirs[1] || own.length < 4 || theirs.length < 4) return 0;
  const used = new Set();
  let total = 0, exact = 0;
  for (let i = 2; i < own.length; i++) {
    const id = own[i];
    let best, strength = 0;
    for (let j = 2; j < theirs.length; j++) {
      const other = theirs[j];
      if (used.has(other)) continue;
      const near = id === other ? 1 : neighbours[id].get(other) || 0;
      if (near > strength) { strength = near; best = other; }
    }
    if (!strength) continue;
    used.add(best);
    if (id === best) exact++;
    total += strength * Math.min(1, Math.min(terms[id][1], terms[best][1]) / 35);
  }
  return used.size >= 2 && exact && total >= 1.35 ? Math.min(.94, total / 2) : 0;
}

// Co-occurrence alone cannot tell substitutes from complements. Only offer
// a transfer between tools that serve a comparable purpose.
const families = [
  ["Tableau","Looker","Power BI"], ["React","Vue","Angular"], ["AWS","GCP","Azure"],
  ["PostgreSQL","MySQL"], ["BigQuery","Redshift","Snowflake"], ["TensorFlow","PyTorch"],
  ["Jenkins","GitHub Actions"], ["Playwright","Selenium"], ["Salesforce","HubSpot"],
  ["FastAPI","Django"], ["SolidWorks","CATIA"], ["Prometheus","Datadog"],
];
// Same discipline, different tools. These count towards discovering a
// neighbouring role but never appear as substitute tools in a filter.
const disciplines = [
  ["Go","Python","Ruby","Java","Kotlin","Scala","Rust","C#","C++","PHP","TypeScript","JavaScript"],
  ["Docker","Kubernetes"], ["Terraform","Ansible"], ["Kafka","Spark","Airflow"],
  ["PostgreSQL","MySQL","SQL","BigQuery","Redshift","Snowflake"], ["Figma","Sketch","Adobe Illustrator"],
];
const spellings = new Map(vocabulary.map(group => [group[0], group]));
const peers = new Map(families.flatMap(group => group.map(tool => [tool, group.filter(other => other !== tool)])));

// Compare tools by purpose before using the strength learned from postings.
// A licence or certificate can only be met directly.
export function relatedSkill(own, asked) {
  if (/licen[cs]e|certification|degree|admission/i.test(asked)) return 0;
  if (tools.has(asked.toLowerCase()) || tools.has(own.toLowerCase())) {
    if (!peers.get(own)?.includes(asked)) {
      return disciplines.some(group => group.includes(own) && group.includes(asked)) ? kin(own, asked) : 0;
    }
    return Math.max(.55, kin(own, asked));
  }
  return kin(own, asked);
}

// The same action, and two strong independent links to a practice the
// person actually describes. Never replace a more specific named activity.
function samePractice(sample, duty) {
  if (sample.part[0] !== duty[0] || sample.part[1] || duty[1]) return 0;
  let closest = 0;
  for (const words of sample.practices) {
    let first = 0, second = 0;
    for (let i = 2; i < duty.length; i++) {
      const weight = words.get(duty[i]) || 0;
      if (weight > first) { second = first; first = weight; }
      else if (weight > second) second = weight;
    }
    if (first >= .85 && second >= .55) closest = Math.max(closest, .6 * Math.sqrt(first * second));
  }
  return closest;
}

export function workMatcher(graph) {
  const samples = [], uses = new Map();
  for (const edge of graph.edges) if (edge.relation === "uses") {
    const label = edge.to.slice("skill:".length), name = standard(label);
    if (!peers.has(name) && !practiceIn(name)) continue;
    for (const id of edge.units) {
      if (!uses.has(id)) uses.set(id, []);
      uses.get(id).push({ name, label });
    }
  }
  for (const node of graph.nodes) if (node.kind === "experience" || node.kind === "projects") {
    for (const unit of node.units) if (!unit.heading) {
      for (const line of sentences(unit.text)) {
        const part = signature(line);
        if (!part) continue;
        const skills = (uses.get(unit.id) || []).filter(({ name }) =>
          spellings.get(name).some(word => line.toLowerCase().includes(word.toLowerCase())));
        const tools = part[0] === 7 ? [] : skills.filter(({ name }) => peers.has(name));
        const practices = skills.map(({ name }) => practiceIn(name)).filter(Boolean);
        samples.push({ part, tools, practices, unit:unit.id, line });
      }
    }
  }
  return (duties, relevant) => {
    let best;
    const matched = new Set(), transfers = new Map();
    for (const sample of samples) {
      let activity, duty, strength = 0;
      for (let i = 0; i < duties.length; i++) {
        const value = similarity(sample.part, duties[i]) || samePractice(sample, duties[i]);
        if (value > strength) {
          strength = value;
          duty = i;
          activity = sample.part[1] && sample.part[1] === duties[i][1] ? activities[-1 - sample.part[1]][0] : undefined;
        }
      }
      if (strength) matched.add(duty);
      let transfer;
      for (const { name, label } of sample.tools) for (const term of relevant) {
        if (term.weight < 1 || !peers.get(name).includes(term.name)) continue;
        const near = relatedSkill(name, term.name);
        const pair = { from:label, to:term.name, near };
        if (!transfer || near > transfer.near) transfer = pair;
        if (!transfers.has(label) || near > transfers.get(label).transfer.near)
          transfers.set(label, { transfer:pair, unit:sample.unit, line:sample.line });
      }
      if (!strength && !transfer) continue;
      const value = strength * .7 + (transfer ? .12 + .08 * transfer.near : 0);
      if (!best || value > best.value) best = { value, unit:sample.unit, line:sample.line, activity, duty, transfer };
    }
    // Distinct supporting duties add a little. Repeating a bullet never does.
    if (best && matched.size > 1) best.value += Math.min(.10, .05 * (matched.size - 1));
    // Filtering by a second example should not hide a job just because
    // another sentence made the stronger case for it.
    if (best?.transfer) transfers.delete(best.transfer.from);
    if (transfers.size) best.otherTransfers = [...transfers.values()];
    return best;
  };
}
