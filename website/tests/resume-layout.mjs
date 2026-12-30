import test from "node:test";
import assert from "node:assert/strict";
import { layOut } from "../src/jobs/pageLines.js";
import { profileFromLines, profileFromText, readFile, readSkills } from "../src/jobs/resume.js";
import { readEntries } from "../src/jobs/entries.js";

// A page as a PDF gives it: words, and where each one stands. `[x, y from the top, words, look]`.
const fonts = { plain:"Arial", bold:"Arial-Bold", italic:"Arial-Italic" };
function page(rows, height = 842) {
  const items = rows.map(([x, down, str, look = "plain", size = 10]) => ({ str, transform:[size, 0, 0, size, x, height - down], width:str.length * size * .5, height:size, fontName:look }));
  return { items, fonts, dots:[], drawn:"", width:595, height };
}
const profile = (...pages) => profileFromLines(layOut(pages));
const job = [[50, 130, "Payroll Officer", "bold"], [420, 130, "Jan 2021 - Present"], [50, 144, "Harbour Foods Ltd, Leeds", "italic"], [60, 158, "• Paid 300 people on time, every month"], [60, 172, "• Moved the timesheets off paper"]];
const top = [[50, 50, "Dana Whitcomb", "bold", 20], [50, 70, "dana@example.com | 07700 900123 | Leeds, UK"]];

test("birth dates, marital status and parents' names stay behind, with or without a colon", () => {
  const facts = [["Father's Name", "Shri Example"], ["Date of Birth", "07/02/1995"], ["Marital Status", "Unmarried"], ["Nationality", "Indian"]];
  const rows = [...top, [50, 110, "Experience", "bold", 13], ...job, [50, 210, "Personal Details", "bold", 13], ...facts.flatMap(([name, value], i) => [[50, 230 + i * 14, name], [180, 230 + i * 14, value]])];
  assert.doesNotMatch(JSON.stringify(profile(page(rows))), /Shri|1995|Unmarried|Indian/);
  assert.doesNotMatch(JSON.stringify(profileFromText("Dana Whitcomb\ndana@example.com\n\nEXPERIENCE\nPayroll Officer, Harbour Foods\nJan 2021 - Present\n- Paid 300 people\n\nPERSONAL DETAILS\nFather's Name: Shri Example\nMarital Status: Unmarried")), /Shri|Unmarried/);
});

test("labels pushed right against their values are one column, not two", () => {
  // Each label ends at the same edge, as in a Europass CV.
  const label = (down, name, value) => [[150 - name.length * 5, down, name], [162, down, value]];
  const rows = [[162, 50, "Dana Whitcomb", "bold", 20], ...label(80, "Email", "dana@example.com"), ...label(94, "Phone", "07700 900123"), [50, 120, "Languages", "bold", 13],
    ...label(140, "Hindi", "Read, write, speak"), ...label(154, "English", "Read, write"), ...label(168, "Maithili", "Speak"), [50, 190, "Personal Profile", "bold", 13],
    ...label(210, "Father's Name", "Shri Example"), ...label(224, "Marital Status", "Unmarried"), ...label(238, "Gender", "Female")];
  const read = profile(page(rows));
  assert.equal(read.skills, "Hindi, English, Maithili");
  assert.doesNotMatch(JSON.stringify(read), /Shri|Unmarried|Female/);
});

test("a heading in words nobody expects still starts a section when it looks like the others", () => {
  const rows = [...top, [50, 110, "Experience", "bold", 13], ...job, [50, 200, "Education", "bold", 13], [50, 216, "BA Accounting", "bold"], [420, 216, "2014 - 2017"], [50, 230, "University of Leeds"],
    [50, 260, "Bits and bobs", "bold", 13], [50, 276, "Sage 50, Excel, Xero, BrightPay"]];
  const read = profile(page(rows));
  assert.equal(readEntries(read.education, "education").length, 1);
  assert.doesNotMatch(read.education, /Bits|Sage/);
  assert.match(read.skills, /BrightPay/);
});

test("a start and an end on two lines of the margin are one stretch of time", () => {
  const rows = [...top, [50, 110, "Experience", "bold", 13], [50, 130, "05/2023"], [130, 130, "Harbour Foods Ltd"], [50, 144, "Present"], [130, 144, "Payroll Officer"], [140, 158, "• Paid 300 people on time"],
    [50, 180, "01/2020"], [130, 180, "Mill Street Dental"], [50, 194, "04/2023"], [130, 194, "Receptionist"], [140, 208, "• Ran the front desk"]];
  const { experience } = profile(page(rows));
  assert.match(experience, /May 2023 – Present/);
  assert.match(experience, /Jan 2020 – Apr 2023/);
  // Prizes in a list each have a year of their own.
  assert.match(profile(page([...top, [50, 110, "Experience", "bold", 13], ...job, [50, 200, "Awards", "bold", 13], [50, 216, "2024"], [130, 216, "Regional prize"], [50, 230, "2023"], [130, 230, "Club medal"]])).awards, /2024[\s\S]*2023/);
});

test("a dot on a timeline is no bullet, and a form's labels are not its answers", () => {
  const timeline = profile(page([...top, [50, 110, "Experience", "bold", 13], [58, 130, "• 2022 – 2024"], [58, 144, "Payroll Officer", "bold"], [58, 158, "Harbour Foods Ltd"], [69, 172, "• Paid 300 people on time"],
    [58, 192, "• 2019 – 2022"], [58, 206, "Receptionist", "bold"], [58, 220, "Mill Street Dental"], [69, 234, "• Ran the front desk"]]));
  assert.deepEqual(readEntries(timeline.experience).map(entry => [entry.heading, entry.points]), [["Payroll Officer · Harbour Foods Ltd · 2022 – 2024", ["Paid 300 people on time"]], ["Receptionist · Mill Street Dental · 2019 – 2022", ["Ran the front desk"]]]);
  const answer = (down, name, value) => [[56, down, name], [180, down, value]];
  const form = profile(page([...top, [50, 110, "Experience", "bold", 13], ...answer(130, "Period:", "11/2022 - current"), ...answer(144, "Position held:", "Payroll Officer"), ...answer(158, "Employer:", "Harbour Foods Ltd"), ...answer(172, "Location:", "Leeds"), [78, 186, "• Paid 300 people on time"]]));
  assert.equal(form.experience, "Payroll Officer · Harbour Foods Ltd, Leeds · Nov 2022 – Present\n• Paid 300 people on time");
});

test("a colleague's address inside a job is not the person's own", () => {
  const read = profile(page([[50, 50, "Dana Whitcomb", "bold", 20], [50, 70, "Leeds, UK"], [50, 110, "Experience", "bold", 13], ...job, [60, 186, "• Reported to sam.okoro@example.org"]]));
  assert.equal(read.email, "");
});

test("contact details at the foot of a page are read, and don't end up in the last section", () => {
  const read = profile(page([[50, 50, "Dana Whitcomb", "bold", 20], [50, 110, "Experience", "bold", 13], ...job, [50, 200, "Skills", "bold", 13], [50, 216, "Sage 50, Excel"], [200, 800, "dana@example.com"], [200, 812, "+44 7700 900123"]]));
  assert.deepEqual([read.email, read.phone, read.skills], ["dana@example.com", "+44 7700 900123", "Sage 50, Excel"]);
});

test("where someone lives is kept in their own words", () => {
  const lives = text => profileFromText("Dana Whitcomb\n" + text + "\n\nEXPERIENCE\nPayroll Officer, Harbour Foods\nJan 2021 - Present\n- Paid 300 people").region;
  assert.equal(lives("dana@example.com | Stockport, Greater Manchester"), "Stockport, Greater Manchester");
  assert.equal(lives("dana@example.com | Porto Alegre – RS"), "Porto Alegre – RS");
  assert.equal(lives("dana@example.com | GRA Phase 2, Port Harcourt, Rivers State"), "GRA Phase 2, Port Harcourt, Rivers State");
});

test("a file that can't be read says what to do next", async () => {
  const file = (name, bytes = "x") => new File([bytes], name);
  await assert.rejects(readFile(file("cv.doc")), /save it as a PDF or Word/);
  await assert.rejects(readFile(file("cv.jpg")), /picture/);
  await assert.rejects(readFile(file("cv.pdf", "")), /empty/);
  await assert.rejects(readFile(file("cv.docx", "not a zip")), /damaged/);
  await assert.rejects(readFile(file("cv.txt", "hi")), /almost no text/);
  await assert.rejects(readFile(file("cv.exe")), /Choose a PDF/);
});

test("a student who heads their education 'Study' keeps it, and it never becomes the job they want", () => {
  const read = profileFromText("Dana Whitcomb\ndana@example.com\n\nSTUDY\nBachelor of Biomedical Science, Deakin University\n2025 - 2027\n\nWORK\nPharmacy Assistant, Harbour Pharmacy\nJan 2024 - Present\n- Served customers");
  assert.match(read.education, /^Bachelor of Biomedical Science · Deakin University/);
  assert.equal(read.goal, "Pharmacy Assistant");
});

// Headings of jobs held one after another, as the profile keeps them.
const jobs = (...headings) => profileFromText("Mara Quill\nmara@example.com\n\nExperience\n" + headings.map((heading, i) => heading + " | " + ["Jun 2024 - Present", "Jun 2022 - May 2024", "Jan 2020 - May 2022"][i] + "\n• Looked after the evening service").join("\n"))
  .experience.split("\n").filter(line => line && !line.startsWith("•")).map(line => line.replace(/ · [^·]*$/, ""));
test("a slash between a job and its employer sets them apart", () => {
  assert.deepEqual(jobs("Platform Engineer / tallyfern.ai", "Data Engineer (Contract) / Private client (consumer app, UK)", "Web Developer (Freelance) / Private clients"),
    ["Platform Engineer · tallyfern.ai", "Data Engineer (Contract) · Private client (consumer app, UK)", "Web Developer (Freelance) · Private clients"]);
  assert.deepEqual(jobs("Barista / Copper Kettle, Leeds"), ["Barista · Copper Kettle, Leeds"]);
  assert.deepEqual(jobs("Engineer / Tallyfern", "UX / UI Designer / Orrin", "Developer / Copper Kettle, Leeds"), ["Engineer · Tallyfern", "UX / UI Designer · Orrin", "Developer · Copper Kettle, Leeds"]);
});
test("a slash that belongs to the title stays in it", () => {
  assert.deepEqual(jobs("UX / UI Designer, Orrin, Leeds", "UX / UI Designer, Tallyfern, Leeds"), ["UX / UI Designer · Orrin, Leeds", "UX / UI Designer · Tallyfern, Leeds"]);
  assert.deepEqual(jobs("Nurse / Midwife", "Nurse / Carer"), ["Nurse / Midwife", "Nurse / Carer"]);
  assert.deepEqual(jobs("Barista / Bookseller | Copper Kettle", "Working Foreman / Joinery | Orrin Ltd"), ["Barista / Bookseller · Copper Kettle", "Working Foreman / Joinery · Orrin Ltd"]);
  assert.deepEqual(jobs("Sales / Marketing Manager at Orrin", "Sales / Marketing Executive at Tallyfern"), ["Sales / Marketing Manager · Orrin", "Sales / Marketing Executive · Tallyfern"]);
  assert.deepEqual(jobs("Barista / Bookseller"), ["Barista / Bookseller"]);
});
test("a school, its dates and a grade between slashes are one entry", () => {
  const read = text => profileFromText("Mara Quill\nmara@example.com\n\nEducation\n" + text).education;
  assert.equal(read("Bachelor of Science (B.Sc), Physics & Maths\nHarrowmere University, Leeds / 2023 - 2027 (expected) / CGPA: 8.1\n• Won the Harrow prize"),
    "Bachelor of Science (B.Sc), Physics & Maths · Harrowmere University, Leeds · 2023 – 2027\n• CGPA: 8.1\n• Won the Harrow prize");
  assert.equal(read("BSc Physics\nHarrowmere University\nExpected May 2027"), "BSc Physics · Harrowmere University · May 2027");
});
test("projects that all name what they were keep the name apart", () => {
  const read = text => profileFromText("Mara Quill\nmara@example.com\n\nProjects\n" + text).projects;
  assert.equal(read("Pondwatch / Creator / Open source | Rust\n• Built a map of ponds\nLanternbox / Solo build | Go\n• Built a lamp timer"),
    "Pondwatch · Creator · Open source · Rust\n• Built a map of ponds\n\nLanternbox · Solo build · Go\n• Built a lamp timer");
  assert.match(read("Check-in / check-out app | Rust\n• Built a desk for a hostel"), /^Check-in \/ check-out app · Rust/);
});
test("a skill that ends like a level keeps its whole name", () => {
  assert.deepEqual(readSkills(["machine learning, React Native, Visual Basic, Palo Alto, e-learning, Kotlin native, Excel basics, Python advanced, Rust - learning, Spanish: native"]),
    ["machine learning", "React Native", "Visual Basic", "Palo Alto", "e-learning", "Kotlin", "Excel", "Python", "Rust", "Spanish"]);
});
