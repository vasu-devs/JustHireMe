import { languagesNeeded, namesLanguage } from "./languages.js";

// Scan each clause once. Keep eligibility language separate from evidence of
// work, so a benefits paragraph or the name of a recruiter cannot earn credit.
const footer = /\b(?:country hiring guidelines|equal (?:employment )?opportunity|reasonable accommodations?|your recruiting contact|disability accommodation|applicant privacy|scammers? (?:sometimes |may )?impersonate|recruitment fraud|we do not discriminate|privacy (?:notice|policy|statement)|recruitment (?:process|agenc(?:y|ies)|scams?|team will)|fraudulent (?:hiring|job|recruit\w*|activity)|unsolicited (?:r[eé]sum[eé]s?|cvs?|candidates)|(?:process|collect|store|handl)\w* (?:your |of )?personal (?:data|information)|as part of (?:our|the) (?:recruitment|recruiting|hiring) process|our benefits include|pay transparency disclosure|we believe in hiring|one of our values is|how we hire)\b/i;
const header = /^(?:[•#*\s-]*)(what you(?:['’]ll| will) (?:do|build|own|work on)|(?:key |your )?responsibilities|the role|about (?:this|the) (?:position|role)|role (?:summary|overview)|your impact|what you(?:['’]ll| will) (?:need|bring)|we(?:[’']d| would) love to hear from you if you have|what we(?:['’]re| are) looking for|(?:minimum |required |basic |preferred )?qualifications|(?:key |minimum |technical )?requirements|skills required|required(?: skills)?|must[- ]haves?|nice[- ]to[- ]haves?|preferred|bonus|desirable|benefits|what we offer|about us|about the company|compensation|perks)(?:\s*[?:–—-]\s*|\s*$)/i;
const optional = /^(?:preferred|nice|bonus|desirable)/i;
const qualification = /qualifications|requirements|required|must|what we|need|bring|hear from you/i;
const skip = /^(?:benefits|what we offer|about us|about the company|compensation|perks)/i;
const conditions = /\b(?:must (?:be available|be able to (?:start|join)|join|work (?:from|in)|be eligible|hold|have (?:a |an )?(?:valid|active|current)|be authori[sz]ed)|(?:unable|not able) to (?:provide |offer )?(?:visa )?sponsor|(?:do|will|can) not (?:offer |provide )?(?:visa )?sponsor|no (?:visa )?sponsorship|(?:fluency in|fluent in) (?:English|Spanish|German|French|Portuguese|Mandarin|Chinese|Japanese|Korean|Arabic|Dutch|Hindi|Italian)|security clearance (?:is )?required|(?:bachelor|master)['’]?s? degree or equivalent|(?:degree|licen[cs]e) (?:is )?required)\b/i;

// "Who you are", "You might thrive in this role if you" and "Must-have pantry staples: minimum qualifications" all
// open the same list. A heading stands on a line of its own; "Experience with Python" there is an answer, not a heading.
const joining = new Set(("a an and or & / the for of to in on with this that our your you you'll we what we're is are be have has bring need needed role job position candidate success successful here at " +
  "relevant prior work professional required technical key core soft hard must minimum basic specific essential critical functional behavioural behavioral additional educational personal general other " +
  "ideal set requisite credentials primary main major daily principal typical day-to-day special about more useful industry language hands-on demonstrated formal academic digital computer it proven related strong necessary leadership").split(" "));
const asked = /^(?:skills?|skillset|experiences?|expertise|qualifications?|requirements?|competenc(?:y|ies)|education|background|profile|credentials?|certifications?|certificates?|licen[cs](?:es?|ure)|knowledge|abilities|ability|attributes|essentials?|must-haves?|haves|ksas?|prerequisites|eligibility)$/;
const duty = /^(?:responsibilit(?:y|ies)|duties|accountabilit(?:y|ies)|functions|tasks|deliverables|activities|objectives|description|summary|overview)$/;
const extra = /\b(?:bonus|nice[- ]to[- ]ha(?:ve|s|ves)|good to have|great to have|preferred|desir(?:ed|able)|optional|non-?essential|even better|extra credit|brownie points|a plus|pluses|plus points|we prefer|not required|added advantage|stand out|sets? you apart)\b|^(?:it(?:'s| is|'d| would) be? ?(?:great|nice|a plus|a bonus|awesome|helpful)|you (?:may|might|could) also (?:have|be|bring)|(?:an? |the )?(?:strong|exceptional|ideal|great|standout|top) candidates? .{0,12}\balso\b|(?:while )?it's (?:great|a plus|not required|nice) if)/;
const perks = /^(?:.*\byou(?:'ll| will) receive$|how [\w.]+ (?:supports?|will support)\b|how and where we work|(?:some |here (?:is|are) |a preview |health |discover ).*\b(?:perks|benefits|advantages|wellbeing)\b|full[- ]time employees\b|what you(?:'ll| will) love\b|examples of accommodations|(?:the )?estimated pay|(?:career|professional) (?:& |and )?development$|(?:[\w&'-]+ ){0,5}(?:benefits?|perks|values|principles|awards|rewards)\b(?!.*\b(?:experience|administration)\b)|(?:benefits|perks|compensation|salary|pay|equity|time off|total rewards|relocation|travel|physical|working conditions|work environment|disclosures?|next steps|how to apply|equal|diversity)\b|why (?:join|you'll|you will|us|work|we|this|choose|[\w.]+$)|what(?:'s| is) in it for you|what (?:do )?(?:we|you|[\w.]+)(?:'ll| will| can)? (?:offer|get in return|get$|receive|provide|can offer)|we offer|how we (?:work|hire|take care|support)|(?:the |our )?(?:interview|interviewing|hiring|application|recruitment|selection) (?:process|journey|steps|timeline)|our (?:story|commitment|culture|mission|offer)|life at|was wir (?:dir |ihnen )?bieten|wir bieten|(?:was|das) bieten wir|ce que nous (?:offrons|proposons)|qué ofrecemos)/;
const aboutRole = /^(?:about the (?:team|department|opportunity|business)|the team|additional information|what success looks like|how success|success (?:measures|metrics|looks)|locations?|job details|employment type)\b/;
const needs = /^(?:you$|(?:our|the|an) ideal\b.{3,70}\b(?:will have|has|have)$|you(?:'ll| will) bring these qualifications\b|this (?:role |job )?(?:might be|may be|could be|is) for you if\b|(?:superpowers|skills)\b.*\bthat will help you succeed\b|ideally,? you(?:'d| would|'ll| will)? have$|you have\/are$|who you might be$|.{3,60}\btypically have$|what (?:skills|experience)\b.*\b(?:do|will) i need\b|things that should be in your background$|you(?:'re| are) the (?:right|perfect|ideal) (?:fit|match|person|candidate)\b.*\bif\b|the right candidate for this role will be$|if you(?:'ve)? got it|.*\bneeds? from you$|we(?:'re| are) excited about you because\b|what excites us|this role requires|at a minimum\b.*\bhave$|you(?:'re| are) in the right place if\b|(?:we could|you(?:'d| would)) be (?:a |an )?(?:match|ideal)\b.*\bif\b|you are likely to succeed if|(?:this|the) role is .*\bmatch if\b|(?:our|the)(?: humble)? expectations$|what (?:do|will) you (?:bring|need)|what .*\b(?:skills|experience)\b.* do you need|what is needed\b|you should$|you(?:'ll| will)? bring\b.{0,30}$|you(?:'re| are| may be| might be| could be) (?:a |an )?(?:great |good |right |strong )?(?:fit|match)\b.*\bif\b|you should .*\bif\b|we'd love to hear from\b|.*\bwe(?:'ll| will)? expect you to have$|what (?:we|the role|this role|it) (?:requires?|takes)\b|your (?:background|experience|skills)\b.*\b(?:include|like this|look like)$|we(?:'re| are) looking for (?:a|an)\b.*\b(?:with|who has|who have|who is|who)$|(?:here's |this is )?(?:who|what) (?:you are|you're|we(?:'re| are)? ?(?:look(?:ing)? for|seek(?:ing)?|value|need|want|expect)|you(?:'ll| will)? ?(?:need|bring|have|should have|must have)\b|makes you|sets you up|(?:\w+ ){0,3}looks? for)|about you$|you(?:'re| are| have| bring| should have| must have|'ll have|'ll bring|'ll need| will have| will need| will bring|'ve| possess)$|(?:is this|are) you\b|you(?:'ll|'d| will| may| might| would| should)? (?:also |likely )?(?:thrive|be (?:a |an )?(?:good|great|right|strong|successful)|enjoy|succeed|apply|love|fit)\b.*\b(?:if|when)\b|(?:we'd|we would|i'd) love to .*\bif\b|to (?:be (?:successful|considered)|succeed|thrive|excel|qualify)\b|(?:as )?(?:an |the |our )?(?:ideal|successful|right|perfect) (?:candidate|person)\b.*(?:has|have|will|is|:|profile|candidate)$|we(?:'re| are) (?:looking for|seeking) (?:someone|people|candidates|somebody)\b|we expect you|do you have|person specification|(?:dein|ihr|votre|tu|su|je|jouw) (?:profil|profile|perfil)\b|(?:das|was) (?:bringst du|du|sie|dich).*\bmit(?:bringst|bringen)?$|.*bringst du .*mit$|profil recherché|requisitos|anforderungen)/;
const doing = /^(?:.*\bresponsibilities (?:will |may |also )?include\b.*$|some of the things you|here's what your (?:day|week)|a typical day|position expectations|(?:in|as) (?:this|the|a|an|our)\b.*\b(?:you|you'll|will)\b[^.]*$|you(?:'ll| will)$|your (?:day|role|impact|daily|responsibilities|mission|work|typical)|what (?:you(?:'ll| will)?|will you|the candidate will) (?:get to|be|do|own|work|build|achieve|accomplish|drive|cook|learn|lead|deliver|likely)\b|how you(?:'ll| will)|here's what you(?:'ll| will)|(?:the|your) (?:impact|job|work|opportunity|role|day)\b|(?:a |your )?(?:typical )?day (?:in|to)\b|impact you|day[- ]to[- ]day|(?:deine|ihre|unsere) aufgaben|(?:vos|tes) missions|was dich erwartet|responsabilidades|what's the job)/;
function headingKind(line) {
  if (line.length > 90 || /^[•●◦▪■➢✔✓\-–*·]\s*\S/.test(line) && !/^\*\*/.test(line) || /(?<!\.\.)[.!;,]$/.test(line) && !/^(?:\S+ ){0,4}\S+\.$/.test(line)) return;
  // "Must-have pantry staples (Minimum Qualifications)"
  const inner = /\S.*\(([^)]{6,60})\)\W*$/.exec(line)?.[1], aside = inner && headingKind(inner);
  if (aside) return aside;
  const said = line.normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'").replace(/\([^)]*\)/g, " ").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").replace(/\s+/g, " ");
  // "Salary: $90,000" and "SQL is a plus" say something themselves.
  if (!said || /[:：]\s*[\p{L}\p{N}$€£₹]/u.test(line) || /\b(?:is|are|would be|will be) (?:an? )?(?:\w+ )?(?:plus|preferred|bonus|advantage|desirable)\b/.test(said) && !/^(?:these|the following|it)\b/.test(said)) return;
  if (/^desired (?:candidate|profile)/.test(said)) return "required";
  const words = said.replace(/[:,/–—|]+/g, " ").split(/\s+/).filter(Boolean);
  const names = kind => words.some(word => kind.test(word)) && words.every(word => kind.test(word) || asked.test(word) || duty.test(word) || joining.has(word) || extra.test(word));
  if (extra.test(said) && words.length < 12 && !/;/.test(said)) return "optional";
  if (perks.test(said)) return "ignore";
  if (aboutRole.test(said)) return "other";
  if (needs.test(said) || names(asked)) return "required";
  if (doing.test(said) || names(duty) || words.length < 6 && /^(?:responsibilities|duties)$/.test(words.at(-1))) return "duties";
}

// Employers repeat the same lines across their openings. Test each one once.
const seen = new Map();
function traits(line) {
  let known = seen.get(line);
  if (!known) {
    if (seen.size > 60000) seen.clear();
    const heading = line.match(header), named = heading?.[1], alone = headingKind(line);
    const kind = alone || (named ? skip.test(named) ? "ignore" : optional.test(named) ? "optional" : qualification.test(named) ? "required" : "duties" : "");
    seen.set(line, known = { footer:footer.test(line), condition:conditions.test(line), aside:/^while it['’]s not required|^it['’]s a plus if/i.test(line),
      kind, wished:kind === "optional" && /\b(?:desir|ideal)/i.test(line), length:alone ? line.length : heading ? heading[0].length : 0, years:/(?:years?|yrs?|yoe)\b/i.test(line) });
  }
  return known;
}

// A posting with a "Desirable skills" list and no other is still saying what it wants.
const wishing = lines => !lines.some(line => traits(line.trim()).kind === "required");

export function analyzePosting(job) {
  const duties = [], requirements = [], other = [], checks = [], lines = (job.description || "").split("\n"), wishes = wishing(lines);
  let section = "other";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const { footer, condition, aside, kind, wished, length } = traits(line);
    if (footer) continue;
    if (condition && checks.length < 3) checks.push(line.slice(0, 250));
    if (aside) {
      section = "optional";
      continue;
    }
    if (kind) section = wished && wishes ? "required" : kind;
    const body = line.slice(length).trim();
    if (!body) continue;
    if (section === "ignore") {
      if (!/\b(?:must have|required|years? of experience|you will|you['’]ll)\b/i.test(body)) continue;
      section = "other";
    }
    if (/^(?:what you(?:['’]ll| will) do|life|working) at .{1,50}:?$/i.test(body)) {
      section = /^what/i.test(body) ? "duties" : "ignore";
      continue;
    }
    if (section === "other" && /^(?:we (?:are|have|believe)|our (?:company|mission)|founded in|about \S+|at [^,]{1,35},|.{1,40} is (?:a leading|growing our team))/i.test(body) &&
        !/\b(?:hiring|looking for|seeking|you will|you['’]ll)\b/i.test(body)) continue;
    if (section === "duties") duties.push(body);
    else if (section === "required") requirements.push(body);
    else other.push(section === "optional" ? "Optional: " + body : body);
  }
  const role = (duties.length ? duties : other).join("\n");
  const qualifications = requirements.join("\n");
  const text = [job.title, ...duties, ...requirements.map(s => "Requirements: " + s), ...other].join("\n");
  return {text, role, qualifications, checks};
}

// The few conditions that decide it before any skill does, only where the posting states them outright.
const hint = /sponsor|clearance|citizen|authori[sz]|right to work/i;
const denied = /\b(?:no|not|never|neither|unable|cannot|unavailable|ineligible|(?:ca|do|wo|does|is|are)n['’]t)\b/i;
const visa = /\b(?:visas?|immigration|work (?:permits?|authori[sz]ation)|h-?1b|right to work|authori[sz](?:ed|ation) to work|(?:offer|provide|provides|support|require[sd]?|requiring|need(?:ing|ed)?|employer|future) sponsorship|sponsorship (?:is|at this|for this|now|or relocation|needed|required))\b/i;
const refusals = [
  /\b(?:no|not|never|neither|unable|cannot|ineligible|(?:ca|do|wo|does|is|are)n['’]t)\b[^.;]{0,90}\bsponsor/i,
  /\bsponsorship\b[^.;]{0,30}\b(?:not|unavailable|isn['’]t|cannot)\b/i,
  /\bwithout\b[^.;]{0,60}\bsponsor/i,
];
// "We can't sponsor every role", a licence to export and a sponsor of the project aren't about this person's visa.
const beside = /\bexport licen|\b(?:every|all|each) (?:roles?|positions?|candidates?|applicants?)\b|\b(?:retirement|executive|event|project) sponsor|\bcase[- ]by[- ]case\b|\bif you\b|\bwill you\b|\?/i;
const conditionsIn = [
  ["They don’t sponsor visas", said => /sponsor/i.test(said) && visa.test(said) && !beside.test(said) && refusals.some(pattern => pattern.test(said))],
  ["You must be a US citizen or hold a green card", said => /\bmust be\b[^.;]{0,20}\b(?:U\.?S\.?|United States) citizens?\b[^.;]{0,60}\b(?:permanent residents?|green card)/i.test(said)],
  ["You must be a US citizen", said => !/\b(?:permanent residents?|green card)/i.test(said) && /\b(?:U\.?S\.?|United States|American)\s+citizen(?:s|ship)?\b(?:\s+(?:is|are|status))?\s*(?:required|only|due to)\b|\bmust be (?:an? )?(?:U\.?S\.?|United States) citizens?\b(?!,? (?:or|and|\/))/i.test(said)],
  ["You need a security clearance", said => /\bclearance\b/i.test(said) && !/\b(?:no|not|preferred|advantage\w*|plus|bonus|desirable|ideally|valuable|line clearance|able to|ability to|eligib\w+|obtain|willing\w*|customs|or)\b/i.test(said) &&
    /\b(?:security clearance (?:is )?required|(?:active|current|valid|existing)\b[^.;]{0,50}\bclearance|must (?:hold|have)\b.{0,40}\bclearance)\b/i.test(said)],
  ["You must already be allowed to work there", said => /\bmust (?:be|have|already have)\b[^.;]{0,40}\b(?:authori[sz](?:ed|ation) to work|right to work|work authori[sz]ation)\b|\bcurrently authori[sz]ed to work\b|\b(?:existing|active|current) (?:right to work|work authori[sz]ation)\b/i.test(said) && !denied.test(said) && !beside.test(said)],
];
export function hurdles(text) {
  const found = new Set();
  if (hint.test(text)) for (const line of text.split("\n")) {
    if (!hint.test(line)) continue;
    for (const said of line.replace(/\bU\.S\.(?:A\.)?(\s(?:We|This|You|Please|If|The|Applicants|Candidates)\b)?/g, (_, next) => next ? "US." + next : "US").split(/(?<!\b(?:e\.g|i\.e|etc))[.!](?=\s|$)|(?<=\?)\s/))
      if (hint.test(said)) for (const [words, holds] of conditionsIn) if (!found.has(words) && holds(said)) found.add(words);
  }
  // Someone they won't sponsor has to be allowed to work there already.
  if (found.has("You must be a US citizen")) found.delete("You must be a US citizen or hold a green card");
  if ([...found].some(words => /sponsor|US citizen/.test(words))) found.delete("You must already be allowed to work there");
  return conditionsIn.map(([words]) => words).filter(words => found.has(words)).slice(0, 2);
}

// Languages the work can't be done without, leaving out "nice to have" lists.
export function languageRequirement(job) {
  const lines = [];
  let preferred = false;
  if (namesLanguage(job.description || "")) for (const raw of job.description.split("\n")) {
    const { footer, kind } = traits(raw.trim());
    if (kind) preferred = kind === "optional" || kind === "ignore";
    if (!footer && !preferred) lines.push(raw);
  }
  return languagesNeeded(job.title, lines);
}

const numbers = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen".split(" ");
const numberWord = new RegExp("\\b(" + numbers.join("|") + ")(?=\\s*\\+?\\s*(?:years?|yrs?)\\b)", "gi");

// How old the company is, how long someone has worked there and when a benefit starts are years too, but nobody is asking for them.
const asking = /\b(?:you|your|candidates?|applicants?|someone|somebody|person|looking for|seek(?:s|ing)?|requir\w*|need(?:s|ed)?|ideal(?:ly)?|must|minimum|at least|qualif\w+|bring|typically)\b/i;
const speaking = /\b(?:we|our|us|I|my)\b|\b(?:we|I)['’](?:ve|re|m)\b/;
const ours = /\b(?:we|our|us|I|my|company|founders?|founded|established|combined|in business)\b|\b(?:we|I)['’](?:ve|re|m)\b|^\W*(?:At )?[A-Z][\w&.'’-]*(?: [\w&.'’-]+){0,3} (?:is|has|was|have|had)\b/;
const passed = /(?:\b(?:after|every|within|celebrat\w+|ages?|aged|(?:past|last|next|first|previous|recent))\s+(?:(?:over|more than|nearly|almost|about) )?|\bfor (?:over|nearly|almost)\s+|\b(?:up to|no more than|less than)\s+)$/i;
const elapsed = /^,? you(?:['’]ll| will)\b|^\+?\s+(?:ago|old|of age|in business|in a row|running|straight|to (?:exercise|come)|of (?:history|operation|service|existence|growth|success|age|hire|employment)\b|average tenure|or (?:less|fewer|older|elder)|for (?:the )?(?:sr\b|senior|principal|staff|lead)|(?:(?:associate|bachelor|college|fixed|post)\S* )?(?:degree|diploma|college|university|contract|fixed|term|vest\w*|plan|roadmap|vision|warranty|placement|apprenticeship|anniversary)\b)/i;
// "10 years in business" is a company's age. "10+ years in business development", at the head of a list item, is not.
const field = /^\+?\s+(?:in business|running|of (?:growth|success))\b,?\s+\w/i;
// "4-12 years" on a line of its own is an answer to the same question, and "Exp : 9+ yrs." is one wherever it stands.
const answered = /^\W*(?:experience\W*)?\d{1,2}\s*(?:\+|(?:to|[-–—])\s*\d{1,2}\+?)\s*(?:years?|yrs?)\W*$/i;
// In "5+ years of experience, SaaS preferred" the years are asked for and only the rest is a wish.
const besides = /\bexperience\b[^,(]*(?:,|\(|\s[-–—]\s)\s*(?:with\s+)?(?:(?!or\b)[\w&/#+.'-]+\s+){1,4}(?:preferred|a plus|not required|optional|nice to have)$/i;
const labelled = /^\W*(?:(?:total|overall|relevant|work) )?(?:years of )?exp(?:erience)?(?: level)?\s*[:–-]\s*\d{1,2}\s*(?:\+|(?:to|[-–—])\s*\d{1,2}\+?)\s*(?:years?|yrs?)\b/i;
const worked = /^\s*\)?\s*(?:of (?!our\b|company\b)|(?:or|and) (?:more|above|over)\b|[^.!?;]{0,48}\bexperience\b|in\b|as\b|[a-z-]+ing\b)/i;

// Treat two bounds as alternatives only when 'or' separates qualification
// paths. 'Ten years total, three managing or leading' has two obligations.
export function experienceRequirement(text) {
  const lines = text.split("\n"), wishes = wishing(lines);
  let best = null, hoped = null, preferred = "", hoping = false;
  for (const raw of lines) {
    const { footer, aside, kind, wished, years } = traits(raw.trim());
    if (kind) { preferred = kind === "ignore" || kind === "optional" && !wished ? kind : ""; hoping = wished && !wishes; }
    if (aside) preferred = "optional";
    // Headings still update section state. Only a line containing a unit
    // can set a bound, so skip the expensive clause checks otherwise.
    if (!years) continue;
    // "Why this role?" can stand above a list whose own heading is missing.
    if (footer || preferred && !(preferred === "ignore" && labelled.test(raw)) && !/\b(?:minimum of|must have|at least)\b/i.test(raw) && !(preferred === "ignore" && /^\W*(?:minimum\s+)?\d.{0,12}\b(?:years?|yrs?) of\b.*\bexperience\b/i.test(raw))) continue;
    const line = raw.replace(numberWord, word => String(numbers.indexOf(word.toLowerCase())));
    if (!/\d/.test(line)) continue;
    const listed = /^\s*[•●◦▪■➢✔✓*·–-]/.test(line), bounds = [];
    for (const m of line.matchAll(/(?<![\d.,$£€₹])(\d{1,2}(?:\.\d+)?)\)?(?:\s*\+|\s*(?:to|[-–—])\s*\d{1,2}\+?|\s+(?:plus|or more))?\s*(?:years?|yrs?|yoe)\b(?:['’]|\.(?=\s+of\b))?/gi)) {
      const before = line.slice(Math.max(0,m.index-85),m.index);
      const after = line.slice(m.index+m[0].length,m.index+m[0].length+100);
      const lead = line.slice(0,m.index).split(/[.!?]\s+(?=[A-Z])/).at(-1), sentence = lead + m[0] + after.split(/[.!?](?:\s|$)/)[0];
      const prev = bounds.at(-1), wish = /^[^.!?;]{0,60}\b(?:preferred|a plus|not required|optional|nice to have)\b/i.exec(after)?.[0];
      // "5 years - 8 years" is one range.
      if (prev && /^\s*(?:to|[-–—])\s*$/.test(line.slice(prev.end,m.index))) { prev.end = m.index + m[0].length; continue; }
      if (+m[1] > 25 || passed.test(before) || prev && /\bpreferabl[ey]\s+$/i.test(before) || elapsed.test(after) && !(listed && /^\W*$/.test(lead) && field.test(after)) || (listed ? speaking : ours).test(lead) && !asking.test(sentence)) continue;
      if (/(?:founded|established|our company|we have|we bring|(?<!^\W*)combined (?!with)|in business|(?:over|in|during|within) the (?:last|past|first)|preferred|nice to have|bonus|not required)[^.!?;]*$/i.test(before) ||
          wish && !besides.test(wish)) continue;
      if (!listed && !worked.test(after) && !answered.test(line) && !labelled.test(line) && !/(?:minimum(?: of)?|at least|must have|\bexperience\b[^.!?;\d]{0,30})\s*$/i.test(before) && !/yoe$/i.test(m[0])) continue;
      const join = prev && line.slice(prev.end,m.index);
      if (prev && /\bor\s+(?:(?:an?|with|at least|minimum of|a minimum of|ms|bs|phd|master['’]?s|bachelor['’]?s|degree|and|plus)\s+)*$/i.test(join)) {
        prev.minimum = Math.min(prev.minimum, +m[1]);
        prev.end = m.index + m[0].length;
      } else bounds.push({ minimum:+m[1], end:m.index + m[0].length });
    }
    for (const {minimum} of bounds) {
      const found = { minimum, line:raw.trim().slice(0,300) };
      if (hoping) { if (!hoped || minimum > hoped.minimum) hoped = found; }
      else if (!best || minimum > best.minimum) best = found;
    }
  }
  // Years named only among the desirable skills are still the years they'd like.
  return best || hoped;
}

export function experienceMinimum(text) {
  return experienceRequirement(text)?.minimum ?? null;
}
