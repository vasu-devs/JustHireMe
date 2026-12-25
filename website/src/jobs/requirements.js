import { languagesNeeded, namesLanguage } from "./languages.js";

// Scan each clause once. Keep eligibility language separate from evidence of
// work, so a benefits paragraph or the name of a recruiter cannot earn credit.
const footer = /\b(?:country hiring guidelines|equal (?:employment )?opportunity|reasonable accommodations?|your recruiting contact|disability accommodation|applicant privacy|scammers? (?:sometimes |may )?impersonate|recruitment fraud|we do not discriminate|privacy (?:notice|policy|statement)|recruitment (?:process|agenc(?:y|ies)|scams?|team will)|fraudulent (?:hiring|job|recruit\w*|activity)|unsolicited (?:r[eé]sum[eé]s?|cvs?|candidates)|(?:process|collect|store|handl)\w* (?:your |of )?personal (?:data|information)|as part of (?:our|the) (?:recruitment|recruiting|hiring) process|our benefits include|pay transparency disclosure|we believe in hiring|one of our values is|how we hire)\b/i;
const header = /^(?:[•#*\s-]*)(what you(?:['’]ll| will) (?:do|build|own|work on)|(?:key |your )?responsibilities|the role|about (?:this|the) (?:position|role)|role (?:summary|overview)|your impact|what you(?:['’]ll| will) (?:need|bring)|we(?:[’']d| would) love to hear from you if you have|what we(?:['’]re| are) looking for|(?:minimum |required |basic |preferred )?qualifications|(?:key |minimum |technical )?requirements|skills required|required(?: skills)?|must[- ]haves?|nice[- ]to[- ]haves?|preferred|bonus|desirable|benefits|what we offer|about us|about the company|compensation|perks)(?:\s*[?:–—-]\s*|\s*$)/i;
const optional = /^(?:preferred|nice|bonus|desirable)/i;
const qualification = /qualifications|requirements|required|must|what we|need|bring|hear from you/i;
const skip = /^(?:benefits|what we offer|about us|about the company|compensation|perks)/i;
const conditions = /\b(?:must (?:be available|be able to (?:start|join)|join|work (?:from|in)|be eligible|hold|have (?:a |an )?(?:valid|active|current)|be authori[sz]ed)|(?:unable|not able) to (?:provide |offer )?(?:visa )?sponsor|(?:do|will|can) not (?:offer |provide )?(?:visa )?sponsor|no (?:visa )?sponsorship|(?:fluency in|fluent in) (?:English|Spanish|German|French|Portuguese|Mandarin|Chinese|Japanese|Korean|Arabic|Dutch|Hindi|Italian)|security clearance (?:is )?required|(?:bachelor|master)['’]?s? degree or equivalent|(?:degree|licen[cs]e) (?:is )?required)\b/i;

// Employers repeat the same lines across their openings. Test each one once.
const seen = new Map();
function traits(line) {
  let known = seen.get(line);
  if (!known) {
    if (seen.size > 60000) seen.clear();
    const heading = line.match(header);
    seen.set(line, known = { footer:footer.test(line), condition:conditions.test(line), aside:/^while it['’]s not required|^it['’]s a plus if/i.test(line),
      heading:heading ? heading[1] : "", length:heading ? heading[0].length : 0, years:/(?:years?|yrs?|yoe)\b/i.test(line) });
  }
  return known;
}

export function analyzePosting(job) {
  const duties = [], requirements = [], other = [], checks = [];
  let section = "other";
  for (const raw of job.description.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const { footer, condition, aside, heading, length } = traits(line);
    if (footer) continue;
    if (condition && checks.length < 3) checks.push(line.slice(0, 250));
    if (aside) {
      section = "optional";
      continue;
    }
    if (heading) {
      const h = heading;
      section = skip.test(h) ? "ignore" : optional.test(h) ? "optional" : qualification.test(h) ? "required" : "duties";
    }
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
    const { footer, heading } = traits(raw.trim());
    if (heading) preferred = optional.test(heading) || skip.test(heading);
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
const elapsed = /^\+?\s+(?:ago|old|of age|in business|in a row|running|straight|to (?:exercise|come)|of (?:history|operation|service|existence|growth|success|age|hire|employment)\b|average tenure|or (?:less|fewer)|for (?:the )?(?:sr\b|senior|principal|staff|lead)|(?:(?:associate|bachelor|college|fixed|post)\S* )?(?:degree|diploma|college|university|contract|fixed|term|vest\w*|plan|roadmap|vision|warranty|placement|apprenticeship|anniversary)\b)/i;
const worked = /^\s*\)?\s*(?:of (?!our\b|company\b)|(?:or|and) (?:more|above|over)\b|[^.!?;]{0,48}\bexperience\b|in\b|as\b|[a-z-]+ing\b)/i;

// Treat two bounds as alternatives only when 'or' separates qualification
// paths. 'Ten years total, three managing or leading' has two obligations.
export function experienceRequirement(text) {
  let best = null, preferred = false;
  for (const raw of text.split(/\n/)) {
    const { footer, aside, heading, years } = traits(raw.trim());
    if (heading) preferred = optional.test(heading) || skip.test(heading);
    if (aside) preferred = true;
    // Headings still update section state. Only a line containing a unit
    // can set a bound, so skip the expensive clause checks otherwise.
    if (!years) continue;
    if (footer || preferred && !/\b(?:minimum of|must have|at least)\b/i.test(raw)) continue;
    const line = raw.replace(numberWord, word => String(numbers.indexOf(word.toLowerCase())));
    if (!/\d/.test(line)) continue;
    const listed = /^\s*[•*·–-]/.test(line), bounds = [];
    for (const m of line.matchAll(/(?<![\d.,$£€₹])(\d{1,2}(?:\.\d+)?)\)?(?:\s*\+|\s*(?:to|[-–—])\s*\d{1,2}\+?|\s+(?:plus|or more))?\s*(?:years?|yrs?|yoe)\b['’]?/gi)) {
      const before = line.slice(Math.max(0,m.index-85),m.index);
      const after = line.slice(m.index+m[0].length,m.index+m[0].length+100);
      const lead = line.slice(0,m.index).split(/[.!?]\s+(?=[A-Z])/).at(-1), sentence = lead + m[0] + after.split(/[.!?](?:\s|$)/)[0];
      const prev = bounds.at(-1);
      // "5 years - 8 years" is one range.
      if (prev && /^\s*(?:to|[-–—])\s*$/.test(line.slice(prev.end,m.index))) { prev.end = m.index + m[0].length; continue; }
      if (+m[1] > 25 || passed.test(before) || prev && /\bpreferabl[ey]\s+$/i.test(before) || elapsed.test(after) || (listed ? speaking : ours).test(lead) && !asking.test(sentence)) continue;
      if (/(?:founded|established|our company|we have|we bring|(?<!^\W*)combined (?!with)|in business|(?:over|in|during|within) the (?:last|past|first)|preferred|nice to have|bonus|not required)[^.!?;]*$/i.test(before) ||
          /^[^.!?;]{0,60}\b(?:preferred|a plus|not required|optional|nice to have)\b/i.test(after)) continue;
      if (!listed && !worked.test(after) && !/(?:minimum(?: of)?|at least|must have|\bexperience\b[^.!?;\d]{0,30})\s*$/i.test(before) && !/yoe$/i.test(m[0])) continue;
      const join = prev && line.slice(prev.end,m.index);
      if (prev && /\bor\s+(?:(?:an?|with|at least|minimum of|a minimum of|ms|bs|phd|master['’]?s|bachelor['’]?s|degree|and|plus)\s+)*$/i.test(join)) {
        prev.minimum = Math.min(prev.minimum, +m[1]);
        prev.end = m.index + m[0].length;
      } else bounds.push({ minimum:+m[1], end:m.index + m[0].length });
    }
    for (const {minimum} of bounds) if (!best || minimum > best.minimum)
      best = {minimum, line:raw.trim().slice(0,300)};
  }
  return best;
}

export function experienceMinimum(text) {
  return experienceRequirement(text)?.minimum ?? null;
}
