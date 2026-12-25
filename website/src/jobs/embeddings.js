import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import { analyzePosting } from "./requirements.js";

const size = 384;
async function asset(file) {
  const response = await fetch("/models/minilm/" + file, { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Model asset unavailable");
  return file.endsWith(".json") ? response.json() : new Uint8Array(await response.arrayBuffer());
}

async function encoder() {
  const [config, vocab, model, runtime] = await Promise.all([
    asset("tokenizer_config.json"), asset("tokenizer.json"), asset("model.onnx"), asset("ort-wasm-simd-threaded.wasm"),
  ]);
  const tokenizer = new Tokenizer(vocab, config);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: new URL("/models/minilm/ort-wasm-simd-threaded.mjs", self.location.origin).href };
  ort.env.wasm.wasmBinary = runtime;
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  return async texts => {
    const ids = texts.map(text => {
      const tokens = tokenizer.encode(text).ids;
      return tokens.length > 64 ? [...tokens.slice(0, 63), tokens.at(-1)] : tokens;
    });
    const width = Math.max(...ids.map(row => row.length));
    const inputs = {};
    for (const name of session.inputNames) {
      const data = new BigInt64Array(width * ids.length);
      ids.forEach((row, i) => {
        if (name === "input_ids") data.set(row.map(BigInt), width * i);
        if (name === "attention_mask") data.fill(1n, width * i, width * i + row.length);
      });
      inputs[name] = new ort.Tensor("int64", data, [ids.length, width]);
    }
    const outputs = await session.run(inputs);
    const hidden = outputs.last_hidden_state;
    if (hidden.dims[2] !== size) throw new Error("Unexpected MiniLM output");
    // Mean-pool only real tokens. The subsequent L2 normalization cancels
    // the division by token count, giving a unit vector for cosine scoring.
    return ids.map((row, i) => {
      const vector = new Float32Array(size);
      for (let j = 0; j < row.length; j++) {
        const offset = (i * width + j) * size;
        for (let k = 0; k < size; k++) vector[k] += hidden.data[offset + k];
      }
      const norm = Math.hypot(...vector);
      if (!norm) throw new Error("Empty embedding");
      return vector.map(value => value / norm);
    });
  };
}

// The model stays loaded while the ranking worker lives, and a text it has
// already read is never read twice. Nothing here is written to the device.
let encoding;
export const load = () => encoding ||= encoder().catch(error => { encoding = undefined; throw error; });
const known = new Map();

// Use separate role and qualification views. Share identical public passages
// across jobs.
export function passage(title, body) {
  const parts = body.split(/\n+/).map(line=>line.replace(/^[•* -]+/,"").trim()).filter(Boolean);
  const text = parts.length < 3 ? parts.join(" ") :
    [parts[0],parts[Math.floor(parts.length/2)],parts.at(-1)].map(s=>s.slice(0,110)).join(". ");
  return (title + ". " + text).replace(/\s+/g," ").slice(0,420);
}

// `wanted` says whether this ranking still matters. A newer profile stops it.
export async function embed(graph, jobs, wanted = () => true) {
  const encode = await load();
  const modest = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  const batchSize = modest ? 4 : 8;
  // The full graph always contributes to the text pass. Bound neural work on
  // unusually fragmented imports and put substantive work examples first.
  const priority = node => ({person:0,experience:1,projects:1,skill:2})[node.kind] ?? 3;
  // A job is read point by point. A whole entry would not fit the model.
  const nodes = graph.nodes.flatMap(node => node.units ? node.units.map(unit => ({ ...unit, kind:node.kind })) : node)
    .filter(node => node.text).sort((a,b)=>priority(a)-priority(b)).slice(0,modest ? 48 : 96);
  const pairs = jobs.map(job => {
    const {role,qualifications} = analyzePosting(job);
    const primary = passage(job.title,role || qualifications);
    const secondary = role && qualifications && passage(job.title,qualifications);
    return [primary, secondary && secondary !== primary ? secondary : null];
  });
  if (known.size > 4000) known.clear();
  // Every text in a batch costs as much as its longest one.
  const pending = [...new Set([...nodes.map(node => node.text), ...pairs.flat()])].filter(text => text && !known.has(text))
    .sort((a, b) => a.length - b.length);
  for (let start = 0; start < pending.length; start += batchSize) {
    if (!wanted()) throw new DOMException("A newer profile replaced this one.", "AbortError");
    const batch = pending.slice(start, start + batchSize);
    (await encode(batch)).forEach((vector, i) => known.set(batch[i], vector));
  }
  return { nodes:new Map(nodes.map(node => [node.id, known.get(node.text)])),
    jobs:pairs.map(([text]) => known.get(text)), requirements:pairs.map(([, text]) => known.get(text)) };
}
