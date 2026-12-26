// The words marked on someone's résumé are the ones the ranking counts, and no others.
import assert from "node:assert/strict";
import test from "node:test";
import { marker, wanted } from "../src/jobs/marks.js";

const marked = (skills, text) => marker(skills)(text).filter(piece => piece.skill !== undefined).map(piece => [skills[piece.skill], piece.text]);

test("a skill is marked under any of its spellings, and only as a whole word", () => {
  assert.deepEqual(marked(["React", "Kubernetes"], "Built it in ReactJS on K8s, then reacted to feedback."), [["React", "ReactJS"], ["Kubernetes", "K8s"]]);
  assert.deepEqual(marked(["C"], "Wrote C++ and C#."), []);
  assert.deepEqual(marked(["Java"], "JavaScript, Java"), [["Java", "Java"]]);
});

test("an everyday word, or a skill someone says they don't have, is not marked", () => {
  assert.deepEqual(marked(["Go", "Excel"], "Led the go to market plan and helped the team excel."), []);
  assert.deepEqual(marked(["Go"], "Services in Python, Go"), [["Go", "Go"]]);
  assert.deepEqual(marked(["Kafka"], "No experience with Kafka."), []);
});

test("the pieces of a line are the line, letter for letter", () => {
  const find = marker(["Python", "machine learning", "LLMs"]), line = "Python for machine learning:\nLLM agents in python.  ";
  assert.equal(find(line).map(piece => piece.text).join(""), line);
  assert.deepEqual(find(line).map(piece => piece.skill), [0, undefined, 1, undefined, 2, undefined, 0, undefined]);
  assert.deepEqual(find("Nothing to see."), []);
  // Where two skills share words, the longer one that starts first is marked once.
  assert.deepEqual(marked(["design", "product design"], "Product design lead"), [["product design", "Product design"]]);
});

test("five asked-for skills that are written on the résumé, and three that are missing", () => {
  const job = (id, listed, gaps) => ({ id, fit:{ aligned:true, proof:[], listed, gaps } });
  const profile = { introduction:"", experience:"Barista: made coffee, food safety lead", skills:"cash handling, food safety" };
  const roles = [job(1, ["food safety"], ["forklift"]), job(2, ["food safety", "cash handling"], ["forklift", "payroll", "welding", "SAP"]), { ...job(3, ["cash handling"], []), fit:{ aligned:false } }];
  const { asks, gaps } = wanted(profile, { profile, graph:null, roles });
  assert.deepEqual(asks, [{ skill:"food safety", jobs:2 }, { skill:"cash handling", jobs:1 }]);
  assert.deepEqual(gaps, [{ skill:"forklift", jobs:2 }, { skill:"payroll", jobs:1 }, { skill:"welding", jobs:1 }]);
  // Every skill listed has a mark of its own, so holding it always shows something.
  const native = { introduction:"", experience:"Built the app in React Native", skills:"" }, app = [job(1, ["React", "React Native"], [])];
  assert.equal(wanted(native, { profile:{ ...native, skills:"React, React Native" }, graph:null, roles:app }).asks.length, 1);
  // Nothing to count means nothing is claimed.
  assert.deepEqual(wanted(profile, { profile, graph:null, roles:[] }), { asks:[], gaps:[] });
  // A skill they have just taken off the page is no longer said to be on it.
  assert.deepEqual(wanted({ ...profile, skills:"food safety" }, { profile, graph:null, roles }).asks.map(ask => ask.skill), ["food safety"]);
});
