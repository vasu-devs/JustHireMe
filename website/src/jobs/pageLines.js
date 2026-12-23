import { isMarked } from "./entries.js";

const glyph = /^[\s\uf000-\uf0ff•●▪■◦‣∙·➢►§Øüo–—-]$/u;

// Turn the positioned text of one PDF page back into the lines a person sees:
// a wide gap becomes a tab, a bullet stays with its text, and a line that only
// wrapped because it ran out of room is joined to the next one.
export function pageLines(items, pageWidth = 595, first = false) {
  const rows = [];
  let row, broken = true;
  for (const item of items) {
    if (!("str" in item)) continue;
    const [a, b, , , x, y] = item.transform;
    const size = Math.hypot(a, b) || item.height || 10;
    if (item.str.trim() || (row && !broken)) {
      const moved = row && Math.abs(row.y - y) > Math.max(3, size * 0.55);
      if (!row || moved || broken) {
        if (!item.str.trim()) { broken ||= item.hasEOL; continue; }
        // A date set at the right edge can arrive after its line has ended.
        const same = !moved && row && row.page && Math.abs(row.y - y) <= 1.5 && x > row.end + size;
        if (same) row.text += "\t";
        else rows.push(row = { text:"", x, y, end:x, size, font:item.fontName, page:true });
        broken = false;
      } else if (row.text && x - row.end > size * 1.6 && item.str.trim()) row.text += "\t";
      else if (row.text && x - row.end > Math.max(1.2, size * 0.14) && !/\s$/.test(row.text) && !/^\s/.test(item.str)) row.text += " ";
      if (item.str.trim()) {
        if (row.text.trim().length === 1 && glyph.test(row.text.trim()) && x > row.x + size * 0.4) { row.text = "• "; row.inner = x; }
        row.last = item;
      }
      row.text += item.str;
      if (item.str.trim()) row.end = Math.max(row.end, x + item.width);
      if (/^\s*[•●▪■◦‣∙\uf0b7]\s*\S/u.test(row.text) && row.inner === undefined && item.str.trim()) row.inner = item.str.length > 1 ? row.x : x;
    }
    if (item.hasEOL) broken = true;
  }
  const filled = rows.filter(item => item.text.trim());

  const lines = [], sizes = [];
  let before;
  for (const [i, line] of filled.entries()) {
    const text = line.text.replace(/[^\S\t]+/g, " ").trim();
    if (before && wraps(before.row, line, text)) {
      const hyphen = /\p{Ll}-$/u.test(lines.at(-1)) && /^\p{Ll}/u.test(text);
      lines[lines.length - 1] += (hyphen ? "" : " ") + text;
      before = { row:{ ...line, x:before.row.x, inner:before.row.inner, marked:before.row.marked } };
    } else {
      lines.push(text);
      sizes.push(line.size);
      line.marked = isMarked(text);
      before = { row:line };
    }
    if (!filled[i + 1]) break;
  }
  // With a sidebar on the left the name comes after it. Start at the name: it is
  // the largest text on the page.
  const top = sizes.indexOf(Math.max(...sizes)), usual = [...sizes].sort((a, b) => a - b)[sizes.length >> 1];
  if (first && top > 2 && sizes[top] > usual * 1.5 && !/r[eé]sum[eé]|curriculum|\d/i.test(lines[top])) return [...lines.slice(top), "Contact", ...lines.slice(0, top)];
  return lines;

  function wraps(line, next, text) {
    if (isMarked(text) || /\t/.test(line.text) || /\t/.test(text)) return false;
    const drop = line.y - next.y;
    if (drop <= 0 || drop > line.size * 1.9 || Math.abs(line.size - next.size) > 0.6) return false;
    // Bullets hang: their next line starts under the text, not under the mark.
    if (line.marked ? next.x < line.x + 2 && !/^\p{Ll}/u.test(text) : Math.abs(next.x - line.x) > 4) return false;
    if (!line.marked && next.font !== line.font && !/^\p{Ll}/u.test(text)) return false;
    // Measure the column this line sits in, then ask whether one more word fits.
    const column = filled.filter(item => Math.abs(item.x - line.x) < 60 && !/\t/.test(item.text));
    const right = Math.max(...column.map(item => item.end));
    if (column.length < 3 || right - line.x < pageWidth * 0.2) return false;
    const word = text.split(" ")[0].length * line.size * 0.5;
    return line.end + line.size * 0.25 + word > right - 1;
  }
}
