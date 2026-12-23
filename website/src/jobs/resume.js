import { detectedSkills } from "./fit.js";

// Only reviewed fields go into the matching profile. Keep the optional original separate.
function readResume(data) {
  const { skills } = data;
  const basics = data.basics || { name: data.n, summary: data.s, url: data.identity?.website_url,
    location: { city: data.identity?.city } };
  if (!basics || typeof basics.name !== "string" || !basics.name.trim()) {
    throw new Error("Choose a JSON Résumé file containing basics.name.");
  }
  const clean = value => typeof value === "string" ? value.trim() : "";
  const list = value => Array.isArray(value) ? value : [];
  const entries = (items, keys) => list(items).map(item => {
    if (typeof item === "string") return clean(item);
    const tech = ["s", "keywords", "skills", "stack", "tech", "technologies", "tools", "tech_stack"]
      .flatMap(key => [item?.[key]].flat()).flatMap(value => clean(value).split(",")).map(clean).filter(Boolean);
    terms.push(...tech);
    return [...keys.map(key => clean(item?.[key])), ...list(item?.highlights).map(clean),
      tech.join(", ")].filter(Boolean).join(" — ").replace(/\s+/g, " ");
  }).filter(Boolean).join("\n").slice(0, 4000);
  const terms = list(skills).flatMap(skill =>
    [clean(skill), skill?.name, skill?.n, ...(Array.isArray(skill?.keywords) ? skill.keywords : [])]).map(clean).filter(Boolean);
  return {
    full_name: clean(basics.name).slice(0, 100),
    email: clean(basics.email).slice(0, 254), phone: clean(basics.phone).slice(0, 40),
    priorities: clean(basics.priorities).slice(0, 160),
    years: /^\d{1,2}(?:\.5)?$/.test(String(basics.years).trim()) && Number(basics.years) <= 80
      ? String(Number(basics.years)) : "",
    goal: clean(basics.label).slice(0, 120),
    region: clean(basics.location?.city).slice(0, 120),
    workplace: ["Remote", "Hybrid", "On-site"].includes(basics.workplace) ? basics.workplace : "",
    projects: entries(data.projects, ["name", "title", "description", "impact", "startDate", "endDate"]),
    experience: entries(data.work || data.exp, ["role", "co", "period", "d", "position", "name", "company", "startDate", "endDate", "summary"]),
    education: entries(data.education, ["title", "degree", "school", "institution", "studyType", "area", "startDate", "endDate"]),
    certificates: entries(data.certificates || data.certifications || data.certs, ["title", "name", "issuer", "date"]),
    awards: entries(data.awards || data.achievements, ["title", "awarder", "date", "summary"]),
    skills: [...new Set(terms)].slice(0, 20).join(", ").slice(0, 500),
    introduction: clean(basics.summary).slice(0, 1800),
    portfolio: clean(basics.url).startsWith("https://") ? basics.url.slice(0, 500) : "",
  };
}

const headings = [
  ["introduction", /^(?:(?:professional|personal|career|executive) )?(?:summary|profile|objective|about me)$/i],
  ["skills", /^(?:(?:key|core|technical|professional|soft) )?(?:skills|competencies|technologies|tools|expertise|tech stack|skills & tools)$/i],
  ["projects", /^(?:(?:relevant|professional|work|personal|selected|key|technical|academic) )?projects?$/i],
  ["experience", /^(?:(?:relevant|professional|work|industry) )?(?:experience|employment|work history|employment history|internships)$/i],
  ["education", /^(?:education|qualifications|academic background)$/i],
  ["certificates", /^(?:certifications?|certificates?|licenses and certifications)$/i],
  ["awards", /^(?:awards|achievements|honou?rs|awards and achievements)$/i],
  ["other", /^(?:interests|languages|references|contact(?: details)?|publications|hobbies)$/i],
];
const contact = /@|https?:|www\.|linkedin\.com|github\.com|(?:\d[ ()+.-]*){9,}/i;
const role = /\b(?:engineer|developer|designer|analyst|accountant|scientist|consultant|specialist|manager|associate|executive|intern|director|writer|lead|architect|recruiter|marketer|researcher|coordinator|nurse|teacher|officer|strategist|editor|technician|administrator|representative|assistant|founder)\b/i;

export function profileFromText(text) {
  const sections = { header: [], introduction: [], projects: [], experience: [], education: [], awards: [], certificates: [], skills: [], other: [] };
  let section = "header";
  for (const raw of text.split(/[\r\n]+/)) {
    let line = raw.replace(/^[\s•●▪*–-]+/u, "").replace(/\s+/g, " ").trim();
    if (!line || /^(?:r[eé]sum[eé]|cv|curriculum vitae|page \d+(?: of \d+)?)$/i.test(line)) continue;
    const [label, ...rest] = line.split(":");
    const heading = headings.find(([, re]) => re.test(label.trim()));
    if (heading) {
      section = heading[0];
      line = rest.join(":").trim();
    }
    if (section === "header") {
      for (const part of line.split(/[|·]| [–—-] /)) {
        if (part.trim() && !contact.test(part)) sections.header.push(part.trim());
      }
    } else if (line && !contact.test(line)) sections[section].push(line);
  }
  const header = sections.header;
  // Only inspect the heading for the candidate's contact details, never
  // references or employer contacts embedded in the experience section.
  const contactBlock = text.split(/\r?\n/).slice(0, 7);
  const headingEnd = contactBlock.findIndex(line => headings.some(([,re]) => re.test(line.split(":")[0].trim())));
  const identity = contactBlock.slice(0, headingEnd < 0 ? 7 : headingEnd).join("\n");
  const name = header.slice(0, 4).find(line => /^[\p{L}\p{M} .’'-]{2,70}$/u.test(line) && line.split(" ").length <= 6 && !role.test(line)) || "";
  const title = header.find(line => line.length <= 75 && role.test(line)) ||
    sections.experience.slice(0, 3).find(line => line.length <= 55 && !/[|.,0-9]/.test(line) && role.test(line)) || "";
  const summary = sections.introduction.join(" ");
  const extra = header.filter(line => line !== name && line !== title && (line.length > 30 || !sections.projects.length && !sections.experience.length));
  const work = [...sections.experience, ...extra].join("\n");
  const listed = sections.skills.flatMap(line => line.split(/[,;|•·]/))
    .map(term => term.trim()).filter(term => term && term.length <= 45);
  const found = detectedSkills([summary, work, ...sections.projects, ...sections.skills].join("\n"));
  const unique = new Map();
  for (const skill of [...listed, ...found]) {
    const key = skill.toLowerCase();
    if (!unique.has(key)) unique.set(key, skill);
  }
  return {
    full_name: name, goal: title, skills: [...unique.values()].slice(0, 20).join(", ").slice(0, 500),
    email: identity.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] || "",
    phone: identity.match(/(?:^|[|·:\s])(\+?\d[\d( )-]{7,28}\d)(?=\s|[|·]|$)/)?.[1] || "",
    introduction: summary.slice(0, 1800), experience: work.slice(0, 4000),
    ...Object.fromEntries(["projects", "education", "certificates", "awards"].map(key => [key, sections[key].join("\n").slice(0, 4000)])),
    region: "", workplace: "", portfolio: "", years: "",
  };
}

export async function readFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  const json = ext === "json";
  if (!["pdf", "docx", "txt", "json"].includes(ext)) throw new Error("Choose a PDF, DOCX or plain text résumé.");
  if (file.size > (json ? 1 : 10) * 1024 * 1024) {
    throw new Error(json ? "Choose a JSON résumé smaller than 1 MB." : "Choose a résumé under 10 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain", json: "application/json" };
  const original = new File([bytes], "original-resume." + ext, { type: mime[ext] });
  let fields;
  if (json) {
    try {
      fields = readResume(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      throw new Error("Choose a JSON Résumé or JustHireMe profile with a name.");
    }
  } else {
    let text;
    try {
      if (ext === "pdf") text = await (await import("./pdf.js")).pdfText(bytes);
      else if (ext === "docx") text = (await import("./docx.js")).docxText(bytes);
      else text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (error) {
      if (error.name === "PasswordException") throw new Error("This PDF is locked. Choose an unlocked copy.");
      throw new Error("We couldn’t read that file. Try a Word document or a text-based PDF of up to 30 pages.");
    }
    if (!/\p{L}{2}/u.test(text)) throw new Error("No readable text found. For a scan, use a copy with selectable text.");
    fields = profileFromText(text.slice(0, 120000));
  }
  return { ...fields, original, format: ext };
}
