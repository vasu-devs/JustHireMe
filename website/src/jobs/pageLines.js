import { OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { closeUp, headingOf } from "./headings.js";
import { hasDates, hasRange, isMarked, isToday, onlyDates, pointInTime, unmark } from "./entries.js";
import { readPlaces } from "./places.js";

// A PDF is a pile of positioned words. This puts them back into the lines a
// person sees, in the order they'd read them: columns one after the other, a
// wide gap as a tab, a bullet with its text, and a line that only wrapped
// because it ran out of room joined to the next one. Each line keeps how it
// looked, because size and weight say what is a heading and what isn't.
const bullets = /^[\s\uf000-\uf0ff•●▪■◦‣∙·➢➤►§Øüo○◆◇–—*-]$/u, iconFont = /awesome|icon|symbol|dingbat|marvosym|wingding|webding|entypo|material/i;
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1] || 0;
const words = text => text.replace(/[^\S\t]+/g, " ").trim();

// Some fonts swap a dash, a plus or a bracket for a glyph with no meaning of its own. What stands around it says which it was.
const lost = "[\\ue000-\\uf8ff]", odd = new RegExp(lost, "u"), mends = [[new RegExp("(?<![\\d" + lost.slice(1, -1) + "])([01]?\\d|2[0-3])" + lost + "([0-5]\\d)(?![\\d" + lost.slice(1, -1) + "])", "gu"), "$1:$2"], [new RegExp("(^|\\s)" + lost + "(?=[^()\\ue000-\\uf8ff]+\\))", "gu"), "$1("], [new RegExp("(?<=(?<!\\p{L})C)(" + lost + ")\\1", "gu"), "++"], [new RegExp(lost + "(\\d{2,5})" + lost + "(?=\\s?\\d)", "gu"), "($1)"], [new RegExp("(?<=(?<!\\d)(?:19|20)\\d{2}\\s?)" + lost + "+(?=\\s?[\\p{L}\\d])", "gu"), "–"], [new RegExp("(?<![\\p{L}\\d])" + lost + "(?=\\s?\\d{1,3}\\s?(?:" + lost + "|[(-]?\\d))", "gu"), "+"],
  [new RegExp(lost + "([^\\ue000-\\uf8ff]{1,60})" + lost, "gu"), "($1)"], [new RegExp("(?<=\\d)\\s?" + lost + "\\s?(?=\\d)", "gu"), "-"]];
const mend = text => mends.reduce((all, [from, to]) => all.replace(from, to), text);
function faceOf(name = "") {
  const plain = name.replace(/^[A-Z]{6}\+/, "");
  return { icon:iconFont.test(plain), bold:/bold|black|heavy|semi|demi|medi(?!an)|-?bx\d/i.test(plain), italic:/ital|obli|slant|-?ti\d|-?sl\d/i.test(plain), caps:/caps|smcp|-?csc\d/i.test(plain), font:plain };
}

// "D A N A W H I T C O M B" has lost the gap between its words, but the letters
// were drawn with a real space there.
function spacing(drawn) {
  const letters = [], places = [];
  for (let i = 0; i < drawn.length; i++) if (!/\s/.test(drawn[i])) { letters.push(drawn[i]); places.push(i); }
  const joined = letters.join("");
  return text => {
    const parts = text.trim().split(/\s+/);
    if (parts.length < 4 || parts.filter(part => Array.from(part).length === 1).length < parts.length * 0.6) return;
    const tight = parts.join(""), at = joined.indexOf(tight);
    return at < 0 ? undefined : words(drawn.slice(places[at], places[at + tight.length - 1] + 1));
  };
}

// Words on one baseline, cut wherever there is a wide gap.
function segmentsOf({ items, fonts = {}, dots = [], drawn = "" }) {
  const pieces = [];
  let space = false;
  for (const { str, transform, width, height, fontName } of items) {
    if (str === undefined) continue;
    const [a, b, , , x, y] = transform, size = Math.hypot(a, b) || height || 10;
    if (!str.trim()) { space ||= str !== ""; continue; }
    if (Math.abs(b) > Math.abs(a) * 0.3) continue;
    pieces.push({ text:str, x, y, end:x + width, size, space, order:pieces.length, ...faceOf(fonts[fontName] || fontName) });
    space = false;
  }
  const rows = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    // Two lines printed over each other are still two lines.
    const row = rows.findLast(row => row.y - piece.y < Math.min(row.size, piece.size) * 0.4 && !(piece.text.length > 3 && row.y - piece.y > 1 &&
      row.pieces.some(other => other.text.length > 3 && Math.abs(other.size - piece.size) < 1 && Math.abs(other.y - piece.y) > 1.5 && Math.abs(piece.x - other.end) < piece.size * 0.6 || other.text.length > 3 && Math.min(other.end, piece.end) - Math.max(other.x, piece.x) > Math.min(other.end - other.x, piece.end - piece.x) * 0.5)));
    if (row) { row.pieces.push(piece); if (piece.size > row.size) Object.assign(row, { size:piece.size, y:piece.y }); }
    else rows.push({ y:piece.y, size:piece.size, pieces:[piece] });
  }
  // A left edge that many rows share is a column, however narrow the gap before it.
  const edges = new Map(), edge = x => Math.round(x / 2);
  for (const row of rows) {
    row.pieces.sort((a, b) => a.x - b.x || a.order - b.order);
    for (const [i, piece] of row.pieces.entries()) if (!i || piece.x - row.pieces[i - 1].end > piece.size * 0.6) for (const at of [edge(piece.x - 1), edge(piece.x + 1)]) edges.set(at, (edges.get(at) || 0) + 1);
  }
  const shared = x => Math.max(edges.get(edge(x - 1)) || 0, edges.get(edge(x + 1)) || 0);
  const segments = [];
  for (const row of rows) {
    const gaps = row.pieces.map((piece, i) => i ? piece.x - row.pieces[i - 1].end : 0);
    // Justified text has wide spaces between single words. Between whole phrases a wide space sets them apart.
    const apart = row.pieces.length > 5 && row.pieces.filter(piece => piece.text.trim().includes(" ")).length < 2 ? 1.5 : 0.75;
    // Letters set one by one with air between them. The gap between words is the wide one.
    const single = row.pieces.filter(piece => piece.text.trim().length === 1).length, spaced = single > 3 && single > row.pieces.length * 0.6 ? median(gaps.slice(1)) : 0;
    let segment;
    for (const [i, piece] of row.pieces.entries()) {
      // The room an icon took is still room between two texts.
      const last = row.pieces[i - 1], gap = last?.gone && segment ? piece.x - segment.end : gaps[i], size = Math.max(piece.size, last?.size || 0);
      // Text drawn twice to look bold.
      if (last && piece.text === last.text && Math.abs(piece.x - last.x) < size * 0.1) continue;
      if (piece.icon) {
        // A small mark starts a list. A drawing as big as the text, such as an envelope, says nothing.
        const next = row.pieces[i + 1];
        if (!next || piece.text.trim().length > 1 || piece.size > next.size * 0.85 && !/^[\uf0b7\uf0a7\uf0d8\uf076•●]/u.test(piece.text)) { if (segment) segment.cut = true; piece.gone = true; continue; }
        piece.text = "•";
      }
      if (!piece.text) { if (segment) segment.space = true; continue; }
      const mark = segment && segment.text.trim().length === 1 && bullets.test(segment.text.trim());
      if (!segment || !mark && last && Math.abs(last.size - piece.size) > 1 && last.text.length > 3 && piece.text.length > 3 && gap < size * 0.1 || !mark && last && Math.max(last.size, piece.size) > Math.min(last.size, piece.size) * 1.5 && gap > Math.min(last.size, piece.size) * 0.75 || !mark && (gap > size * (spaced ? 1.5 : apart) || gap > size * 0.6 && !spaced && (shared(piece.x) > 5 || gap > size * 0.9 && shared(piece.x) > 1 && !/\s$/.test(last.text))) || segment.cut && gap > size * 0.6 || !mark && last && last.text.length > 3 && hasRange(piece.text) && onlyDates(piece.text) && /\p{L}$/u.test(segment.text)) {
        segments.push(segment = { text:"", runs:[], x:piece.x, y:row.y, end:piece.x, size:piece.size });
      } else if (mark) { segment.text = "• "; segment.runs = []; segment.inner = piece.x; }
      else if (spaced ? gap > Math.max(spaced * 1.6, spaced + size * 0.12) : (piece.space || segment.space || gap > Math.max(1.2, size * 0.14)) && !/\s$/.test(segment.text) && !/^\s/.test(piece.text)) segment.text += " ";
      segment.space = false;
      segment.text += piece.text;
      const run = segment.runs.at(-1), text = (/\s$/.test(segment.text.slice(0, -piece.text.length)) ? " " : "") + piece.text;
      if (run && run.bold === piece.bold && run.italic === piece.italic && run.caps === piece.caps && Math.abs(run.size - piece.size) < 0.6) run.text += text;
      else segment.runs.push({ text, bold:piece.bold, italic:piece.italic, caps:piece.caps, size:piece.size, font:piece.font });
      segment.end = Math.max(segment.end, piece.end);
      segment.size = Math.max(segment.size, piece.size);
    }
  }
  for (const dot of dots) {
    const segment = segments.find(item => item.x > dot.x && item.x - dot.x < 22 && dot.y > item.y - 1 && dot.y < item.y + item.size * 0.8 && !bullets.test(item.text.trim()[0]));
    if (segment && !segments.some(item => item !== segment && Math.abs(item.y - segment.y) < 2 && item.end < segment.x && dot.x - item.end < 14)) { segment.text = "• " + segment.text; segment.inner = segment.x; }
  }
  for (const item of [...segments, ...segments.flatMap(segment => segment.runs)]) if (odd.test(item.text)) item.text = mend(item.text).replace(/(?!^)[\ue000-\uf8ff]+/gu, " ").replace(/^[\ue000-\uefff\uf100-\uf8ff]+/u, "");
  const real = drawn && spacing(drawn);
  for (const segment of real ? segments : []) { const text = real(segment.text); if (text) { const { bold, italic, size, font } = segment.runs[0]; Object.assign(segment, { text, runs:[{ text, bold, italic, size, font, caps:segment.runs[0].caps }] }); } }
  return segments.filter(segment => { segment.text = words(segment.text); return segment.text && !/^[|·•,–—-]$/.test(segment.text); });
}

// Is there an empty strip down the page with a column of its own on each side?
// Dates beside jobs, and labels beside their values, are one column of rows.
function gutterOf(segments, width) {
  const found = new Map();
  for (let x = width * 0.18; x < width * 0.82; x += 2) {
    const crossing = segments.filter(item => item.x < x && item.end > x).map(item => item.y).sort((a, b) => b - a), edges = [Infinity, ...crossing, -Infinity];
    for (let i = 1; i < edges.length; i++) {
      const inside = segments.filter(item => item.y < edges[i - 1] - 1 && item.y > edges[i] + 1), left = inside.filter(item => item.end <= x), right = inside.filter(item => item.x >= x);
      if (Math.min(left.length, right.length) < 4) continue;
      const id = left.length + ":" + right.length + ":" + Math.round(edges[i]), room = Math.min(...right.map(item => item.x)) - Math.max(...left.map(item => item.end));
      if (!found.has(id)) found.set(id, { x, left, right, top:edges[i - 1], bottom:edges[i], room, score:Math.min(left.length, right.length) * Math.min(1.6, 0.6 + room / 20) });
    }
  }
  const columns = ({ left, right, room }) => {
    if (room < 6) return false;
    const [few, many] = left.length <= right.length ? [left, right] : [right, left];
    const level = few.filter(item => many.some(other => Math.abs(other.y - item.y) < 1.5)).length / few.length;
    const headed = side => side.filter(item => headingOf(closeUp(item.text))).length, one = headed(left), two = headed(right);
    const tags = few.filter(item => onlyDates(item.text) || hasDates(item.text) && item.text.length < 32 || readPlaces(item.text).places.some(place => place.country) && item.text.length < 40).length / few.length;
    const rows = side => new Set(side.map(item => Math.round(item.y / 3))).size;
    if (rows(left) < 4 || rows(right) < 4) return false;
    // A margin that holds only dates, labels and section names belongs to the text beside it.
    if (few === left && !two && few.every(item => item.text.length < 34) && few.filter(item => hasDates(item.text) || isToday(item.text) || headingOf(item.text) || many.some(other => Math.abs(other.y - item.y) < 1.5)).length > few.length * 0.8) return false;
    // Labels pushed against the text they belong to: their right edges line up, not their left ones.
    const start = Math.min(...left.map(item => item.x)), short = left.filter(item => item.x > start + 3 && item.text.length < 34), pushed = short.map(({ end }) => short.filter(item => Math.abs(item.end - end) < 2)).reduce((most, list) => list.length > most.length ? list : most, []);
    if (pushed.length > 3 && pushed.length > left.length * 0.4 && pushed.filter(item => right.some(other => Math.abs(other.y - item.y) < 1.5)).length > pushed.length * 0.7) return false;
    if (tags > 0.55 || few === left && headed(few) < 2 && level > 0.75 && few.every(item => item.text.length < 34)) return false;
    if (one && two) return !(level > 0.95 && Math.min(one, two) < 2 && few.length < 9);
    // Labels in the margin, each on a level with its value, and no heading on the other side.
    const labels = few.filter(item => !headingOf(item.text) || many.some(other => Math.abs(other.y - item.y) < 1.5));
    if (!headed(few) && few.every(item => item.text.length < 34) && few.filter(item => hasDates(item.text) || isToday(item.text) || many.some(other => Math.abs(other.y - item.y) < 1.5)).length > few.length * 0.8) return false;
    if (!(few === left ? two : one) && labels.filter(item => many.some(other => Math.abs(other.y - item.y) < 1.5)).length > labels.length * 0.5) return false;
    // Section names alone in the margin, each beside its own text.
    if (headed(few) > few.length * 0.7) return false;
    return level < 0.75 && few.length > 5 && (one + two > 0 || few.length > 9);
  };
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, 12).find(columns);
}

function linesOf(segments, page, zone = 0) {
  const lines = [];
  for (const item of [...segments].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && line.y - item.y < Math.min(line.size, item.size) * 0.4 && item.x >= line.end - 1) { line.cells.push(item); line.end = Math.max(line.end, item.end); line.size = Math.max(line.size, item.size); }
    else lines.push({ page, zone, x:item.x, y:item.y, end:item.end, size:item.size, cells:[item] });
  }
  // A date in the margin that needed two lines: "04/2023 –" above "Present".
  for (const [i, line] of lines.entries()) {
    if (line.gone) continue;
    const [first] = line.cells, next = [lines[i + 1], lines[i + 2]].find(next => next && !next.gone && next.cells[0].x < first.end && line.y - next.y < line.size * 2);
    if (!next || line.cells.length < 2 || !hasDates(first.text) || !/(?:[-–—/,]|\b(?:to|till|bis|a|à|até|al))$/i.test(first.text)) continue;
    if (Math.abs(next.cells[0].end - first.end) > 4 && Math.abs(next.cells[0].x - first.x) > 4 || next.cells[0].text.length > 22) continue;
    first.text += " " + next.cells.shift().text;
    first.runs = [{ ...first.runs[0], text:first.text }];
    if (next.cells.length) next.x = next.cells[0].x; else next.gone = true;
  }
  // "05/2023" in the margin and "Present" under it, one line each: a start and its end.
  // "Sunday Vietnamese Language ⇥ Norlane" and "School" under it: the first cell ran into the second.
  for (const [i, line] of lines.entries()) {
    const next = lines[i + 1], [one, two] = line.cells;
    if (line.gone || line.cells.length !== 2 || next?.cells.length !== 1 || Math.abs(next.x - line.x) > 1.5 || line.y - next.y > line.size * 1.6 || next.end - next.x > (one.end - one.x) * .7 || hasDates(next.cells[0].text) || isMarked(next.cells[0].text) || headingOf(next.cells[0].text)) continue;
    const word = next.cells[0].text.split(" ")[0].length / next.cells[0].text.length * (next.end - next.x), [before, after] = [one.runs.at(-1), next.cells[0].runs[0]];
    if (one.end + word + line.size < two.x || !before || !after || before.bold !== after.bold || before.italic !== after.italic || Math.abs(before.size - after.size) > .5) continue;
    one.text += " " + next.cells[0].text;
    one.runs.push(...next.cells[0].runs.map((run, at) => at ? run : { ...run, text:" " + run.text }));
    next.gone = true;
  }
  const lead = line => line?.cells.length > 1 && (onlyDates(line.cells[0].text) || isToday(line.cells[0].text)) && !hasRange(line.cells[0].text) ? pointInTime(line.cells[0].text) : undefined, kept = lines.filter(line => !line.gone);
  for (let i = 1; i < kept.length; i++) {
    const [one, two] = [kept[i - 1], kept[i]], from = lead(one), to = lead(two), then = lead(kept[i + 1]);
    if (from?.month === undefined || to === undefined || to.month === undefined && !to.today || Math.abs(one.cells[0].x - two.cells[0].x) > 4 || one.y - two.y > one.size * 2 || !to.today && to.at < from.at || then && !then.today && (to.today ? false : then.at > to.at)) continue;
    one.cells[0].text += " – " + two.cells.shift().text;
    one.cells[0].runs = [{ ...one.cells[0].runs[0], text:one.cells[0].text }];
    two.x = two.cells[0].x;
    i++;
  }
  // A row of a table whose cells needed a second line. Heavier type below it is the next heading.
  const heavy = cell => cell.runs.every(run => run.bold || run.caps);
  let row;
  for (const line of lines.filter(line => !line.gone)) {
    const cells = line.cells.map(cell => row?.cells.find(other => Math.abs(other.x - cell.x) < 2 || other.cells?.includes(cell)));
    if (row && row.cells.length > 2 && !line.cells.some((cell, i) => headingOf(cell.text) || /:$/.test(cell.text) || heavy(cell) && cells[i] && !heavy(cells[i])) && line.cells.length < row.cells.length && row.last - line.y < line.size * 1.7 && cells.every(Boolean) && !line.cells.some((cell, i) => hasDates(cell.text) && !/(?:[–-]|\p{L})$/u.test(hasDates(cells[i].text) ? cells[i].text : "") || isMarked(cell.text)) && row.cells.some(cell => hasDates(cell.text))) {
      line.cells.forEach((cell, i) => { cells[i].text += " " + cell.text; cells[i].runs.push(...cell.runs.map((run, at) => at ? run : { ...run, text:" " + run.text })); });
      line.gone = true;
      row.last = line.y;
    } else { row = line; row.last = line.y; }
  }
  return lines.filter(line => !line.gone);
}

// One page's streams of lines: what stands above the columns, then each column.
function streamsOf(page, number) {
  const segments = segmentsOf(page), gutter = gutterOf(segments, page.width);
  if (!gutter) return { main:linesOf(segments, number), side:[] };
  const { x, bottom, left, right } = gutter;
  // Dates set against the far edge, higher up than the second column begins, belong to the lines they stand beside.
  const inset = Math.min(...right.map(item => item.x)) + 16, begins = Math.max(...right.filter(item => item.x < inset).map(item => item.y)), early = right.filter(item => item.y > begins + 1), far = Math.max(...early.map(item => item.end));
  const top = early.length && early.every(item => far - item.end < 3) && early.every(item => left.some(other => Math.abs(other.y - item.y) < 1.5)) ? Math.min(gutter.top, begins + 2) : gutter.top;
  if (top < gutter.top) for (const side of [left, right]) side.splice(0, side.length, ...side.filter(item => item.y < top - 1));
  const above = segments.filter(item => item.y >= top - 1), below = segments.filter(item => item.y <= bottom + 1);
  const wide = side => Math.max(...side.map(item => item.end)) - Math.min(...side.map(item => item.x)), biggest = Math.max(...segments.map(item => item.size));
  const work = side => side.some(item => headingOf(item.text) === "experience"), named = side => side.some(item => item.size === biggest);
  const flip = work(left) !== work(right) ? work(right) : above.length < 3 && named(left) !== named(right) ? named(right) : wide(right) > wide(left) * 1.1;
  const one = linesOf(flip ? right : left, number, 1), two = linesOf(flip ? left : right, number, 1);
  const even = Math.min(wide(left), wide(right)) / Math.max(wide(left), wide(right)) > 0.8;
  return { main:[...linesOf(above, number), ...one, ...even ? two.map((line, i) => i ? line : { ...line, starts:true }) : [], ...linesOf(below, number)], side:even ? [] : two, x };
}

// Browsers draw a list's bullets as small round shapes, not as characters.
function dotsOf({ fnArray, argsArray }) {
  const dots = [], stack = [];
  let at = [1, 0, 0, 1, 0, 0];
  const by = ([a, b, c, d, e, f]) => { const [g, h, i, j, k, l] = at; at = [a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l]; };
  for (let i = 0; i < fnArray.length; i++) {
    const name = fnArray[i], args = argsArray[i];
    if (name === OPS.save) stack.push(at);
    else if (name === OPS.restore) at = stack.pop() || at;
    else if (name === OPS.transform) by(args);
    else if (name === OPS.constructPath && args[2] && dots.length < 2000) {
      const [left, low, right, high] = args[2], [x1, y1] = put(left, low), [x2, y2] = put(right, high), wide = Math.abs(x2 - x1), tall = Math.abs(y2 - y1);
      if (wide > 1.4 && wide < 6.5 && Math.abs(wide - tall) < 0.8) dots.push({ x:(x1 + x2) / 2, y:(y1 + y2) / 2 });
    }
  }
  function put(x, y) { return [x * at[0] + y * at[2] + at[4], x * at[1] + y * at[3] + at[5]]; }
  return dots;
}

// The words of each page, where they stand, and the names of their fonts.
export async function readPages(pdf) {
  const pages = [], links = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), { items } = await page.getTextContent(), fonts = {};
    // The names, which say bold and italic, are known once the page has been read as a drawing.
    let dots = [], drawn = "";
    try {
      const work = await page.getOperatorList();
      dots = dotsOf(work);
      drawn = work.fnArray.map((name, i) => name === OPS.showText ? work.argsArray[i][0].map(glyph => glyph?.unicode || "").join("") : "").join("");
      for (const name of new Set(items.map(item => item.fontName).filter(Boolean))) if (page.commonObjs.has(name)) fonts[name] = page.commonObjs.get(name)?.name;
    } catch { /* The text still reads without them. */ }
    pages.push({ items, fonts, dots, drawn, width:page.view[2] - page.view[0], height:page.view[3] - page.view[1] });
    // "LinkedIn" and "Portfolio" are often links with no address in the text.
    for (const { url } of await page.getAnnotations()) if (/^https?:\/\//.test(url || "") && links.length < 40) links.push(url);
    page.cleanup();
  }
  return { pages, links };
}

export function layOut(pages) {
  const streams = pages.map(streamsOf);
  // A name or a page number repeated on every page is not part of the text.
  const seen = new Map(), key = line => line.cells.map(cell => cell.text).join(" ").replace(/\d+/g, "#") + "@" + Math.round(line.y / 6);
  for (const { main, side } of streams) for (const id of new Set([...main, ...side].map(key))) seen.set(id, (seen.get(id) || 0) + 1);
  const keep = line => line.page === 0 || seen.get(key(line)) < 2;
  // Contact details at the foot of a page belong to the person, not to the section above them.
  pages.forEach(({ height }, page) => {
    const low = [...streams[page].main, ...streams[page].side].filter(line => line.y < (height || 842) * 0.17);
    const first = low.find(line => { if (line.y > (height || 842) * 0.1) return false; const text = line.cells.map(cell => cell.text).join(" "); return /\S+@\S+\.\w|\w\.\w{2,}\/\w/.test(text) || /^\W*\+?[\d ()-]{8,}/.test(text) && text.replace(/\D/g, "").length > 8 && !hasDates(text); });
    if (first) for (const line of low) if ((line.y <= first.y + 1 || line.y > first.y && line.y - first.y < line.size * 3 && line.x > first.x - 6 && line.end < first.end + 6) && !line.cells.some(cell => headingOf(closeUp(cell.text))) && !isMarked(line.cells[0].text) && line.end - line.x < pages[page].width * 0.7) line.foot = true;
  });
  for (const { side } of streams) for (const line of side) line.stream = 1;
  const main = streams.flatMap(stream => stream.main).filter(keep), side = streams.flatMap(stream => stream.side).filter(keep);
  if (side.length) side[0].starts = side[0].side = true;
  return joinWraps([main, side].filter(list => list.length));
}

function finish(line) {
  // The dot on a timeline marks the date beside it. It is no bullet.
  const [first] = line.cells;
  if (/^[•●○◦▪■]/u.test(first.text) && onlyDates(unmark(first.text))) Object.assign(first, { text:unmark(first.text), inner:undefined, runs:[{ ...first.runs[0], text:unmark(first.text) }] });
  const cells = line.cells, text = cells.map(cell => cell.text).join("\t"), runs = cells.flatMap(cell => cell.runs).filter(run => run.text.trim()), all = test => runs.length > 0 && runs.every(test);
  // Where a bullet's text begins, when the bullet and the text were one piece.
  const inner = cells[0].inner ?? cells[0].x, loose = isMarked(text) && !cells[0].inner;
  return { text, cells, page:line.page, zone:line.zone, x:line.x, y:line.y, end:line.end, inner, loose, size:Math.round(median(runs.map(run => run.size)) * 2) / 2, marked:isMarked(text), starts:line.starts, side:line.side, stream:line.stream || 0, foot:line.foot,
    bold:all(run => run.bold), italic:all(run => run.italic), caps:all(run => run.caps) || /\p{Lu}{3}/u.test(text) && text === text.toUpperCase(), font:runs[0]?.font || "" };
}

// "name@exampl" and "e.com", or "linkedin.com/in/first-" and "last", are one address over two lines.
const cutShort = (line, next) => /^[\w.]+[-._]$/.test(line.text) && /^[\w.-]*@[\w-]+\.\S+$/.test(next.text) || /^\S*@[\w-]*$/.test(line.text) && /^[\w-]*\.[\w.-]+$/.test(next.text) || /^\S*\w\.[a-z]{2,}\/\S*[-/_]$/.test(line.text) && /^[a-z\d][\w/-]*$/.test(next.text);
const runsOn = (line, next, edge) => cutShort(line, next) || line.cells.length === 1 && /^\S*(?:@|\w\.\w{2,}\/|^(?:www|linkedin|github)\.)\S*$/.test(line.text) && /^[\w./-]{1,40}$/.test(next.text) && next.text === next.text.toLowerCase() && !/@|^(?:www\.|(?:linkedin|github)\.)|\w\.[a-z]{2,}\//.test(next.text) && line.end > edge - line.size * 2.2 &&
  (/[-./_@]$/.test(line.text) || /^[-./_]/.test(next.text) || !/\.(?:com|org|net|de|fr|uk|in|io|dev|br|es|it|nl|edu|co\.\w\w)$/.test(line.text) && !/^(?:[\w-]+\.)+[a-z]{2,}$/.test(next.text) || /^[a-z]{1,2}$/.test(next.text));
function joinWraps(streams) {
  const result = [];
  for (const stream of streams) {
    const drops = stream.slice(1).map((line, i) => line.page === stream[i].page ? (stream[i].y - line.y) / Math.max(line.size, 1) : 0).filter(drop => drop > 0.9 && drop < 2.4);
    const usual = median(drops) || 1.3, right = Math.max(...stream.map(line => line.end));
    // Where text of this indent runs to before it wraps.
    const edges = new Map();
    for (const line of stream) { const at = line.zone * 1000 + Math.round((line.cells.at(-1).inner ?? line.cells.at(-1).x) / 8); edges.set(at, Math.max(edges.get(at) || 0, line.end)); }
    let last;
    for (const raw of stream) {
      const line = finish(raw), text = line.text;
      if (last && follows(last, line)) {
        const cell = last.cells.at(-1), hyphen = /\p{Ll}[-\u00ad]$/u.test(cell.text) && /^\p{L}/u.test(text), address = /[a-z0-9-]{2,}\.[\w./-]*[-/.]$/.test(cell.text) && !/\s/.test(text.split(" ")[0]) || runsOn(last, line, last.end);
        cell.text = (hyphen && !address && /^\p{Ll}/u.test(text) ? broken(cell.text, text) : cell.text) + (hyphen || address ? "" : " ") + text;
        cell.runs = [...cell.runs, ...line.cells[0].runs.map((run, i) => i ? run : { ...run, text:(hyphen || address ? "" : " ") + run.text })];
        const { page, x, marked, starts, gap, y } = last, joined = finish({ ...last, cells:last.cells });
        Object.assign(last, joined, { page, x, marked, starts, gap, ...last.loose && { inner:raw.x }, first:last.first ?? y, y:line.y, end:line.end, lead:(last.y - line.y) / line.size });
      } else {
        line.gap = last && last.page === line.page && !line.starts ? (last.y - line.y) / Math.max(line.size, last.size) / usual : 2;
        result.push(last = line);
      }
    }
    function follows(line, next) {
      // "(March 2016" with "– July 2021)" under it: a dash there is no bullet.
      if (line.page === next.page && !next.starts && /\([^()]*\d{4}$/.test(line.text) && /^[–-][^()]{4,20}\)/.test(next.text)) return true;
      if (next.marked || next.starts || next.cells.length > 1 || line.foot !== next.foot) return false;
      const cell = line.cells.at(-1), start = line.cells.length > 1 ? cell.x : line.inner, low = /^\p{Ll}/u.test(next.text);
      if (line.page !== next.page) return low && !headingOf(line.text) && !/[.!?:;]$/.test(line.text) && Math.abs(next.x - start) < 6 && line.cells.length === 1;
      const drop = (line.y - next.y) / next.size;
      if (drop > 0 && drop < 3.2 && low && /\p{Ll}-$/u.test(cell.text) && Math.abs(next.x - start) < 4 && Math.abs(line.size - next.size) <= 0.3) return true;
      if (drop <= 0 || drop > (line.cells.length > 1 ? 2.4 : Math.max(1.9, usual * 1.15)) || line.lead && Math.abs(drop - line.lead) > 0.18 * line.lead || Math.abs(line.size - next.size) > 0.3) return false;
      const centred = Math.abs((line.x + line.end) / 2 - (next.x + next.end) / 2) < 3;
      if (line.loose ? next.x < line.inner - 3 || next.x > line.inner + line.size * 2.5 : Math.abs(next.x - start) > (line.marked ? 5 : 3) && !centred) return false;
      // A date, a new weight or a heading begins something else.
      // "… (Jan 2012 – Jan 2015)" is finished, however far it ran.
      if (/\)$/.test(line.text) && !line.marked && hasRange(line.text.slice(line.text.lastIndexOf("("))) && !low) return false;
      // "BTS Bâtiment ·" with its dates under it, and a line that ended on its year.
      if (/·$/.test(line.text) && !line.marked && onlyDates(next.text)) return true;
      if (/,\s(?:19|20)\d{2}$/.test(line.text) && !line.marked && /^\p{Lu}/u.test(next.text)) return false;
      // Two lines with dates of their own are two entries.
      if (!low && hasRange(line.text) && hasRange(next.text) && !/[(–-]$/.test(line.text)) return false;
      if (line.text.length > 30 && /\s[—–]$/.test(line.text) && line.cells.length === 1) return true;
      if (/^(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?$/.test(next.text) && !runsOn(line, next, line.end) && !line.marked && line.text.length < 60) return false;
      if (/\((?:\p{L}{3,9}\.?)?$|\([^()]*[–-]$/u.test(line.text) && /^[^()]{4,30}\)/.test(next.text)) return true;
      if (onlyDates(next.text) || line.cells.length === 1 && (onlyDates(line.text) || headingOf(line.text)) || headingOf(next.text) && (drop > usual * 1.1 || line.text.length < 30)) return false;
      const before = cell.runs.at(-1), after = next.cells[0].runs[0];
      if (!low && before && after && (before.bold !== after.bold || before.italic !== after.italic)) return false;
      if (line.caps !== next.caps && (line.caps ? line.text.length < 50 : false)) return false;
      const at = line.zone * 1000 + Math.round(start / 8), edge = centred && next.x !== line.x ? right : Math.max(edges.get(at) || 0, edges.get(at + 1) || 0, edges.get(at - 1) || 0);
      if (line.marked || /^\((?!\+?\d)/.test(next.text)) return true;
      // An address that ran out of room carries on without a space.
      if (runsOn(line, next, edges.get(line.zone * 1000 + Math.round(start / 8)) || 0)) return true;
      if (/\S@\S|^\W*\+?[\d ()-]{9,}/.test(next.text) && line.text.length < 60 && line.cells.length === 1 && !line.marked) return false;
      // One address or number to a line, and a narrow list of single words, are not a sentence.
      if (/^\S+@\S+\.\w+$|^[+\d][\d ()-]{7,}$/.test(line.text) || /^\S+@\S+$/.test(next.text) || /^\p{Lu}[\p{L} ]{1,28}:\s/u.test(next.text) || /^(?:[\w-]+\.)+[a-z]{2,}\//.test(next.text) && /\w\.[a-z]{2,}\//.test(line.text)) return false;
      if (edge - start < line.size * 18 && !low && cell.text.split(" ").length < 8 && !/[,&/–]$|\p{L}-$|\b(?:of|and|for|the|in|de|und|et|e|y|to|with|&)$/i.test(cell.text)) return false;
      const word = next.text.split(" ")[0].length / Math.max(1, next.text.length) * (next.end - next.x);
      return line.end + line.size * 0.22 + word > edge - line.size * 0.4;
    }
  }
  return result;
}

// "pay-" then "ments" is one word. "cross-" then "functional" keeps its hyphen.
const halves = /(?:^|[\s(])(?:self|cross|co|non|multi|part|full|long|short|high|low|well|end|on|off|re|pre|post|mid|two|three|four|one|data|user|customer|client|front|back|open|real|third|first|e)-$/i;
const broken = text => halves.test(text) ? text : text.replace(/[-\u00ad]$/, "");
