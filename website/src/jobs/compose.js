import { detectedSkills, profileGraph, sections } from "./fit.js";
import { analyzePosting } from "./requirements.js";
import { mentions } from "./terms.js";
import { headingParts, hasRole, isNote, namesJob, saysAction, unmark } from "./entries.js";
import { orgWord } from "./history.js";
import { isLanguage } from "./languages.js";
import { readPlaces } from "./places.js";

// "Senior Engineer (Remote - US) [CONTRACT]" reads badly inside a sentence.
export const plainTitle = title => {
  const text = title.replace(/^\s*\[[^\]]*\]\s*/, "")
    .replace(/\s*[([](?=[^)\]]*(?:remote|hybrid|on-?site|contract|full[- ]time|part[- ]time|temporary|m\/f|f\/m|w\/m|all genders|\bid\b|#|\d{4,}))[^)\]]*[)\]]/gi, "")
    .replace(/\s+[-–—|]\s+(?:fully )?(?:remote|hybrid|on-?site)\b.*$/i, "").replace(/\s+/g, " ").trim() || title.trim();
  return /\bcontract\b/i.test(title) && !/\bcontract\b/i.test(text) ? "contract " + text : text;
};
export const emailSubject = (profile, role) => [plainTitle(role.title) + " at " + role.company, profile.full_name].filter(Boolean).join(" — ");

const unique = rows => [...new Map(rows.filter(Boolean).map(s => [s.toLowerCase(), s])).values()];
const sentence = text => text && text.trim().replace(/([^.!?])$/, "$1.");
const paragraphs = lines => lines.filter(Boolean).join("\n\n");
const listing = names => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);
const isWork = kind => kind === "experience" || kind === "projects";
const stop = new Set("about across also and are based both build building candidate company experience from have into more other responsible role skills team teams that their this through using what where will with work working years your".split(" "));
function words(text) {
  return new Set((text.toLowerCase().match(/\p{L}[\p{L}\d]{3,}/gu) || []).filter(word => !stop.has(word)));
}

// Score every point of the profile against one job: skills the posting asks
// for, words shared with its title and duties, and a result.
function rankUnits(profile, role, graph, lead) {
  const order = new Map(role.fit?.evidence?.map((id, i) => [id, i]));
  const units = graph.nodes.filter(node => sections[node.kind])
    .flatMap((node, entry) => node.units.map(unit => ({ ...unit, kind:node.kind, node, entry })));
  const title = words(role.title), posting = words(role.description || "");
  const skills = unique([...(role.matches || []), ...(profile.skills || "").split(",").map(s => s.trim())
    .filter(s => mentions(role.description || "", s) || mentions(role.title, s))]);
  return units.map((unit, index) => {
    const terms = [...words(unit.text)];
    const overlap = terms.filter(term => posting.has(term)).length;
    const titleHits = terms.filter(term => title.has(term)).length;
    const matches = role.fit ? role.fit.proof.filter(item => item.unit === unit.id).map(item => item.skill) : skills.filter(s => mentions(unit.text, s));
    // Proof names the best example of a skill. Others showing it still count.
    const shown = role.fit ? skills.filter(s => !matches.includes(s) && mentions(unit.text, s)) : [];
    const chosen = !!lead && unit.text === lead;
    const relevant = chosen || matches.length > 0 || shown.length > 0 || titleHits > 0 || overlap >= 2;
    const outcome = /[$€£₹]\s?\d|\b\d+(?:[.,]\d+)*(?:\s?%|x\b|\+|[km]\b|\s+(?:\p{L}+\s)?(?:users|people|teams|hours|days|minutes|weeks|customers|clients|developers|engineers|requests|patients|accounts|sites|deals|tickets|drivers|students|stores|orders)\b)/iu.test(unit.text);
    // An internship is worth telling, but not ahead of a job.
    const early = /\b(?:intern(?:ship)?|trainee|volunteer)\b/i.test(unit.node.heading) && !/\bintern/i.test(role.title);
    const score = 10 * matches.length + 5 * shown.length + 4 * titleHits + Math.min(overlap, 5) + (outcome ? 3 : 0) - (early ? 8 : 0);
    return { ...unit, index, relevant, outcome, matches:[...matches, ...shown], score:chosen ? Infinity : score, place:order.get(unit.id) ?? units.length };
  }).sort((a, b) => b.score - a.score || a.place - b.place || a.index - b.index);
}

const examplesOf = ranked => ranked.filter(unit => isWork(unit.kind) && !unit.heading && !isNote(unit.text));
export function orderedExamples(profile, role, graph, lead = "") {
  return examplesOf(rankUnits(profile, role, graph || profileGraph(profile), lead));
}

// Only quote a concrete duty with vocabulary shared by the selected example.
// Keep the employer's responsibility separate from the applicant's own claims.
function sharedDuty(role, example) {
  if (!example || !role.description) return "";
  const terms = words(example.text);
  return analyzePosting(role).role.split("\n")
    .map(line => line.replace(/^[•*\s-]+/, "").replace(/[.;]$/, "").split(/, (?:including|by|\w+ing) /)[0])
    .filter(line => /^(?:build|maintain|improve|support|design|develop|manage|implement|lead|create|automate|analy[sz]e|deliver|own|prepare|run|write|coordinate|plan|oversee|provide|ensure|conduct|monitor) /i.test(line)
      && line.length <= 105 && !/https?:|@|[!?:]|\b(?:you|your|our|we|us)\b/i.test(line))
    .map(line => ({ line, score:[...words(line)].filter(term => terms.has(term)).length }))
    .filter(item => item.score).sort((a, b) => b.score - a.score)[0]?.line || "";
}

// "Acme" from "Engineer · Acme, Pune · 2020 – 2022", when it is clearly named.
export function employerOf(heading) {
  const { title, detail } = headingParts(heading || "");
  const parts = [title, ...detail.split(" · ")].map(part => part.trim()).filter(Boolean);
  if (parts.length < 2 && !/,/.test(title)) return "";
  // The title comes first, unless a later part is the only one that names a job.
  const role = part => namesJob(part) && !orgWord.test(part) && !/^volunteer$/i.test(part), swapped = !role(title) && parts.slice(1).some(role);
  const pieces = [...swapped ? [title] : [...parts.slice(1), ...title.split(/,\s*/).slice(1)]].map(part => part.split(/,\s*/)[0]);
  const name = pieces.find(part => part && !/^\(?(?:volunteer|full[- ]time|part[- ]time|contract|permanent|temporary|freelance|internship)\)?$|\b(?:department|team)$/i.test(part) &&
    !readPlaces(part).mode && (orgWord.test(part) || !readPlaces(part).places.some(place => place.country)));
  return name ? name.replace(/\s*\([^)]*\)$/, "") : "";
}

// Turn "Built X" into "I built X". Numbers, qualifiers and shared credit stay
// as written; anything that is not a clear action is not quoted at all.
function prose(unit, employer = "") {
  const text = unmark(unit.text);
  const said = /^(?:I|We)\b/.test(text) ? text : "I " + text[0].toLowerCase() + text.slice(1);
  return sentence(employer ? "At " + employer + ", " + said.replace(/^We\b/, "we") : said);
}
const article = text => (/^(?:[aeio]|u(?!ni|s|ti|k\b))/i.test(text) && !/^(?:eu|one)/i.test(text) || /^[AEFHILMNORSX](?:[A-Z]|\b)/.test(text) ? "an " : "a ") + text;
// Résumé summaries drop the subject: "Nurse with eight years in…".
function firstPerson(introduction) {
  const [first = ""] = (introduction || "").match(/^.+?[.!?](?=\s|$)|^.+$/) || [];
  const text = first.trim();
  if (!text || text.length > 260) return "";
  if (/^(?:I|We|My)\b/.test(text)) return sentence(text);
  if (saysAction(text)) return prose({ text });
  if (!hasRole(text.split(/ (?:with|who|specialising|specializing|focused|experienced|seeking|looking) /)[0]) || / (?:is|am|are|was|has) /.test(text.slice(0, 60))) return "";
  const word = text.split(/\s/)[0], named = /\p{Lu}.*\p{Lu}|\d/u.test(word) || detectedSkills(word).some(skill => /\p{Lu}/u.test(skill));
  return sentence("I’m " + article(named ? text : text[0].toLowerCase() + text.slice(1)));
}

function documentText(profile, role, ranked, graph, full) {
  const { full_name, introduction, portfolio, email, phone, goal } = profile;
  const best = new Map();
  for (const unit of ranked) if (!best.has(unit.node)) best.set(unit.node, unit);
  const nodes = kind => graph.nodes.filter(node => node.kind === kind);
  // "Tech stack: …" describes the entry, so it closes it and never leads.
  const rows = node => ranked.filter(unit => unit.node === node && !unit.heading && !isNote(unit.text));
  const notes = node => ranked.filter(unit => unit.node === node && !unit.heading && isNote(unit.text));
  const block = (node, points) => [node.heading, ...[...points, ...notes(node)].map(unit => "• " + unmark(unit.text))].filter(Boolean).join("\n");
  const source = node => rows(node).sort((a, b) => a.index - b.index);

  // Every employer and date stays. Recent and relevant work gets the room.
  function experience() {
    const all = nodes("experience");
    if (full) return all.map(node => block(node, source(node)));
    const headed = all.filter(node => node.heading), loose = all.filter(node => !node.heading);
    const chosen = headed.map((node, i) => {
      const points = rows(node), wanted = points.filter(unit => unit.relevant);
      const most = i < 2 ? 5 : i < 4 ? 3 : 1, least = i === 0 ? 3 : i < 3 ? 2 : 0;
      return block(node, (wanted.length >= least ? wanted : points).slice(0, Math.max(least, Math.min(most, wanted.length))));
    });
    const relevant = loose.filter(node => best.get(node).relevant);
    return [...chosen, ...pick(relevant.length ? relevant : loose, headed.length ? 1 : 4).map(node => block(node, source(node)))];
  }
  const pick = (list, limit) => [...list].sort((a, b) => ranked.indexOf(best.get(a)) - ranked.indexOf(best.get(b))).slice(0, limit);
  function projects() {
    const all = nodes("projects");
    if (full) return all.map(node => block(node, source(node)));
    const relevant = all.filter(node => rows(node).some(unit => unit.relevant) || best.get(node).relevant);
    const others = all.filter(node => !relevant.includes(node) && (node.heading || !relevant.length));
    return [...pick(relevant, 3), ...pick(others, 3)].slice(0, 3).map(node => block(node, rows(node).slice(0, 3)));
  }
  // Loose points read as one list. Entries with a heading get air between them.
  const join = blocks => blocks.reduce((text, item) => text + (text && (item.startsWith("•") && text.split("\n").at(-1).startsWith("•") ? "\n" : "\n\n")) + item, "");
  const section = (label, blocks) => blocks.length ? label + "\n" + join(blocks) : "";
  const flat = kind => nodes(kind).map(node => node.units.map(unit => "• " + unmark(unit.text)).join("\n"));

  const declared = (profile.skills || "").split(",").map(s => s.trim()).filter(Boolean);
  const asked = s => role.matches?.some(m => m.toLowerCase() === s.toLowerCase()) || mentions(role.description || "", s) || mentions(role.title, s);
  const known = unique([...ranked.filter(unit => isWork(unit.kind)).flatMap(unit => unit.matches).filter(s => s !== goal), ...declared.filter(asked), ...declared]);
  const work = [section(sections.experience, experience()), section(sections.projects, projects())];
  // A newcomer's projects can say more than an unrelated job.
  const lead = examplesOf(ranked)[0];
  if (!full && lead?.kind === "projects" && !(Number(profile.years) >= 2)) work.reverse();
  const skills = known.length ? "Skills\n" + (full ? known : known.slice(0, 18)).join(" · ") : "";
  return paragraphs([
    [full_name, goal, [email, phone, portfolio?.replace(/^https:\/\/(?:www\.)?/, "").replace(/\/$/, "")].filter(Boolean).join(" · ")].filter(Boolean).join("\n"),
    introduction && "Profile\n" + introduction,
    !full && skills, ...work,
    section(sections.education, nodes("education").map(node => block(node, source(node)))),
    ...["certificates", "awards"].map(kind => section(sections[kind], flat(kind))),
    full && skills,
  ]);
}


export function compose(profile, role, kind, graph, { contact = {}, lead } = {}) {
  graph ||= profileGraph(profile);
  const ranked = rankUnits(profile, role, graph, lead);
  if (kind === "Résumé" || kind === "CV") return documentText(profile, role, ranked, graph, kind === "CV");

  const { full_name, introduction, portfolio, email } = profile;
  const title = plainTitle(role.title);
  const firstName = contact.name?.trim().split(/\s+/)[0];
  const greeting = firstName ? "Hi " + firstName + "," : "Hello " + role.company + " team,";
  const signature = ["Best,", full_name, email, portfolio].filter(Boolean).join("\n");
  const examples = examplesOf(ranked).filter(unit => saysAction(unmark(unit.text)));
  const fitting = examples.filter(unit => unit.relevant);
  const usable = fitting.length ? fitting : examples.slice(0, 1);
  // One example, then others from different work before more of the same.
  const told = usable.slice(0, 1);
  const rest = examples.filter(unit => unit !== told[0] && (unit.relevant || told[0]?.matches.length && unit.outcome && unit.kind === "experience"));
  for (const unit of [...rest.filter(unit => unit.node !== told[0]?.node), ...rest])
    if (told.length < 3 && !told.includes(unit) && !(told.length > 1 && told.some(other => other.node === unit.node)) &&
      told.reduce((sum, other) => sum + other.text.length, unit.text.length) < 420) told.push(unit);
  const [first, second] = told;
  const say = (unit, before) => before?.node === unit.node ? prose(unit).replace(/^I /, "I also ") :
    prose(unit, unit.kind === "experience" ? employerOf(unit.node.heading) : "");
  const about = firstPerson(introduction);
  const duty = first?.relevant ? sharedDuty(role, first) : "";
  const wanted = duty && "You’re looking for someone to " + duty[0].toLowerCase() + duty.slice(1) + ".";
  const quoted = told.map(unit => unit.text).join("\n");
  const others = (profile.skills || "").split(",").map(s => s.trim()).filter(s => s && !isLanguage(s) && !mentions(quoted, s) &&
    (mentions(role.description || "", s) || mentions(role.title, s))).slice(0, 4);
  const extra = others.length ? "My skills " + (first ? "also " : "") + "include " + listing(others) + ", which your posting mentions." : "";

  if (kind === "Cover letter") return paragraphs([greeting,
    ["I’m applying for the " + title + " position at " + role.company + ".", about].filter(Boolean).join(" "),
    [wanted, ...told.map((unit, i) => say(unit, told[i - 1]))].filter(Boolean).join(" "),
    [extra, "I’d welcome the chance to talk about the role and where I could help first."].filter(Boolean).join(" "), signature]);

  if (kind === "X DM") {
    const hello = firstName ? "Hi " + firstName + "!" : "Hi!";
    const opening = "I saw the " + title + " opening at " + role.company + ".", ask = "Could I send you my résumé?";
    for (const detail of [...usable.flatMap(unit => [say(unit), prose(unit)]), about, extra, ""]) {
      const message = [hello, opening, detail, ask].filter(Boolean).join(" ");
      if (Array.from(message).length <= 280) return message;
    }
    return "Hi! Are you still hiring? Could I send you my résumé?";
  }
  const evidence = first ? say(first) : about;
  const more = second && (wanted + evidence).length < 200 ? say(second, first) : "";
  return paragraphs([greeting, "I saw the " + title + " opening at " + role.company + ".",
    [wanted, evidence, more, !first && extra].filter(Boolean).join(" "), "Would you be open to a short call about the role?", signature]);
}
