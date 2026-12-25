// The kinds of work a title can name, and how close one kind is to another.
// occupation.js groups titles for the search filters. This list is finer, because it decides what someone could do next.
import learned from "./closeness.js";

const maker = "(?:engineers?|engineering|developers?|programmers?|sde\\d?|swe|technical staff|builders?|specialists?|architects?|leads?|consultants?|interns?|trainees?)";
const ai = "(?:ai|artificial intelligence|gen ?ai|generative|llms?|agentic|agents?|nlp|conversational|voice|speech|prompt|rag)";
// The first that matches wins, so the narrow ones stand first.
const kinds = [
  ["recruiting", /\b(?:talent acquisition|recruit(?:er|ing|ment)|sourcer|talent partner)\b/],
  ["program", /\b(?:program|programme|project|delivery) (?:manager|management|lead|coordinator|director)\b|\bscrum master\b|\btpm\b/],
  ["eng-management", /\b(?:engineering manager|manager (?:i{1,3} )?(?:of )?(?:software |platform |data )?engineering|(?:head|director|vp|vice president) of (?:\w+ )?engineering|engineering (?:director|lead)|director engineering)\b/],
  ["product-marketing", /\bproduct marketing\b/],
  ["product", /\b(?:product (?:manager|management|owner|lead|director|operations)|(?:head|director|vp) of product|\bapm\b)\b/],
  ["product-design", /\b(?:(?:product|ux|ui|interaction|user experience|user interface|visual|graphic|brand) (?:ui )?(?:design|designer|researcher)s?|(?<!(?:cent(?:er|re)|drug|policy|curriculum|instructional|mechanical|electrical|structural|chip|circuit|network|interior|urban|highway) )design (?:manager|lead|director))\b/],
  ["forward-deployed", /\b(?:forward deployed|fde|ai deployment|deployment strategist|applied ai (?:architect|solutions?))\b/],
  ["solutions", /\b(?:(?:sales|solutions?|pre ?sales|customer|field|partner|value) engineer(?:ing)?|solutions? (?:architect|consultant)|technical (?:account|sales|pre ?sales)|pre ?sales)\b/],
  ["devrel", /\b(?:developer (?:relations|advocate|evangelist|experience)|devrel)\b/],
  ["support", /\b(?:support|customer (?:success|service|experience|care)|help ?desk|service desk|technical (?:services engineer|success))\b/],
  ["marketing", /\b(?:marketing|demand generation|paid media|seo|content (?:writer|strategist|lead|creator|editor|manager)|copywriter|copywriting|social media|community manager|brand manager|growth (?:manager|lead|intern))\b/],
  ["sales", /\b(?:account (?:executive|manager|development)|sales|business development|key account|kam|partnerships?|bdr|sdr|seller|gtm (?:specialist|lead|manager|associate|partner))\b/],
  ["finance", /\b(?:accountant|accounting|accounts?(?= (?:intern|trainee|officer|clerk|team))|chartered|(?<!document )controller|controllership|strategic finance|(?:manager|executive|head|director) (?:of )?(?:finance|accounts)|bookkeeper|accounts (?:payable|receivable|assistant)|(?:finance|tax|treasury|payroll|fp ?a|investment|credit|financial) (?:manager|director|lead|business partner|associate|assistant|specialist|officer|executive|analyst|intern|planning)|audit|auditor)\b/],
  ["legal", /\b(?:counsel|lawyer|attorney|paralegal|legal|compliance|regulatory)\b/],
  ["people", /\b(?:human resources|hr|hrbp|people (?:operations|partner|ops)|payroll|learning development)\b/],
  ["security", /\b(?:security|infosec|cybersecurity|soc analyst|threat|penetration|red team)\b/],
  ["research", /\b(?:research (?:scientist|engineer|intern|fellow|lead)|ai researcher|applied scientist|applied (?:ml|machine learning) scientist)\b/],
  ["ml", /\b(?:machine learning|ml engineer(?:ing)?|mlops|ml ?ops|deep learning|computer vision|recommendation (?:systems?|engineer)|ml (?:platform|infrastructure|infra))\b/],
  ["data-science", /\b(?:data scien(?:tist|ce)s?|decision scien(?:tist|ce)|quantitative (?:researcher|analyst))\b/],
  ["ai", new RegExp("\\b" + ai + "\\b(?: \\w+){0,3}? " + maker + "\\b|\\b" + maker + "\\b(?: \\w+){0,3} " + ai + "\\b|\\b" + maker + " (?:ai|ml)\\b")],
  ["data-engineering", /\b(?:data (?:platform |infrastructure |warehouse )?(?:engineer|architect|developer)(?:ing)?|etl|data infrastructure|analytics engineer|database (?:engineer|administrat\w+|developer)|dba|big data)\b/],
  ["analytics", /\b(?:(?:data|product|business|marketing|growth|reporting|operations|research|risk|fraud) (?:analyst|analytics|intelligence)|bi (?:analyst|developer|engineer)|analytics|analyst)\b/],
  ["mechanical", /\b(?:mechanical|(?:vehicle|spacecraft|primary|airframe|aero\w*) struct\w+|propulsion|turbomachinery|hvac)\b/],
  ["electrical", /\b(?:electrical|substation|power (?:systems?|electronics)|switchgear|high voltage)\b/],
  ["construction", /\b(?:civil|structural|structures|transmission|pipeline|site(?! reliability| merchandising)|bridges?|roads|highways?|drainage|geotech\w*|commissioning|process safety|bim|utilities|quantity surveyor)\b/],
  ["hardware", /\b(?:hardware|firmware|chip|embedded|asic|fpga|silicon|soc|vlsi|pcb|circuit|analog|rf|thermal|emc|calibration|adas|mechatronics?|robotics|avionics|manufacturing engineer|process engineer(?:ing)?)\b/],
  ["quality", /\b(?:qa|sdet|quality assurance|(?:test|automation|validation) (?:engineer|automation|analyst|lead|tester)|(?:engineer|developer) in test|tester|quality engineer(?:ing)?)\b/],
  ["platform", /\b(?:devops|site reliability|sre|cloud (?:\w+ )?(?:engineer|architect)|(?:infrastructure|platform|systems?|network|observability|reliability|production|deployment|implementation) (?:software )?(?:engineer|architect|reliability|developer|infra)(?:ing)?|cloud infra(?:structure)?|infrastructure (?:automation|operations|engineer))\b/],
  ["mobile", /\b(?:ios|android|mobile (?:app |software )?(?:developer|engineer)|flutter|react native)\b/],
  ["enterprise-apps", /\b(?:enterprise architect|sap|salesforce|servicenow|oracle|workday|netsuite|dynamics|power platform|outsystems|pega|guidewire)\b/],
  ["fullstack", /\bfull ?stack\b/],
  ["frontend", /\b(?:front ?end|web developer|ui (?:engineer|developer)|(?:react|angular|vue)(?: ?js)? (?:software )?(?:developer|engineer))\b/],
  ["backend", /\b(?:back ?end|server side|api engineer|(?:python|java|golang|go|node ?js|ruby|php|net|scala|rust) (?:\w+ )?(?:developer|engineer))\b/],
  ["software", /\b(?:software|sde\d?|swe|developer|programmer|member of (?:the )?technical staff|(?:founding|product|core|full cycle|staff|principal|senior|lead|graduate) engineer|engineer (?:i|ii|iii|iv|\d)|technical lead|tech lead)\b/],
  ["wellness", /\b(?:personal train(?:er|ing)|pilates|yoga|fitness|swim|barre|massage|a?esthetic(?:ian|ians)|spa|hair ?(?:stylist|dresser)|nail tech\w*)\b/],
  ["practitioner", /\b(?:nurse practitioner|physician assistant|advanced practice)\b/],
  ["care-assistant", /\b(?:(?:medical|clinical|nursing|healthcare|health care|care) assistant|patient care tech\w*|phlebotom\w*|caregiver|support worker)\b/],
  ["nursing", /\b(?:nurses?|nursing|rn|lpn|midwife)\b/],
  ["physician", /\b(?:physician|surgeon|psychiatrist|an(?:a)?esthesiologist|radiologist|medical (?:doctor|officer|director)|general practitioner|dentist)\b/],
  ["rehabilitation", /\b(?:physical|occupational|speech|respiratory|physio) ?(?:therap\w*|care)\b|\bphysiotherap\w*\b/],
  ["counselling", /\b(?:mental health|psychologist|psychotherapist|counsell?or|lcsw|lmft|social worker|therapist)\b/],
  ["laboratory", /\b(?:lab|laboratory|histology|(?:ct|mri|imaging|radiologic) tech\w*|technologist|sonographer|pharmac\w*|clinical|scientist)\b/],
  ["teaching", /\b(?:teachers?|tutor|lecturer|professor|instructor|teaching|school|trainer)\b/],
  ["hospitality", /\b(?:chef|commis|cook|kitchen|pastry|baker|dishwasher|steward|guest|front (?:desk|office)|waiter|waitress|bartender|barista|housekeep\w*|room attendant|concierge|food (?:and )?beverage|f b|receptionist|restaurant|hotel|duty manager|banquet)\b/],
  ["retail", /\b(?:retail|store|shop|merchandis\w*|cashier|style advisor|key holder)\b/],
  ["logistics", /\b(?:warehouse|logistics|supply chain|inventory|shipping|fulfil?lment|driver(?! operations)|dispatch\w*|procurement|buyer|sourcing)\b/],
  ["trades", /\b(?:technicians?|mechanic|machinist|welder|electrician|fitter|assembler|operator|maintenance|production|manufacturing)\b/],
  ["operations", /\b(?:operations|office manager|executive assistant|administrative|admin|coordinator|chief of staff)\b/],
];
export const kindNames = kinds.map(([name]) => name);
export const plain = title => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const seen = new Map();
export function kindOf(title) {
  const text = plain(title || "");
  if (!seen.has(text)) {
    if (seen.size > 60000) seen.clear();
    seen.set(text, kinds.find(([, words]) => words.test(text))?.[0] || "");
  }
  return seen.get(text);
}

const bareTitle = /^(?:(?:senior|sr|staff|principal|lead|distinguished) )*(?:engineer|scientist|member of (?:the )?technical staff)$/;
// What the person is, then what they work on: "Quality Engineer (Agentic AI)" is a quality engineer first.
export function kindsOf(title) {
  const parts = title.split(/\s*(?:[([\]|]|,|\s[-–—@:]\s?|:\s|\s\/\s)\s*/).filter(Boolean), first = kindOf(parts[0]);
  if (!first) return [kindOf(title), ""];
  const rest = kindOf(parts.slice(1).join(" "));
  // "Principal Engineer, Security" and "Member of Technical Staff, Machine Learning" say what they are after the comma.
  if (rest && rest !== "devrel" && bareTitle.test(plain(parts[0]))) return [rest, ""];
  return [first, rest === first ? "" : rest];
}

// How senior a title says it is, or "".
export function level(title, commitment) {
  if (commitment === "Internship" || /\b(interns?|internships?|apprentice)\b/i.test(title)) return "intern";
  if (/\b(?:junior(?! school)|jr|new grad(?:uate)?|entry[- ]level|fresher|trainee|graduate)\b/i.test(title)) return "junior";
  if (/\b(?:director|vp|head of|vice president|chief .+ officer)\b/i.test(title)) return "director";
  if (/\b(?:principal|tech lead)\b/i.test(title) || /(?<!chief of |technical )\bstaff\b(?! accountant| nurse)/i.test(title) &&
    /\b(?:engineer|scientist|designer|researcher|manager|analyst|architect|developer|product|software)\b/i.test(title)) return "staff";
  if (/\b(?:sr|senior(?! (?:care|living|school|services))|lead(?! generation))\b/i.test(title)) return "senior";
  return "";
}

const set = words => new Set(words.split(" "));
// Work that needs a licence of its own. A nurse can't take a physician's post, whatever the two postings share.
const licensed = set("practitioner nursing physician rehabilitation counselling teaching laboratory legal");
// Done in person, so it is looked for in the same town.
export const inPerson = set("care-assistant nursing practitioner physician rehabilitation laboratory counselling teaching wellness hospitality retail logistics trades");
export const technical = set("ai ml research data-science data-engineering software backend frontend fullstack mobile platform security quality hardware mechanical electrical forward-deployed eng-management enterprise-apps");
// These two names cover very different jobs, so they are never very close to anything.
const loose = set("operations program");
// Close by any account, whatever the postings of one week happen to share.
const near = new Map(Object.entries({ "ai ml":.8, "ai data-science":.6, "ml data-science":.8, "ml research":.7, "ai fullstack":.6, "ai backend":.62, "analytics data-science":.65,
  "fullstack frontend":.75, "fullstack backend":.8, "fullstack software":.85 }).flatMap(([pair, value]) => [[pair, value], [pair.split(" ").reverse().join(" "), value]]));

const pairs = new Map(learned.kinds.flatMap(([name, before]) => before.flatMap((close, i) => [[name + " " + learned.kinds[i][0], close / 100], [learned.kinds[i][0] + " " + name, close / 100]])));
// From 0 to 1: how far someone in one kind of work could do the other. Learned from what the postings ask for and what they say the work is.
export function closeness(theirs, asked) {
  if (theirs === asked) return 1;
  if (licensed.has(asked)) return 0;
  if (licensed.has(theirs) && asked === "care-assistant") return .2;
  const pair = theirs + " " + asked;
  return Math.min(loose.has(asked) ? .45 : 1, Math.max(pairs.get(pair) || 0, near.get(pair) || 0));
}

const skills = new Map(learned.skills.map(([name, rare]) => [name, { rare, beside:new Map() }]));
for (const [name, , beside] of learned.skills) for (let i = 0; i < beside.length; i += 2) {
  const other = learned.skills[beside[i]][0], close = beside[i + 1] / 100;
  skills.get(name).beside.set(other, close);
  skills.get(other).beside.set(name, close);
}
// How telling a skill is: a tool few postings name says more than one they all do.
export const rarity = skill => skills.get(skill)?.rare ?? 2.5;
export const kin = (a, b) => skills.get(a)?.beside.get(b) || 0;
