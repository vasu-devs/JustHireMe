// Rules found by ranking the real feed for a dozen different people.
import assert from "node:assert/strict";
import test from "node:test";
import { buildIndex, detectedSkills, profileGraph } from "../src/jobs/fit.js";
import { experienceMinimum, level, locationMatches, remoteLocationMatcher } from "../src/jobs/intent.js";
import { occupation } from "../src/jobs/occupation.js";
import { jobCategory } from "../src/jobs/facets.js";
import { parseQuestion } from "../src/jobs/questions.js";
import { analyzePosting, hurdles } from "../src/jobs/requirements.js";

const person = { full_name:"Test Person", goal:"Backend Engineer", region:"India", years:"4", skills:"Go, R, C, Excel, React, Python",
  experience:"Backend Engineer, Contoso Logistics, 2020 – Present\n• Built payment services in Go and Python\n• Wrote reports in R and Excel", projects:"" };
const opening = { id:"a", title:"Backend Engineer", company:"Acme", location:"Bengaluru, India", workplace:"Hybrid", posted:new Date().toISOString(), description:"" };
const fit = (changes, profile = person) => buildIndex([{ ...opening, ...changes }])(profile)[0].fit;
const topics = description => { const { proof, listed, gaps } = fit({ description }); return [...proof.map(item => item.skill), ...listed, ...gaps]; };

test("everyday words are not skills, and written tools still are", () => {
  for (const text of ["A culture where everyone can excel.", "You react quickly and excel in a team.", "The game MONOPOLY GO! and Pokémon GO, among others", "Making decisive Go/No-Go adjustments.", "Prevent abuse: Go beyond individual cases.", "• Go deep on the systems", "Own our go to market plan. Go-to-market experience.",
    "Join the Cloudforce One REACT team.", "We closed our Series C.", "Lead R&D with the C-suite.", "Fluent in C++ and C#.", "Let's go!"])
    assert.deepEqual(topics(text).filter(name => ["Excel", "React", "Go", "R", "C"].includes(name)), [], text);
  for (const [text, name] of [["Reports in excel and slides.", "Excel"], ["Advanced Excel is needed.", "Excel"], ["REACT, NODE.JS, CSS", "React"], ["Experience with REACT and Node", "React"],
    ["Services written in Go on Kubernetes.", "Go"], ["• Go is required", "Go"], ["Languages: Go and Python", "Go"], ["• Go with gRPC", "Go"], ["GO, PYTHON", "Go"], ["Python, Go or Java", "Go"], ["Skills:\nGo\nPython", "Go"], ["Statistics in R.", "R"], ["Drivers in C, C++", "C"], ["Build a UI in React.", "React"]])
    assert.ok(topics(text).includes(name), text);
  assert.deepEqual(detectedSkills("HTML+CSS+TypeScript"), ["TypeScript", "HTML", "CSS"]);
});

test("an employer's name is not a skill, but a job title is", () => {
  const skills = profile => profileGraph(profile).nodes.filter(node => node.kind === "skill").map(node => node.label);
  assert.ok(!skills(person).includes("logistics"));
  assert.ok(skills({ ...person, experience:"Logistics Manager, Contoso, 2020 – Present\n• Planned routes" }).includes("logistics"));
});

test("boilerplate about recruiting and training is not a requirement", () => {
  const text = "Requirements\nPython is required.\nWe are committed to a secure recruitment process. Recruiting is required to be fair.\nTraining is required for all staff.";
  assert.deepEqual(fit({ description:text }).missing, []);
  assert.ok(fit({ title:"Technical Recruiter", description:"Requirements\nRecruiting experience is required." }).missing.includes("recruiting"));
});

test("internships and first jobs do not lead for someone with a career", () => {
  assert.equal(fit({ title:"Backend Engineering Intern" }).band, "conflict");
  assert.ok(fit({ title:"Graduate Backend Engineer", description:"Python" }).concerns.some(text => /early-career/.test(text)));
  const student = { ...person, goal:"Data Intern", years:"0", skills:"Python" };
  assert.notEqual(fit({ title:"Junior Data Analyst", description:"Python" }, student).band, "conflict");
  assert.equal(fit({ title:"Senior Data Analyst", description:"Python" }, student).band, "conflict");
});

test("a language the person doesn't list moves a job down, and a local or listed one doesn't", () => {
  const asks = (posting, who = {}) => fit(posting, { ...person, ...who }).concerns.filter(text => /asks for/.test(text));
  assert.deepEqual(asks({ title:"Backend Engineer - Swedish Speaking" }), ["Posting asks for Swedish"]);
  assert.deepEqual(asks({ description:"Requirements\n- Python\n- Fluent in Dutch, Flemish or French" }), ["Posting asks for Dutch or French"]);
  assert.equal(fit({ title:"Backend Engineer - Swedish Speaking" }).band, "conflict");
  for (const skills of ["Python, French", "Python, english, french"]) assert.deepEqual(asks({ description:"Fluency in French and English is required." }, { skills }), []);
  // Someone looking in Berlin probably speaks German, unless their own list leaves it out.
  assert.deepEqual(asks({ location:"Berlin, Germany", description:"Fluent in German." }, { region:"Berlin" }), []);
  assert.deepEqual(asks({ location:"Berlin, Germany", description:"Fluent in German." }, { region:"Berlin", skills:"Python, English, Hindi" }), ["Posting asks for German"]);
  for (const description of ["Fluent in English. Spanish is a plus.", "Fluent in English or Spanish.", "Nice to have\n- Fluent in Italian", "Polish the interface and speak to customers.",
    "Additional compensation offered to bilingual candidates (Spanish)!", "Build native apps for the French market."]) assert.deepEqual(asks({ description }), [], description);
  assert.deepEqual(asks({ title:"Commis Chef (Chinese)" }), []);
});

test("titles name the right occupation and seniority", () => {
  for (const [title, expected] of [["QA/QC Engineer - Transmission Lines", "construction"], ["QA Automation Engineer", "quality"], ["Associate Technical Services Engineer, Cloud", "support"],
    ["Infrastructure Audit Lead", "audit"], ["Senior Solutions Architect", "solutions"], ["DevOps Engineer", "platform"], ["React Native Developer", "frontend"]]) assert.equal(occupation(title), expected, title);
  for (const [title, expected] of [["Staff Backend Engineer (Go), Async", "staff"], ["Member of Technical Staff", ""], ["Chief of Staff", ""], ["Staff Accountant", ""],
    ["Staff Nurse", ""], ["Senior Care Assistant", ""], ["Lead Generation Specialist", ""], ["Head of Design", "director"]]) assert.equal(level(title), expected, title);
  for (const [title, expected] of [["Specialist Sales Engineer, SaaS", "sales"], ["Senior SOC Analyst", "engineering"], ["Data Center Administrator", "engineering"], ["Data Analyst", "data"],
    ["Public Relations Director, Cybersecurity", "marketing"], ["Associate Director, Quality Assurance (Global Regulatory Affairs)", "health"],
    ["Tech Lead, Waymo Driver Metrics", "engineering"], ["Delivery Driver", "trades"], ["Senior QA Engineer", "engineering"]])
    assert.equal(jobCategory({ ...opening, title }), expected, title);
});

test("a nearby occupation counts once two skills show up in real work", () => {
  const role = fit({ title:"Senior Software Engineer", description:"Build services in Python and Go." });
  assert.notEqual(role.band, "related");
});

test("places are compared as places", () => {
  const kind = (region, location, workplace = "Remote") => remoteLocationMatcher(region)({ location, workplace, description:"" });
  assert.equal(kind("Austin", "Remote - US"), "remote");
  assert.equal(kind("London", "United Kingdom Remote"), "remote");
  assert.equal(kind("Jaipur", "Remote - India"), "remote");
  assert.equal(kind("Berlin", "Remote, APAC"), "abroad");
  assert.equal(kind("Bengaluru", "Remote, APAC"), "remote");
  assert.equal(kind("London", "Remote, Israel; Remote, Poland; Remote, United Kingdom"), "remote");
  assert.equal(kind("India", "Bangalore, IND", "Hybrid"), "local");
  assert.equal(kind("Pune", "Bengaluru, India", "Hybrid"), "different");
  for (const area of ["Northeast", "Remote - Mid-Atlantic", "U.S. Anywhere", "Hartford, U.S"]) assert.equal(kind("Dublin", area), "abroad", area);
  for (const [state, town] of [["Connecticut", "West Hartford, CT"], ["Texas", "Austin, TX"], ["Texas", "Remote - Texas"], ["California", "San Mateo, CA, United States"]]) assert.equal(kind(state, town, "Hybrid"), "local", town);
  assert.equal(kind("Texas", "Tulsa, OK", "Hybrid"), "different");
  for (const title of ["Analyst (Remote in the US)", "Analyst - Remote (Anywhere in the U.S.)"])
    assert.equal(remoteLocationMatcher("Dublin")({ title, location:"Not listed", workplace:"Remote", description:"" }), "restricted", title);
  assert.equal(kind("India", "Hybrid", "Hybrid"), "unknown");
  assert.equal(locationMatches("Remote, APAC", "India"), true);
  assert.equal(locationMatches("Indiana, USA", "India"), false);
});

test("questions are read the way people ask them", () => {
  for (const [query, expected] of [
    ["work from home jobs", { guide:{ place:"Anywhere", years:null }, search_text:"" }],
    ["Jobs with two years of experience", { guide:{ place:"", years:2 }, search_text:"" }],
    ["remote jobs with 0 experience", { guide:{ place:"Anywhere", years:0 }, search_text:"" }],
    ["remote roles for a fresher", { guide:{ place:"Anywhere", years:0 }, search_text:"" }],
    ["jobs in Delhi NCR with 3 years experience", { guide:{ place:"Delhi", years:3, any:true }, search_text:"" }],
    ["python jobs in Berlin", { region:"Berlin", search_text:"python" }],
    ["reading support jobs in Leeds", { region:"Leeds", search_text:"reading support" }],
  ]) assert.deepEqual(parseQuestion(query), expected, query);
});

test("jobs added by hand keep their place and do not change the others", () => {
  const jobs = Array.from({ length:900 }, (_, i) => ({ ...opening, id:"job" + i, title:i % 2 ? "Backend Engineer" : "Accountant", description:i % 3 ? "Python and Go services." : "Ledgers." }));
  const mine = { id:"mine", title:"Go Engineer", location:"Not listed", workplace:"Not listed", description:"Services in Go, Python and Zigbee." };
  const rank = buildIndex(jobs), graph = profileGraph(person);
  const rows = rank(person, graph, { extra:[mine] });
  assert.equal(rows.length, 901);
  assert.equal(rows[900].id, "mine");
  assert.deepEqual(rows[900].fit.proof.map(item => item.skill), ["Python", "Go"]);
  assert.deepEqual(rows.slice(0, 900).map(row => row.fit.score), rank(person, graph).map(row => row.fit.score));
});

test("one gap beside several shown skills does not push the right job below another trade", () => {
  const backend = { ...person, skills:"Go, Python, FastAPI, PostgreSQL, Kafka, Kubernetes, Docker", experience:"Backend Engineer, Contoso Logistics, 2020 – Present\n• Built payment services in Go, Python and FastAPI on PostgreSQL\n• Moved nightly jobs to Kafka" };
  const own = { description:"Requirements\nGo, Python and PostgreSQL are required.\nKafka is required.\nTerraform is required." };
  const testing = { title:"Software Engineer in Test", description:"Requirements\nKubernetes and Docker are required." };
  assert.equal(fit(own, backend).band, "direct");
  assert.deepEqual(fit(own, backend).missing, ["Terraform"]);
  assert.ok(fit(own, backend).score > fit(testing, backend).score);
  assert.equal(occupation("Software Engineer in Test"), "quality");
  // A neighbouring trade is worth a look, never a straight match.
  assert.equal(fit({ title:"Platform Engineer", description:"Requirements\nGo, Python and Kafka are required." }, backend).band, "review");
});

test("a skill that includes another clears the requirement without joining the profile", () => {
  const backend = { ...person, skills:"FastAPI, PostgreSQL, TypeScript", experience:"Backend Engineer, Contoso Logistics, 2020 – Present\n• Built services in FastAPI and TypeScript on PostgreSQL" };
  const result = fit({ description:"Requirements\nREST APIs, SQL and JavaScript are required.\nRust is required." }, backend);
  assert.deepEqual(result.missing, ["Rust"]);
  assert.deepEqual(result.gaps, ["Rust"]);
  assert.ok(!result.listed.includes("REST APIs") && !result.listed.includes("SQL"));
});

test("one year short of the asking is said, not hidden", () => {
  const seven = "Must have\n7+ years of experience in backend development.\nGo is required.\nPython is required.";
  const near = fit({ description:seven }, { ...person, years:"6" }), other = fit({ title:"Compliance Engineer", description:"Python helps." }, { ...person, years:"6" });
  assert.equal(near.band, "review");
  assert.ok(near.concerns.includes("Posting mentions 7 years of experience"));
  assert.ok(near.score > other.score);
  // Three years short is a stretch, and it stands after everything they could take now. Seven short isn't shown.
  const step = (description, years) => Math.floor(fit({ description }, { ...person, years }).score);
  assert.deepEqual(["6", "4", "0"].map(years => step(seven, years)), [4, 2, 0]);
  // A first job that asks for a year is still worth a try.
  const first = fit({ description:"Must have\n1+ years of experience in backend development.\nGo and Python are required." }, { ...person, years:"0" });
  assert.equal(Math.floor(first.score), 4);
  assert.deepEqual([first.band, first.concerns[0]], ["review", "Posting mentions 1 year of experience"]);
});

test("a company's history and a deadline after joining are not experience asked for", () => {
  for (const line of ["Our product has grown a lot in the last 10 years in the UK, with experience in payments.",
    "An associate degree is acceptable with commitment to obtain a BSN within 3 years of hire in nursing.", "Certification within 2 years of starting."])
    assert.equal(experienceMinimum(line), null, line);
  assert.equal(experienceMinimum("A minimum of 3-5 years of relevant tax experience, gained within a large firm."), 3);
  for (const line of ["At Acme, we believe in great work. After 20 years of creating software that empowers teams, we've learned a lot.",
    "Acme Corporation is the non-profit company that has shaped the internet for the better over the last 25 years.",
    "With over 40 years of experience in financial services, our stores serve everyone.", "- Sabbatical: 3 paid months after 5 years of employment.",
    "• Must be at least 18 years of age.", "Before joining, I spent 15 years in recruiting.", "• 10 years to exercise your options", "• Must be 18 years or older", "• Over two years, you’ll complete four rotations.", "• Comfort working with patients (ages 13 years+)"])
    assert.equal(experienceMinimum(line), null, line);
});

test("what a posting asks for is found under whatever its employer calls it", () => {
  const wants = text => analyzePosting({ title:"Engineer", description:text }).qualifications;
  for (const heading of ["Who you are", "WHAT YOU BRING:", "You might thrive in this role if you:", "What we look for", "Must-have pantry staples (Minimum Qualifications)", "Experience & Skills", "You have...", "What you’ll bring.",
    "We’d love to hear from you if you have:", "Knowledge, Skills, and Abilities:", "Dein Profil", "To be successful in this role:", "Desired Candidate Profile :-", "Desirable Skills, Knowledge, and Experience"])
    assert.equal(wants("The role\n• Build things\n" + heading + "\n• Python"), "• Python", heading);
  for (const heading of ["Nice to have", "Bonus points if you:", "What will help you stand out", "You may also have:", "Benefits & Perks", "Why join us?", "What’s in it for you", "Our interview process", "In this role, you will:", "What you’ll be doing", "A day in the life"])
    assert.equal(wants("Requirements\n• SQL\n" + heading + "\n• Python"), "• SQL", heading);
  // These say something themselves.
  assert.equal(wants("Requirements\nExperience with Python\nHotel experience is a plus\nExperience: 5 years\nSQL"), "Experience with Python\nHotel experience is a plus\nExperience: 5 years\nSQL");
});

test("a visa, a citizenship or a clearance is only a warning when the posting insists on it", () => {
  const visa = "They don’t sponsor visas", there = "You must already be allowed to work there";
  for (const [text, ...expected] of [
    ["Please note that visa sponsorship is not available for this position.", visa], ["This role is not eligible for visa sponsorship, including H-1B transfers.", visa],
    ["Acme does not provide sponsorship for employment visa status (e.g., H-1B, OPT, or TN status) for this position.", visa], ["We are unable to offer sponsorship.", visa],
    ["Applicants must be authorized to work in the U.S. We are unable to sponsor an employment visa at this time.", visa], ["Visa sponsorship: Not available for this role.", visa],
    ["Applicants must be authorized to work in the U.S. without requiring visa sponsorship now or in the future.", visa],
    ["Visa sponsorship: We do sponsor visas! However, we aren't able to successfully sponsor visas for every role and every candidate."],
    ["Candidates must be able to receive items under U.S. export laws without sponsorship for an export license."], ["Will you now or in the future require visa sponsorship?"],
    ["Docker considers visa sponsorship on a case-by-case basis."], ["Without executive sponsorship, large projects stall."], ["Employer-sponsored retirement plan."],
    ["You must have the right to work in the UK.", there], ["We comply with right to work checks and do not discriminate on citizenship."],
    ["U.S. citizenship is required, due to program requirements.", "You must be a US citizen"],
    ["To conform to export regulations you must be a U.S. citizen, lawful U.S. permanent resident or refugee.", "You must be a US citizen or hold a green card"],
    ["• Active TS/SCI clearance", "You need a security clearance"], ["• Active Secret clearance or ability to obtain and maintain one"], ["Perform line clearance before each batch."],
    ["Top Secret clearance strongly preferred."],
  ]) assert.deepEqual(hurdles(text), expected, text);
});

test("years asked for are read however they are written", () => {
  for (const [line, years] of [["• 6 to 8 years", 6], ["• 5 years- 8 years", 5], ["Experience- 3-7 Years", 3], ["Total Experience Expected: 04-06 years", 4],
    ["- 8 years or more in solutions architecture", 8], ["- 12 or more years supporting enterprise customers", 12], ["• 10 plus years of software engineering", 10], ["• At least ten (10) years of experience with databases", 10],
    ["• Significant experience (10+ years) in either audit or advisory", 10], ["• 5+ years closing complex deals", 5], ["• 5+ years of program management", 5], ["• At least 1 year preferably 2 years.", 1],
    ["• 12+ years of audit experience (or 8+ years with an advanced degree)", 8], ["You've spent 8+ years in internal communications.", 8], ["• 0-2 years of sales experience", 0], ["• 6+ years of product experience (8+ years for the Principal level)", 6]])
    assert.equal(experienceMinimum(line), years, line);
  // On a line of its own, a range is an answer. A bare number of years could be anything.
  assert.equal(experienceMinimum("Qualifications\nBE/BTech/MTech\n\nAdditional Information\n4-12 years"), 4);
  assert.equal(experienceMinimum("Contract length\n3 years"), null);
});

test("what a posting asks for is found under the headings employers write themselves", () => {
  for (const heading of ["OUR IDEAL SENIOR SOFTWARE ENGINEER WILL HAVE:", "YOU’LL BRING THESE QUALIFICATIONS AS ELECTRICAL ENGINEER II – RE:", "This might be for you if you have some of the following:", "Superpowers/ Skills that will help you succeed in this role:",
    "YOU ARE IN THE RIGHT PLACE IF: ⭐", "Ideally, you'd have:", "What skills do I need?", "Things That Should Be In Your Background:", "IDEAL CANDIDATE CREDENTIALS", "We’re seeking someone with experience including:", "You are the right fit if you:"])
    assert.match(analyzePosting({ title:"Engineer", description:"About the role\nYou will build things.\n\n" + heading + "\n• Python and SQL" }).qualifications, /Python and SQL/, heading);
  for (const heading of ["You might not enjoy the role if:", "As part of this role, you will:", "YOUR MISSION (IF YOU ACCEPT IT): 🥇"])
    assert.equal(analyzePosting({ title:"Engineer", description:heading + "\n• Python and SQL" }).qualifications, "", heading);
});

test("React is not a gap in HTML and CSS, and hiring boilerplate is never one", () => {
  const text = "Requirements\nReact, HTML and CSS are required.\nWe run a fair recruitment process and give training.";
  assert.deepEqual(fit({ title:"Frontend Engineer", description:text }).gaps, []);
});
