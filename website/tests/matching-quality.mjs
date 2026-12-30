import assert from "node:assert/strict";
import { test } from "node:test";
import { experienceMinimum } from "../src/jobs/intent.js";
import { buildIndex, profileGraph } from "../src/jobs/fit.js";
import { analyzePosting } from "../src/jobs/requirements.js";
import { reach } from "../src/jobs/gist.js";

const p={goal:"Frontend Developer",region:"India",workplace:"Remote",years:"2",projects:"Built dashboards using React and CSS."};
const baseJob={title:"Frontend Engineer",workplace:"Remote",location:"Worldwide",description:"Build dashboards using React and CSS."}
const score=(desc,profile=p,changes={})=>buildIndex([{...baseJob,description:desc,...changes}])(profile)[0].fit;
function probe(topic, text, expected, observed) {
  test(topic + " — " + text, () => assert.equal(observed, expected));
}
for(const [input,n] of [
 ["Minimum 3 years of experience.",3],
 ["3–5 years in product analytics.",3],
 ["4+ years of Product Management.",4],
 ["2+ years’ experience in a similar role.",2],
 ["3-5+ years of combined experience in major account or strategic sales.",3],
 ["10 years of full cycle sales experience, with a minimum of 3 years managing or leading quantitative products.",10],
 ["10 years of full cycle sales experience, with a minimum of 3 years managing quantitative products.",10],
 ["5 years of experience or 3 years of experience with a master's degree.",3],
 ["At least five years of professional experience.",5],
 ["10 years of experience preferred.",null],
 ["Our company was founded 15 years ago.",null],
 ["Exp : 9+ yrs.",9],
 ["About us\nWe serve banks.\nExperience: 13 - 20 Years",13],
 ["Years of Exp - 7 to 14 Years",7],
 ["Requirements\nExcel\nNice to have\n• Experience: 5+ Years",null],
 ["1. 1+ yrs. of experience in distribution sales.",1],
 ["• 3-4 years in business development or account management.",3],
 ["• 10+ years running programs in a technology organization.",10],
 ["• 5–8 years of growth or product marketing experience, with at least 3 years in retail.",5],
 ["• 5+ years of software engineering experience, with Golang strongly preferred.",5],
 ["• 2+ years of development experience (PHP is preferred)",2],
 ["• 2+ years of retail experience preferred.",null],
 ["We have been 15 years in business and running strong.",null],
 ["• 12 years in business",null],
 ["• 18+ years of age",null]
])probe("Numeric lower bound (null means none extracted)",input,n,experienceMinimum(input));
for(const [input,expected] of [
 ["Must reside in the United States.",true],["US residents only.",true],["This position is open exclusively to candidates based in Canada.",true],["Remote worldwide.",false],
 ["Candidates must be located in the US or India.",false]
])probe("Residence conflict for India-based remote preference",input,expected,score(input).concerns.some(c=>/restricted|location/i.test(c)));
for(const [input,expected] of [
 ["Required: Java.",true],["Required: Java or React.",false],["Required: Java or Angular.",true],
 ["Nice to have: Java.\nRequirements\nJava is mandatory.",true],["Java is optional.",false]
])probe("Missing mandatory Java or unmet alternative group",input,expected,score(input).missing.length>0);
for(const [text,expected] of [
 ["I used React.",true],["No experience with React.",false],["I have not worked with React.",false],
 ["I plan to learn React.",false],["We react to customer complaints.",false]
])probe("Evidence of React use",text,expected,profileGraph({projects:text}).nodes.some(n=>n.kind==="skill"&&n.label==="React"));
for(const [input,expected] of [
 ["If you need any accommodations, please inform your recruiting contact upon initial connection.",false],
 ["Lead recruiting for our engineering team.",true]
])probe("Recruiting duties vs employer boilerplate",input,expected,score(input,{goal:"Recruiting Intern",projects:"Managed campus recruiting."},{title:"Associate, Content Operations"}).proof.some(x=>x.skill==="recruiting"));

test("a job that asks for far more years than someone has is a conflict, and says where it asks", () => {
  const far = {...baseJob,description:"10 years of experience with React and CSS."}, [a,b] = buildIndex([baseJob,far])(p).map(job=>job.fit);
  assert.equal(a.band,"direct");
  assert.equal(b.band,"conflict");
  assert.ok(a.score>b.score);
  assert.equal(b.requirement.line,far.description);
});

test("an exact senior title and strong skill evidence cannot hide a material experience gap", () => {
  const profile = { ...p, goal:"Staff Frontend Engineer", years:"9" };
  const compare = years => score(`Requirements\n${years}+ years of experience.\nReact and CSS are required.`, profile, { title:"Staff Frontend Engineer" });
  const [within, short, stretch] = [compare(9), compare(10), compare(12)];
  assert.equal(within.band, "direct");
  assert.ok(within.sameLevel);
  assert.equal(short.band, "review");
  assert.ok(short.score > stretch.score);
  assert.ok(stretch.score < 3);
  assert.ok(!stretch.sameLevel);
  assert.equal(stretch.requirement.minimum, 12);
  assert.deepEqual(stretch.proof, within.proof);
});

test("an early-career profile sees compatible experience first and unknown years stay unknown", () => {
  const title = "Data Analyst", profile = { goal:title, years:"2", region:"India", projects:"Built SQL and Tableau dashboards." };
  const compare = text => score("Requirements\nSQL and Tableau are required.\n" + text, profile, { title });
  const [within, unknown, more] = [compare("2 years of experience."), compare(""), compare("3 years of experience.")];
  assert.ok(within.score > unknown.score && within.score > more.score);
  assert.equal(unknown.requirement, null);
  assert.equal(more.requirement.minimum, 3);
  assert.equal(more.band, "review");
});

test("work examples outrank coursework and unknown years call for review", () => {
  const desc = "Build with React and CSS.";
  assert.ok(score(desc).score>score(desc,{...p,projects:"",certificates:p.projects}).score);
  assert.equal(score("React. Minimum 3 years of experience.",{...p,years:""}).band,"review");
  assert.equal(score(desc,p,{title:"Technical Support Engineer"}).band,"related");
});

test("duties and qualifications have separate passages, with eligibility preserved for review", () => {
  const desc = "About us\nOur company uses Java.\nResponsibilities\nBuild with React.\nRequirements\nCSS\nNo visa sponsorship.\nBenefits\nFree food.";
  const {role,qualifications,checks} = analyzePosting({...baseJob,description:desc});
  assert.equal(role,"Build with React.");
  assert.equal(qualifications,"CSS\nNo visa sponsorship.");
  assert.deepEqual(checks,["No visa sponsorship."]);
  assert.equal(score(desc).band,"review");
});

test("a company name isn't evidence of tool use, but explicit proficiency counts", () => {
  const profile = {goal:"Designer",projects:"Created prototypes with Figma."};
  const mentions = text=>score(text,profile,{title:"Designer",company:"Figma"}).proof.map(p=>p.skill);
  assert.deepEqual(mentions("Join Figma to shape our next product."),[]);
  assert.deepEqual(mentions("Join Figma. Experience with Figma required."),["Figma"]);
});

test("a bonus alone cannot establish a direct match", () => {
  assert.equal(score("Responsibilities\nHandle tickets.\nPreferred qualifications\nReact.").band,"review");
  assert.equal(score("Requirements\nReact.\nNice to have\nJava.").band,"direct");
});

test("meeting one listed alternative keeps the rest out of skill gaps", () => {
  const fit = score("Proficiency in Java/React/Python.");
  assert.deepEqual(fit.gaps,[]);
  assert.deepEqual(fit.missing,[]);
  assert.deepEqual(fit.proof.map(p=>p.skill),["React"]);
});

test("React as a tool before an infinitive still supplies graph evidence for outreach", () => {
  const experience = "I used React to make over 50 city maps accessible.";
  const profile = {...p,experience,projects:"",skills:"React"};
  const fit = score("Build accessible maps with React.\nRequired skills\nReact and TypeScript.",profile);
  assert.deepEqual(fit.proof,[{skill:"React",line:experience,unit:"experience0"}]);
  assert.deepEqual(fit.missing,["TypeScript"]);
  assert.deepEqual(score("Built with React to improve performance.",profile).proof,fit.proof);
  assert.deepEqual(score("We react quickly to support requests.",profile).proof,[]);
});
test("inside a band, the job that asks for more of what someone has shown comes first", () => {
  const person = { goal:"Backend Engineer", region:"India", workplace:"", years:"4", skills:"Kafka, Redis", experience:"Backend Engineer · Acme · 2021 – Present\n• Built payment services in Go and PostgreSQL on Kubernetes." };
  const post = asked => ({ title:"Backend Engineer", company:"X", location:"Pune, India", workplace:"", description:"Requirements\n- Experience with " + asked });
  const [all, some, one] = buildIndex([post("Go, PostgreSQL, Kubernetes, Kafka and Redis"), post("Go, Java, Scala, Azure and MongoDB"), post("Java, Scala, Azure, MongoDB and Oracle")])(person).map(job => job.fit.score);
  assert.ok(all > some && some > one, [all, some, one].join());
});
test("how far the colour reaches still tells one close job from the next", () => {
  // The spread real résumés gave on 25 December 2026.
  for (const [low, high] of [[2.04, 2.44], [3.16, 3.34], [4.38, 4.7]]) assert.ok(reach({ score:high }) - reach({ score:low }) >= 10 && reach({ score:high }) < 100, String(low));
});
