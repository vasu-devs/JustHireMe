import { analyzePosting } from "./requirements.js";
import { headingParts, readEntries } from "./entries.js";
import { compareIntent, postingFacts, searchIntent } from "./intent.js";
import { chanceOf, creditFor } from "./chance.js";
export { locationMatches } from "./intent.js";

// Shared, deterministic vocabulary for the ranking, graph and skills view.
// Other skills entered by the candidate are also matched verbatim.
const vocabulary = [
  "React|React.js|ReactJS", "TypeScript", "JavaScript", "Next.js|NextJS", "Node.js|NodeJS", "Vue|Vue.js", "Angular",
  "HTML", "CSS", "Tailwind|Tailwind CSS", "GraphQL", "REST APIs|RESTful APIs|REST API", "WebGL", "accessibility|WCAG",
  "Python", "Django", "FastAPI", "Java", "Kotlin", "Swift", "Rust", "C++", "C#", "Go|Golang",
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
  // Work that isn't done at a desk, and the certificates it needs.
  "nursing license|RN license|RN licensure|registered nurse|registered nurses", "patient care|direct patient care", "electronic health records|electronic medical records|EHR|EMR", "HIPAA", "BLS certification|BLS|Basic Life Support",
  "CPR certification|CPR", "phlebotomy|venipuncture", "telehealth|telemedicine|teletherapy", "behavioral health|behavioural health", "cognitive behavioral therapy|cognitive behavioural therapy|CBT", "social work license|LCSW|LICSW|LMSW", "LMFT", "case management",
  "customer service", "food safety|food hygiene|HACCP|ServSafe", "food preparation|food prep", "cash handling", "visual merchandising", "retail experience|retail sales|retail management|retail environment", "hospitality", "event planning|event management|event coordination", "housekeeping",
  "classroom management", "teaching certification|teaching certificate|teaching license|teaching credential|teacher certification|teaching licence", "special education", "lesson planning|lesson plans",
  "driving licence|driver's license|driver’s license|drivers license|driving license|driver's licence|driver’s licence", "forklift", "welding", "soldering", "CNC machining|CNC|machining", "engineering drawings|technical drawings|blueprint reading|blueprints", "GD&T|geometric dimensioning and tolerancing",
  "HVAC", "electrical systems", "hand tools|power tools", "preventive maintenance|preventative maintenance", "health and safety|workplace safety|OSHA", "warehouse experience|warehouse operations|warehouse management|warehousing|warehouse environment",
  "CAD software|CAD tools|CAD modeling|CAD models|3D CAD|CAD packages|CAD design|CAD systems", "SolidWorks", "AutoCAD", "Revit", "BIM", "CATIA", "finite element analysis|FEA", "MATLAB", "firmware", "embedded systems|embedded software", "FPGA|FPGAs", "PCB design|PCB layout|PCBs", "control systems", "robotics",
  "GMP|cGMP|good manufacturing practice|good manufacturing practices", "quality assurance", "quality control", "root cause analysis|root-cause analysis", "Six Sigma", "process improvement|continuous improvement",
  // The office.
  "Agile|Scrum", "Jira", "change management", "program management|programme management", "product management", "vendor management", "risk management", "regulatory compliance", "AML|anti-money laundering", "KYC", "fraud prevention|fraud detection",
  "auditing|internal audit|external audit|audit experience", "SOX|Sarbanes-Oxley", "GAAP", "IFRS", "financial reporting", "FP&A|financial planning and analysis|financial planning & analysis", "budgeting|budget management", "payroll", "accounts payable", "accounts receivable", "account reconciliations|account reconciliation|bank reconciliations|bank reconciliation|balance sheet reconciliations|balance sheet reconciliation|reconciliations",
  "CPA", "tax compliance|corporate tax|tax reporting|tax returns|tax accounting", "treasury", "underwriting", "investment banking", "private equity", "due diligence",
  "law degree|J.D.|Juris Doctor", "bar admission|admitted to practice|state bar|bar membership", "litigation", "intellectual property", "commercial contracts|contract drafting|drafting contracts|contract review",
  "employee relations", "HRIS", "Workday", "applicant tracking systems|applicant tracking system|ATS", "candidate sourcing|sourcing candidates|sourcing strategies", "people management|managing people|team management|managing teams",
  "Microsoft Office|MS Office|Microsoft 365|Office 365", "PowerPoint", "Google Workspace|G Suite", "Google Sheets", "data entry", "calendar management", "SAP", "NetSuite", "ServiceNow", "Zendesk",
  "prospecting|cold calling|cold calls|cold outreach", "negotiation|negotiating", "consultative selling|solution selling|value selling|value-based selling|MEDDPICC|MEDDIC|MEDDICC", "SaaS sales|selling SaaS|SaaS selling", "channel sales|channel partners", "sales quotas|sales quota|quota-carrying|quota attainment|carrying a quota",
  "pre-sales|presales|sales engineering|solutions engineering", "go-to-market strategy|go-to-market|GTM strategy", "renewals", "pricing strategy",
  "product marketing", "field marketing", "brand marketing|brand strategy", "social media", "influencer marketing", "public relations|media relations", "Marketo", "Photoshop", "Adobe Illustrator", "Adobe Creative Suite|Adobe Creative Cloud|Creative Cloud|Creative Suite", "After Effects", "Premiere Pro", "Canva", "3D modeling|3D modelling", "localization|localisation",
  "fundraising", "public policy", "government relations|government affairs|public affairs", "strategic sourcing",
  // More of software, data and security.
  ".NET|ASP.NET|.NET Core", "Ruby on Rails|Rails", "Ruby", "PHP", "Scala", "Android", "iOS", "React Native", "microservices|microservice", "gRPC", "test automation|automated testing|automated tests", "Selenium", "Playwright", "Elasticsearch",
  "Ansible", "Jenkins", "GitHub Actions", "Prometheus", "Grafana", "Datadog", "Splunk", "SIEM", "threat modeling|threat modelling", "threat detection|detection engineering|threat hunting", "vulnerability management", "identity and access management|IAM", "network security", "cloud security", "application security|AppSec",
  "SOC 2", "ISO 27001", "NIST", "FedRAMP", "GDPR", "network protocols|TCP/IP|BGP", "Active Directory", "IT support|help desk|helpdesk|service desk|desktop support", "technical support", "Bash|shell scripting", "PowerShell",
  "MLOps", "reinforcement learning", "recommender systems|recommendation systems", "AI agents|agentic systems|agentic workflows|AI agent", "prompt engineering", "GPUs|GPU|CUDA", "dbt", "Airflow", "Databricks", "BigQuery", "Redshift", "data warehousing|data warehouse|data warehouses", "data analysis|data analytics",
  "statistics|statistical analysis|statistical modeling|statistical modelling|statistical methods", "causal inference", "geospatial data|geospatial|GIS", "data centers|data centres|data center|data centre",
].map(entry => entry.split("|"));

// Nobody uses the first without the second. This only clears a requirement; it
// never adds a skill to the profile or a document.
const includes = { TypeScript:["JavaScript"], "Next.js":["React", "JavaScript", "HTML", "CSS"], React:["JavaScript", "HTML", "CSS"], Vue:["JavaScript", "HTML", "CSS"], Angular:["JavaScript", "HTML", "CSS"], "Node.js":["JavaScript"],
  Django:["Python"], FastAPI:["Python", "REST APIs"], PostgreSQL:["SQL"], MySQL:["SQL"], Snowflake:["SQL"], Tailwind:["CSS"],
  PyTorch:["machine learning"], TensorFlow:["machine learning"], "deep learning":["machine learning"], "retrieval augmented generation":["LLMs"], "usability testing":["user research"],
  ".NET":["C#"], "Ruby on Rails":["Ruby"], "React Native":["React", "JavaScript"], "reinforcement learning":["machine learning"], MLOps:["machine learning"], SolidWorks:["CAD software"], AutoCAD:["CAD software"], CATIA:["CAD software"], Revit:["CAD software"],
  Photoshop:["Adobe Creative Suite"], "Premiere Pro":["Adobe Creative Suite", "video editing"], "After Effects":["Adobe Creative Suite", "motion design"], BigQuery:["SQL"], Redshift:["SQL"], "SaaS sales":["prospecting"], litigation:["law degree"], PowerPoint:["Microsoft Office"] };
export const implied = skills => new Set([...skills].flatMap(name => includes[standard(name)] || []));
// "Postgres" is "PostgreSQL" here, however someone writes it.
const spellings = new Map(vocabulary.flatMap(terms => terms.map(term => [term.toLowerCase(), terms[0]])));
const standard = name => spellings.get(name.toLowerCase()) || name;

// The longest spelling first, so "ReactJS" isn't read as "React". Where a word ends is checked apart from
// the search: several hundred patterns that know every alphabet take seconds to prepare.
function pattern(terms) {
  return new RegExp(terms.slice().sort((a, b) => b.length - a.length).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
}
const letter = /[\p{L}\p{N}]/u;
// "C" is not in "C++", and "R" is not in "R&D".
const whole = (text, start, end) => !(start && letter.test(text[start - 1])) && !(end < text.length && (text[end] === "#" || letter.test(text[end]) || text.startsWith("++", end)));

// Tools named after everyday words. "Everyone can excel", "the REACT team" and
// "go to market" are not skills; "Excel", "in React" and "Python, Go" are.
const everyday = /^(?:react|excel|spark|swift|rust|angular|go|r|c|express|unity|spring|ruby|sketch|word|access|notion|linear|slack|teams|segment|julia|dart|chef|make|outlook|pages|numbers|flask|looker|snowflake)$/i;
const naming = /(?:\b(?:us(?:e|ed|es|ing)|with|in|via|of|like|as|microsoft|ms|google|advanced|leverag(?:e|ed|ing)|adopted|migrated to|switched to|implemented|chose|learned|learnt|know|knows)\s+|[,/(:•|]\s*)$/i;
function isTool(found, before, after) {
  if (!everyday.test(found)) return true;
  const named = naming.test(before), ends = /^\s*(?:[,/|)]|\n|$)/.test(after);
  const role = /^\s+(?:developers?|engineers?|native|js|programming|language|scripts?|services?|code|hooks|components?)\b/i.test(after);
  // "MONOPOLY GO", "Go/No-Go" and "Growth: Go beyond the brief" are not the language either.
  if (/^go$/i.test(found) && (found === "GO" && /\p{Lu}\p{L}{2,}\s+$/u.test(before) || /^\s*\/\s*no\b/i.test(after) ||
    /(?:^|[:•|–—-]\s*|\n\s*)$/.test(before) && !role && /^\s+(?!(?:and|or|is|with|experience|knowledge|proficiency|skills|required|preferred)\b)\p{Ll}/u.test(after))) return false;
  if (/^(?:go|r|c)$/i.test(found)) return /^\p{Lu}/u.test(found) && !/^(?:[-&'’.](?=\p{L})|\s+to\b)/u.test(after) &&
    !/(?:\b(?:series|vitamin|class|grade|schedule|tier|section|appendix|type)\s+|[&-])$/i.test(before) &&
    (named || role || ends || /^\s+(?:and|or)\s+\p{Lu}/u.test(after) || /\p{Lu}[\w+#.]*,?\s+(?:and|or)\s+$/u.test(before));
  if (named || role) return true;
  if (/^\p{Lu}{2,}$/u.test(found)) return ends || /\p{Lu}{2,}\s+$/u.test(before);
  return /^\p{Lu}/u.test(found) && !/^\s+(?:quickly\s+)?(?:at|in|to|as|on)\b/i.test(after);
}

const negatives = /\b(?:no (?:prior )?(?:experience (?:in|with) |knowledge of )?|never (?:used |worked with )?|without (?:using )?|unfamiliar with |(?<!machine |deep )learning |(?:plan(?:ning)?|want|hope|intend|would like) to (?:learn|study|explore) |not (?:using |familiar with |worked (?:with |in )|used |experienced (?:with |in ))?)$/i;
// Does this occurrence say the skill is used, not refused or a chance word?
function counts(text, start, length) {
  const before = text.slice(Math.max(0, start - 72), start), after = text.slice(start + length, start + length + 60);
  return isTool(text.slice(start, start + length), before, after) && !negatives.test(before) &&
    !/\b(?:no experience (?:in|with)|never used|without using|unfamiliar with) [\w.+# -]+(?:, | or | and )$/i.test(before) &&
    !/^\s+(?:(?:is |experience is )?(?:not required|not needed|unnecessary)|(?:or|and) [\w.+#-]+ (?:are |is )?not required)/i.test(after);
}
// Keep searching after a negated mention. The excerpt must point at the
// same positive occurrence that earned the link in the profile graph.
function* mentions(text, regex) {
  for (const match of text.matchAll(regex)) if (whole(text, match.index, match.index + match[0].length) && counts(text, match.index, match[0].length)) yield { position:match.index, length:match[0].length };
}
const positive = (text, regex) => !mentions(text, regex).next().done;
const appears = (text, regex) => [...text.matchAll(regex)].some(match => whole(text, match.index, match.index + match[0].length));

const stops = ".!?;\n";
function importance(text, position) {
  const floor = Math.max(0, position - 800), roof = Math.min(text.length, position + 120);
  let from = position, to = position;
  while (from > floor && !stops.includes(text[from - 1])) from--;
  while (to < roof && !stops.includes(text[to])) to++;
  const context = text.slice(from, to);
  const line = Math.max(floor, text.lastIndexOf("\n", position - 1) + 1);
  const heading = text.slice(position ? line : 0, Math.min(position, line + 40)).trimStart();
  if (/\b(?:preferred|nice[- ]to[- ]have|optional|bonus|a plus|desirable)\b/i.test(context) ||
    /^(?:optional|preferred|nice to have|bonus)\b/i.test(heading)) return 0.35;
  if (/\b(?:requires?|required|must have|must know|proficiency in|mandatory|essential)\b/i.test(context) ||
    /^(?:requirements|required|minimum|must have)\b/i.test(heading)) return 1.5;
  return 1;
}

// A branded tool can also be the hiring company. Only count it when the
// sentence actually asks for use of that tool.
const usingBrand = /\b(?:using|skills? (?:in|with)|proficien(?:t|cy) (?:with|in)|experience (?:using|with)|tools? (?:like|such as)|(?:design|prototype|build)(?:ing)? in|knowledge of)\s+$/i;
// Prefer an explicit requirement even when the first occurrence was optional.
function better(best, text, spot, employer) {
  if (best?.weight === 1.5 || employer && !usingBrand.test(text.slice(Math.max(0, spot.position - 48), spot.position))) return best;
  const weight = importance(text, spot.position);
  return !best || weight > best.weight ? { ...spot, weight } : best;
}

// Group only adjacent alternatives, not every skill on a line with "or".
// One satisfied alternative covers the whole group. Keep the others visible
// as mentions without claiming they are individually mandatory.
function groupAlternatives(text, items, known) {
  const ordered = items.slice().sort((a,b)=>a.position-b.position);
  for (let i=0; i<ordered.length; i++) {
    const first=ordered[i];
    if (first.weight <= 1) continue;
    const group=[first];
    let hasOr=false;
    for (let k=i+1;k<ordered.length;k++) {
      const prev=ordered[k-1], next=ordered[k];
      const join=text.slice(prev.position+prev.length,next.position).trim();
      if (next.weight<=1 || !/^(?:,|,?\s*or|\/)$/i.test(join)) break;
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
}

// Vocabulary by the first word of each spelling, so a posting is read once.
const firstWord = term => term.toLowerCase().match(/[\p{L}\p{N}]+(?:\+\+|#)?/u)?.[0];
const lexicon = new Map();
vocabulary.forEach((terms, id) => {
  const entry = { id, regex:pattern(terms), spellings:terms.map(term => term.toLowerCase()) };
  for (const word of new Set(terms.map(firstWord))) lexicon.set(word, [...(lexicon.get(word) || []), entry]);
});

export const skillNames = vocabulary;
// Does this text ask for a skill (2), only mention it (1), or use the word for something else (0)?
const patterns = new Map();
export function askedFor(text, terms) {
  const key = terms.join("|");
  if (!patterns.has(key)) patterns.set(key, pattern(terms));
  let times = 0;
  for (const { position } of mentions(text, patterns.get(key))) {
    const weight = importance(text, position);
    times += weight < 1 ? .5 : 1;
    if (weight > 1 || times >= 2) return 2;
  }
  return times && 1;
}
export function detectedSkills(text) {
  return vocabulary.filter(terms => positive(text, pattern(terms))).map(terms => terms[0]);
}

export const sections = {
  experience: "Experience", projects: "Projects", education: "Education",
  certificates: "Certifications", awards: "Achievements",
};

// The shared vocabulary under the candidate's own spellings, then their other skills.
function vocabularyFor(skills) {
  const names = new Set(vocabulary.flat().map(s => s.toLowerCase()));
  const extra = [...new Map(skills.map(s => [s.toLowerCase(), s])).values()].filter(s => !names.has(s.toLowerCase()));
  return [...vocabulary, ...extra.map(skill => [skill])].map((terms, id) => ({
    name: skills.find(s => terms.some(t => t.toLowerCase() === s.toLowerCase())) || terms[0],
    regex: pattern(terms), stock: id < vocabulary.length,
    // "Contoso Logistics" is an employer. Only a job title can show a field of work.
    field: terms[0] === terms[0].toLowerCase(),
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
  for (const { name, regex, field } of vocabularyFor(skills)) {
    const evidence = entries.map(entry => ({ entry, units: entry.units.filter(unit =>
      positive(field && unit.heading && entry.kind === "experience" ? headingParts(unit.text).title : unit.text, regex)) }))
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

// The words of a lower-case line.
const readWords = line => line.match(/[\p{L}\p{N}]+(?:\+\+|#)?/gu) || [];

export const semanticLimit = 40;

// Keep indices so duplicate titles and manually added jobs can't swap evidence.
export function shortlist(initial, publicCount) {
  const indices = initial.map((_, i) => i);
  const best = indices.slice(0, publicCount).sort((a, b) =>
    initial[b].fit.score - initial[a].fit.score || Date.parse(initial[b].posted) - Date.parse(initial[a].posted));
  return best.slice(0, semanticLimit).sort((a,b) => a-b).concat(indices.slice(publicCount));
}

// Every benefits section mentions "training" and "recruiting". They describe
// the work only when the title does.
// "Java" or "Figma", as against a field of work such as "accounting".
const tools = new Set(vocabulary.flatMap((terms, id) => terms[0] === terms[0].toLowerCase() ? [] : [id]));
const everyJob = new Set(["training", "recruiting"].map(name => vocabulary.findIndex(terms => terms[0] === name)));
const peopleWork = /\b(?:train|enable|learn|teach|instruct|coach|curricul|recruit|talent|people|human|hr\b|sourc)/i;

// Reads every job and returns the function that ranks them.
export function buildIndex(jobs, now) {
  const index = openIndex(jobs, now);
  jobs.forEach((_, i) => index.read(i));
  return index.rank;
}

// Reading a posting is the slow part, and most of the feed is in places the
// person did not ask for. So jobs are read one at a time, in any order, and
// `rank` can be told to look only at some of them. The rest are placed by
// their title, location and level alone.
export function openIndex(jobs, now = Date.now()) {
  // One vocabulary for the feed. Keep numeric word IDs per opening instead
  // of thousands of long-lived string Sets.
  const words = new Map(), lines = new Map();
  function word(name) {
    let id = words.get(name);
    if (id === undefined) words.set(name, id = words.size);
    return id;
  }
  // Employers repeat whole paragraphs across their openings: half of a real
  // feed is text already seen. Read each line once.
  function readLine(line) {
    let result = lines.get(line);
    if (result) return result;
    const lower = line.toLowerCase(), ids = new Set(), spots = [];
    let skills;
    for (const name of readWords(lower)) {
      const id = word(name);
      if (ids.has(id)) continue;
      ids.add(id);
      const known = lexicon.get(name);
      if (known) for (const skill of known) if (skill.spellings.some(term => lower.includes(term))) (skills ||= new Set()).add(skill);
    }
    if (skills) for (const skill of skills) for (const spot of mentions(line, skill.regex))
      spots.push({ skill, ...spot, weight:importance(line, spot.position), named:usingBrand.test(line.slice(Math.max(0, spot.position - 48), spot.position)) });
    lines.set(line, result = { ids:Uint32Array.from(ids), spots });
    return result;
  }
  // Use the employer's original posting date. Recollection must never
  // make an evergreen role appear newly posted. Undated entries are neutral.
  const ageOf = job => Math.max(0, (now - Date.parse(job.posted)) / 86400000);
  function open(job) {
    const posting = analyzePosting(job), { text } = posting, present = new Set(), found = new Map(), brands = new Map();
    let start = 0;
    for (const line of text.split("\n")) {
      const { ids, spots } = readLine(line);
      for (const id of ids) present.add(id);
      for (const { skill, position, length, weight, named } of spots) {
        if (!brands.has(skill)) brands.set(skill, !!job.company && appears(job.company, skill.regex));
        const best = found.get(skill.id);
        if ((!best || weight > best.weight) && (named || !brands.get(skill))) found.set(skill.id, { position:start + position, length, weight });
      }
      start += line.length + 1;
    }
    const skills = [...found].sort(([a], [b]) => a - b);
    if (!peopleWork.test(job.title)) for (const [id, spot] of skills) if (everyJob.has(id)) { spot.weight = 0.35; spot.passing = true; }
    const titled = new Set(readLine(job.title).spots.map(spot => spot.skill.id).filter(id => tools.has(id)));
    return { job, posting, text, skills, titled, age:ageOf(job), facts:postingFacts(job), terms:Uint32Array.from(present) };
  }
  const entries = new Array(jobs.length), nothing = { role:"", qualifications:"", checks:[] };
  let left = jobs.length;
  function read(i) {
    if (entries[i]) return;
    entries[i] = open(jobs[i]);
    lookups.clear();
    if (!--left) lines.clear();
  }
  const unread = job => ({ job, posting:nothing, text:job.title, skills:[], titled:new Set(), age:ageOf(job), facts:postingFacts(job, false), unread:true });
  // Words only this candidate uses, looked up in the postings that contain them.
  const lookups = new Map();
  function lookup(name, brand, extra) {
    const key = brand + name.toLowerCase();
    if (!lookups.has(key)) {
      if (lookups.size > 400) lookups.clear();
      lookups.set(key, search(name, brand, entries));
    }
    const found = lookups.get(key);
    if (!extra.length) return found;
    return new Map([...found, ...[...search(name, brand, extra)].map(([i, spot]) => [entries.length + i, spot])]);
  }
  function search(name, brand, entries) {
    const found = new Map(), first = firstWord(name), start = words.get(first);
    if (!first || start !== undefined) {
      const regex = pattern([name]);
      entries.forEach(({ job, text, terms }, index) => {
        if (start !== undefined && !terms.includes(start)) return;
        let best;
        for (const spot of mentions(text, regex)) best = better(best, text, spot, brand && job.company && appears(job.company, regex));
        if (best) found.set(index, best);
      });
    }
    return found;
  }
  // `extra` holds jobs someone added by hand: read with `rank.read`, scored after
  // the feed. `scope` lists the jobs worth comparing in full (see `promising`).
  function rank(profile, graph = profileGraph(profile), vectors, initial, extra = [], scope = null) {
    const evidenceNodes = graph.nodes.filter(node => sections[node.kind])
      .flatMap(node => node.units.map(unit => ({ ...unit, kind: node.kind, entry: node.id })));
    const skills = graph.nodes.filter(node => node.kind === "skill");
    const chosen = scope && new Set(scope);
    const vocabulary = vocabularyFor(skills.map(node => node.label));
    const others = vocabulary.filter(term => !term.stock).map(({ name }) => ({ name, found:lookup(name, true, extra) }));
    const known = new Set(skills.map(node => node.label)), assumed = implied(known);
    const links = new Map(evidenceNodes.map(node => [node.id, []]));
    for (const edge of graph.edges) {
      if (edge.relation === "uses") for (const unit of edge.units) links.get(unit).push(edge.to.slice("skill:".length));
    }
    // How sure we are of each skill. One shown at work or in a project counts in full.
    const deep = new Set(graph.nodes.filter(node => node.kind === "experience" || node.kind === "projects").map(node => node.id)), has = new Map([...assumed].map(name => [name, 0.7]));
    for (const { id, label } of skills) has.set(standard(label), graph.edges.some(edge => edge.relation === "uses" && edge.to === id && deep.has(edge.from)) ? 1 : 0.75);
    // An "iOS Engineer" who never lists iOS most likely knows it. That is a guess, so it counts half.
    for (const name of detectedSkills(profile.goal || "")) if (!has.has(standard(name))) has.set(standard(name), 0.5);
    const credit = creditFor(has), intent = searchIntent(profile, new Date(now)), { person } = intent, empty = !person.aims.length && !has.size && !person.wantsIntern;
    // Preferences influence ordering only. They are never evidence of a skill.
    const priorities = [...new Set((profile.priorities || "").split(",").map(s => s.trim()).filter(Boolean))]
      .slice(0, 5).map(name => ({ name, found:lookup(name, false, extra) }));
    return [...jobs.map((job, i) => entries[i] && (!chosen || chosen.has(i)) ? entries[i] : unread(job)), ...extra].map(({ job, posting, text, skills:named, titled, age, facts, unread }, index) => {
      const similarity = id => {
        const node = vectors?.nodes.get(id);
        const duties = cosine(node, vectors?.jobs[index]);
        const qualifications = vectors?.requirements?.[index];
        return qualifications ? duties * 0.65 + cosine(node, qualifications) * 0.35 : duties;
      };
      // The second pass only re-scores jobs selected for local inference.
      if (initial && !vectors?.jobs[index]) return initial[index];
      const { where, local, workplace, blocked, concerns, requirement, shared, check, yearsUnknown } = compareIntent(intent, job, facts);
      const topics = [], listed = [], proof = [], gaps = [];
      let excerpt;
      // A tool in the title is what the job is about, whatever the text says.
      const relevant = named.map(([id, spot]) => ({ name:vocabulary[id].name, ...spot, ...(titled.has(id) ? { weight:1.5, titled:true } : {}) }));
      for (const { name, found } of others) if (found.has(index)) relevant.push({ name, ...found.get(index) });
      groupAlternatives(text, relevant, known);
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
      for (const term of relevant) {
        topics.push(term.name);
        const example = evidence.find(item => item.linked.includes(term.name));
        if (example) {
          proof.push({ skill: term.name, line: example.text, unit: example.id });
          if (!excerpt) {
            const position = term.position;
            const start = Math.max(text.lastIndexOf("\n", position) + 1, position - 100);
            const end = Math.min(text.indexOf("\n", position) === -1 ? text.length : text.indexOf("\n", position), position + 135);
            excerpt = (start === position - 100 ? "…" : "") + text.slice(start, end).trim() + (end === position + 135 ? "…" : "");
          }
        }
        else if (known.has(term.name)) listed.push(term.name);
        else if (term.weight > 0 && !term.passing && !assumed.has(term.name)) gaps.push(term.name);
      }
      const closest = evidence.reduce((best, entry) => !best || entry.semantic > best.semantic ? entry : best, null);
      const related = closest?.semantic >= 0.42 ? closest.text : "";
      // A single incidental term should not outweigh several connected work examples.
      const connected = evidence.filter(item=>item.linked.length && item.depth===1)
        .sort((a,b)=>b.semantic-a.semantic).slice(0,3);
      const support = connected.reduce((s,item)=>s+item.semantic,0) / Math.max(1,connected.length);
      const semantic = 0.45 * (closest?.semantic || 0) + 0.30 * similarity("person") +
        0.25 * (connected.length ? support : Math.max(0,...skills.map(node=>similarity(node.id))));
      const { chance, kind, level, step } = chanceOf(person, job, facts.standing, { asked:relevant.map(({ name, weight, titled }) => ({ name:standard(name), weight, titled })), credit, where, age, blocked });
      // Preferences say what someone would like more of, among the jobs that already fit.
      const focus = priorities.filter(term => term.found.has(index)).map(term => term.name), wish = focus.length / Math.max(1, priorities.length);
      const roleMatch = kind >= 0.7, sameLevel = person.stage !== null && level >= 0.9;
      const matches = [...new Set([...proof.map(item => item.skill), ...listed, roleMatch && level >= 0.5 && profile.goal].filter(Boolean))];
      if (!matches.length && related) matches.push("Related experience");
      const missing = relevant.filter(({ name, weight }) => weight > 1 && !known.has(name) && !assumed.has(name)).map(({ name, alternative }) => alternative || name);
      if (missing.length) concerns.push("Check requirements for " + missing.slice(0, 3).join(", "));
      if (age > 180) concerns.push("Posted over 180 days ago. Check that applications are still open.");
      const checks = posting.checks.slice();
      if (requirement && /\bor\b.+\d+\+?\s*(?:years?|yrs?)\b/i.test(requirement.line))
        checks.push("Check which experience requirement applies to your qualifications.");
      if (yearsUnknown) checks.push("Compare your experience with the stated minimum of " + requirement.minimum + " years.");
      if (check && !concerns.length && !job.stale) checks.push("Confirm the location and working arrangement.");
      const asked = relevant.filter(term => term.weight >= 1), shown = asked.filter(term => known.has(term.name));
      // One gap beside several skills already shown is no reason to hold back.
      const ready = !missing.length ? shown.length > 1 || shown.length && asked.length <= 3 : missing.length === 1 && shown.length >= 3 && shown.length >= asked.length * 0.6;
      // The step decides the order, then the chance inside it. Between equals, the job that reads most like their own work goes first.
      const band = step >= 2 ? step === 4 && roleMatch && ready && !check && !checks.length ? "direct" : "review" : blocked || level < 0.5 ? "conflict" : "related";
      const score = (empty ? 0 : step + 0.98 * (chance + (1 - chance) * 0.3 * wish)) + 0.0099 * semantic;
      return { ...job, matches, fit: { score, band, checks, requirement, topics, proof, evidence: evidence.slice(0, 16).map(item => item.id), related,
        focus, missing, aligned:kind >= 0.6 || !person.aims.length && proof.length > 1, roleMatch, local, workplace, sameLevel,
        embedded: Boolean(vectors?.jobs[index]), listed, gaps, concerns, shared, adjacent:Boolean(person.aims.length && !roleMatch && proof.length), excerpt, ...(unread ? { unread } : {}) } };
    });
  }
  rank.read = more => more.map(open);
  return { read, has:i => !!entries[i], rank };
}

// What one posting asks of anybody, for someone who has added no résumé.
let reader, readings = 0;
export function asks(job) {
  if (!reader || ++readings > 600) { reader = openIndex([]).rank.read; readings = 0; }
  const { skills, text, posting, facts } = reader([job])[0], found = skills.map(([id, spot]) => ({ name:vocabulary[id][0], ...spot }));
  // In the order the employer gives them.
  found.sort((a, b) => a.position - b.position);
  groupAlternatives(text, found, new Set());
  return { ...facts, needs:found.filter(term => term.weight > 1 && !term.passing).map(term => term.alternative || term.name), checks:posting.checks };
}

// The jobs worth reading for this person, likeliest first: everything they could take from where they are, their
// own kind of work anywhere in the country, and the closest titles elsewhere.
export function promising(jobs, profile) {
  const intent = searchIntent(profile), rows = jobs.map((job, index) => {
    const standing = postingFacts(job, false).standing, { where, blocked } = compareIntent(intent, job, { requirement:null, limit:null, languages:[], standing });
    const { chance, kind } = chanceOf(intent.person, job, standing, { where, blocked });
    return { index, near:where !== "abroad" && (where !== "different" || kind >= 0.25), chance, time:Date.parse(job.posted) || 0 };
  }).sort((a, b) => b.near - a.near || b.chance - a.chance || b.time - a.time);
  return rows.slice(0, rows.filter(row => row.near).length + 200).map(row => row.index);
}

// Someone can open a job the worker has not read, or never needed to. Derive
// its normal evidence at once.
export function withEvidence(role, board) {
  if (!role?.is_open || !board.graph || (role.fit ? !role.fit.unread : !board.provisional)) return role;
  return buildIndex([role])(board.profile,board.graph)[0];
}
