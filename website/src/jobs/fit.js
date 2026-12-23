import { analyzePosting } from "./requirements.js";
import { headingParts, readEntries } from "./entries.js";
import { searchIntent, compareIntent } from "./intent.js";
export { locationMatches } from "./intent.js";

// Shared, deterministic vocabulary for the ranking, graph and skills view.
// Other skills entered by the candidate are also matched verbatim.
const vocabulary = [
  "React|React.js|ReactJS", "TypeScript", "JavaScript", "Next.js|NextJS", "Node.js|NodeJS", "Vue|Vue.js", "Angular",
  "HTML", "CSS", "Tailwind|Tailwind CSS", "GraphQL", "REST APIs|RESTful APIs|REST API", "WebGL", "accessibility|WCAG",
  "Python", "Django", "FastAPI", "Java", "Kotlin", "Swift", "Rust", "C++", "C#", "Golang|Go programming",
  "SQL", "PostgreSQL|Postgres", "MySQL", "MongoDB", "Redis", "Kafka", "Spark|Apache Spark", "Snowflake",
  "data pipelines", "ETL", "data modeling|data modelling", "data visualization|data visualisation", "Excel", "Tableau", "Power BI", "Looker",
  "AWS|Amazon Web Services", "GCP|Google Cloud", "Azure", "Kubernetes|K8s", "Docker", "Terraform", "Linux",
  "distributed systems", "observability", "CI/CD", "incident response", "security architecture", "penetration testing",
  "machine learning", "PyTorch", "TensorFlow", "deep learning", "LLMs|large language models|LLM", "computer vision",
  "NLP|natural language processing", "fine-tuning|fine tuning", "embeddings", "retrieval augmented generation|RAG",
  "Figma", "prototyping|prototypes|prototype", "design systems|design system", "interaction design",
  "user research|UX research", "user interviews|customer interviews", "usability testing", "product design", "visual design",
  "typography", "motion design", "illustration", "branding", "copywriting", "video editing", "technical writing",
  "A/B testing|A/B tests", "product analytics", "market research", "roadmaps|roadmap", "product strategy",
  "project management", "stakeholder management", "customer success", "customer support", "account management",
  "business development", "sales operations", "enterprise sales", "lead generation", "pipeline management",
  "Salesforce", "HubSpot", "CRM", "partnerships", "demand generation", "SEO|search engine optimization",
  "email marketing", "content marketing", "performance marketing", "growth marketing", "paid search",
  "Google Analytics", "Google Ads", "campaign management", "financial modeling|financial modelling", "forecasting",
  "accounting", "contract negotiation", "employment law", "data privacy", "procurement", "recruiting|recruitment",
  "training", "curriculum development", "supply chain", "inventory management", "logistics", "clinical research",
].map(entry => entry.split("|"));

function pattern(terms) {
  const source = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return new RegExp("(?<![\\p{L}\\p{N}])(?:" + source + ")(?![\\p{L}\\p{N}])", "iu");
}

const negatives = /\b(?:no (?:prior )?(?:experience (?:in|with) |knowledge of )?|never (?:used |worked with )?|without (?:using )?|unfamiliar with |(?<!machine |deep )learning |(?:plan(?:ning)?|want|hope|intend|would like) to (?:learn|study|explore) |not (?:using |familiar with |worked (?:with |in )|used |experienced (?:with |in ))?)$/i;
// Keep searching after a negated mention. The excerpt must point at the
// same positive occurrence that earned the link in the profile graph.
function mention(text, regex, offset = 0) {
  while (offset < text.length) {
    const match = regex.exec(text.slice(offset));
    if (!match) break;
    const start = offset + match.index;
    offset = start + match[0].length;
    const before = text.slice(Math.max(0, start - 72), start);
    const after = text.slice(offset, offset + 60);
    if (/^react$/i.test(match[0]) && /^\s+(?:quickly\s+)?to\b/i.test(after) &&
        !/\b(?:use[ds]?|using|with|in|via|leverag(?:e|ed|ing)|adopted|migrated to|switched to|implemented|chose|learned|experience with|knowledge of|proficiency in)\s+$/i.test(before)) continue;
    if (negatives.test(before) ||
      /\b(?:no experience (?:in|with)|never used|without using|unfamiliar with) [\w.+# -]+(?:, | or | and )$/i.test(before) ||
      /^\s+(?:(?:is |experience is )?(?:not required|not needed|unnecessary)|(?:or|and) [\w.+#-]+ (?:are |is )?not required)/i.test(after)) continue;
    return start;
  }
  return -1;
}
const positive = (text, regex) => mention(text, regex) >= 0;

function importance(text, position) {
  const prefix = text.slice(Math.max(0,position-800),position);
  const context = prefix.split(/[.!?;\n]/).at(-1) + text.slice(position,position+120).split(/[.!?;\n]/)[0];
  const heading = prefix.split("\n").at(-1).trimStart();
  if (/\b(?:preferred|nice[- ]to[- ]have|optional|bonus|a plus|desirable)\b/i.test(context) ||
    /^(?:optional|preferred|nice to have|bonus)\b/i.test(heading)) return 0.35;
  if (/\b(?:requires?|required|must have|must know|proficiency in|mandatory|essential)\b/i.test(context) ||
    /^(?:requirements|required|minimum|must have)\b/i.test(heading)) return 1.5;
  return 1;
}

// Prefer an explicit requirement even when the first occurrence was optional.
function skillMentions(text, terms, tokens, known, company) {
  const items = [];
  for (const term of terms) {
    if (!term.prefixes.some(word => !word || tokens.has(word))) continue;
    // A branded tool can also be the hiring company. Only count it when
    // the sentence actually asks for use of that tool.
    const employer = company && term.regex.test(company);
    let best;
    for (let at = mention(text, term.regex); at >= 0; at = mention(text, term.regex, at + 1)) {
      if (employer && !/\b(?:using|skills? (?:in|with)|proficien(?:t|cy) (?:with|in)|experience (?:using|with)|tools? (?:like|such as)|(?:design|prototype|build)(?:ing)? in|knowledge of)\s+$/i.test(text.slice(Math.max(0,at-48),at))) continue;
      const weight = importance(text,at);
      if (!best || weight > best.weight) best = {name:term.name,position:at,weight};
      if (weight === 1.5) break;
    }
    if (best) items.push(best);
  }
  // Group only adjacent alternatives, not every skill on a line with "or".
  // One satisfied alternative covers the whole group. Keep the others visible
  // as mentions without claiming they are individually mandatory.
  const ordered = items.slice().sort((a,b)=>a.position-b.position);
  for (let i=0; i<ordered.length; i++) {
    const first=ordered[i];
    if (first.weight <= 1) continue;
    const group=[first];
    let hasOr=false;
    for (let k=i+1;k<ordered.length;k++) {
      const prev=ordered[k-1], next=ordered[k];
      const span=text.slice(prev.position,next.position);
      const join=span.replace(terms.find(t=>t.name===prev.name).regex,"").trim();
      if (next.weight<=1 || span.includes("\n") || !/^(?:,|,?\s*or|\/)$/i.test(join)) break;
      if (/or|\//i.test(join)) hasOr=true;
      group.push(next);
    }
    if (hasOr) {
      const selected=group.find(t=>known.has(t.name)) || first;
      for (const item of group) if (item!==selected) item.weight=0;
      selected.alternative=group.map(t=>t.name).join(" or ");
      i+=group.length-1;
    }
  }
  return items;
}

export function detectedSkills(text) {
  return vocabulary.filter(terms => positive(text, pattern(terms))).map(terms => terms[0]);
}

const common = new Set("a an and the of to for with in as or is from our we on by at new their your you are role work working skills team experience build built deliver using used led projects years senior junior lead staff principal ii iii".split(" "));
function words(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) || []).filter(w => w.length > 1 && !common.has(w) && !/^\d+$/.test(w)));
}

export const sections = {
  experience: "Experience", projects: "Projects", education: "Education",
  certificates: "Certifications", awards: "Achievements",
};

function vocabularyFor(skills) {
  const names = new Set(vocabulary.flat().map(s => s.toLowerCase()));
  const extra = [...new Map(skills.map(s => [s.toLowerCase(), s])).values()].filter(s => !names.has(s.toLowerCase()));
  return [...vocabulary, ...extra.map(skill => [skill])].map(terms => ({
    name: skills.find(s => terms.some(t => t.toLowerCase() === s.toLowerCase())) || terms[0],
    regex: pattern(terms),
    // Test common ASCII names cheaply. Keep Unicode aliases on the full matcher.
    prefixes: terms.map(t => /^[\x00-\x7f]+$/.test(t) && t.toLowerCase().match(/[a-z0-9]+/)?.[0]),
  }));
}

// The reviewed profile is the source of truth. Neither openings nor inferred
// similarity can create a node or a claim that the candidate used a skill.
// Each job, project or course is one node. Its `units` are the heading and the
// points under it, so matching can cite a single point and name where it was.
export function profileGraph(profile) {
  const person = { id: "person", kind: "person", label: profile.full_name || "You",
    text: [profile.goal, profile.introduction].filter(Boolean).join(". ") };
  const nodes = [person], edges = [];
  const add = (node, relation) => {
    nodes.push(node);
    edges.push({ from: person.id, to: node.id, relation });
  };
  for (const kind of Object.keys(sections)) {
    for (const [i, { heading, points }] of readEntries(profile[kind], kind).entries()) {
      const id = kind + i, lines = [...new Set(points)];
      const units = (heading ? [heading, ...lines] : lines).map((text, n) => ({ id: n ? id + "." + n : id, text, heading: !n && !!heading }));
      add({ id, kind, text: units.map(unit => unit.text).join("\n"), heading,
        label: heading ? headingParts(heading).title || heading : lines[0], units }, kind);
    }
  }
  const entries = nodes.slice(1);
  const skills = (profile.skills || "").split(",").map(s => s.trim()).filter(Boolean);
  for (const { name, regex } of vocabularyFor(skills)) {
    const evidence = entries.map(entry => ({ entry, units: entry.units.filter(unit => positive(unit.text, regex)) }))
      .filter(item => item.units.length);
    const declared = skills.includes(name) || positive(profile.introduction || "", regex);
    if (!declared && !evidence.length) continue;
    const id = "skill:" + name;
    add({ id, kind: "skill", label: name, text: name, declared }, "skill");
    for (const { entry, units } of evidence) edges.push({ from: entry.id, to: id, relation: "uses", units: units.map(unit => unit.id) });
  }
  return { nodes, edges };
}

// The lines of an entry that show one skill, without repeating its title.
export function usedIn(node, edge) {
  const units = node.units.filter(unit => edge.units.includes(unit.id));
  const points = units.filter(unit => !unit.heading);
  return (points.length ? points : units).map(unit => unit.heading ? headingParts(unit.text).detail || unit.text : unit.text);
}

function cosine(a, b) {
  if (!a || !b) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Math.max(0, dot);
}

// Discount generic language using the actual set of openings. Cosine similarity
// between sparse TF-IDF vectors provides a separate signal for uncatalogued work.
function termVector(text) {
  const counts = new Map();
  for (const line of text.split(/[.\n]/)) {
    for (const word of words(line)) counts.set(word, (counts.get(word) || 0) + 1);
  }
  return counts;
}

function weight(counts, frequency, size) {
  let squared = 0;
  for (const [term, count] of counts) {
    const value = (1 + Math.log(count)) * Math.log((size + 1) / ((frequency.get(term) || 0) + 1));
    counts.set(term, value);
    squared += value * value;
  }
  const norm = Math.sqrt(squared) || 1;
  for (const [key, value] of counts) counts.set(key, value / norm);
  return counts;
}

export const semanticLimit = 40;

// Keep indices so duplicate titles and manually added jobs can't swap evidence.
export function shortlist(initial, publicCount) {
  const indices = initial.map((_, i) => i);
  const best = indices.slice(0, publicCount).sort((a, b) =>
    initial[b].fit.score - initial[a].fit.score || Date.parse(initial[b].posted) - Date.parse(initial[a].posted));
  return best.slice(0, semanticLimit).sort((a,b) => a-b).concat(indices.slice(publicCount));
}

export function buildIndex(jobs, now = Date.now()) {
  // One vocabulary for the feed. Keep numeric term IDs and weights per
  // opening instead of thousands of long-lived string Maps and token Sets.
  const frequency = new Map(), ids = new Map();
  const entries = jobs.map(job => {
    const posting = analyzePosting(job);
    const {text} = posting;
    const counts = termVector(text);
    const terms = new Uint32Array(counts.size), values = new Float64Array(counts.size);
    let i = 0;
    for (const [word,count] of counts) {
      if (!ids.has(word)) ids.set(word,ids.size);
      frequency.set(word,(frequency.get(word) || 0)+1);
      terms[i] = ids.get(word);
      values[i++] = 1 + Math.log(count);
    }
    // Use the employer's original posting date. Recollection must never
    // make an evergreen role appear newly posted. Undated entries are neutral.
    const age = Math.max(0, (now - Date.parse(job.posted)) / 86400000);
    const freshness = Number.isFinite(age) ? 0.60 + 0.40 * Math.exp(-age / 240) + 0.12 * Math.exp(-age / 21) : 1;
    return { job, posting, text, terms, values, age, freshness };
  });
  const idf = Float64Array.from(frequency.values(), count => Math.log((jobs.length+1)/(count+1)));
  for (const {terms,values} of entries) {
    let squared = 0;
    for (let i=0;i<terms.length;i++) {
      values[i] *= idf[terms[i]];
      squared += values[i]*values[i];
    }
    const norm = Math.sqrt(squared) || 1;
    for (let i=0;i<terms.length;i++) values[i] /= norm;
  }
  return (profile, graph = profileGraph(profile), vectors, initial) => {
    const evidenceNodes = graph.nodes.filter(node => sections[node.kind])
      .flatMap(node => node.units.map(unit => ({ ...unit, kind: node.kind, entry: node.id })));
    const skills = graph.nodes.filter(node => node.kind === "skill");
    const vector = weight(termVector(graph.nodes.map(node => node.text).join("\n")), frequency, jobs.length);
    const query = new Float64Array(ids.size);
    for (const [term,value] of vector) if (ids.has(term)) query[ids.get(term)] = value;
    const terms = vocabularyFor(skills.map(node => node.label));
    const known = new Set(skills.map(node => node.label));
    const links = new Map(evidenceNodes.map(node => [node.id, []]));
    for (const edge of graph.edges) {
      if (edge.relation === "uses") for (const unit of edge.units) links.get(unit).push(edge.to.slice("skill:".length));
    }
    const intent = searchIntent(profile);
    // Preferences influence ordering only. They are never evidence of a skill.
    const priorities = [...new Set((profile.priorities || "").split(",").map(s => s.trim()).filter(Boolean))]
      .slice(0, 5).map(name => ({ name, regex: pattern([name]) }));
    return entries.map(({ job, posting, text, terms:words, values, age, freshness }, index) => {
      const similarity = id => {
        const node = vectors?.nodes.get(id);
        const duties = cosine(node, vectors?.jobs[index]);
        const qualifications = vectors?.requirements?.[index];
        return qualifications ? duties * 0.65 + cosine(node, qualifications) * 0.35 : duties;
      };
      // The second pass only re-scores jobs selected for local inference.
      if (initial && !vectors?.jobs[index]) return initial[index];
      const { role, shared, local, workplace, factor, concerns, sameLevel, family, conflict, check, requirement, yearsUnknown, nearbyLevel } =
        compareIntent(intent, job, posting);
      const topics = [], listed = [], proof = [], gaps = [];
      let excerpt;
      let dot = 0;
      for (let i=0;i<words.length;i++) dot += query[words[i]] * values[i];
      // Transient, so jobs outside the neural shortlist keep no token set.
      const tokens = new Set(text.toLowerCase().replaceAll("ſ", "s").match(/[a-z0-9]+/g));
      const relevant = skillMentions(text,terms,tokens,known,job.company);
      const weights = new Map(relevant.map(t=>[t.name,t.weight]));
      const required = new Set(relevant.map(term => term.name));
      const evidence = evidenceNodes.map(node => {
        const linked = links.get(node.id).filter(name => required.has(name));
        const semantic = similarity(node.id);
        const depth = node.kind === "experience" || node.kind === "projects" ? 1 : 0.65;
        const support = linked.reduce((value,name)=>value+weights.get(name),0);
        // Prefer a point that shows the skill in use to a title that names it.
        return { id:node.id, entry:node.entry, text:node.text, linked, semantic, depth, rank: (support + semantic) * depth * (node.heading ? 0.8 : 1) };
      }).sort((a, b) => b.rank - a.rank);
      const proofDepth = new Map();
      for (const term of relevant) {
        topics.push(term.name);
        const example = evidence.find(item => item.linked.includes(term.name));
        if (example) {
          proofDepth.set(term.name,example.depth);
          proof.push({ skill: term.name, line: example.text, unit: example.id });
          if (!excerpt) {
            const position = term.position;
            const start = Math.max(text.lastIndexOf("\n", position) + 1, position - 100);
            const end = Math.min(text.indexOf("\n", position) === -1 ? text.length : text.indexOf("\n", position), position + 135);
            excerpt = (start === position - 100 ? "…" : "") + text.slice(start, end).trim() + (end === position + 135 ? "…" : "");
          }
        }
        else if (known.has(term.name)) listed.push(term.name);
        else if (term.weight > 0) gaps.push(term.name);
      }
      const closest = evidence.reduce((best, entry) => !best || entry.semantic > best.semantic ? entry : best, null);
      const related = closest?.semantic >= 0.42 ? closest.text : "";
      // A single incidental term should not outweigh several connected work examples.
      const connected = evidence.filter(item=>item.linked.length && item.depth===1)
        .sort((a,b)=>b.semantic-a.semantic).slice(0,3);
      const support = connected.reduce((s,item)=>s+item.semantic,0) / Math.max(1,connected.length);
      const semantic = 0.45 * (closest?.semantic || 0) + 0.30 * similarity("person") +
        0.25 * (connected.length ? support : Math.max(0,...skills.map(node=>similarity(node.id))));
      const matches = [...new Set([...proof.map(item => item.skill), ...listed,
        role === 1 && (!intent.level || sameLevel) && profile.goal].filter(Boolean))];
      if (!matches.length && related) matches.push("Related experience");
      const adjacent = Boolean(intent.terms.size && role < 1 && proof.length);
      // Explicit evidence outweighs a skills list. Mentions under a preferred
      // heading should not displace someone who covers the core requirements.
      let available = 0, covered = 0, demonstrated = 0;
      const missing = [];
      for (const { name, weight, alternative } of relevant) {
        available += weight;
        if (!known.has(name)) {
          if (weight > 1) missing.push(alternative || name);
        } else if (listed.includes(name)) covered += 0.6 * weight;
        else {
          const support = weight * proofDepth.get(name);
          covered += support;
          demonstrated += support;
        }
      }
      const coverage = covered / Math.max(2, available);
      const strength = Math.min(1, demonstrated / 3);
      const requirements = missing.length ? Math.max(0.70, 1 - 0.12 * missing.length) : 1;
      if (missing.length) concerns.push("Check requirements for " + missing.slice(0, 3).join(", "));
      const roleSignal = !intent.terms.size && sameLevel ? 0.5 : role;
      // When titles differ, a skill tied to the requested occupation (e.g.
      // accounting) says more than an isolated mention of a shared tool.
      const core = proof.some(item => intent.terms.has(item.skill.toLowerCase()));
      const transfer = roleSignal || !intent.terms.size ? 1 : core ? 1.4 : proof.length + listed.length <= 1 ? 0.55 : 1;
      const relevance = 0.42 * roleSignal + transfer * (0.24 * coverage + 0.15 * strength) + 0.09 * dot + 0.14 * semantic;
      // Location alone can't turn an unrelated opening into a recommendation.
      const preference = 1 + (local ? 0.12 : 0) + (workplace ? 0.10 : 0) + (sameLevel ? 0.12 : 0);
      if (age > 180) concerns.push("Posted over 180 days ago. Check that applications are still open.");
      const focus = priorities.filter(term => positive(text, term.regex)).map(term => term.name);
      const focusWeight = focus.length / Math.max(1, priorities.length);
      const raw = (relevance + 0.12 * focusWeight) * preference * factor * requirements * freshness;
      const aligned = family === "same" || role === 1 || (!intent.terms.size && (sameLevel || proof.length >= 2));
      const checks = posting.checks.slice();
      if (requirement && /\bor\b.+\d+\+?\s*(?:years?|yrs?)\b/i.test(requirement.line))
        checks.push("Check which experience requirement applies to your qualifications.");
      if (yearsUnknown) checks.push("Compare your experience with the stated minimum of " + requirement.minimum + " years.");
      if (check && !concerns.length && !job.stale) checks.push("Confirm the location and working arrangement.");
      const band = conflict ? "conflict" : !aligned ? "related" :
        check || missing.length || checks.length || !relevant.some(t => t.weight >= 1 && known.has(t.name)) ? "review" : "direct";
      // Semantic similarity can reorder a band but cannot override a known
      // conflict. Reserve the first two bands for role-aligned openings.
      const tier = band === "direct" ? 4 : band === "review" ? 3 :
        band === "related" && (role >= 0.35 || core) && family !== "other" ? 2 :
        (aligned && nearbyLevel) || (band === "related" && proof.length >= 2 && family !== "other") ? 1 : 0;
      const score = raw ? tier + raw / (1 + raw) : 0;
      return { ...job, matches, fit: { score, band, checks, requirement, topics, proof, evidence: evidence.map(item => item.id), related,
        focus, missing, roleMatch: role === 1, local, workplace: !!workplace, sameLevel,
        embedded: Boolean(vectors?.jobs[index]), listed, gaps, concerns, shared, adjacent, excerpt } };
    });
  };
}

// On large feeds rank a small set of promising titles while the full index
// is built. Neither the full ranking nor MiniLM uses this provisional order.
export function firstMatches(jobs, publicCount, profile, graph, now=Date.now()) {
  const intent = searchIntent(profile);
  const rows = jobs.slice(0,publicCount).map((job,index)=>{
    const {role,local,workplace,sameLevel,factor} = compareIntent(intent,{...job,description:""});
    const score = factor * (role*4 + Number(local)*1.2 + Number(!!workplace)*0.5 + Number(sameLevel));
    return {index,score,time:Date.parse(job.posted)};
  });
  const selected=rows.sort((a,b)=>b.score-a.score || b.time-a.time).slice(0,96).map(row=>row.index);
  for(let i=publicCount;i<jobs.length;i++)selected.push(i);
  const ranked=buildIndex(selected.map(i=>jobs[i]),now)(profile,graph);
  const initial=jobs.slice();
  selected.forEach((index,i)=>{initial[index]=ranked[i]});
  return initial;
}

// Search and saved jobs can reach any role while the worker is indexing.
// Derive the normal evidence for an opened role immediately in that case.
export function withEvidence(role, board) {
  if (!board.provisional || !role?.is_open || role.fit) return role;
  return buildIndex([role])(board.profile,board.graph)[0];
}
