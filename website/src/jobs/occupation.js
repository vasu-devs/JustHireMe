// Identify the primary function before rewarding shared tools. Unknown titles
// fall back to the general term matcher. Never infer a career from a name.
const families = [
  ["program", /\b(?:(?:program|programme|project) (?:manager|management))\b/],
  ["engineering-management", /\b(?:engineering manager|manager (?:of )?(?:software )?engineering|head of engineering)\b/],
  ["solutions", /\b(?:(?:sales|solutions?|pre ?sales|customer|field|partner|forward deployed) engineer|solutions? (?:architect|consultant)|technical account)\b/],
  ["support", /\b(?:support|customer (?:success|service|experience|care)|help ?desk|technical services engineer)\b/],
  ["recruiting", /\b(?:talent acquisition|recruit(?:er|ing|ment)|sourcer)\b/],
  ["product-marketing", /\bproduct marketing\b/],
  ["product", /\bproduct (?:manager|management|owner|lead|director)|\b(?:head|director|vp) of product\b/],
  ["product-design", /\b(?:product|ux|ui|interaction|user experience|user interface) (?:design|designer)s?\b/],
  ["design-management", /\b(?:design manager|manager design|designer advocates?|design operations)\b/],
  ["content-ops", /\bcontent (?:operations|moderation|acquisition)|\bbusiness development\b/],
  ["content", /\b(?:content (?:marketing|writer|strategist|lead|creator|editor|manager)|copywriter|copywriting|seo|editorial)\b/],
  ["marketing", /\b(?:marketing|demand generation|paid media)\b/],
  ["sales", /\b(?:account executive|sales (?:executive|director|manager|lead)|enterprise sales)\b/],
  ["financial-analysis", /\b(?:financial|finance|investment|credit|treasury|fp ?a) (?:planning )?analyst\b/],
  ["analytics", /\b(?:data|product|business|finance|marketing|growth|reporting|financial) (?:analyst|analytics)|\banalytics? (?:engineer|analyst)|\banalyst.{0,24}\b(?:data|analytics)\b/],
  ["data-engineering", /\b(?:data engineer|data platform engineer|etl developer|data infrastructure)\b/],
  ["ml", /\b(?:data scientist|machine learning|ml engineer|ai engineer|research scientist)\b/],
  ["construction", /\b(?:civil|structural|electrical|mechanical|substation|transmission|pipeline|site|qa qc|commissioning|process safety|geotechnical|hvac) (?:design )?(?:engineer|inspector|manager)|\b(?:qa qc|substation|transmission lines?)\b/],
  ["security", /\b(?:security|infosec|cybersecurity|soc analyst|threat)\b/],
  ["quality", /\b(?:qa (?:engineer|analyst|lead|manager|tester|automation)|qa$|sdet|quality assurance|(?:test|automation) (?:engineer|automation|analyst|lead)|(?:engineer|developer) in test|software tester)\b/],
  ["audit", /\b(?:audit|auditor|internal controls)\b/],
  ["platform", /\b(?:devops|site reliability|sre|cloud engineer|(?:infrastructure|platform|systems?) (?:software )?(?:engineer|architect|reliability|developer)|infrastructure (?:automation|operations))\b/],
  ["mobile", /\b(?:ios|android|mobile (?:app|developer|engineer))\b/],
  ["fullstack", /\bfull ?stack\b/],
  ["frontend", /\b(?:front ?end|web developer|ui (?:engineer|developer)|(?:react|angular|vue)(?: ?js)?(?: native)? (?:software )?(?:developer|engineer))\b/],
  ["backend", /\b(?:back ?end|server side|api engineer)\b/],
  ["software", /\b(?:software|sde|swe|developer|programmer)\b/],
  ["finance", /\b(?:accountant|accounting|(?<!document )controller|bookkeeper|accounts (?:payable|receivable|assistant)|(?:finance|tax|treasury|payroll) (?:manager|director|lead|business partner|associate|assistant|specialist|officer|executive))\b/],
  // Licensed work stays apart: a nurse cannot take a physician's post.
  ["practitioner", /\b(?:nurse practitioner|physician assistant|advanced practice)\b/],
  ["care-assistant", /\b(?:(?:medical|clinical|nursing|healthcare|health care|care) assistant|patient care tech\w*|phlebotom\w*|caregiver|support worker)\b/],
  ["nursing", /\b(?:nurses?|nursing|rn|lpn|midwife)\b/],
  ["physician", /\b(?:physician|surgeon|psychiatrist|an(?:a)?esthesiologist|radiologist|medical (?:doctor|officer)|general practitioner)\b/],
  ["counselling", /\b(?:mental health|psychologist|psychotherapist|counsell?or|lcsw|lmft|social worker)\b/],
  ["rehabilitation", /\b(?:physical|occupational|speech|respiratory|physio) ?(?:therap\w*|care)\b/],
  ["laboratory", /\b(?:lab|laboratory|histology|(?:ct|mri|imaging|radiologic|nuclear medicine|neurodiagnostic) tech\w*|technologist|sonographer|pharmac\w*)\b/],
  ["teaching", /\b(?:teachers?|tutor|lecturer|professor|instructor|teaching|school (?:leader|principal)|principal elementary|dean)\b/],
  ["kitchen", /\b(?:chef|commis|cook|kitchen|pastry|baker|dishwasher|steward)\b/],
  ["hospitality", /\b(?:guest (?:services?|relations|experience)|front (?:desk|office)|waiter|waitress|bartender|barista|housekeep\w*|room attendant|concierge|butler|food (?:and )?beverage|f b|receptionist|reception|restaurant|hotel)\b/],
  ["retail", /\b(?:retail|store|shop|merchandis\w*|cashier|(?:sales|style) (?:assistant|associate|advis[oe]r)s?|key holder)\b/],
  ["trades", /\b(?:technicians?|mechanic|machinist|welder|electrician|fitter|assembler|operator|warehouse|maintenance|production|manufacturing|mechatroniker)\b/],
];
export function occupation(title) {
  const text = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  return families.find(([,re])=>re.test(text))?.[0];
}

const related = [["marketing","content","product-marketing"], ["support","solutions"], ["finance","financial-analysis","audit"], ["analytics","financial-analysis"],
  ["analytics","data-engineering","ml"], ["platform","software","backend"], ["quality","software"], ["nursing","care-assistant"], ["hospitality","retail"], ["hospitality","kitchen"]];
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
  for (const group of related) if (group.includes(wanted) && group.includes(actual)) return "near";
  return "other";
}
