import { sections } from "./fit.js";
import { analyzePosting } from "./requirements.js";
import { mentions } from "./terms.js";

export const emailSubject = (profile, role) => [role.title + " at " + role.company, profile.full_name].filter(Boolean).join(" — ");

const unique = rows => [...new Map(rows.filter(Boolean).map(s=>[s.toLowerCase(),s])).values()];
const sentence = text => text && text.trim().replace(/([^.!?])$/, "$1.");
const paragraphs = lines => lines.filter(Boolean).join("\n\n");
const isWork = node => node.kind === "experience" || node.kind === "projects";
const stop = new Set("about across also and are based both build building candidate company experience from have into more other responsible role skills team teams that their this through using what where will with work working years your".split(" "));
function words(text) {
  return new Set((text.toLowerCase().match(/\p{L}[\p{L}\d]{3,}/gu) || []).filter(word => !stop.has(word)));
}

// Keep the fit engine's evidence and semantic order. For unranked jobs (including
// manual entries), compare each example directly with the title and posting.
function rankExamples(profile, role, graph, lead) {
  const order = new Map(role.fit?.evidence?.map((id, i) => [id, i]));
  const entries = graph ? graph.nodes.filter(node => sections[node.kind]) :
    Object.keys(sections).flatMap(kind => (profile[kind] || "").split("\n").filter(Boolean)
      .map((text, i) => ({ kind, id: kind+i, text })));
  const title = words(role.title);
  const posting = words(role.description || "");
  const skills = unique([...(role.matches || []), ...(profile.skills || "").split(",").map(s => s.trim())
    .filter(s => mentions(role.description || "", s) || mentions(role.title, s))]);
  return entries.map((node,index) => {
    const terms = [...words(node.text)];
    const overlap = terms.filter(t => posting.has(t)).length;
    const titleHits = terms.filter(t => title.has(t)).length;
    const proof = (role.fit?.proof || []).filter(p => p.line === node.text);
    const matches = role.fit ? proof.map(p => p.skill) : skills.filter(s => mentions(node.text,s));
    const related = role.fit?.related === node.text;
    const relevant = node.text === lead || related || matches.length || titleHits || overlap >= 2;
    const outcome = /\b\d+(?:[.,]\d+)?(?:%|x\b|\s+(?:users|people|teams|hours|days|customers|clients|developers|requests)\b)/i.test(node.text);
    const score = 10 * matches.length + 4 * titleHits + Math.min(overlap, 5) +
      (related ? 6 : 0) + (relevant && outcome ? 3 : 0);
    return {node, index, relevant, score, matches, direct:!!(matches.length || titleHits || overlap >= 2 || node.text === lead)};
  }).sort((a,b) => Number(b.node.text === lead) - Number(a.node.text === lead) ||
    b.score - a.score || (order.get(a.node.id) ?? entries.length) - (order.get(b.node.id) ?? entries.length));
}

export function orderedExamples(profile, role, graph, lead = "") {
  return rankExamples(profile, role, graph, lead).map(row => row.node);
}

export const action = /^(built|designed|developed|created|delivered|shipped|improved|managed|wrote|led|launched|implemented|tested|reduced|grew|increased|supported|worked|helped|reported|ran|maintained|analysed|analyzed|automated|collaborated|used|cut|scaled|owned|coordinated|combined|streamlined|migrated|trained|organized|published|introduced)\b/i;

// A pasted résumé often has a dated role heading followed by several bullets.
// Rank each block by its strongest evidence without separating it from its dates.
function experienceBlocks(group) {
  const blocks = [];
  let heading;
  for (const row of [...group].sort((a,b) => a.index - b.index)) {
    const text = row.node.text.replace(/^[-•]\s*/, "");
    const bullet = action.test(text) || /^(I|We)\b/i.test(text) || /^[-•]\s/.test(row.node.text);
    if (heading && bullet) {
      heading.push(row);
    } else {
      const block = [row];
      blocks.push(block);
      heading = !bullet && /\b(?:19|20)\d{2}\b/.test(text) && text.length <= 120 &&
        !text.split(" — ").some(part => action.test(part)) ? block : null;
    }
  }
  return blocks.map(block => {
    const best = block.reduce((a,b) => group.indexOf(a) < group.indexOf(b) ? a : b);
    return {...best, position:group.indexOf(best), direct:block.some(row => row.direct),
      text:block.map(row => row.node.text).join("\n")};
  }).sort((a,b) => a.position - b.position);
}

// Only quote a concrete duty with vocabulary shared by the selected example.
// Keep the employer's responsibility separate from the applicant's own claims.
function sharedDuty(role, example) {
  if (!example || !role.description) return "";
  const terms = words(example.node.text);
  return analyzePosting(role).role.split("\n")
    .map(line => line.replace(/^[•*\s-]+/, "").replace(/[.]$/, "").split(/, (?:including|by|\w+ing) /)[0])
    .filter(line => /^(?:build|maintain|improve|support|design|develop|manage|implement|lead|create|automate|analy[sz]e|deliver|own) /i.test(line)
      && line.length <= 105 && !/https?:|@|[!?]|\b(?:you|your|our|we)\b/i.test(line))
    .map(line => ({line, score:[...words(line)].filter(term => terms.has(term)).length}))
    .filter(item => item.score)
    .sort((a,b) => b.score - a.score)[0]?.line || "";
}

// Convert only clear action-led résumé fragments. Preserve qualifiers, numbers
// and joint contributions instead of rewriting an arbitrary claim in first person.
function prose(text) {
  const line = text?.trim().replace(/^[-•]\s*/, "");
  if (!line) return "";
  const parts = line.split(" — ");
  const body = parts.find(part => action.test(part) || /^(I|We)\b/i.test(part)) || line;
  if (action.test(body))
    return sentence("I " + body[0].toLowerCase() + body.slice(1));
  if (/^(I|We)\b/i.test(body)) return sentence(body);
  return sentence(line);
}

export function compose(profile, role, kind, graph, {contact = {}, lead} = {}) {
  const { full_name, introduction, portfolio, email, phone } = profile;
  const title = role.title.replace(/^\[CONTRACT\]\s*/i, "contract ");
  const target = [title,role.company].filter(Boolean).join(" at ");
  const ranked = rankExamples(profile, role, graph, lead);
  const work = ranked.filter(row => isWork(row.node));
  const declared = (profile.skills || "").split(",").map(s => s.trim()).filter(Boolean);
  const demonstrated = unique(work.flatMap(row => row.matches));
  const matched = declared.filter(s => role.matches?.some(m => m.toLowerCase() === s.toLowerCase()) ||
    mentions(role.description || "",s) || mentions(role.title,s));
  if (kind === "Résumé" || kind === "CV") {
    const full = kind === "CV";
    const details = [email, phone, portfolio].filter(Boolean).join(" · ");
    const keys = full ? Object.keys(sections) : unique([...work.map(e=>e.node.kind), "education","certificates","awards"]);
    const parts = keys.map(key => {
      const rows = ranked.filter(row => row.node.kind === key);
      const group = key === "experience" ? experienceBlocks(rows) : rows;
      const relevant = group.filter(row => row.relevant);
      const focused = (key === "experience" || key === "projects") && relevant.some(row => row.direct);
      const selected = full ? group : (focused ? relevant : group).slice(0,3);
      const lines = unique(selected.map(row=>row.text || row.node.text));
      return lines.length ? [sections[key], ...lines].join("\n") : "";
    });
    const skills = unique([...demonstrated, ...matched, ...declared]);
    const skillLine = (full ? skills : skills.slice(0,12)).join(" · ");
    return paragraphs([[full_name,details].filter(Boolean).join("\n"),
      (full ? "Curriculum vitae · " : "Target role · ") + target,
      introduction && "Profile\n" + introduction,
      ...parts, skillLine && "Skills\n" + skillLine]);
  }
  const firstName = contact.name?.trim().split(/\s+/)[0];
  const greeting = firstName ? "Hi " + firstName + "," : "Hello " + role.company + " team,";
  const relevant = work.filter(row => row.relevant);
  const first = relevant[0];
  const examples = unique(relevant.flatMap(row => {
    const parts = row.node.text.split(" — ").filter(part => action.test(part) || /^(I|We)\b/i.test(part));
    return parts.length ? parts.map(prose) : [prose(row.node.text)];
  }));
  const duty = sharedDuty(role,first);
  const connection = duty && "You’re looking for someone to " + duty[0].toLowerCase() + duty.slice(1) + ".";
  const topic = first?.matches.slice(0,2).join(" and ");
  const signature = ["Best,",full_name,email,portfolio].filter(Boolean).join("\n");
  const ask = duty ? "Would you be open to a short call about the role?" : topic ? "What would you want the new hire to tackle first with " + topic + "?" :
    "What would you want the new hire to accomplish in the first few months?";
  if (kind === "Cover letter") return paragraphs([greeting,
    "I’m applying for the " + title + " position at " + role.company + ".", connection,
    unique([...examples, introduction && sentence(introduction)]).slice(0,3).join(" "),
    topic ? "I’d welcome the chance to discuss how your team uses " + topic + " and where I could contribute." :
      "I’d welcome a conversation about the team’s priorities for this role.", signature]);
  if (kind === "X DM") {
    const intro = "I saw the " + title + " opening at " + role.company + ".";
    const ask = "Could I send you my résumé?";
    const hello = firstName ? "Hi " + firstName + "!" : "Hi!";
    for (const detail of [...examples, !examples.length && prose(introduction), topic && "I’ve worked with " + topic + ".", ""]) {
      const message = [hello, intro, detail, ask].filter(Boolean).join(" ");
      if (Array.from(message).length <= 280) return message;
    }
    return "Hi! Are you still hiring? Could I send you my résumé?";
  }
  const evidence = examples.slice(0,2).join(" ");
  return paragraphs([greeting, "I saw the " + title + " opening at " + role.company + ".",
    [connection, (duty && evidence.length < 175 ? evidence : examples[0]) || prose(introduction)].filter(Boolean).join(" "), ask, signature]);
}
