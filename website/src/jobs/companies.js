// The wall of companies: who is hiring, how many roles they have, and where each tile goes.
import { brands } from "./brands.js";

export const ink = "#10131a";
const black = "#161b2c";
const paints = ["#2f5bff", "#e2401a", "#12855a", "#d62f74", "#0a7d97", "#7446e8", "#1d2436", "#ff8a1f"];

const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
const deeper = hex => "#" + [1, 3, 5].map(at => Math.round(parseInt(hex.slice(at, at + 2), 16) * .97).toString(16).padStart(2, "0")).join("");

// An employer keeps one colour everywhere: its own, or a steady one from the set above.
const painted = new Map();
export function paint(company) {
  const name = company.trim().toLowerCase();
  let found = painted.get(name);
  if (found) return found;
  let hash = 2166136261;
  for (const char of name) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  let back = brands[name] || paints[hash % paints.length], text = "#ffffff";
  // Many brands are black. Two shades keep neighbours apart.
  if (back === black && hash % 2) back = ink;
  // Middling colours are deepened a little until white reads on them. Bright ones take ink.
  if (contrast(back, text) < 2.7) text = ink;
  else while (contrast(back, text) < 4.5) back = deeper(back);
  painted.set(name, found = { back, text });
  return found;
}

// Where two tiles of much the same colour touch, the later one draws a line on that side.
const parts = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
export function seams(names, boxes) {
  const colours = names.map(name => parts(paint(name).back)), near = (a, b) => Math.abs(a - b) < 1.5;
  const alike = (a, b) => colours[a].reduce((sum, n, i) => sum + Math.abs(n - colours[b][i]), 0) < 44;
  const over = (a, from, b, to) => Math.min(a + from, b + to) - Math.max(a, b) > 2;
  return boxes.map((box, i) => {
    const meets = side => boxes.some((other, k) => k !== i && side(other) && alike(i, k));
    return { left:meets(other => near(other.x + other.w, box.x) && over(other.y, other.h, box.y, box.h)), top:meets(other => near(other.y + other.h, box.y) && over(other.x, other.w, box.x, box.w)) };
  });
}

// One role advertised in nine cities is one role with nine places to apply.
export function employers(rows) {
  const found = new Map();
  for (const job of rows) {
    let company = found.get(job.company);
    if (!company) found.set(job.company, company = { name:job.company, titles:new Map() });
    const title = job.title.toLowerCase().replace(/\s+/g, " ").trim();
    const role = company.titles.get(title);
    if (!role) company.titles.set(title, { title:job.title, posted:job.posted, band:job.fit?.band, score:job.fit?.score || 0, openings:[job] });
    else {
      role.openings.push(job);
      if (job.posted > role.posted) role.posted = job.posted;
    }
  }
  return [...found.values()].map(({ name, titles }) => ({ name, roles:[...titles.values()] }));
}

// Who is on the wall and what their number counts. With a profile that is the
// roles that fit. When those are few, the closest others make a second group.
export function wall(rows, fitting) {
  const everyone = employers(rows);
  const count = pick => everyone.map(company => {
    const shown = pick ? company.roles.filter(pick) : company.roles;
    return { ...company, shown, count:shown.length, best:pick ? Math.max(0, ...shown.map(role => role.score)) : 0 };
  }).filter(company => company.count).sort((a, b) => b.best - a.best || b.count - a.count || a.name.localeCompare(b.name));
  const right = role => role.band === "direct" || role.band === "review";
  const fits = fitting ? count(right) : [];
  let close = [];
  if (fitting && fits.length < 24) {
    const next = everyone.flatMap(company => company.roles).filter(role => !right(role) && role.band !== "conflict" && role.score >= 1);
    const best = new Set(next.sort((a, b) => b.score - a.score).slice(0, 90));
    close = count(role => best.has(role));
  }
  const companies = fits.length ? fits : close.length ? [] : count();
  return { everyone, companies, close, fitting:fits.length > 0, none:fitting && !fits.length,
    total:(companies.length ? companies : close).reduce((sum, company) => sum + company.count, 0) };
}

// Squarified tree map. The area of a tile follows its weight, and no tile is a sliver.
export function squares(weights, width, height) {
  const total = weights.reduce((sum, n) => sum + n, 0), out = [];
  if (!total || width <= 0 || height <= 0) return out;
  const areas = weights.map(n => n * width * height / total);
  let x = 0, y = 0, w = width, h = height, at = 0;
  while (at < areas.length) {
    const side = Math.min(w, h);
    let end = at, sum = 0, worst = Infinity;
    while (end < areas.length) {
      const next = sum + areas[end];
      const shape = Math.max(side * side * areas[at] / (next * next), next * next / (side * side * areas[end]));
      if (end > at && shape > worst) break;
      worst = shape; sum = next; end++;
    }
    const depth = sum / side;
    let along = 0;
    for (let i = at; i < end; i++) {
      const length = areas[i] / depth;
      out.push(w >= h ? { x, y:y + along, w:depth, h:length } : { x:x + along, y, w:length, h:depth });
      along += length;
    }
    if (w >= h) { x += depth; w -= depth; } else { y += depth; h -= depth; }
    at = end;
  }
  return out;
}

// The largest lettering that fits, on one line or two. `measure` gives a width at 100px.
export function lettering(name, measure, width, height) {
  const words = name.split(/\s+/), one = Math.min(96, height * .36, width / measure(name) * 100);
  let best = { size:one, lines:[name] };
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const size = Math.min(96, height * .24, width / Math.max(...lines.map(measure)) * 100);
    if (size > best.size * 1.12) best = { size, lines };
  }
  return { ...best, size:Math.max(15, Math.floor(best.size)) };
}
