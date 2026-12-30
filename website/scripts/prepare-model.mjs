// Downloads the model that learn-closeness.mjs reads with, checks it, and keeps it out of the repository.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = resolve(import.meta.dirname, "../node_modules/.cache/minilm");
export const modelFiles = pathToFileURL(dir + "/");
await mkdir(dir, { recursive: true });
const revision = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41";
const base = "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/" + revision + "/";
const hashes = {
  "model.onnx": "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
  "tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
  "tokenizer_config.json": "acb92769e8195aabd29b7b2137a9e6d6e25c476a4f15aa4355c233426c61576b",
};
for (const [name, hash] of Object.entries(hashes)) {
  const file = resolve(dir, name);
  const valid = bytes => createHash("sha256").update(bytes).digest("hex") === hash;
  if (await readFile(file).then(valid, () => false)) continue;
  const response = await fetch(base + (name === "model.onnx" ? "onnx/model_quint8_avx2.onnx" : name));
  if (!response.ok) throw new Error("Could not download " + name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!valid(bytes)) throw new Error("Unexpected model asset " + name);
  await writeFile(file, bytes);
}
for (const wasm of ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]) {
  await copyFile(resolve(import.meta.dirname, "../node_modules/onnxruntime-web/dist", wasm), resolve(dir, wasm));
}
