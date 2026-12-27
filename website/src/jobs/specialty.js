// Which parts of the person's experience would they use here? The graph
// links a demonstrated skill to the characteristic duties of that specialty.
// Associations rank jobs only. They cannot supply proof or clear a gap.
import links from "./specialties.js";
import terms from "./workTerms.js";

const ids = new Map(terms.map(([word], id) => [word, id]));
const bySkill = new Map(links.map(([skill, ...pairs]) => {
  const edges = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const id = ids.get(pairs[i]);
    if (id !== undefined) edges.push([id, pairs[i+1] / 100]);
  }
  return [skill, new Map(edges)];
}));

// A named practice in a work example can match a paraphrase in a duty.
// Keep tools separate: a task that often involves Excel cannot prove Excel.
export function practiceIn(skill) {
  if (skill !== skill.toLowerCase() || /licen[cs]e|degree|admission|certification/.test(skill)) return;
  return bySkill.get(skill);
}

export function specialtyOf(has, goalSkills) {
  // Keep inferred skills, titles, licences and credentials out of this path.
  const active = new Map([...has].filter(([name, confidence]) => confidence >= .75 && !/licen[cs]e|degree|admission|certification/i.test(name)));
  if (!active.size) return;
  const focusSkills = new Set(goalSkills.filter(skill => active.has(skill) && bySkill.has(skill)));
  const related = new Map();
  for (const [skill, confidence] of active) for (const [id, weight] of bySkill.get(skill) || []) {
    if (!related.has(id)) related.set(id, new Map());
    related.get(id).set(skill, confidence * weight);
  }

  // Two distinct objects in the SAME duty must point to the SAME skill.
  // A repeated phrase, or a generic word from several duties, counts once.
  function context(duties) {
    let strongest = 0, focus = 0;
    for (const duty of duties) for (let i = 2; i < duty.length; i++) {
      const left = related.get(duty[i]);
      if (!left) continue;
      for (let j = i+1; j < duty.length; j++) {
        const right = related.get(duty[j]);
        if (!right || duty[i] === duty[j]) continue;
        for (const [skill, weight] of left) {
          const second = right.get(skill);
          if (!second) continue;
          const value = Math.sqrt(weight * second);
          strongest = Math.max(strongest, value);
          if (focusSkills.has(skill)) focus = Math.max(focus, value);
        }
      }
    }
    return focusSkills.size ? .5 * (strongest + focus) : strongest;
  }

  return (asked, duties) => {
    // The first few useful skills matter most. An employer listing fewer
    // requirements shouldn't beat a rich posting by leaving out the work.
    let first = 0, second = 0, third = 0;
    for (const { name, weight } of asked) {
      const evidence = active.get(name);
      if (!evidence || !weight) continue;
      const value = evidence * Math.min(1, weight);
      if (value > first) { third = second; second = first; first = value; }
      else if (value > second) { third = second; second = value; }
      else if (value > third) third = value;
    }
    // With neither a duty nor a direct match there is no new information
    // about related skills. Keep the ordinary skill comparison for them.
    if (!first && !duties.length && asked.length) return;
    return { direct:.5 * first + .3 * second + .2 * third, context:context(duties) };
  };
}
