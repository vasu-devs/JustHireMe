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
    const bounds = [];
    for (const m of line.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d+)?)(?:\s*\+|\s*(?:to|[-–—])\s*\d{1,2}\+?)?\s*(?:years?|yrs?|yoe)\b['’]?/gi)) {
      const before = line.slice(Math.max(0,m.index-85),m.index);
      const after = line.slice(m.index+m[0].length,m.index+m[0].length+100);
      if (/(?:founded|established|for over|our company|we have|we bring|combined|in business|(?:over|in|during|within) the (?:last|past|first)|up to|no more than|preferred|nice to have|bonus|not required)[^.!?;]*$|\bwithin\s+$/i.test(before) ||
          /^[^.!?;]{0,60}\b(?:preferred|a plus|not required|optional|nice to have)\b/i.test(after) ||
          /^\s+(?:ago|old|of age|in business|of history|of operation|of service|of existence|of growth|of success)\b/i.test(after)) continue;
      if (!/^\s+(?:of (?!our\b|company\b)|[^.!?;]{0,48}\bexperience\b|in\b|as\b|building|leading|managing|developing|designing|working|selling|writing|shipping)/i.test(after)
          && !/(?:minimum(?: of)?|at least|experience[: ]*|must have)\s*$/i.test(before) && !/yoe$/i.test(m[0])) continue;
      if (+m[1] > 45) continue;
      const prev = bounds.at(-1);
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
