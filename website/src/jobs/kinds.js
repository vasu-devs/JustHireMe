// The kinds of work a title can name, and how close one kind is to another.
// occupation.js groups titles for the search filters. This list is finer, because it decides what someone could do next.
import learned from "./closeness.js";

const maker = "(?:engineers?|engineering|developers?|programmers?|sde\\d?|swe|technical staff|builders?|specialists?|architects?|leads?|consultants?|interns?|trainees?)";
const ai = "(?:ai|artificial intelligence|gen ?ai|generative|llms?|agentic|agents?|nlp|conversational|voice|speech|prompt|rag)";
// The first that matches wins, so the narrow ones stand first.
const kinds = [
  ["recruiting", /\b(?:talent (?:acqui\w+|attraction|partner|sourc\w+)|recruit(?:er|ing|ment)|sourcer)\b/],
  ["sales", /\b(?:account executive|sales development|vp sales)\b/],
  ["people", /\b(?:human resources?|hr|hrbp|people (?:\w+ )?(?:operations|partner|ops|team|experience|culture|manager|advisor|generalist|intern|coordinator|director|lead|programs?)|people culture|payroll|learning (?:and )?(?:development|experience|partner)|l d|employee (?:relations|experience|engagement)|total rewards|compensation|benefits|talent (?:management|development|programs?|manager)|workplace experience)\b/],
  ["program", /\b(?:program|programme|project|delivery) (?:manager|management|lead|coordinator|director)\b|\bscrum master\b|\btpm\b/],
  ["eng-management", /\b(?:engineering manager|manager (?:i{1,3} )?(?:of )?(?:software |platform |data )?engineering|(?:head|director|vp|vice president) (?:of )?(?:(?!sales |solutions? |customer |field )\w+ )?engineering|engineering (?:director|lead)|director engineering)\b/],
  ["product-marketing", /\bproduct marketing\b/],
  ["product", /\b(?:product (?:manager|management|owner|lead|director|operations)|(?:head|director|vp) of product|\bapm\b)\b/],
  ["product-design", /\b(?:(?:product|ux|ui|interaction|user experience|user interface|visual|graphic|brand) (?:ui )?(?:design|designer|researcher)s?|(?<!(?:cent(?:er|re)|drug|policy|curriculum|instructional|mechanical|electrical|structural|chip|circuit|network|interior|urban|highway) )design (?:manager|lead|director))\b/],
  ["life-science", /\b(?:bio(?!diversity|security|metric)\w{3,}|(?:molecular|cell|neuro|rna|dna|protein|assay|genetic\w*|genom\w*|immun\w*|oncology|vivo|vitro) (?:\w+ ){0,3}(?:scientist|associate|researcher|biolog\w+|postdoc\w*)|(?:scientist|researcher|associate|postdoc\w*) (?:\w+ ){0,4}(?:biolog\w+|genom\w+|rna|dna|protein|assay|neuro\w*|immun\w*|cell|vivo|vitro|chemistry)|chemist|pharmacolog\w+|toxicolog\w+|post ?doc\w*|medical (?:science|affairs|advisor)|clinical (?:research|trials?|development|scientist|operations|data)|(?:drug|crop) (?:discovery|safety)|research (?:associate|technician|assistant)|(?:graduate|doctoral|phd) researcher)\b/],
  ["forward-deployed", /\b(?:forward deployed|fde|ai deployment|deployment strategist|applied ai (?:architect|solutions?))\b/],
  ["solutions", /\b(?:(?:sales|solutions?|pre ?sales|customer|field|partner|value) engineer(?:ing)?|solutions? (?:architect(?:s|ure)?|consultant)|technical (?:account|sales|pre ?sales)|pre ?sales)\b/],
  ["devrel", /\b(?:developer (?:relations|advocate|evangelist|experience)|devrel)\b/],
  ["customer-success", /\b(?:(?:customer|client|partner|member|merchant|technical) success|csms?|(?:customer|client|merchant|user) (?:onboarding|activation|engagement|growth|advocacy|relationship|lifecycle)(?! marketing| engineer)|client (?:partner|services? (?:manager|lead|director|partner))|renewals?|onboarding (?:manager|specialist|coach|lead|associate|consultant|coordinator)|implementation (?:manager|specialist|consultant|lead|coordinator|associate|analyst)|engagement manager)\b/],
  ["it", /\b(?:it (?:\w+ )?(?:engineer|administrator|admin|specialist|manager|operations|technician|director|lead|support|helpdesk|infrastructure|analyst|intern|officer|executive)|incident manager|information technology|(?:systems?|network|windows|linux|server) administrat\w+|sysadmin|desktop (?:support|engineer)|end ?(?:point|user) (?:engineer|computing|support)|field technician it)\b/],
  ["support", /\b(?:support(?! worker)|customer (?:service|experience|care|advocate|advisor|specialist|relations)|(?:help|service) ?desk|kundenservice\w*|technical services engineer|call cent(?:er|re)|contact cent(?:er|re)|care advocate)\b/],
  ["marketing", /\b(?:marketing|marketer|demand gen(?:eration)?|paid (?:media|social|search)|performance media|seo|sem|content (?:writer|strategist|strategy|lead|creator|editor|manager|specialist|executive)|copywriter|copywriting|social media|(?:community|brand|campaigns?|lifecycle|crm|influencer|partner marketing) (?:\w+ )?(?:manager|lead|specialist|associate|executive|director|strategist)|growth (?:manager|lead|intern|associate|strategist)|events? (?:manager|marketer|specialist|lead|coordinator|producer))\b/],
  ["communications", /\b(?:communications?(?! (?:engineer|systems|technician))|public relations|media relations|press (?:officer|secretary)|corporate affairs|external affairs|pr (?:manager|specialist|lead|director|executive|intern))\b/],
  ["policy", /\b(?:policy|government (?:affairs|relations)|public (?:affairs|sector affairs)|regulatory policy)\b/],
  ["supply-chain", /\b(?:supply(?! teacher)|procurement|purchas\w+|buyer|sourcing|(?:material|materials|demand|production|inventory|transport\w*|logistics|load|route|capacity|stock|customer service) plann\w+|material (?:management|control\w*)|customs|freight|forwarding|import export|trade compliance|contracts? manager|order management|inventory (?:control\w*|manager|analyst|specialist|lead|supervisor)|logistics (?:\w+ )?(?:manager|analyst|specialist|coordinator|lead|director|officer|executive|engineer|associate|planner|operations|management|supervisor|intern))\b/],
  ["revenue-ops", /\b(?:(?:revenue|sales|gtm|go to market|commercial|partner) (?:strategy (?:and )?)?(?:operations|ops|systems|effectiveness|excellence)|rev ?ops|gtm engineer|deal desk|(?<!\bai )enablement(?! engineer)|(?:bid|proposals?|tender) (?:manager|writer|lead|specialist|coordinator))\b/],
  ["retail", /\b(?:retail|store|shop|merchandis\w*|cashier|(?:style|beauty|sales) (?:advisors?|assistants?|consultants?(?= (?:store|boutique)))|key ?holder|boutique|dashmart|shift lead(?:er)?)\b/],
  ["sales", /\b(?:account(?:s)? (?:executive|manager|management|development|director|partner|lead|strategist|representative)|sales|business develop\w+|(?:key|named|strategic|enterprise) accounts?|kam|partnerships?|alliances?|(?:partner|channel|channels) (?:\w+ )?(?:manager|development|director|lead|specialist|executive)|(?:territory|market|merchant|relationship|commercial) (?:manager|director|lead|executive|acquisition)|enterprise development|bdr|sdr|asm|rvp|seller|closer|telesales|go to market|gtm (?:specialist|lead|manager|associate|partner|director))\b/],
  ["finance", /\b(?:accountant|accounting|accounts?(?= (?:intern|trainee|officer|clerk|team))|chartered|(?<!document )controller|controllership|strategic finance|(?:manager|executive|head|director) (?:of )?(?:finance|accounts)|bookkeeper|accounts (?:payable|receivable|assistant)|(?:finance|tax|treasury|payroll|fp ?a|investment|credit|financial) (?:manager|director|lead|business partner|associate|assistant|specialist|officer|executive|analyst|intern|planning)|audit|auditor)\b/],
  ["legal", /\b(?:counsel|lawyer|attorney|paralegal|legal|solicitor|barrister|privacy (?:lead|manager|officer|specialist))\b/],
  ["security", /\b(?:(?<=information |systems |cyber )security|security(?! (?:guard|officer))|devsecops|identity (?:and )?access|infosec|cyber ?\w*|soc analyst|threat|penetration|pen ?tester|red team|(?:incident|detection)(?: \w+){0,2} (?:response|engineer|responder)|incident respon\w+|dfir)\b/],
  ["insurance", /\b(?:underwrit\w+|claims|actuar\w+|insurance)\b/],
  ["environment", /\b(?:ecolog\w*|biodiversity|environmental|sustainability|esg|climate|ehs|hse|health (?:and )?safety|safety (?:manager|specialist|officer|coordinator|advisor|lead))\b/],
  ["electrician", /\b(?:electricians?|linem[ae]n|electrical (?:technician|foreman|apprentice|supervisor|maintenance)|(?:controls?|instrument\w*|plc) tech\w*)\b/],
  ["research", /\b(?:research (?:scientist|engineer|intern|fellow|lead)|(?:ai|ml|llm) researcher|(?:ai|ml|algorithm|applied) scientist|applied (?:ml|machine learning) scientist)\b/],
  ["ml", /\b(?:machine learning|ml engineer(?:ing)?|mlops|ml ?ops|deep learning|computer vision|recommendation (?:systems?|engineer)|ml (?:platform|infrastructure|infra))\b/],
  ["data-science", /\b(?:data scien(?:tist|ce)s?|decision scien(?:tist|ce)|quantitative (?:researcher|analyst))\b/],
  ["ai", new RegExp("\\b" + ai + "\\b(?: \\w+){0,3}? " + maker + "\\b|\\b" + maker + "\\b(?: \\w+){0,3} " + ai + "\\b|\\b" + maker + " (?:ai|ml)\\b")],
  ["data-engineering", /\b(?:data (?:platform |infrastructure |warehouse )?(?:engineer|architect|developer)(?:ing)?|etl|data infrastructure|analytics engineer|database (?:engineer|administrat\w+|developer)|dba|big data)\b/],
  ["risk", /\b(?:compliance|regulatory|risk|fraud|aml|kyc|fin(?:ancial )?crime|sanctions|trust (?:and )?safety|governance|investigat(?:or|ions)|internal controls?)\b/],
  ["analytics", /\b(?:(?:data|product|business|marketing|growth|reporting|operations|research) (?:analyst|analytics|intelligence)|bi (?:analyst|developer|engineer)|analytics|analyst)\b/],
  ["mechanical", /\b(?:mechanical|(?:vehicle|spacecraft|primary|airframe|aero\w*) struct\w+|propulsion|turbomachinery|hvac)\b/],
  ["electrical", /\b(?:electrical|substation|power (?:systems?|electronics)|switchgear|high voltage|controls? engineer(?:ing)?|instrumentation|plc|scada|bms)\b/],
  ["construction", /\b(?:civil|structural|structures|transmission|pipeline|site(?! reliability| merchandising)|bridges?|roads|highways?|drainage|geotech\w*|commissioning|process safety|bim|utilities|quantity surveyor)\b/],
  ["hardware", /\b(?:hardware|firmware|chip|embedded|asic|fpga|silicon|soc|vlsi|pcb|circuit|analog|rf|thermal|emc|calibration|adas|mechatronics?|robotics|avionics|manufacturing engineer|process engineer(?:ing)?)\b/],
  ["quality-control", /\b(?:(?:plant|supplier|manufacturing|product|process|incoming|vehicle|field) quality|quality (?:control|inspector|inspection|management|systems?|specialist|manager)|iqc|gmp|metrology)\b/],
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
  ["laboratory", /\b(?:lab|laboratory|histology|(?:ct|mri|imaging|radiologic|an(?:a)?esthesia|surgical) tech\w*|technologist|sonographer|pharmac\w*|clinical)\b/],
  ["writing", /\b(?:writers?|writing|editor(?:ial)?|reporter|journalist|translat\w+|interpreter|locali[sz]ation|linguist\w*|proofreader|documentation|transcri\w+)\b/],
  ["creative", /\b(?:art director|creative|artist|animat(?:or|ion)|motion (?:design\w*|graphics)|video(?:grapher)?|photograph\w+|producer|illustrator|industrial design\w*|game design\w*)\b/],
  ["teaching", /\b(?:teachers?|tutor|lecturer|professor|instructor|instruction\w*|teaching|school|trainer|curriculum|academic|dean|assistant principal|coach)\b/],
  ["kitchen", /\b(?:chef|commis|cook|kitchen|culinary|pastry|baker|sous|dishwasher)\b/],
  ["hospitality", /^(?:(?:head|lead|banquet|food) )?(?:server|host(?:ess)?)$|\b(?:steward|guest|butler|reservations?|meetings? events|night (?:team )?(?:manager|member|auditor)|floor supervisor|hygiene|bell ?boy|(?:studio|night|restaurant) crew|front (?:desk|office)|waiter|waitress|bartender|barista|housekeep\w*|room attendant|concierge|food (?:and )?beverage|f b|receptionist|restaurant|hotel|duty (?:manager|engineer)|banquet)\b/],
  ["logistics", /\b(?:warehouse|logistics|inventory|shipping|fulfil?lment|driver(?! operations)|courier|dispatch\w*|picker|packer|forklift|material handl\w+|yard|fleet)\b/],
  ["trades", /\b(?:technicians?|mechanic|machinist|welder|fitter|plumber|assembler|operator|maintenance|production|manufacturing|field service|service (?:engineer|advisor)|install\w+|foreman|carpenter)\b/],
  ["administration", /\b(?:(?:executive|personal|office|administrative|admin|legal|team) assistant|office (?:manager|administrator|coordinator)|administrative|secretary|data entry|clerk|executive business partner)\b/],
  ["operations", /\b(?:operations|ops|administrator|admin|coordinator|chief of staff|project controls?|back ?office)\b/],
  ["general-management", /\b(?:(?:general|area|district|regional|country|cluster|zone|city|branch|business|managing) (?:manager|director)|managing partner|general management|gm)\b/],
  ["strategy", /\b(?:strateg(?:y|ist|ic initiatives)|consultants?|consulting|transformation|business analyst|corporate development|m a)\b/],
];
// Titles that only say their field loosely. Asked once nothing above has answered.
const later = [
  ["finance", /\b(?:finance|financial|billing|bank(?:ing|er)|trad(?:er|ing)|invest(?:ment|or)s?|portfolio|wealth|treasury|collections|tax)\b/],
  ["product-design", /\b(?:(?:web|experience|content|service|design systems?) design\w*|(?:user|experience) research\w*|(?<!(?:cent(?:er|re)|drug|policy|curriculum|instructional|mechanical|electrical|structural|chip|circuit|network|interior|urban|highway) )design (?:staff|lead|intern|director|manager)|ux|ui)\b/],
  ["product", /\bproduct (?:staff|strategy|specialist)\b|^(?:vp|svp|avp|vice president|director|head)(?: of)? product\b/],
  ["software", /\b(?:(?:integrations?|performance|applications?|web|games?|gameplay|graphics|compiler|kernel|tools|build|release|simulation|ai|it) engineer(?:ing)?|(?:technical|senior|principal|staff|lead|application|sw) architect|technology (?:lead|director)|cto)\b/],
  ["people", /\b(?:people|culture)\b/],
  ["life-science", /\bscientist\b/],
  ["marketing", /\b(?:brand|growth|community|events?)\b/],
  ["support", /\b(?:escalations?|customer services?|care coordinator)\b/],
  ["analytics", /\b(?:research|insights)\b/],
  ["trades", /\b(?:inspector|finisher)\b/],
  ["hospitality", /\bcrew\b/],
  ["operations", /\b(?:workplace|workforce|office)\b/],
];
export const kindNames = [...new Set(kinds.map(([name]) => name))];

// The commonest words for a job in the languages people write their résumés in. The rules above only know English.
const english = new Map(Object.entries({
  developer:"entwickler entwicklerin softwareentwickler softwareentwicklerin desenvolvedor desenvolvedora desarrollador desarrolladora développeur développeuse sviluppatore ontwikkelaar programista programador programadora",
  engineer:"ingenieur ingenieurin ingénieur ingénieure ingeniero ingeniera engenheiro engenheira ingegnere inżynier", analyst:"analista analytiker analyste analityk",
  sales:"vertrieb verkauf vendas ventas vendite verkoop sprzedaż sprzedaży vendedor vendedora comercial verkäufer verkäuferin", manager:"gerente gestionnaire kierownik gestor gestora filialleiter jefe jefa chef-de-projet",
  accountant:"buchhalter buchhalterin contador contadora comptable contable boekhouder księgowy księgowa ragioniere", nurse:"krankenpfleger krankenschwester enfermeiro enfermeira enfermero enfermera infirmier infirmière verpleegkundige pielęgniarka",
  teacher:"lehrer lehrerin professeur maestro maestra docente leraar nauczyciel nauczycielka", lawyer:"rechtsanwalt anwalt abogado abogada advogado advogada avocat avocate", cook:"koch köchin cocinero cocinera cozinheiro cozinheira cuisinier kok kucharz",
  driver:"fahrer fahrerin conductor motorista chauffeur kierowca", warehouse:"lager magazijn almacén armazém entrepôt magazyn", purchasing:"einkauf einkäufer compras achats inkoop zakupy", logistics:"logistik logística logistique logistiek logistyka",
  electrician:"elektriker electricista eletricista électricien elektryk elektricien", intern:"praktikant praktikantin praktikum werkstudent werkstudentin stagiaire alternance estagiário estagiária becario becaria stagista", director:"diretor diretora directeur directrice", coordinator:"coordenador coordenadora coordinador coordinadora koordinator",
  consultant:"berater beraterin consultor consultora", assistant:"assistente asistente", recruiter:"reclutador recrutador", designer:"diseñador diseñadora projektant",
}).flatMap(([word, others]) => others.split(" ").map(other => [other, word])));
export const plain = title => title.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\p{L}+/gu, word => english.get(word) || word);

const seen = new Map();
export function kindOf(title) {
  const text = plain(title || "");
  if (!seen.has(text)) {
    if (seen.size > 60000) seen.clear();
    seen.set(text, (kinds.find(([, words]) => words.test(text)) || later.find(([, words]) => words.test(text)))?.[0] || "");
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
  // "Regional Director, Enterprise Sales" works in sales.
  if (rest && passing.has(first) && !loose.has(rest)) return [rest, first];
  return [first, rest === first ? "" : rest];
}

// How senior a title says it is, or "".
export function level(title, commitment) {
  if (commitment === "Internship" || /\b(interns?|internships?|apprentice|praktik\w+|werkstudent\w*|stagiaire|estagi[áa]ri[oa]|becari[oa])\b/i.test(title)) return "intern";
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
export const inPerson = set("care-assistant nursing practitioner physician rehabilitation laboratory counselling teaching wellness hospitality retail logistics trades kitchen electrician");
export const technical = set("ai ml research data-science data-engineering software backend frontend fullstack mobile platform security quality hardware mechanical electrical forward-deployed eng-management enterprise-apps it");
// These two names cover very different jobs, so they are never very close to anything.
export const loose = set("operations program general-management strategy");
// These say how someone works more than what on, so the rest of the title is asked first.
const passing = set("general-management strategy");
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
