import assert from "node:assert/strict";
import { test } from "node:test";
import { withFacts } from "../src/jobs/facts.js";
import { buildIndex, reader } from "../src/jobs/fit.js";
import { gist, merge, reasonFor } from "../src/jobs/gist.js";
import { personOf } from "../src/jobs/person.js";
import { yearsOf } from "../src/jobs/entries.js";
import { bestFor } from "../src/jobs/rows.js";

const now = Date.parse("2026-12-30T20:00:00Z");
const post = (id, title, description, more) => ({ id, company:id, title, description, location:"Bengaluru, India",
  workplace:"Hybrid", posted:"2026-12-23T00:00:00Z", is_open:true, ...more });
const score = (jobs, profile) => buildIndex(jobs, now)(profile).sort((a, b) => b.fit.score - a.fit.score);
const byId = jobs => Object.fromEntries(jobs.map(job => [job.id, job.fit]));
const picks = jobs => bestFor(merge(jobs), "").best.map(({ job }) => job.id);

function inBothFormats(jobs, profile, check) {
  const full = score(jobs, profile), compact = withFacts({ jobs }, reader(now)).jobs.map(job => ({ ...job, description:"" }));
  const brief = score(compact, profile);
  const relevant = rows => rows.map(({ id, matches, fit }) => ({ id, matches, score:fit.score, band:fit.band, concerns:fit.concerns,
    checks:fit.checks, proof:fit.proof, minimum:fit.requirement?.minimum, level:fit.sameLevel, workplace:fit.workplace,
    goal:fit.matchedGoal, role:fit.roleMatch, scopedYears:fit.scopedYears }));
  assert.deepEqual(relevant(brief), relevant(full));
  check(full);
  check(brief);
}

test("a named senior product role leads, with useful product roles available when none is exact", () => {
  const profile = { goal:"Senior Product Manager", region:"Bengaluru", years:"7", skills:"SQL, Excel",
    experience:"Built product dashboards with SQL and Excel." };
  const asks = minimum => `Requirements\n${minimum}+ years of experience.\nSQL and Excel are required.`;
  const jobs = [post("earlier-rung", "Product Manager I", asks(4)), post("named", "Sr. Product Manager – Payments", asks(6)),
    post("more-years", "Senior Product Manager", asks(11)),
    post("wrong-city", "Senior Product Manager", asks(6), { location:"Mumbai, India" }),
    post("other-role", "Senior Program Manager", asks(6))];
  inBothFormats(jobs, { ...profile, move:"no" }, rows => {
    const fit = byId(rows);
    assert.equal(picks(rows)[0], "named");
    assert.ok(picks(rows).includes("earlier-rung"));
    assert.equal(fit.named.sameLevel, true);
    assert.equal(fit["earlier-rung"].sameLevel, false);
    assert.ok(!rows.find(job => job.id === "earlier-rung").matches.includes(profile.goal));
    assert.ok(fit["more-years"].score < 3);
    assert.ok(fit["more-years"].concerns.includes("Posting mentions 11 years of experience"));
    assert.ok(!picks(rows).includes("wrong-city"));
  });
  inBothFormats(jobs.filter(job => job.id !== "named"), { ...profile, move:"no" }, rows => {
    assert.equal(picks(rows)[0], "earlier-rung");
    assert.notEqual(byId(rows)["earlier-rung"].band, "direct");
  });
});

test("a department or neighboring occupation does not supply a Product Manager title claim", () => {
  const goal = "Senior Product Manager";
  const profile = { goal, region:"Bengaluru", years:"7", projects:"Built product dashboards with SQL and Excel." };
  const description = "Requirements\n5 years of experience.\nSQL and Excel are required.";
  const jobs = [post("growth", "Senior Product Manager, Growth", description), post("payroll", "Senior Product Manager (Payroll)", description),
    post("department", "Senior Program Manager, Product Operations", description), post("program", "Senior Program Manager, Product", description),
    post("marketing", "Senior Product Marketing Manager", description), post("design", "Senior Product Design Manager", description),
    post("engineering", "Senior Product Engineering Manager", description), post("events", "Sr. Executive Events Manager, Product Advisory Boards", description),
    post("finance", "Manager/Senior Manager, Product Finance", description), post("support", "Senior Product Support Manager, Communication Safety", description),
    post("assistant", "Senior Executive Assistant to the Product Manager", description)];
  inBothFormats(jobs, profile, rows => {
    const fit = byId(rows);
    for (const id of ["growth", "payroll"]) {
      assert.equal(fit[id].matchedGoal, goal, id);
      assert.equal(fit[id].band, "direct", id);
    }
    for (const id of ["department", "program", "marketing", "design", "engineering", "events", "finance", "support", "assistant"]) {
      assert.equal(fit[id].matchedGoal, undefined, id);
      assert.notEqual(fit[id].band, "direct", id);
      assert.deepEqual(fit[id].proof, fit.growth.proof, id);
    }
    assert.ok(picks(rows).includes("department"));
  });
});

test("entry and internship targets give priority to requirements a new starter meets", () => {
  const relevant = "\nExcel is required.";
  const eligible = "Requirements\n0–1 years of experience." + relevant;
  const minimum = years => `Requirements\n${years}+ years of experience.` + relevant;
  const profile = { region:"Bengaluru", years:0, skills:"Excel", projects:"Prepared budget dashboards in Excel." };
  const entry = [post("junior", "Junior Financial Analyst", eligible),
    post("contradictory", "Entry-Level Financial Analyst", minimum(5)),
    post("short", "Junior Financial Analyst", minimum(1)),
    post("unlabelled", "Financial Analyst", "Requirements" + relevant)];
  inBothFormats(entry, { ...profile, goal:"Entry-Level Financial Analyst" }, rows => {
    const fit = byId(rows);
    assert.equal(picks(rows)[0], "junior");
    assert.ok(fit.short.score < 4);
    assert.equal(fit.short.band, "review");
    assert.ok(fit.short.concerns.includes("Posting mentions 1 year of experience"));
    assert.ok(fit.contradictory.score < 3);
    assert.ok(picks(rows).includes("unlabelled"));
  });
  const internship = [post("intern", "Financial Analyst Intern", eligible),
    post("more-experience", "Financial Analyst Intern", minimum(1)),
    post("first-job", "Junior Financial Analyst", eligible)];
  inBothFormats(internship, { ...profile, goal:"Financial Analyst Internship" }, rows => {
    const fit = byId(rows);
    assert.equal(picks(rows)[0], "intern");
    assert.ok(!fit.intern.concerns.some(concern => /internship/.test(concern)));
    assert.ok(fit["more-experience"].score < 4);
    assert.ok(fit["more-experience"].concerns.includes("Posting mentions 1 year of experience"));
    assert.ok(picks(rows).includes("first-job"));
  });
});

test("an explicit junior target is meaningful when changing careers", () => {
  const profile = { goal:"Junior Financial Analyst", region:"Bengaluru", years:"8", projects:"Forecast expenses in Excel." };
  const jobs = [post("junior", "Junior Financial Analyst", "Requirements\n1 year of experience.\nExcel is required."),
    post("higher", "Senior Financial Analyst", "Requirements\nExcel is required.")];
  inBothFormats(jobs, profile, rows => {
    assert.equal(picks(rows)[0], "junior");
    assert.equal(byId(rows).junior.sameLevel, true);
    assert.ok(!byId(rows).junior.concerns.includes("This is an early-career opening"));
  });
});

test("multiple levels and academic titles do not imply a single career preference", () => {
  const target = goal => personOf({ goal }, new Date(now)).target;
  assert.equal(target("Senior Data Analyst / Junior Data Engineer"), "");
  assert.equal(target("Graduate Researcher"), "");
  assert.equal(target("PhD Research Intern"), "intern");
});

const finance = "Requirements\nSQL and Excel are required.";
const analyst = { region:"Bengaluru", projects:"Built budget forecasts with SQL and Excel." };
const financeJobs = [post("senior", "Senior Financial Analyst", finance),
  post("intern", "Financial Analyst Intern", finance), post("junior", "Junior Financial Analyst", finance),
  post("short", "Junior Financial Analyst", finance + "\n1 year of experience.")];

for (const [separator, years] of [[" / ", 0], [" or ", 8]]) {
  test(`junior and internship alternatives both stay selectable with ${years} years`, () => {
    const goal = ["Financial Analyst Internship", "Junior Financial Analyst"].join(separator);
    inBothFormats(financeJobs, { ...analyst, goal, years }, rows => {
      const fit = byId(rows);
      assert.ok(picks(rows).slice(0, 2).includes("intern"));
      assert.ok(picks(rows).slice(0, 2).includes("junior"));
      assert.equal(fit.intern.matchedGoal, "Financial Analyst Internship");
      assert.equal(fit.junior.matchedGoal, "Junior Financial Analyst");
      assert.ok(!fit.junior.concerns.some(concern => /internship/.test(concern)));
      assert.ok(!rows.some(job => job.matches.includes(goal)));
      assert.equal(fit.senior.matchedGoal, undefined);
      assert.notEqual(fit.senior.band, "direct");
      if (years === 0) {
        assert.ok(fit.short.score < 4);
        assert.ok(fit.short.concerns.includes("Posting mentions 1 year of experience"));
      }
    });
  });
}

test("comma-separated targets keep both levels and only explain the one supported by the job", () => {
  const goal = "Senior Financial Analyst, Junior Financial Analyst";
  inBothFormats(financeJobs, { ...analyst, goal, years:8 }, rows => {
    const fit = byId(rows);
    assert.equal(fit.senior.band, "direct");
    assert.equal(fit.junior.band, "direct");
    assert.equal(fit.senior.matchedGoal, "Senior Financial Analyst");
    assert.equal(fit.junior.matchedGoal, "Junior Financial Analyst");
    assert.equal(fit.intern.roleMatch, false);
    assert.ok(!rows.some(job => job.matches.includes(goal)));
  });
});

test("early-career job titles remain eligible for a career changer on saved compact facts", () => {
  const goal = "Early Career Financial Analyst";
  const jobs = [post("senior", "Senior Financial Analyst", finance), post("early-career", goal, finance),
    post("contradictory", goal, finance + "\n12 years of experience.")];
  inBothFormats(jobs, { ...analyst, goal, years:9 }, rows => {
    const fit = byId(rows);
    assert.equal(picks(rows)[0], "early-career");
    assert.equal(fit["early-career"].matchedGoal, goal);
    assert.equal(fit["early-career"].sameLevel, true);
    assert.equal(fit.senior.matchedGoal, undefined);
    assert.ok(fit.contradictory.score < 3);
  });
});

test("a level attaches to its own occupation", () => {
  const jobs = [post("accountant", "Senior Accountant", finance), ...financeJobs];
  inBothFormats(jobs, { ...analyst, goal:"Senior Financial Analyst / Junior Accountant", years:8 }, rows => {
    const fit = byId(rows);
    assert.equal(fit.accountant.roleMatch, false);
    assert.equal(fit.junior.roleMatch, false);
    assert.equal(fit.senior.matchedGoal, "Senior Financial Analyst");
    assert.equal(fit.accountant.matchedGoal, undefined);
    assert.equal(fit.junior.matchedGoal, undefined);
  });
});

test("a level alone supplies no role evidence", () => {
  const profile = { ...analyst, goal:"Senior", years:8, experience:"Senior Financial Analyst · Example · 2020 – Present" };
  inBothFormats(financeJobs, profile, rows => {
    assert.ok(picks(rows).includes("senior"));
    assert.equal(byId(rows).senior.roleMatch, false);
    assert.equal(byId(rows).senior.matchedGoal, undefined);
    assert.equal(byId(rows).senior.sameLevel, false);
    assert.ok(!rows.some(job => job.matches.includes(profile.goal)));
  });
});

test("a second goal cannot lend unrelated years to the first goal", () => {
  const experience = "Senior Product Manager · Example · Jan 2018 – Present";
  const profile = { ...analyst, experience, years:String(yearsOf([experience], new Date(now))), skills:"Accounting" };
  const jobs = [post("accounting", "Senior Accountant", finance + "\n5 years of experience in accounting."),
    post("product", "Senior Product Manager", finance + "\n5 years of experience in product management.")];
  const only = score(jobs, { ...profile, goal:"Senior Accountant" });
  inBothFormats(jobs, { ...profile, goal:"Senior Accountant / Senior Product Manager" }, rows => {
    const fit = byId(rows), accounting = rows.find(job => job.id === "accounting");
    assert.equal(fit.product.band, "direct");
    assert.equal(fit.product.matchedGoal, "Senior Product Manager");
    assert.ok(fit.accounting.score < 3);
    assert.equal(fit.accounting.score, byId(only).accounting.score);
    assert.equal(fit.accounting.sameLevel, false);
    assert.ok(fit.accounting.concerns.includes("Posting mentions 5 years of experience"));
    assert.ok(gist(accounting, profile).watch.includes("They ask for 5 years"));
  });
});

for (const title of ["Backend Engineer", "Frontend Developer", "Senior Full Stack Developer", "SDE II"]) {
  test(`${title} experience counts toward a software engineering goal`, () => {
    const experience = `${title} · Example · Jan 2018 – Present\n• Built and maintained services in Java and SQL.`;
    const software = "Senior Software Engineer", accounting = "Senior Accountant";
    const description = "Requirements\n5 years of experience.\nJava and SQL are required.";
    const jobs = [post("software", software, description), post("accounting", accounting, description)];
    const profile = { goal:`${software} / ${accounting}`, experience, region:"Bengaluru", skills:"Java, SQL" };
    const person = personOf(profile, new Date(now));
    assert.equal(person.years, 9);
    assert.equal(person.stage, 3);
    inBothFormats(jobs, profile, rows => {
      const fit = byId(rows);
      assert.equal(picks(rows)[0], "software");
      assert.equal(fit.software.band, "direct");
      assert.equal(fit.software.matchedGoal, software);
      assert.equal(fit.software.sameLevel, true);
      assert.deepEqual(fit.software.concerns, []);
      assert.ok(fit.accounting.score < 3);
      assert.equal(fit.accounting.sameLevel, false);
      assert.ok(fit.accounting.concerns.includes("Posting mentions 5 years of experience"));
    });
  });
}

test("goal estimates use related current work, while the profile keeps its overall stage", () => {
  const goal = "Software Engineer / Accountant", experience = "Senior Full Stack Developer · Example · Jan 2018 – Present";
  const person = personOf({ goal, experience }, new Date(now));
  assert.equal(person.stage, 3);
  assert.deepEqual(person.goals.map(role => role.experience), [{ years:9, stage:3 }, { years:1, stage:1 }]);
});

test("scoped history preserves the unknown occupation and expressly stated years fallbacks", () => {
  const profile = { ...analyst, goal:"Senior Software Engineer / Senior Accountant", experience:"Advisor · Example · Jan 2018 – Present" };
  const jobs = [post("software", "Senior Software Engineer", finance + "\n5 years of experience."),
    post("accounting", "Senior Accountant", finance + "\n5 years of experience.")];
  for (const candidate of [profile, { ...profile, years:"6" }]) {
    inBothFormats(jobs, candidate, rows => {
      const fit = byId(rows);
      assert.equal(fit.software.band, "direct");
      assert.equal(fit.accounting.band, "direct");
      assert.deepEqual(fit.software.concerns, []);
      assert.deepEqual(fit.accounting.concerns, []);
    });
  }
  const explicit = personOf({ ...profile, years:"6" }, new Date(now));
  assert.equal(explicit.years, 6);
  assert.ok(explicit.goals.every(role => !role.experience));
});

test("shared tools and a related occupation are not evidence of the requested title", () => {
  const goal = "Senior Financial Analyst";
  const jobs = [post("accountant", "Senior Accountant", finance), post("analyst", goal, finance),
    post("department", "Senior Accountant, Financial Analyst Support", finance)];
  inBothFormats(jobs, { ...analyst, goal, years:8 }, rows => {
    const fit = byId(rows);
    assert.equal(fit.analyst.band, "direct");
    assert.equal(fit.analyst.matchedGoal, goal);
    for (const id of ["accountant", "department"]) {
      assert.ok(picks(rows).includes(id));
      assert.equal(fit[id].band, "review");
      assert.equal(fit[id].matchedGoal, undefined);
      assert.deepEqual(fit[id].proof, fit.analyst.proof);
    }
  });
});

test("established title aliases still supply evidence", () => {
  const profile = { ...analyst, goal:"Frontend Developer", years:3 };
  const jobs = [post("alias", "Software Engineer, Front-End", finance), post("flat", "Software Engineer Frontend, India", finance),
    post("specialism", "Front-End Software Engineer", finance), post("adjacent", "Backend Developer", finance),
    post("department", "Quality Engineer, Front-End", finance)];
  inBothFormats(jobs, profile, rows => {
    const fit = byId(rows);
    for (const id of ["alias", "flat", "specialism"]) {
      assert.equal(fit[id].matchedGoal, profile.goal, id);
      assert.equal(fit[id].band, "direct", id);
    }
    for (const id of ["adjacent", "department"]) assert.equal(fit[id].matchedGoal, undefined, id);
  });
});

test("remote work is supported by the listing and the allowed location", () => {
  const example = "Built dashboards using SQL and Tableau.", profile = { goal:"Data Analyst", years:"2", region:"Bengaluru",
    workplace:"Remote", skills:"SQL, Tableau", experience:example };
  const description = "Requirements\n2 years of experience.\nSQL and Tableau are required.";
  const jobs = [post("unknown", "Data Analyst", description, { workplace:"Not listed" }),
    post("local-remote", "Data Analyst", description, { location:"India", workplace:"Remote" }),
    post("office", "Data Analyst", description, { workplace:"On-site" }),
    post("restricted", "Data Analyst", description + "\nMust reside in the United States.", { location:"Worldwide", workplace:"Remote" })];
  inBothFormats(jobs, profile, rows => {
    assert.deepEqual(picks(rows), ["local-remote", "unknown"]);
    const fit = byId(rows);
    assert.ok(fit["local-remote"].score > fit.unknown.score);
    assert.equal(fit["local-remote"].workplace, true);
    assert.equal(fit.unknown.workplace, false);
    assert.equal(fit.unknown.band, "review");
    assert.equal(fit.restricted.band, "conflict");
    assert.deepEqual(fit.restricted.concerns, ["Remote work restricted to US"]);
    assert.ok(gist(rows.find(job => job.id === "unknown"), profile).watch.includes("Check the working arrangement. It isn’t listed."));
    assert.equal(reasonFor(fit["local-remote"]).line, example);
  });
});
