import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from "d3-force";

export const kinds = {
  person: ["Profile", "var(--ink)"],
  skill: ["Skill", "#27785c"],
  projects: ["Project", "#b47621"],
  experience: ["Experience", "#d65321"],
  education: ["Education", "#727b32"],
  certificates: ["Certification", "#796190"],
  awards: ["Achievement", "#ac5060"],
};

// D3 mutates its inputs. Keep positions and velocities separate from the
// evidence graph used by ranking and document generation.
export function layout(graph, center) {
  const nodes = graph.nodes.map(node => ({ ...node, links: [] }));
  const lookup = new Map(nodes.map(node => [node.id, node]));
  const links = graph.edges.map(({from, to, relation}) => {
    const source = lookup.get(from), target = lookup.get(to);
    source.links.push(target);
    target.links.push(source);
    return { source, target, evidence: relation === "uses" };
  });
  for (const node of nodes) {
    node.radius = node.kind === "person" ? 15 : 5.5 + Math.min(6, (node.links.length - 1) * 1.6);
  }
  if (center) {
    const origin = lookup.get(center.id);
    origin.x = origin.y = origin.fx = origin.fy = 0;
    origin.links.forEach((node,i) => {
      const angle = 2 * Math.PI * i / origin.links.length - Math.PI/2;
      node.x = 170 * Math.cos(angle);
      node.y = 112 * Math.sin(angle);
    });
  }
  const simulation = forceSimulation(nodes).stop()
    .force("links", forceLink(links).distance(link => center ? 140 : link.evidence ? 73 : 170)
      .strength(link => center ? 0.32 : link.evidence ? 0.62 : link.target.links.length === 1 ? 0.1 : 0.035))
    .force("charge", forceManyBody().strength(-640))
    .force("spacing", forceCollide().radius(node => node.radius + 27).iterations(2))
    .force("horizontal", forceX().strength(0.042))
    .force("vertical", forceY().strength(0.12));
  simulation.tick(nodes.length > 200 ? 40 : 150);
  return { nodes, links, lookup, simulation };
}

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function fit(nodes, width, height) {
  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const sx = (width - Math.min(166, width * 0.3)) / Math.max(1, right - left);
  const sy = (height - 98) / Math.max(1, bottom - top);
  // Reflow the same layout for a portrait canvas without shrinking text.
  const x = Math.min(sx, 2.3), y = Math.min(sy, 2.3);
  return { x, y, centerX: (left + right) / 2, centerY: (top + bottom) / 2, zoom: 1 };
}

export function zoomAt(camera, factor, x, y) {
  const zoom = clamp(camera.zoom * factor, 0.25, 8);
  const offset = 1 / camera.zoom - 1 / zoom;
  return { ...camera, zoom, centerX: camera.centerX + offset * x / camera.x,
    centerY: camera.centerY + offset * y / camera.y };
}

export function project(node, camera, width, height) {
  return {
    x: width / 2 + (node.x - camera.centerX) * camera.x * camera.zoom,
    y: height / 2 + (node.y - camera.centerY) * camera.y * camera.zoom,
    r: node.radius * (width < 420 ? 0.8 : 1) * clamp(Math.sqrt(camera.zoom), 0.65, 1.8),
  };
}

const measure = document.createElement("canvas").getContext("2d");
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// Place labels in screen space. Give the selection and its neighbours first
// choice. Zooming in reveals labels that would otherwise collide.
export function annotations(points, width, height, focus, near) {
  const labels = new Map();
  const occupied = [];
  const order = [];
  for (const [node, pt] of points) {
    const { x, y, r } = pt;
    if (x < -r || x > width + r || y < -r || y > height + r) continue;
    occupied.push({ x: x-r-3, y: y-r-3, w: 2*r+6, h: 2*r+6 });
    const rank = node === focus ? Infinity : (near.has(node) ? 10000 : 0) + node.links.length;
    order.push({node, pt, rank});
  }
  order.sort((a, b) => b.rank - a.rank);
  const small = width < 550;
  for (const { node, pt: { x, y, r } } of order) {
    const isRoot = node.kind === "person";
    const size = (small ? 13 : 15) + (isRoot ? 2 : 0);
    const bold = isRoot || node === focus;
    measure.font = (bold ? "700 " : "400 ") + size + 'px "Instrument Sans", sans-serif';
    const max = Math.min(width-18, small ? 126 : 202);
    const words = node.label.trim().split(/\s+/);
    const lines = [];
    while (words.length && lines.length < 2) {
      let text = words.shift();
      while (words.length && measure.measureText(text + " " + words[0]).width < max) text += " " + words.shift();
      if ((words.length && lines.length === 1) || measure.measureText(text).width > max) {
        text = text.slice(0, 40);
        while (text && measure.measureText(text + "…").width > max) text = text.slice(0, -1);
        text += "…";
      }
      lines.push(text);
    }
    const w = Math.max(...lines.map(line => measure.measureText(line).width)) + 9;
    const h = (size + 3) * lines.length + 4;
    const mid = clamp(x - w/2, 2, width - w - 2);
    const choices = [[mid, y+r+4], [mid, y-r-h-4], [x+r+5, y-h/2], [x-r-w-5, y-h/2]];
    for (const [left, top] of choices) {
      const box = {x:left, y:top, w, h};
      if (left < 0 || top < 0 || left+w > width || top+h > height) continue;
      if (occupied.some(taken => overlaps(box, taken))) continue;
      occupied.push(box);
      labels.set(node, { x: left+w/2, y: top+(size+7)/2, lines, size, bold });
      break;
    }
  }
  return labels;
}
