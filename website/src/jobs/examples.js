// The people on the first screen are made up, and the page says so. The jobs beside them are real:
// they are picked from the list the visitor has just loaded, so what it shows is open today.
import { gist, read } from "./gist.js";
import { readPlaces } from "./places.js";

// A word in [square brackets] is a skill as jobs spell it. "[Registered nurse|nursing license]" is written one way and asked for another.
const people = [
  { id:"nurse", name:"Maria Lopez", place:"Chicago, Illinois", country:"us", years:8, title:/^(?!.*(?:practitioner|psych|manager|licensed|\bNP\b)).*(?:\bnurse\b|\bRN\b)/i, lines:[
    ["Staff Nurse, Emergency Department", "[Patient care] for up to 45 people a shift in a Level I trauma centre.", "Set up [telehealth] visits for people going home."],
    ["Registered Nurse, St. Anne Hospital", "Took on [case management] for a cardiac ward."],
    ["Licences and skills", "[Registered nurse|nursing license], Illinois. [BLS|BLS certification]. [Electronic health records]."],
    ["Education", "Bachelor of Science in Nursing, University of Illinois"]] },
  { id:"accountant", name:"Tom Hughes", place:"Leeds, UK", country:"uk", years:9, title:/account(?:ant|ing)\b|\bfinance\b|\btreasury\b|\btax\b/i, lines:[
    ["Management Accountant, Brightside Homes", "Monthly [financial reporting] and [forecasting] for four companies.", "Cut month end from nine days to five."],
    ["Assistant Accountant, Marlow Retail", "[Account reconciliations] for 14 bank accounts a week."],
    ["Skills", "[Accounting], [Excel], [budgeting], [payroll] and [IFRS]."],
    ["Education", "Accounting and Finance, University of Sheffield"]] },
  { id:"engineer", name:"Asha Menon", place:"Bengaluru, India", country:"in", years:6, title:/software (?:development )?engineer|front.?end|full.?stack|\bSDE\b/i, lines:[
    ["Senior Frontend Engineer, Northwind Payments", "Rebuilt the checkout in [React] and [TypeScript]. Completed payments rose 14%."],
    ["Frontend Engineer, Contoso Logistics", "Added [CI/CD] and [Playwright] tests that caught 60 faults before release."],
    ["Skills", "[JavaScript], [Node.js], [Python], [SQL], [AWS], [Docker] and [REST APIs]."],
    ["Education", "Computer Science, IIT Roorkee"]] },
  { id:"seller", name:"Lena Vogel", place:"Berlin, Germany", country:"de", years:6, title:/account executive|account manager|sales (?:executive|representative)/i, lines:[
    ["Account Executive, Lindau Software", "Opened 40 new accounts through [prospecting] and [partnerships]."],
    ["Sales Representative, Weber Büro", "Kept [forecasting] within 5% for eight quarters running."],
    ["Skills", "[Salesforce], [negotiation], [enterprise sales], [CRM] and [account management]."],
    ["Education", "Business Administration, FU Berlin"]] },
  { id:"designer", name:"Grace Kim", place:"New York, US", country:"us", years:6, title:/\b(?:product|ux|ui|visual|brand) designer\b/i, lines:[
    ["Product Designer, Harbour Health", "Built the [design systems] four teams share.", "Ran [user research] with 60 patients."],
    ["Designer, Studio Ostrow", "[Prototyping] and [visual design] for museum guides."],
    ["Skills", "[Figma], [interaction design], [usability testing] and [branding]."],
    ["Education", "Graphic Design, Pratt Institute"]] },
];
// Not a first job, and not one that runs the whole department.
const beyond = /\b(?:principal|staff|director|head|chief|vp|vice president|intern|internship|trainee)\b/i;
const skill = /\[([^\]|]+)(?:\|([^\]]+))?\]/g, shown = 3;
// What someone did counts for more than what they list, so the marks land on the work first.
const skillsOf = person => new Map(person.lines.toReversed().flatMap(([where, ...lines]) => lines.flatMap(line => [...line.matchAll(skill)].map(([, words, asked]) => [(asked || words).toLowerCase(), /skills/i.test(where) ? 1 : 2.5]))));

// The three open jobs, each from another employer, that ask for the most of what this person has.
function jobsFor(person, roles) {
  const has = skillsOf(person), found = [];
  for (const role of roles) {
    const { job } = role;
    if (job.is_open === false || job.title.length > 46 || beyond.test(job.title) || job.location.includes(job.company) || !person.title.test(job.title) || !readPlaces(job.location).places.some(place => place.country === person.country)) continue;
    const have = gist(job).want.filter(name => has.has(name.toLowerCase()));
    if (have.length && (read(job)?.requirement?.minimum || 0) <= person.years) found.push({ role, have:have.sort((a, b) => has.get(b.toLowerCase()) - has.get(a.toLowerCase())), worth:have.reduce((sum, name) => sum + has.get(name.toLowerCase()), 0) });
  }
  found.sort((a, b) => b.worth - a.worth || !!b.role.job.pay - !!a.role.job.pay || (b.role.job.posted || "").localeCompare(a.role.job.posted || ""));
  const employers = new Set();
  return found.filter(({ role:{ job } }) => !employers.has(job.company) && employers.add(job.company)).slice(0, shown);
}

// Each line in parts. A marked part knows which job it is marked for.
function marked(person, jobs) {
  const colour = new Map();
  jobs.forEach(({ have }, i) => have.filter(name => !colour.has(name.toLowerCase())).slice(0, 2).forEach(name => colour.set(name.toLowerCase(), i)));
  return person.lines.map(group => group.map(line => {
    const parts = [];
    let from = 0;
    for (const found of line.matchAll(skill)) {
      parts.push({ text:line.slice(from, found.index) }, { text:found[1], on:colour.get((found[2] || found[1]).toLowerCase()) });
      from = found.index + found[0].length;
    }
    return [...parts, { text:line.slice(from) }].filter(part => part.text);
  }));
}

// Up to three people, someone from the visitor's own country first. Anyone the list has too little for stays away.
export function examples(roles, home) {
  return [...people].sort((a, b) => (b.country === home) - (a.country === home))
    .map(person => ({ person, jobs:jobsFor(person, roles) })).filter(({ jobs }) => jobs.length === shown).slice(0, 3)
    .map(({ person, jobs }) => ({ ...person, jobs, lines:marked(person, jobs) }));
}
// Before the list has arrived there is a résumé to look at, with nothing marked on it yet.
export const waiting = home => { const person = people.find(({ country }) => country === home) || people[0]; return { ...person, jobs:[], lines:marked(person, []) }; };
