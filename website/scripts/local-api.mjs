import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

// Run the deployed functions inside `npm run dev` and `npm run preview`, with
// the same rewrites. There is no store locally, so the board comes from
// data/openings.br (`npm run collect`) and forms report "not configured".
const root = new URL("../", import.meta.url);

function rewrite(url, rules) {
  for (const { source, destination } of rules) {
    const names = [];
    const pattern = new RegExp("^" + source.replace(/[.]/g, "\\.").replace(/:(\w+)/g, (_,name) => { names.push(name); return "([^/]+)"; }) + "/?$");
    const match = pattern.exec(url.pathname);
    if (!match) continue;
    let target = destination;
    names.forEach((name,i) => { target = target.replace(":"+name, match[i+1]); });
    const next = new URL(target, url);
    for (const [key,value] of url.searchParams) next.searchParams.append(key,value);
    return next;
  }
  return url;
}

async function body(req) {
  const parts = [];
  for await (const part of req) parts.push(part);
  const text = Buffer.concat(parts).toString();
  try { return text ? JSON.parse(text) : undefined; } catch { return text; }
}

export function localApi() {
  async function connect(server) {
    const { rewrites } = JSON.parse(await readFile(new URL("vercel.json", root), "utf8"));
    server.middlewares.use(async (req, res, next) => {
      const url = rewrite(new URL(req.url, "http://localhost"), rewrites);
      // Vite's SPA fallback otherwise sends directory links back to the board.
      if (/^\/(?:how-it-works|web-privacy|about)\/?$/.test(url.pathname)) {
        req.url = url.pathname.replace(/\/?$/, "/index.html") + url.search;
        return next();
      }
      const name = /^\/api\/([a-z-]+)$/.exec(url.pathname)?.[1];
      if (!name || !existsSync(new URL("api/"+name+".js", root))) return next();
      req.query = Object.fromEntries(url.searchParams);
      if (req.method === "POST") req.body = await body(req);
      res.status = code => { res.statusCode = code; return res; };
      res.json = data => { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(data)); };
      try { await (await import(new URL("api/"+name+".js", root))).default(req, res); }
      catch (error) { next(error); }
    });
  }
  return { name:"local-api", configureServer:connect, configurePreviewServer:connect };
}
