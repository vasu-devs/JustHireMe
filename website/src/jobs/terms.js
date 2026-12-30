// Match whole terms, including punctuation in skills such as C++ and Node.js.
export function mentions(text, term) {
  if (!term) return false;
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^\\p{L}\\p{N}])" + literal + "($|[^\\p{L}\\p{N}])", "iu").test(text);
}

// What someone types in the search box, read as words. "react" finds React,
// not "interact", and "java" doesn't find JavaScript.
const short = { ml:"machine learning", ai:"artificial intelligence", qa:"quality assurance", hr:"human resources",
  sre:"site reliability", swe:"software engineer", js:"javascript", ts:"typescript", k8s:"kubernetes", vp:"vice president", sr:"senior", senior:"sr",
  reactjs:"react", node:"node.js", nodejs:"node.js", cs:"computer science", vuejs:"vue", nextjs:"next.js", dotnet:".net", postgres:"postgresql", gcp:"google cloud", aws:"amazon web services", llm:"large language model" };
// Two names for one job. Next to another word they mean the same: a "frontend
// developer" is hired as a Frontend Engineer.
const twins = { developer:["engineer", "engineering"], engineer:["developer", "engineering"], programmer:["developer", "engineer"], accountant:["accounting"], recruiter:["recruitment", "talent acquisition"] };
// "Jobs in Berlin" asks for Berlin. The small words, and the ones for "job", ask for nothing.
const small = new Set("a an and around at for from in near of on or the to with".split(" "));
const jobWords = new Set("job jobs role roles opening openings position positions vacancy vacancies".split(" "));
const joined = /\b(front|back)[ -]?end\b|\b(full)[ -]?stack\b/g;
const home = /\bwork(?:ing)?[- ]from[- ]home\b|\bwfh\b/g, office = /\bon[- ]?site\b/g, close = /\bnear me\b/g;
const letter = /[\p{L}\p{N}]/u;
export function searchTerms(typed) {
  const words = typed.toLowerCase().replace(joined, (all, end, full) => full ? "fullstack" : end + "end").replace(home, "remote").replace(office, "on-site").replace(close, " ").replace(/[,;?!]+/g, " ").trim();
  const all = words ? words.split(/\s+/) : [], left = all.filter(word => !small.has(word) && !jobWords.has(word));
  const list = left.length || all.some(word => jobWords.has(word)) ? left : all;
  return list.map(word => {
    const [, first, last] = word.match(/^(front|back|full)(end|stack)$/) || [];
    return first ? [word, first + "-" + last, first + " " + last] : word === "on-site" ? [word, "onsite", "on site"] : short[word] ? [word, short[word]] :
      list.length > 1 && twins[word] ? [word, ...twins[word]] : [word];
  });
}

// A name may be half typed, so its words count from their first letters. In
// a description the whole word has to be there.
export function hasWord(text, word, whole) {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (at && letter.test(word[0]) && letter.test(text[at - 1])) continue;
    const next = text[at + word.length] || " ";
    if (!whole || !letter.test(word.at(-1))) return true;
    if (next === "+" || next === "#") continue;
    if (!letter.test(next) || next === "s" && !letter.test(text[at + word.length + 1] || " ")) return true;
  }
  return false;
}

// "Recruit" is in Recruiter and Recruitment. "Excel" isn't in Excellence: that is only how the word starts.
const endings = new Set("s es d ed r er ers ing ings ment ments ant ants ist ists ship y".split(" "));
export function closeTo(name, word) {
  let near = 0;
  for (let at = name.indexOf(word); at >= 0; at = name.indexOf(word, at + 1)) {
    if (at && letter.test(name[at - 1]) && letter.test(word[0])) continue;
    let end = at + word.length;
    while (end < name.length && letter.test(name[end])) end++;
    if (endings.has(name.slice(at + word.length, end))) return 2;
    near = 1.5;
  }
  return near;
}

// 3: the title, the employer or the place says it all. 2: it starts that way.
// 1: some words are only in the description. 0: something is missing.
export function searchRank(terms, name, description, loose = false) {
  let rank = 3;
  for (const spellings of terms) {
    const found = spellings.some(word => hasWord(name, word, true)) ? 3 :
      spellings.some(word => (loose || word.length > 2) && hasWord(name, word)) ? 2 :
      spellings.some(word => hasWord(description, word, !loose)) ? 1 : 0;
    if (!found) return 0;
    rank = Math.min(rank, found);
  }
  return rank;
}
