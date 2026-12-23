// Identify the primary function before rewarding shared tools. Unknown titles
// fall back to the general term matcher. Never infer a career from a name.
const families = [
  ["program", /\b(?:program manager|project manager|program management)\b/],
  ["engineering-management", /\b(?:engineering manager|manager (?:of )?(?:software )?engineering|head of engineering)\b/],
  ["support", /\b(?:support|customer success|technical account|sales engineer|solutions? engineer)\b/],
  ["recruiting", /\b(?:talent acquisition|recruit(?:er|ing|ment)|sourcer)\b/],
  ["product-marketing", /\bproduct marketing\b/],
  ["product", /\bproduct (?:manager|management|owner|lead|director)|\b(?:head|director|vp) of product\b/],
  ["product-design", /\b(?:product|ux|ui|interaction|user experience|user interface) (?:design|designer)s?\b/],
  ["design-management", /\b(?:design manager|manager design|designer advocates?|design operations)\b/],
  ["content-ops", /\bcontent (?:operations|moderation|acquisition)|\bbusiness development\b/],
  ["content", /\b(?:content (?:marketing|writer|strategist|lead|creator|editor|manager)|copywriter|copywriting|seo|editorial)\b/],
  ["marketing", /\b(?:marketing|demand generation|paid media)\b/],
  ["sales", /\b(?:account executive|sales (?:executive|director|manager|lead)|enterprise sales)\b/],
  ["analytics", /\b(?:data|product|business|finance|marketing|growth|reporting|financial) (?:analyst|analytics)|\banalytics? (?:engineer|analyst)|\banalyst.{0,24}\b(?:data|analytics)\b/],
  ["data-engineering", /\b(?:data engineer|data platform engineer|etl developer|data infrastructure)\b/],
  ["ml", /\b(?:data scientist|machine learning|ml engineer|ai engineer|research scientist)\b/],
  ["security", /\b(?:security|infosec|cybersecurity)\b/],
  ["quality", /\b(?:qa|sdet|quality assurance|test automation)\b/],
  ["platform", /\b(?:devops|site reliability|sre|infrastructure|cloud engineer)\b/],
  ["mobile", /\b(?:ios|android|mobile (?:app|developer|engineer))\b/],
  ["fullstack", /\bfull ?stack\b/],
  ["frontend", /\b(?:front ?end|react|web developer|ui engineer)\b/],
  ["backend", /\b(?:back ?end|server side|api engineer|services engineer)\b/],
  ["software", /\b(?:software|sde|swe|developer|programmer)\b/],
  ["finance", /\b(?:accountant|accounting|controller|bookkeeper)\b/],
];
export function occupation(title) {
  const text = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  return families.find(([,re])=>re.test(text))?.[0];
}

const branches = new Set(["frontend","backend","fullstack","mobile","software"]);
export function discipline(wanted, title, duties) {
  if (!wanted) return null;
  let actual = occupation(title);
  // A generic SDE title can still specify a concrete team in the duties.
  if (actual === "software") {
    const text = duties.slice(0,1400);
    if (/\b(?:backend (?:engineers?|services?|systems?|engineering)|server.side|building (?:reliable |scalable )?(?:APIs|microservices)|REST(?:ful)? APIs)\b/i.test(text)) actual="backend";
    else if (/\b(?:front.end (?:engineering|engineers?|development)|frontend|web interfaces|React components)\b/i.test(text)) actual="frontend";
  }
  if (!actual) return null;
  if (wanted===actual || wanted==="software" && branches.has(actual)) return "same";
  if (branches.has(wanted) && branches.has(actual) && (actual==="software" || actual==="fullstack" || wanted==="fullstack")) return "near";
  if ([wanted,actual].every(f=>["marketing","content","product-marketing"].includes(f))) return "near";
  return "other";
}
