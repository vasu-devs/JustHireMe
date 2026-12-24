import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const digest = bytes => createHash("sha256").update(bytes).digest("base64");
const pinned = ["pageviews.js", "favicon.svg", "favicon.ico", "apple-touch-icon.png", "icon-32.png", "icon-96.png", "icon-192.png",
  "icon-512.png", "site.webmanifest", "justhireme.svg", "shortlist.svg", "shortlist-icon.svg", "fonts/jhm-bazaar.woff2", "fonts/dm-sans.woff2",
  "fonts/sofia-sans.woff2", "fonts/sofia-sans-condensed.woff2", "fonts/sofia-sans-extra-condensed.woff2", "ios/fonts/InstrumentSans-Regular.ttf",
  "ios/fonts/InstrumentSans-Bold.ttf", "ios/fonts/InstrumentSerif-Regular.ttf"];
// The page itself. Everything else is kept when it is first used, or all at
// once for someone who has added a résumé.
const first = /^\/(?:fonts\/|shortlist|justhireme\.svg|favicon\.svg)/;
const model = ["model.onnx", "tokenizer_config.json", "tokenizer.json", "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs"].map(file => "models/minilm/" + file);

// Build a manifest from the actual output, including lazy imports, CSS and
// both workers. The service worker never learns about a user's activity.
export function webtestOffline() {
  return {
    name: "webtest-offline",
    apply: "build",
    enforce: "post",
    config() {
      // Keep earlier worker paths stable while existing browser installs
      // migrate to the root scope. Desktop and iOS are separate entries.
      return {
        worker: {rollupOptions:{output:{entryFileNames:"webtest/assets/[name]-[hash].js"}}},
        build: {rollupOptions:{output:{assetFileNames(asset) {
          const path = (asset.names?.[0] || asset.name || "").startsWith("pdf.worker.") ? "webtest/assets" : "assets";
          return path + "/[name]-[hash][extname]";
        }}}},
      };
    },
    async writeBundle({dir}) {
      const html = await readFile(resolve(dir, "index.html"), "utf8");
      const worker = await readFile(new URL("./webtest-worker.js", import.meta.url), "utf8");
      const names = new Map();
      for (const folder of ["assets","webtest/assets"]) {
        for (const entry of await readdir(resolve(dir,folder),{withFileTypes:true})) {
          if (entry.isFile()) names.set(entry.name, folder+"/"+entry.name);
        }
      }
      const files = new Map();
      // Vite emits worker entry points as assets, not ordinary chunk imports.
      // Walk generated file references, starting from the job board HTML only.
      async function collect(source) {
        for (const [name,path] of names) {
          if (files.has(name) || !source.includes(name)) continue;
          const bytes = await readFile(resolve(dir,path));
          files.set(name, ["/" + path, "sha256-" + digest(bytes)]);
          if (/\.(?:js|mjs|css)$/.test(name)) await collect(bytes.toString());
        }
      }
      await collect(html);
      for (const name of ["fit-worker-","pdf.worker."]) {
        if (![...files.values()].some(([path])=>path.startsWith("/webtest/assets/"+name)))
          throw new Error("Missing scoped offline worker entry: " + name);
      }
      const manifest = async paths => Promise.all(paths.map(async path =>
        ["/"+path, "sha256-"+digest(await readFile(resolve(dir,path)))]));
      const app = [...files.values(), ...await manifest(pinned)];
      const linked = await readFile(resolve(dir, files.get([...files.keys()].find(name => /^main-.*\.css$/.test(name) && html.includes(name)))[0].slice(1)), "utf8");
      const start = app.map(([path]) => path).filter(path => first.test(path) || html.includes(path) || /\.(?:woff2|css)$/.test(path) && linked.includes(path));
      const models = await manifest(model);
      const metadata = JSON.stringify({html, start, app, models});
      const version = digest(metadata + worker);
      const modelVersion = digest(JSON.stringify(models));
      await writeFile(resolve(dir, "webtest-sw.js"),
        "const build = " + metadata + ";\nconst version = " + JSON.stringify(version) +
        ";\nconst modelVersion = " + JSON.stringify(modelVersion) + ";\n" + worker);
    },
  };
}
