import test from "node:test";
import assert from "node:assert/strict";
import {buildIndex, profileGraph} from "../src/jobs/fit.js";
import {compose, emailSubject} from "../src/jobs/compose.js";
import {hiringContact, personalContact} from "../src/jobs/recruiting.js";
import {profileFromText} from "../src/jobs/resume.js";

const profile={full_name:"Dev Shah",email:"dev@example.org",phone:"+1 415 555 0134",goal:"Product Designer",
  skills:"Figma, Excel",projects:"Designed prototypes in Figma.\nReported budgets in Excel.\nPainted a wall.\nRetouched pictures.",
  education:"BA Design",awards:"Design award",certificates:"UX Diploma"};
const job={company:"Test",title:"Product Designer",description:"Use Figma.\nRequired skills\nPython\nNice to have\nSQL"};
const graph=profileGraph(profile);
const [role]=buildIndex([job])(profile,graph);

test("custom priorities affect ranking without becoming skill claims",()=>{
  const rank=buildIndex([{...job, description:job.description+"\nHealth products."},job]);
  const [a,b]=rank({...profile,priorities:"health, Python"});
  assert.ok(a.fit.score>b.fit.score);
  assert.deepEqual(a.fit.focus,["health","Python"]);
  assert.deepEqual(a.fit.missing,["Python"]);
  assert.deepEqual(a.fit.gaps.sort(),["Python","SQL"]);
  for(const kind of ["CV","Résumé","Cold email","X DM","Cover letter"]){
    const text=compose(profile,a,kind,graph);
    assert.doesNotMatch(text,/health|Python|SQL/i);
    assert.match(text,/Figma/);
  }
});
test("full CV retains the fourth example and both outputs preserve credentials and contact details",()=>{
  const short=compose(profile,role,"Résumé",graph);
  const full=compose(profile,role,"CV",graph);
  assert.match(full,/Retouched/);
  assert.doesNotMatch(short,/Retouched/);
  for(const doc of [short,full]) for(const term of [profile.email,profile.phone,profile.education,profile.awards,profile.certificates])assert.ok(doc.includes(term));
  assert.match(compose(profile,role,"Résumé",graph,{lead:"Retouched pictures."}),/Projects\n• Retouched/);
});
test("a different job or a chosen example changes the message, absent skills stay absent",()=>{
  const contact=personalContact({name:"Jaya Singh",email:"hiring@example.org",handle:"https://x.com/testing/"});
  const [other]=buildIndex([{...job,title:"Finance intern",description:"Excel and optional Java."}])(profile,graph);
  assert.match(compose(profile,role,"Cold email",graph,{contact}),/^Hi Jaya,\n/);
  assert.match(compose(profile,role,"Cold email",graph,{lead:"Reported budgets in Excel."}),/I reported budgets/);
  assert.match(emailSubject(profile,other),/Finance intern/);
  const dm=compose(profile,other,"X DM",graph,{contact});
  assert.match(dm,/budgets/);
  assert.doesNotMatch(dm,/Figma|Java|dev@example/);
  assert.ok(compose(profile,other,"X DM",graph,{contact:{name:"A".repeat(90)},lead:"Reported budgets in Excel."}).length<=280);
  assert.equal(contact.handle,"@testing");
  assert.throws(()=>personalContact({...contact,handle:"https://x.com/user/status/123"}));
  assert.throws(()=>personalContact({name:"",email:"",handle:""}));
});
test("contact extraction requires hiring context and isolates personal and team channels",()=>{
  for (const text of ["For accommodations email hiring@example.org", "Fraud report? Apply at jobs@example.org",
    "Follow our account on X: @other", "Reach out to privacy@example.org","Send your CV to support@example.org",
    "Do not email careers@example.org","Call Jane at jane@example.org"]) {
    const result=hiringContact({description:text});
    assert.equal(result.email,"");
    assert.equal(result.handle,"");
  }
  const person=hiringContact({description:"Recruiter: Jordan Lee · jordan@example.org\nDM @jordanroles on X.",url:"https://example.org/jobs"});
  assert.equal(person.name,"Jordan Lee");
  assert.equal(person.handle,"@jordanroles");
  assert.equal(person.email,"jordan@example.org");
  assert.equal(hiringContact({company:"Composio"}).handle,"");
  assert.equal(hiringContact({source:"composio",provider:"ashby"}).companyChannel,true);
});
test("only the résumé heading can supply a candidate's contact info",()=>{
  const p=profileFromText("Dev Shah\nDesigner\nme@example.org | +1 415 555 0134\nExperience\nReferences\nhr@example.org");
  assert.equal(p.email,"me@example.org");
  assert.equal(p.phone,"+1 415 555 0134");
  assert.equal(profileFromText("Dev Shah\nExperience\nHR hr@example.org").email,"");
});

test("drafts choose evidence by role, keep outcomes and omit unrelated work",()=>{
  const candidate={full_name:"Asha",experience:"Intern — Managed events.\nAnalyst — Example Ltd — Built SQL reports used by 40 teams.",skills:"SQL, Excel"};
  const finance={title:"Finance Data Analyst",company:"Docker",description:"SQL and Tableau"};
  for(const kind of ["Cover letter","Cold email","X DM"]){
    const draft=compose(candidate,finance,kind);
    assert.match(draft,/SQL reports used by 40 teams/);
    assert.match(draft,/At Example Ltd, I built/);
    assert.doesNotMatch(draft,/events|Tableau/);
  }
  // A résumé never hides a job. It leads each one with what this role asks for.
  for(const kind of ["Résumé","CV"]) {
    const draft=compose(candidate,finance,kind);
    assert.match(draft,/Intern\n• Managed events\./);
    assert.match(draft,/Analyst · Example Ltd\n• Built SQL reports/);
    assert.doesNotMatch(draft,/Tableau/);
  }
  const events=compose(candidate,{...finance,title:"Events coordinator",description:"Run events"},"Cold email");
  assert.match(events,/I managed events/);
  assert.doesNotMatch(events,/SQL/);
});

test("a pasted achievement stays with its dated employer",()=>{
  const candidate={full_name:"Asha",experience:"Intern | Example Inc | 2020–2021\nManaged events.\nAnalyst | Acme | 2022–2024\nBuilt SQL reports for 40 teams.",skills:"SQL"};
  const job={title:"Analyst",company:"Docker",description:"SQL"};
  for(const kind of ["Résumé","CV"]) {
    const draft=compose(candidate,job,kind,profileGraph(candidate));
    assert.match(draft,/Analyst \| Acme \| 2022–2024\n• Built SQL/);
    assert.match(draft,/Intern \| Example Inc \| 2020–2021\n• Managed events\./);
  }
});
