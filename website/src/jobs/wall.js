import { hasRole, headingParts, isNote } from "./entries.js";
import { isLanguage } from "./languages.js";

// My profile as a wall of posters. Every word on a poster is the person's own:
// a figure is copied out of the line it came from, and a drawing appears only
// when it shows that figure exactly. The order comes from the résumé alone, so
// nothing moves when the open jobs arrive.

// --- Lettering. Widths of Sofia Sans Extra Condensed Black, in hundredths of
// an em from the space to the tilde, so type is fitted without measuring.
const widths = ("13 24 37 44 45 68 47 19 22 22 32 42 27 34 25 33 44 38 40 41 46 42 44 41 44 44 24 26 42 42 42 38 66 46 44 47 47 40 39 47 48 22 22 46 36 58 48 47 42 " +
  "47 45 41 40 47 46 65 45 45 40 21 33 21 39 38 25 38 39 38 39 39 30 39 40 20 20 41 20 59 40 39 39 39 30 36 32 40 40 56 41 39 36 24 21 24 42").split(" ").map(Number);
const others = { "₹":54, "£":45, "€":45, "¥":45, "’":27, "‘":27, "“":47, "”":47, "–":52, "—":61, "…":70, "·":26, "×":42 };
const letter = char => widths[char.normalize("NFD").codePointAt(0) - 32] ?? others[char] ?? (char.codePointAt(0) > 0x2e80 ? 100 : 62);
export const widthOf = text => Array.from(text).reduce((sum, char) => sum + letter(char), 0) / 100;
// Capitals and figures alone need less height than a line with a tail on it.
const tail = /[gjpqyQ,;()@ç]/;
export const leading = 0.84, tailRoom = 0.1;
// Hindi, Arabic or Chinese letters fill more of the line than Latin ones do.
const fuller = /[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Common}\p{Script=Inherited}]/u;
export const lineBox = (text, only) => fuller.test(text) ? 1.24 : only && !tail.test(text) ? 0.74 : leading;
const heightOf = lines => lines.reduce((sum, line) => sum + lineBox(line, lines.length === 1), tail.test(lines.at(-1)) ? tailRoom : 0);
export const hasTail = text => tail.test(text);

function wrap(words, limit) {
  const lines = [];
  for (const word of words) {
    const joined = lines.length ? lines.at(-1) + " " + word : word;
    if (lines.length && widthOf(joined) <= limit) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

// The largest setting of a text in a box. Like wood type, each line grows
// towards the full measure when there is height to spare.
export function typeset(text, width, height, { most = 200, rows = 6 } = {}) {
  const words = text.split(/\s+/).filter(Boolean), widest = Math.max(...words.map(widthOf)), all = widthOf(text);
  let best;
  for (let count = 1; count <= Math.min(rows, words.length); count++) {
    let low = Math.max(widest, all / count - 0.01), high = all + 0.01;
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (wrap(words, middle).length <= count) high = middle; else low = middle;
    }
    const lines = wrap(words, high), size = Math.min(most, width / Math.max(...lines.map(widthOf)), height / heightOf(lines));
    if (!best || size > best.size) best = { size, lines };
  }
  const { size, lines } = best;
  const wanted = lines.map(line => Math.min(most, width / widthOf(line), size * 1.5));
  const spare = (height - size * heightOf(lines)) / (Math.max(...lines.map(line => lineBox(line))) + tailRoom), extra = wanted.reduce((sum, value) => sum + value - size, 0);
  const share = extra > 0 ? Math.min(1, Math.max(0, spare) / extra) : 0;
  return lines.map((line, i) => ({ text:line, size:Math.floor((size + (wanted[i] - size) * share) * 10) / 10 }));
}

// --- Figures.
const money = String.raw`(?:[$€£¥₹]\s?|(?:USD|EUR|GBP|INR|AED|AUD|CAD|SGD|CHF|SAR|ZAR|Rs\.?)\s?)`;
const scale = String.raw`(?:\s?(?:million|billion|thousand|lakhs?|crores?|mn|bn|cr)\b|(?:[kKmMbB]|\s?[MB])(?![\p{L}\p{N}]))`;
const unit = String.raw`(?:\s?%|\s?(?:percent|per cent)\b|x(?![\p{L}\p{N}])|\s?×|\s?(?:[KMGTP]B|kB|ms|milliseconds?|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|months?|years?)(?![\p{L}\p{N}]))`;
const amount = String.raw`\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const figure = new RegExp(String.raw`(?<![\p{L}\p{N}.,/#:–-])(?<money>${money})?(?<amount>${amount})(?<scale>${scale})?(?<plus>\+)?(?<unit>${unit})?(?<more>\+)?(?![\p{L}\p{N}/]|[.,:]\d|\s?[–-]\s?[$€£¥₹]?\d)`, "gu");
const scales = { k:1e3, thousand:1e3, m:1e6, mn:1e6, million:1e6, b:1e9, bn:1e9, billion:1e9, lakh:1e5, lakhs:1e5, crore:1e7, crores:1e7, cr:1e7 };
const units = { kb:["size", 1], mb:["size", 1e3], gb:["size", 1e6], tb:["size", 1e9], pb:["size", 1e12], ms:["time", 0.001], millisecond:["time", 0.001],
  sec:["time", 1], second:["time", 1], min:["time", 60], minute:["time", 60], hr:["time", 3600], hour:["time", 3600], day:["time", 86400], week:["time", 604800],
  month:["time", 2629800], year:["time", 31557600], "%":["share", 1], percent:["share", 1], "per cent":["share", 1], x:["times", 1], "×":["times", 1] };
const measure = text => units[text?.trim().toLowerCase()] || units[text?.trim().toLowerCase().replace(/s$/, "")];
const spelled = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");

function read(match) {
  const { money, amount, scale, unit, plus, more } = match.groups;
  return { text:match[0].trim(), at:match.index, money:money?.trim(), unit:measure(unit), open:Boolean(plus || more),
    value:Number(amount.replaceAll(",", "")) * (scales[scale?.trim().toLowerCase()] || 1), plain:!money && !scale && !unit };
}

// "ISO 27001", "Sage 50", "Level 2" and the year 2024 are names, not results.
function counts(line, { at, plain, value, text }) {
  if (!plain) return true;
  if (value < 2 || /^(?:19|20)\d\d$/.test(text)) return false;
  const before = line.slice(0, at).trimEnd(), word = before.match(/[\p{L}\p{N}.+#]+$/u)?.[0] || "";
  return !(word !== before && /^\p{Lu}/u.test(word)) && !/^(?:versions?|phase|grade|level|stage|tier|number|no|top|class|type|series|step|ages?|aged)$/i.test(word);
}

const quantity = String.raw`(?:${money}?(?:${amount})${scale}?${unit}?|(?:${spelled.slice(1).join("|")})(?:${unit})?)`;
const change = new RegExp(String.raw`\bfrom\s+(${quantity})\s+(?:down\s+|up\s+)?to\s+(?:just\s+|only\s+|under\s+)?(${quantity})(?![\p{L}\p{N}])`, "iu");
function valueIn(text) {
  const word = text.match(new RegExp("^(" + spelled.join("|") + ")(" + unit + ")?$", "iu"));
  if (word) return { value:spelled.indexOf(word[1].toLowerCase()), unit:measure(word[2]) };
  const [match] = text.matchAll(figure);
  return match && read(match);
}

// "from 1.8 MB to 620 KB": two quantities of the same kind, or nothing.
function changeIn(line) {
  const match = change.exec(line);
  if (!match) return null;
  const [before, after] = [match[1], match[2]].map(text => ({ ...valueIn(text.trim()), text:text.trim() }));
  if (!before.value || !after.value || before.value === after.value) return null;
  const kind = before.unit || after.unit, same = after.unit || before.unit;
  if (kind?.[0] !== same?.[0] || (before.money || after.money) && before.money !== after.money) return null;
  if (!kind && !before.money && [before, after].every(({ text }) => /^(?:19|20)\d\d$/.test(text))) return null;
  return { texts:[before.text, after.text], values:[before.value * (kind?.[1] || 1), after.value * (same?.[1] || 1)] };
}

const joining = /^(?:an?|the|and|or|per|each|every|in|on|at|to|from|of|for|with|by|across|within|during|over|while|who|that|which|worth|as|into|using|used|daily|weekly|monthly|yearly|annually|before|after|under|plus|both|all|via|is|are|was|were)$/i;
function nounAfter(line, { at, text }) {
  const words = [];
  for (const word of line.slice(at + text.length).trim().split(/\s+/).slice(0, 3)) {
    if (!/^[\p{L}'’-]+[,.;]?$/u.test(word) || joining.test(word.replace(/[,.;]$/, ""))) break;
    words.push(word.replace(/[,.;]$/, ""));
    if (/[,.;]$/.test(word) || /(?:s|people|staff|children)$/i.test(word) || words.length === 2) break;
  }
  return /(?:s|people|staff|children)$/i.test(words.at(-1) || "") ? words.join(" ") : "";
}

// Tally marks up to a hundred. Past that, one dot stands for a round number,
// and only when it divides exactly.
function drawing(line, found) {
  const { value } = found;
  if (found.money || found.unit || found.open || !Number.isInteger(value) || value < 5) return null;
  if (value <= 100) return { kind:"tally", count:value };
  const each = [1, 2, 5, 10, 20, 25, 50].flatMap(n => [n, n * 100, n * 1e4, n * 1e6]).sort((a, b) => a - b)
    .find(size => value % size === 0 && value / size <= 400 && value / size >= 20);
  if (!each) return null;
  return { kind:"dots", count:value / each, each, noun:nounAfter(line, found) };
}

export function figureIn(line) {
  const versus = changeIn(line);
  if (versus) return { ...versus, score:7 };
  const found = [...line.matchAll(figure)].map(read).filter(item => counts(line, item)).map(item => ({ ...item,
    score:item.unit?.[0] === "share" ? 7.5 : item.money ? 6 : item.unit?.[0] === "times" ? 6 : item.unit?.[0] === "time" && item.unit[1] > 604800 ? 1.5 :
      item.unit ? 4 : Math.min(5.5, 2 + Math.log10(item.value)) }));
  const best = found.sort((a, b) => b.score - a.score || a.at - b.at)[0];
  return best ? { texts:[best.text], score:best.score, art:drawing(line, best) } : null;
}

// --- From a résumé to posters.
const website = /\(?\b(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S*\)?/gi;
const tidy = text => text.replace(/\s+/g, " ").replace(/\s+([,.;)])/g, "$1").replace(/^[\s,.;·–-]+|[\s,;·–-]+$/g, "");
const initials = /^((?:\p{Lu}[\p{Lu}\p{N}+]{1,6})(?:(?:, | & | and |\/)\p{Lu}[\p{Lu}\p{N}+]{1,6}(?![\p{L}\p{N}]))*)(?![\p{L}\p{N}])[\s:,–-]*(.*)$/u;

// What to call an entry, and the rest of its heading.
export function nameOf(heading, kind) {
  const text = tidy(heading.replace(website, " "));
  if (kind !== "experience" && kind !== "projects") {
    const [, name, rest] = text.match(initials) || [];
    if (name && (kind !== "education" || name.length > 2)) return { name, rest:tidy(rest.replaceAll(" · ", ", ")) };
  }
  const { title, detail, dates } = headingParts(text);
  let parts = [title, ...detail.split(" · ")].map(tidy).filter(Boolean);
  if (kind === "experience") {
    const [, role, employer] = parts[0]?.match(/^([^,]+), (.+)$/) || [];
    if (role && hasRole(role)) parts.splice(0, 1, role, employer);
    const at = parts.findIndex(part => hasRole(part) && part !== "Volunteer");
    if (at > 0 && !hasRole(parts[0])) parts = [parts[at], ...parts.filter((_, i) => i !== at)];
  }
  return { name:parts[0] || text, rest:[...parts.slice(1), dates].filter(Boolean).join(", ") };
}

export function postersOf(graph) {
  const shown = new Map(), list = [];
  for (const edge of graph.edges) if (edge.relation === "uses") for (const id of edge.units) {
    shown.set(id, [...(shown.get(id) || []), edge.to.slice("skill:".length)]);
  }
  for (const entry of graph.nodes) {
    if (!entry.units) continue;
    const { kind, heading, units } = entry, at = Number(entry.id.slice(kind.length));
    const { name, rest } = heading ? nameOf(heading, kind) : { name:"", rest:"" };
    const whole = [...new Set(units.flatMap(item => shown.get(item.id) || []))];
    const common = { kind, field:kind + (at ? "-" + at : ""), place:[name, rest].filter(Boolean).join(", ") };
    const points = units.filter(item => !item.heading && !isNote(item.text));
    const alone = kind === "projects" && heading && points.length === 1;
    for (const { id, text } of points) {
      const found = figureIn(text), base = { ...common, id, line:text, skills:alone ? whole : shown.get(id) || [] };
      if (found) list.push({ ...base, look:found.texts.length > 1 ? "change" : "figure", ...found, title:alone ? name : "", small:text });
      else if (alone) list.push({ ...base, look:"name", big:name, small:text, score:0 });
      else list.push({ ...base, look:"words", big:text.replace(/\.$/, ""), small:"", score:0 });
    }
    if (heading && !alone) list.push({ ...common, id:entry.id, look:"name", heading:true, big:name, small:rest, line:heading, skills:whole,
      score:kind === "certificates" && initials.test(tidy(heading)) ? 4.4 : 0 });
  }
  // The strongest posters stand two rows tall. A résumé without numbers still
  // gets a wall: its own lines are set large instead.
  const strong = list.filter(item => item.score >= 3.5).sort((a, b) => b.score - a.score).slice(0, 6);
  const next = [...list.filter(item => !strong.includes(item) && item.look !== "name"), ...list.filter(item => !strong.includes(item) && item.look === "name" && !item.heading)];
  while (strong.length < 4 && next.length) strong.push(next.shift());
  // Four fill two bands with the empty space. A fifth would stand alone.
  if (strong.length === 5) strong.pop();
  const tall = new Set(strong), wall = [...strong, ...list.filter(item => !tall.has(item))].map(item => ({ ...item, tall:tall.has(item) }));
  // One space is always left for the next line they write.
  wall.splice(Math.min(4, strong.length), 0, { id:"space", look:"blank", tall:true, skills:[], score:0 });
  return wall;
}

// The skill to write about next: one they claim but no line shows, else one
// that jobs like theirs keep asking for.
export function openSpace(graph, demand) {
  const proven = new Set(graph.edges.filter(edge => edge.relation === "uses").map(edge => edge.to.slice("skill:".length).toLowerCase()));
  const listed = new Set(graph.nodes.filter(node => node.kind === "skill").map(node => node.label.toLowerCase()));
  const asked = demand.groups.filter(({ skill, jobs }) => jobs.length > 1 && !proven.has(skill.toLowerCase()) && !isLanguage(skill));
  return asked.find(({ skill }) => listed.has(skill.toLowerCase())) || asked.find(({ skill }) => !demand.onProfile.has(skill.toLowerCase())) || null;
}

// --- The wall itself: full rows with no gaps, for twelve columns or six.
const lengthOf = item => widthOf(item.big || item.small || "") + (item.small?.length || 0) / 12;
const brief = item => item.look !== "words" && item.look !== "blank" ? (item.big || "").length <= 26 && item.small.length <= 46 : (item.big || "").length <= 26;

// How much width a tall poster would like.
const needs = item => item.look === "change" ? 4 : item.look === "words" ? item.big.length / 14 : item.texts ? widthOf(item.texts[0]) + (item.art ? 1 : 0) : widthOf(item.big || "") / 2;

// Shares of a row by how much each poster has to say.
function shares(items, columns, least) {
  const total = items.reduce((sum, item) => sum + Math.sqrt(lengthOf(item) + 1), 0);
  const spans = items.map(item => Math.max(least, Math.round(Math.sqrt(lengthOf(item) + 1) / total * columns)));
  for (let left = columns - spans.reduce((a, b) => a + b, 0), i = 0; left && i < 99; i++) {
    const at = i % items.length, step = Math.sign(left);
    if (spans[at] + step >= least) { spans[at] += step; left -= step; }
  }
  return spans;
}

export function arrange(list, columns) {
  const talls = list.filter(item => item.tall), shorts = list.filter(item => !item.tall), placed = [];
  let row = 1;
  const put = (item, column, across, down = 1, at = row) => placed.push({ ...item, column, row:at, across, down });
  if (columns === 6) {
    // A phone shows the best poster first, then pairs, with a strip between.
    const loose = shorts.filter(item => !item.heading), names = shorts.filter(item => item.heading);
    const line = (items, down) => {
      while (items.length) {
        const first = items.shift(), pair = items.findIndex(item => down === 2 ? lengthOf(item) < 22 : brief(item));
        if (pair >= 0 && (down === 2 ? lengthOf(first) < 22 : brief(first))) {
          put(first, 1, 3, down);
          put(items.splice(pair, 1)[0], 4, 3, down);
        } else put(first, 1, 6, down);
        row += down;
        if (down === 2 && loose.length) { put(loose.shift(), 1, 6); row++; }
      }
    };
    if (talls.length) { put(talls.shift(), 1, 6, 2); row += 2; }
    line(talls, 2);
    line([...loose, ...names], 1);
    return placed;
  }
  // Lines, projects and awards can sit two or three to a stack beside the tall
  // posters. Job titles and schools join them only when those run out.
  const loose = shorts.filter(item => !item.heading || item.kind === "awards" || item.kind === "certificates"), names = shorts.filter(item => !loose.includes(item));
  const take = item => { const pool = loose.includes(item) ? loose : names; pool.splice(pool.indexOf(item), 1); return item; };
  const stack = (column, across) => {
    const pool = loose.length > 1 ? loose : [...loose, ...names], small = pool.filter(brief);
    // Three to a stack, unless that would leave one poster alone on a row.
    if (across >= 4 && small.length > 1 && pool.length > 2 && loose.length + names.length !== 4) {
      const top = take(pool.find(item => !brief(item)) || pool[0]), half = Math.ceil(across / 2);
      const pair = pool.filter(item => item !== top && brief(item)).slice(0, 2);
      put(top, column, across);
      put(take(pair[0]), column, half, 1, row + 1);
      put(take(pair[1]), column + half, across - half, 1, row + 1);
    } else for (const [i, item] of pool.slice(0, 2).entries()) put(take(item), column, across, 1, row + i);
  };
  const patterns = [[5, 4, 3], [4, 4, 4], [3, 5, 4], [4, 3, 5]];
  for (let band = 0; talls.length; band++, row += 2) {
    const mixed = band && loose.length > 1, here = talls.splice(0, mixed ? 2 : 3);
    const stacks = Math.min(3 - here.length, Math.floor((loose.length + names.length) / 2)), parts = here.length + stacks;
    const [first, second, third] = patterns[band % 4], swap = here[2] && needs(here[2]) > needs(here[1]) !== third > second;
    const spans = parts === 3 ? swap ? [first, third, second] : [first, second, third] : parts === 2 ? here[1] ? [7, 5] : [5, 7] : [12];
    let column = 1;
    spans.forEach((across, i) => {
      if (here[i]) put(here[i], column, across, 2); else stack(column, across);
      column += across;
    });
  }
  const rest = [...names.filter(item => item.kind === "experience"), ...loose, ...names.filter(item => item.kind !== "experience")];
  while (rest.length) {
    const count = rest.length === 4 || rest.length === 2 ? 2 : Math.min(3, rest.length), items = rest.splice(0, count);
    let column = 1;
    shares(items, 12, 3).forEach((across, i) => { put(items[i], column, across); column += across; });
    row++;
  }
  return placed;
}

// Paper colours in turn, never the same beside itself.
const papers = ["pen", "clay", "sun", "white", "mint", "ink"], quiet = ["white", "mint", "white", "sun", "white", "pen"];
export function paint(placed) {
  const touching = (a, b) => a.column <= b.column + b.across && b.column <= a.column + a.across && a.row <= b.row + b.down && b.row <= a.row + a.down;
  let turn = 0, calm = 0;
  placed.forEach((item, i) => {
    if (item.look === "blank") { item.paper = "blank"; return; }
    const near = new Set(placed.slice(0, i).filter(other => touching(item, other)).map(other => other.paper));
    const order = item.look === "change" ? ["white", ...papers] : item.tall || !item.heading ? papers.map((_, n) => papers[(turn + n) % papers.length]) : quiet.map((_, n) => quiet[(calm + n) % quiet.length]);
    item.paper = order.find(paper => !near.has(paper)) || order[0];
    if (item.look !== "change") item.tall || !item.heading ? turn = papers.indexOf(item.paper) + 1 : calm++;
  });
  return placed;
}
