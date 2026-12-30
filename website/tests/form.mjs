import assert from "node:assert/strict";
import test from "node:test";
import { quoted, unsupported } from "../src/jobs/backed.js";
import { factsOf, groupOf, keyOf, optionFor, planForm, readForm } from "../src/jobs/form.js";
import { draftAnswers, draftRequest, readDrafts, resumeText } from "../src/jobs/formWriter.js";

import { attachable, openFilled, readPosting } from "../src/jobs/addon.js";

const profile = { full_name:"Mira Solberg", email:"mira@example.com", phone:"+1 202 555 0143", region:"Chicago, IL", portfolio:"https://mira-solberg.example",
  introduction:"Product designer.", experience:"Senior Product Designer, Northlight Health · Jan 2021 – Present\n• Redesigned booking in Figma and cut booking time by 35% for 1,200 clinics\n\nProduct Designer, Papertrail · Jun 2018 – Dec 2020",
  education:"BA Design, University of Illinois Chicago · 2018", skills:"Figma, React" };
const job = { company:"Figma", title:"Designer", countries:["United States"] }, yes = ["Yes", "No"];
let at = 0;
const question = (label, options, { required = true, long, many, note } = {}) => ({ label, required, description:note, fields:[{ name:"question_" + ++at, type:options ? many ? "multi_value_multi_select" : "multi_value_single_select" : long ? "textarea" : "input_text", values:(options || []).map((label, value) => ({ label, value })) }] });
const plan = (questions, saved = {}, work = job, who = profile, more = {}) => planForm({ questions, ...more }, work, who, saved);
const one = (label, options, saved, work, who, more) => plan([question(label, options, more)], saved, work, who)[0];
const answered = (...given) => { const { answer } = one(...given); return answer && [answer.value, answer.check]; };
const key = (label, options = yes, work = job) => one(label, options, {}, work).key;

test("the profile answers what it can, and marks what was worked out", () => {
  assert.deepEqual(answered("From where do you intend to work?"), ["Chicago, IL", true]);
  assert.deepEqual(answered("City"), ["Chicago", true]);
  assert.deepEqual(answered("Website/Portfolio"), ["https://mira-solberg.example", false]);
  assert.deepEqual(answered("Current Company"), ["Northlight Health", true]);
  assert.deepEqual(answered("What is your current country of residence?", ["Canada", "United States of America"]), ["United States of America", true]);
  assert.deepEqual(answered("Which U.S. State or Canadian Province do you reside in?", ["Alabama", "Illinois"]), ["Illinois", true]);
  assert.deepEqual(answered("Are you currently located in the US?", yes), ["Yes", true]);
  assert.deepEqual(answered("Are you currently located in the Philippines?", yes), ["No", true]);
  assert.equal(answered("Are you currently located in Austin, US?", yes), undefined);
  assert.equal(answered("LinkedIn Profile"), undefined);
});
test("a question that only sounds like one we know is asked", () => {
  assert.equal(answered("Have you ever worked for Figma before, as an employee or a contractor/consultant?", yes), undefined, "a résumé can omit jobs");
  assert.equal(answered("Are you a current Figma employee?", yes), undefined, "a résumé can omit jobs");
  for (const label of ["This role requires working from the Figma office four days per week. Are you willing?", "Are you authorized to work for Figma in the United States?", "Do you have a relative who works at Figma?", "Have you used Figma at work?"]) assert.equal(answered(label, yes), undefined, label);
  const bill = { ...job, company:"BILL" };
  assert.equal(answered("Are you a former employee of BILL?", yes, {}, bill), undefined, "a résumé can omit jobs");
  for (const label of ["Are you a former employee or contractor of BILL, Invoice2Go, Divvy?", "Have you ever worked at BILL (BILL Inc, Divvy, or Invoice2Go) in the past?", "Have you ever been employed by BILL or a BILL affiliate?", "Have you worked for BILL, either directly or via an agency?"]) assert.equal(answered(label, yes, {}, bill), undefined, label);
  assert.equal(answered("Have you ever worked at Papertrail?", yes, {}, { ...job, company:"Papertrail" }), undefined, "they have");
});
test("where they heard of it is never dressed up", () => {
  assert.deepEqual(answered("How did you hear about this job?"), ["JustHireMe", false]);
  assert.deepEqual(answered("How did you hear about us?", ["LinkedIn", "Job Board", "Other"]), ["Job Board", true]);
  assert.deepEqual(answered("How did you hear about us?", ["LinkedIn", "University job board", "Other Conference...", "Other..."]), ["Other...", true]);
  assert.equal(answered("How did you hear about us?", ["LinkedIn", "School Alumni Job Board or LinkedIn Group"]), undefined);
  assert.deepEqual(answered("How did you first hear about us?", ["Conference", "Other - Event", "Other - Job Site", "Other - Webinar"]), ["Other - Job Site", true]);
  assert.equal(answered("How did you first hear about us?", ["Conference", "Other - Event", "Other - Webinar"]), undefined);
  assert.deepEqual(answered("How did you hear about us?", ["LinkedIn", "Other (please specify)"]), ["Other (please specify)", true]);
  assert.equal(key("How did you hear about us?", ["LinkedIn", "Other"]), "");
});
test("a permit answer is used again only for the same question about the same country", () => {
  for (const label of ["Are you legally authorized to work in the United States?", "Are you authorized to work in the country for which you applied?", "Are you currently eligible to work legally in the United States of America?"]) assert.equal(key(label), "permit:authorized:US", label);
  assert.equal(key("Will you now or in the future require visa sponsorship to work in the US?"), "permit:sponsor-ever:US");
  assert.equal(key("Do you require visa sponsorship?"), "permit:sponsor-now:US");
  assert.equal(key("Are you authorized to work in the United Kingdom?"), "permit:authorized:GB");
  assert.equal(key("Are you authorized to work in the country for which you applied?", yes, { ...job, countries:[] }), "");
  const saved = { "permit:authorized:US":{ value:"Yes" } };
  assert.deepEqual(answered("Are you authorized to work in the country for which you applied?", yes, saved), ["Yes", true]);
  assert.equal(answered("Are you authorized to work in the country for which you applied?", yes, saved, { ...job, countries:["Canada"] }), undefined);
  for (const label of ["Are you legally authorized to work in the United States without sponsorship?", "Are you authorized to work in the US for any employer?", "Are you not authorized to work in the US?", "Are you authorized to work in the US or Canada?"]) assert.notEqual(key(label), "permit:authorized:US", label);
  // Never worked out from a résumé, and never handed to the AI.
  const asked = one("Are you authorized to work in the United States?", yes);
  assert.deepEqual([asked.settle, asked.draft], ["ask", false]);
});
test("answers about one job or one employer aren't kept", () => {
  for (const label of ["Are you open to relocation for this role?", "Why Figma?", "Do you have a Figma account?", "When could you join our team?", "If yes, please say more"]) assert.equal(key(label, null), "", label);
  assert.equal(key("What is your notice period?", null), "asked:what is your notice period");
  assert.equal(key("What are your salary expectations?", null), "pay:US:what are your salary expectations");
  assert.notEqual(key("What are your salary expectations?", null, { ...job, countries:["India"] }), key("What are your salary expectations?", null));
  assert.equal(one("Tell us about a project", null, {}, job, profile, { long:true }).key, "");
});
test("personal questions wait for their one choice", () => {
  const options = ["Woman", "Man", "Prefer not to disclose"], ask = saved => one("What gender do you identify as?", options, saved);
  assert.equal(ask({}).settle, "personal");
  assert.equal(ask({ "allow:personal":{ value:"decline" } }).answer.value, "Prefer not to disclose");
  assert.deepEqual([ask({ "allow:personal":{ value:"form" } }).answer, ask({ "allow:personal":{ value:"form" } }).settle], [undefined, "form"]);
  assert.equal(one("Pronouns", ["She/her", "He/him"], { "allow:personal":{ value:"decline" } }).answer, undefined, "there's no way to decline");
  assert.equal(ask({}).draft, false);
});
test("a privacy notice can be ticked, and giving up a right never is", () => {
  const saved = { "allow:notices":{ value:"yes" } }, box = (label, options, note) => one(label, options, saved, job, profile, { note });
  assert.deepEqual(box("Processing of Personal Data", ["Acknowledge/Confirm"]).answer, { value:"Acknowledge/Confirm", check:true });
  assert.equal(one("Please review our Candidate Privacy Policy", ["Acknowledge/Confirm"]).settle, "notice");
  // Being texted or kept on a list is a favour to them, not a privacy notice.
  for (const label of ["By selecting YES, I consent to receive recruiting SMS messages from Figma.", "I consent to Figma keeping my personal data for future job opportunities."]) {
    const { settle, answer } = box(label, yes, "See our Privacy Policy.");
    assert.deepEqual([settle, answer], ["ask", undefined], label);
  }
  for (const [label, options, note] of [["Have you read and do you agree to the Application Arbitration Agreement?", ["Yes"]], ["Please confirm receipt of the Privacy Notice and US Arbitration Agreement", ["Confirmed"]], ["I certify that the information I provided is accurate", yes],
    ["AI Policy for Interviewers", yes, "Please do not use any AI tools during the interview process. Please indicate Yes if you have read and agree."], ["I understand that Figma relies on my answers about sponsorship. Inaccurate answers may end employment.", ["I acknowledge and agree", "I do not agree"]]]) {
    const field = box(label, options, note);
    assert.deepEqual([field.answer, field.settle, field.draft], [undefined, "form", false], label);
  }
  assert.equal(box("Do you opt-in to receive WhatsApp messages from us?", yes).settle, "ask");
  assert.equal(box("I consent to the video interview process and handling of my personal information", ["I consent"]).answer, undefined);
});
test("a typed signature is left on the form, and never kept for the next one", () => {
  for (const label of ["Please Review the NDA and indicate your agreement by typing your full name below", "By typing your name, you certify that this application is true", "Electronic signature", "Enter your initials to acknowledge our policy"]) {
    const field = one(label, undefined, { ["asked:" + label.toLowerCase()]:"Mira Solberg" });
    assert.deepEqual([field.settle, field.key, field.answer, field.draft], ["form", "", undefined, false], label);
  }
  for (const label of ["What name do you go by?", "List your certifications and the name of who issued them", "Enter the name of your current manager"]) assert.equal(one(label).group, "", label);
});

test("only what a résumé could settle is offered to the AI", () => {
  for (const label of ["What are your salary expectations?", "What is your notice period?", "Are you at least 18 years of age?", "Are you a current government official?", "Are you open to relocating to Santa Clara, CA?", "LinkedIn Profile", "Please list any friends or family who currently work in our languages team", "Do you have a technical background?"]) assert.equal(one(label, null).draft, false, label);
  assert.equal(one("Do you have experience with design systems?", yes).draft, true);
  assert.equal(one("Why do you want to join us?", null, {}, job, profile, { long:true }).draft, true);
  const ruled = plan([question("Why us?", null, { long:true }), question("AI Policy for Application", yes)]);
  assert.equal(ruled[0].draft, false, "the employer has a rule about AI");
});
test("job lines give the right employer, or none", () => {
  const from = experience => { const { title, employer, current } = factsOf({ experience }); return [title, employer, current]; };
  assert.deepEqual(from("Senior Data Engineer, Stripe · Lisbon · Mar 2022 – Present"), ["Senior Data Engineer", "Stripe", true]);
  assert.deepEqual(from("Boston General Hospital, Staff Nurse, June 2014 – August 2023"), ["Staff Nurse", "Boston General Hospital", false]);
  assert.deepEqual(from("Goldman Sachs, London · 2019 – 2021"), ["", "", false]);
  assert.equal(answered("Current Company", null, {}, job, { ...profile, experience:"Staff Nurse, Mercy Hospital · 2014 – 2023" }), undefined, "they have no current job");
  assert.equal(factsOf({ education:"University of Massachusetts, Boston, MA · 2014" }).degree, "", "MA is a state here");
  assert.equal(optionFor("United States", ["Alabama", "Alaska"], true), undefined);
});
test("the page's own questions come out in its words and order", () => {
  const fields = readForm({ questions:[{ label:"Phone", required:true, fields:[{ name:"phone", type:"input_text" }] }, { label:"Why &amp; how? *", description:"&lt;p&gt;See &lt;a href=\"https://figma.com/a\"&gt;this&lt;/a&gt;&lt;/p&gt;".replaceAll("&lt;", "<").replaceAll("&gt;", ">"), fields:[{ name:"question_1", type:"textarea" }] }],
    location_questions:[{ required:true }], compliance:[{ questions:[{ label:"Race", fields:[{ name:"race", type:"multi_value_single_select", values:[] }] }] }], data_compliance:[{ type:"gdpr", demographic_data_consent_applies:true }], demographic_questions:{ questions:[{ id:7, label:"Survey", type:"multi_value_multi_select", answer_options:[] }] } });
  assert.deepEqual(fields.map(({ id }) => id), ["phone", "country", "candidate-location", "question_1", "hispanic_ethnicity", "race", "7", "gdpr_demographic_data_consent_given_1"]);
  assert.deepEqual([fields[3].label, fields[3].note, fields[3].links], ["Why & how?", "See this", [{ href:"https://figma.com/a", text:"this" }]]);
  assert.equal(groupOf(fields[7]), "notice");
  assert.equal(keyOf(fields[0], job), "");
});
test("a draft stands only if the résumé has the words", () => {
  const fields = plan([question("Do you have experience with Figma?", yes), question("Do you have experience in sales?", yes), question("Years of experience with React?"), question("Which tools have you worked with?", ["Figma", "Sketch"], { many:true }), question("Why us?", null, { long:true })]), resume = resumeText(profile);
  const reply = answers => "Sure!\n```json\n" + JSON.stringify({ answers }) + "\n```", read = (...answers) => readDrafts(reply(answers), fields, resume);
  assert.equal(read({ n:1, answer:"Yes", quote:"Redesigned booking in Figma" }).get(fields[0].id).value, "Yes");
  assert.equal(read({ n:1, answer:"Yes", quote:"ten years of Figma" }).size, 0, "the quote isn't there");
  assert.equal(read({ n:2, answer:"No", quote:"Redesigned booking in Figma" }).size, 0, "nothing proves a No");
  assert.equal(read({ n:1, answer:"Absolutely", quote:"Redesigned booking in Figma" }).size, 0, "it isn't a choice");
  assert.equal(read({ n:3, answer:"9", quote:"Figma, React" }).size, 0, "the number isn't there");
  assert.deepEqual(read({ n:4, answer:["Figma", "Sketch"], quote:"Figma, React" }).get(fields[3].id).value, ["Figma"]);
  assert.equal(read({ n:5, answer:"I cut booking time — by 35%." }).get(fields[4].id).value, "I cut booking time, by 35%.");
  assert.throws(() => readDrafts("I can't help with that", fields, resume), /unreadable/);
});
test("the AI is sent no name and no contact details", () => {
  const fields = plan([question("Mira, why us?", null, { long:true })]), { source } = draftRequest(fields, { content:"<p>Join us</p>" }, job, { ...profile, introduction:"Mira Solberg, mira@example.com, +1 202 555 0143, https://mira-solberg.example" });
  for (const secret of ["Mira", "Solberg", "example.com", "555 0143", "mira-solberg"]) assert.ok(!source.includes(secret), secret);
  assert.match(source, /Join us/);
});
test("numbers and quotations are checked against the résumé", () => {
  assert.deepEqual(unsupported("Cut time by 35% for 1200 clinics with 40 people", resumeText(profile)), ["40"]);
  assert.equal(quoted("I did not lead the migration", "lead the migration"), false);
});

test("the employer’s policy and question notes prevent even a request preview", () => {
  const why = question("Describe your experience", null, { long:true });
  for (const content of ["<p>Please do not use AI for your application.</p>", "AI-generated applications are prohibited."]) {
    const [field] = plan([why], {}, job, profile, { content });
    assert.equal(field.draft, false);
    assert.throws(() => draftRequest([field], { content }, job, profile), /own answers/);
  }
  for (const note of ["Describe your visa needs", "Enter your electronic signature", "Tell us your salary expectations", "What is your marital status?"]) {
    const field = one("Describe your experience", null, {}, job, profile, { long:true, note });
    assert.equal(field.draft, false, note);
  }
  const fields = plan([why, question("Do you need sponsorship?", yes)]);
  assert.deepEqual(fields.map(field => field.draft), [true, false]);
  assert.throws(() => draftRequest(fields, {}, job, profile), /own answers/);
  assert.throws(() => draftRequest([], {}, job, profile), /own answers/);
  assert.equal(readDrafts('{"answers":[null,{"n":2,"answer":"Yes","quote":"Figma, React"}]}', fields, resumeText(profile)).size, 0);
});

test("only a survey preference can travel between forms, never a personal answer or password", () => {
  const field = one("What is your gender?", ["Woman", "Man"], { "personal:gender":{ value:"Woman" } });
  assert.deepEqual([field.key, field.settle, field.answer], ["", "form", undefined]);
  assert.equal(key("Portfolio & Password", null), "");
  for (const note of ["Include your password", "Enter your electronic signature"]) {
    const field = one("Portfolio", null, { website:{ value:"https://example.test" } }, job, profile, { long:true, note });
    assert.deepEqual([field.settle, field.key, field.answer, field.draft], ["form", "", undefined, false], note);
  }
});

test("both writers use the exact edited text and sponsored drafts need no personal provider", async () => {
  const fields = plan([question("Why join?", null, { long:true })]);
  const original = draftRequest(fields, { content:"Job posting" }, job, profile);
  const source = original.source.replace("Northlight Health", "a health company");
  const review = { ...original, fields, source };
  const config = { provider:"openai", model:"example", key:"fictional-personal-key" };
  const result = JSON.stringify({ answers:[{ n:1, answer:"I improved the booking flow." }] });
  let calls = 0;
  const sponsored = async (kind, sent) => {
    calls++;
    assert.equal(kind, "Application answers");
    assert.equal(sent, source);
    assert.doesNotMatch(sent, /Northlight Health|fictional-personal-key|mira@example.com/);
    return result;
  };
  const hosted = await draftAnswers({ ...review, hosted:true }, profile, null, undefined, sponsored, assert.fail);
  assert.equal(hosted.get(fields[0].id).value, "I improved the booking flow.");
  const personal = await draftAnswers(review, profile, config, undefined, assert.fail, async (url, options) => {
    assert.equal(new URL(url).host, "api.openai.com");
    assert.equal(JSON.parse(options.body).messages[1].content, source);
    return { ok:true, json:async () => ({ choices:[{ finish_reason:"stop", message:{ content:result } }] }) };
  });
  assert.deepEqual(personal, hosted);
  await assert.rejects(draftAnswers({ ...review, hosted:true, source:" " }, profile, null, undefined, sponsored), /Review the questions/);
  await assert.rejects(draftAnswers({ ...review, hosted:true, fields:[] }, profile, null, undefined, sponsored), /Review the questions/);
  assert.equal(calls, 1);
});

test("a failed sponsored request leaves every answer untouched and never falls back to a personal account", async () => {
  const fields = plan([question("Why join?", null, { long:true })]), before = structuredClone(fields);
  const review = { ...draftRequest(fields, {}, job, profile), fields, hosted:true };
  const config = { provider:"openai", model:"example", key:"fictional-personal-key" };
  const signal = new AbortController().signal;
  let calls = 0;
  const unavailable = async (kind, source, received) => {
    calls++;
    assert.equal(received, signal);
    throw new Error("Free writing limit reached.");
  };
  await assert.rejects(draftAnswers(review, profile, config, signal, unavailable, assert.fail), /Free writing limit reached/);
  assert.equal(calls, 1);
  assert.deepEqual(fields, before);
});

test("a declined or ineligible attachment never reaches the browser add-on", async () => {
  const messages = [], orig = globalThis.chrome, reader = globalThis.FileReader;
  const board = { original:{ name:"private.pdf", type:"application/pdf", size:12 }, profile };
  const fields = [{ id:"resume", type:"file" }, { id:"email", label:"Email", answer:{ value:profile.email } }];
  try {
    globalThis.chrome = { runtime:{ sendMessage(id, message, reply) { messages.push(message); reply({ ok:true }); } } };
    globalThis.FileReader = class { readAsDataURL() { this.result = "data:application/pdf;base64,QUJD"; this.onload(); } };
    await openFilled(job, fields, board);
    assert.equal(messages[0].file, undefined);
    assert.equal(messages[0].fields[1].value, profile.email);
    await openFilled(job, fields, board, true);
    assert.deepEqual(messages[1].file, { name:"Mira-Solberg-Resume.pdf", type:"application/pdf", data:"QUJD" });
    await assert.rejects(openFilled(job, fields.slice(1), board, true), /couldn’t attach/);
    await assert.rejects(openFilled(job, fields, { ...board, original:null }, true), /couldn’t attach/);
    assert.equal(messages.length, 2);
    assert.equal(attachable({ name:"huge.pdf", size:8 * 1024 * 1024 }), false);
    assert.equal(attachable({ name:"details.json", size:100 }), false);
  } finally {
    if (orig === undefined) delete globalThis.chrome; else globalThis.chrome = orig;
    if (reader === undefined) delete globalThis.FileReader; else globalThis.FileReader = reader;
  }
});

test("the form must belong to the selected job before the applicant sees a preview", async () => {
  const original = globalThis.fetch, live = { id:"greenhouse:example:501" };
  try {
    const response = (body, status = 200) => async () => Response.json(body, { status });
    globalThis.fetch = response({ id:501, questions:[] });
    assert.deepEqual(await readPosting(live), { id:501, questions:[] });
    globalThis.fetch = response({ id:502, questions:[] });
    await assert.rejects(readPosting(live), /changed/);
    globalThis.fetch = response({}, 404);
    assert.equal(await readPosting(live), null);
  } finally { globalThis.fetch = original; }
});
