import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import { analyzePosting } from "./requirements.js";
import { deviceStore } from "./storage.js";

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

// Only public posting text can enter this cache. Profile vectors live in the
// ranking worker and disappear when the worker finishes or the profile changes.
const cacheKey = "public-openings:minilm-b941bf19:64-sections-v2";
async function cachedPostings() {
  const db = await deviceStore();
  const cached = await new Promise((resolve, reject) => {
    const read = db.transaction("notebook").objectStore("notebook").get(cacheKey);
    read.onsuccess = () => resolve(read.result || new Map());
    read.onerror = reject;
  });
  return { cached, save: entries => new Promise(resolve => {
    const tx = db.transaction("notebook", "readwrite");
    tx.oncomplete = tx.onabort = resolve;
    tx.objectStore("notebook").put(entries, cacheKey);
  }) };
}

// Use separate role and qualification views. Share identical public passages
// across jobs, but never persist the subset a candidate's interests selected.
function passage(title, body) {
  const parts = body.split(/\n+/).map(line=>line.replace(/^[•* -]+/,"").trim()).filter(Boolean);
  const text = parts.length < 3 ? parts.join(" ") :
    [parts[0],parts[Math.floor(parts.length/2)],parts.at(-1)].map(s=>s.slice(0,110)).join(". ");
  return (title + ". " + text).replace(/\s+/g," ").slice(0,420);
}

export async function embed(graph, jobs, publicCount) {
  const encode = await encoder();
  const { cached, save } = await cachedPostings().catch(() => ({ cached: new Map() }));
  const nodes = new Map(), postings = new Map();
  const modest = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  const batchSize = modest ? 4 : 8;
  // The full graph always contributes to the text pass. Bound neural work on
  // unusually fragmented imports and put substantive work examples first.
  const priority = node => ({person:0,experience:1,projects:1,skill:2})[node.kind] ?? 3;
  // A job is read point by point. A whole entry would not fit the model.
  const pending = graph.nodes.flatMap(node => node.units ? node.units.map(unit => ({ ...unit, kind:node.kind })) : node)
    .filter(node => node.text).sort((a,b)=>priority(a)-priority(b)).slice(0,modest ? 48 : 96).map(node => ({
    text: node.text, store: vector => nodes.set(node.id, vector),
  }));
  const pairs = jobs.map(job => {
    const {role,qualifications} = analyzePosting(job);
    const primary = passage(job.title,role || qualifications);
    const secondary = role && qualifications && passage(job.title,qualifications);
    return [primary, secondary && secondary !== primary ? secondary : null];
  });
  const texts = pairs.flat().filter(Boolean);
  for (const text of new Set(texts)) {
    if (cached.has(text)) postings.set(text, cached.get(text));
    else pending.push({ text, store: vector => postings.set(text, vector) });
  }
  for (let start = 0; start < pending.length; start += batchSize) {
    const batch = pending.slice(start, start + batchSize);
    const vectors = await encode(batch.map(item => item.text));
    batch.forEach((item, i) => item.store(vectors[i]));
  }
  // A profile-specific subset could reveal private interests. Only write a
  // cache when the worker supplied the entire public feed in catalog order.
  if (save && publicCount) {
    const publicOnly = new Map(pairs.slice(0,publicCount).flat().filter(Boolean)
      .map(text => [text,postings.get(text)]));
    await save(publicOnly).catch(() => {});
  }
  return {nodes, jobs:pairs.map(([text])=>postings.get(text)),
    requirements:pairs.map(([,text])=>postings.get(text))};
}
