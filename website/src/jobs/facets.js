// Browse filters derived from the job title. The feed has no department or
// seniority field, so these group titles the same way the fit checks do.
import { occupation } from "./occupation.js";
import { level } from "./intent.js";

export const categories = [
  ["engineering", "Engineering"],
  ["data", "Data & AI"],
  ["product", "Product"],
  ["design", "Design"],
  ["sales", "Sales & partnerships"],
  ["marketing", "Marketing"],
  ["support", "Customer success"],
  ["operations", "Operations & strategy"],
  ["people", "People & recruiting"],
  ["finance", "Finance"],
  ["legal", "Legal & policy"],
  ["health", "Health & care"],
  ["education", "Teaching"],
  ["service", "Retail & hospitality"],
  ["trades", "Production & trades"],
  ["other", "Other roles"],
];

export const levels = [
  ["intern", "Internship"],
  ["junior", "Entry level"],
  ["mid", "Mid level or unlisted"],
  ["senior", "Senior"],
  ["staff", "Staff & principal"],
  ["director", "Director & above"],
];

const families = {
  "engineering-management": "engineering", security: "engineering", quality: "engineering", platform: "engineering",
  mobile: "engineering", fullstack: "engineering", frontend: "engineering", backend: "engineering",
  software: "engineering", "data-engineering": "engineering",
  analytics: "data", ml: "data",
  product: "product", program: "operations",
  "product-design": "design", "design-management": "design",
  marketing: "marketing", content: "marketing", "product-marketing": "marketing",
  sales: "sales", solutions: "sales", support: "support", recruiting: "people", finance: "finance", "financial-analysis": "finance", audit: "finance",
  construction: "engineering",
  practitioner: "health", "care-assistant": "health", nursing: "health", physician: "health", counselling: "health", rehabilitation: "health", laboratory: "health",
  teaching: "education", kitchen: "service", hospitality: "service", retail: "service", trades: "trades",
};

// Checked in order, only for titles the occupation families do not cover.
const fallback = [
  ["legal", /\b(?:legal|counsel|attorney|lawyer|compliance|paralegal|privacy|regulatory|trust (?:and|&) safety|policy|government relations|investigations|risk)\b/],
  ["people", /\b(?:people|hr|human resources|talent|payroll|benefits|belonging|workplace experience|learning (?:and|&) development)\b/],
  ["design", /\bdesigners?\b/],
  ["engineering", /\b(?:soc|threat|data ?cent(?:er|re)|solutions? architect|systems? (?:analyst|administrator|engineer)|network)\b/],
  ["finance", /\b(?:finance|financial|accounting|accountant|audit(?:or)?|tax|treasury|controller|fp ?a|payables?|receivables?|billing|collections?)\b/],
  ["data", /\b(?:data|analytics?|analyst|scientist|researcher|research engineer|machine learning|ai research)\b/],
  ["sales", /\b(?:sales|account (?:executive|director|development)|business development|partners?(?:hips?)?|channel|revenue|gtm|go to market|commercial|key accounts?|sdr|bdr|alliances|deal(?: desk)?|enterprise|renewals?|territory)\b/],
  ["marketing", /\b(?:marketing|brand|growth|communications|pr|social media|content|community|events?|seo|copywriter)\b/],
  ["support", /\b(?:support|(?:customer|technical|scaled) (?:success|experience|service|care)|onboarding|implementation|client services|account manag(?:er|ement))\b/],
  ["engineering", /\b(?:engineer(?:ing)?|developer|architect|devops|sre|technical staff|programmer|firmware|hardware|network|bim|architecture|modell?er|construction|pmc|solar|bess|grid)\b/],
  ["design", /\b(?:design(?:er)?|creative|ux|ui|illustrat\w*|motion|video editor)\b/],
  ["health", /\b(?:clinic\w*|patients?|medical|medicine|care|imaging|therap\w*|oncology|biostatistic\w*|provider)\b/],
  ["service", /\b(?:personal trainer|trainer|estheticians?|spa|club|team member|hosts?|stylist|buyer)\b/],
  ["education", /\b(?:school|elementary|curriculum|teach\w*|faculty)\b/],
  ["trades", /\b(?:quality (?:control|inspector|assurance)|shift|utility|supervisor|driver|facilities)\b/],
  ["operations", /\b(?:operations?|ops|strategy|strategist|program(?:me)?|project|chief of staff|planner|planning|supply chain|logistics|scm|procurement|sourcing|commodity|executive assistant|office|administrat\w*|facilitator|agile|scrum|deployment)\b/],
  ["operations", /\bmarket (?:manager|associate|coordinator|lead)\b/],
  ["product", /\bproduct\b/],
];

// Titles whose loudest word belongs to another line of work.
const exact = [
  ["marketing", /\bpublic relations\b/],
  ["health", /\bquality (?:assurance|control)\b.*\b(?:regulatory affairs|gxp|gcp|gmp|clinical)\b|\b(?:gxp|gcp|gmp|clinical) quality (?:assurance|control)\b/],
  ["engineering", /\b(?:waymo|autonomous) driver\b|\bdriver (?:understanding|metrics|software|platform)\b/],
];

const cache = new WeakMap();
function facets(job) {
  let found = cache.get(job);
  if (found) return found;
  const text = (job.title || "").toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, " ").trim();
  let category = exact.find(([, test]) => test.test(text))?.[0] || families[occupation(job.title || "")];
  if (job.title && occupation(job.title) === "content-ops") category = /business development/.test(text) ? "sales" : "marketing";
  category ||= fallback.find(([, test]) => test.test(text))?.[0] || "other";
  found = { category, level: level(job.title || "", job.commitment) || "mid" };
  cache.set(job, found);
  return found;
}

export const jobCategory = job => facets(job).category;
export const jobLevel = job => facets(job).level;

// Options with live counts, leaving out groups that have no open jobs.
export function facetOptions(jobs, pick, labels) {
  if (!jobs?.length) return labels;
  const counts = new Map();
  for (const job of jobs) counts.set(pick(job), (counts.get(pick(job)) || 0) + 1);
  return labels.filter(([key]) => counts.get(key)).map(([key, label]) => [key, label + " · " + counts.get(key)]);
}
