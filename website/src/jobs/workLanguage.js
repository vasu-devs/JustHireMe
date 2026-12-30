// The action and what it acted on must belong to the same sentence. A tool
// list, a wish, a job title or an employer's benefits aren't work samples.
// Indices are stored with the job. Append new groups at the end.
const actions = [
  "build built rebuild rebuilt make made create design implement develop ship launch deliver produce write wrote construct establish architect deploy introduce author",
  "improve optimize optimise boost streamline accelerate speed sped enhance tune",
  "run ran maintain operate own manage administer monitor oversee oversaw coordinate supervise support handle process track keep kept",
  "analyze analyse investigate research identify study assess measure evaluate interpret audit review examine model forecast predict detect diagnose explore",
  "resolve fix troubleshoot debug repair respond triage mitigate remediate address",
  "lead led mentor train teach taught coach guide hire recruit onboard educate",
  "test validate verify check inspect",
  "sell sold close win won negotiate convert secure acquire renew",
  "automate migrate move transition modernize modernise replace integrate connect transfer",
  "prepare compile reconcile file record report document present publish communicate",
  "interview survey observe conduct perform facilitate organize organise schedule plan execute",
  "provide care assist serve treat counsel advise",
  "decrease cut reduce lower shrink shorten drop halve eliminate",
  "grow grew increase raise expand double",
];
const verbs = new Map();
function forms(word) {
  const base = /^(?:ship|run|win|cut|drop|plan|debug)$/.test(word) ? word + word.at(-1) : word.replace(/e$/, "");
  return [word, word + "s", base.replace(/([^aeiou])y$/, "$1i") + "ed", base + "ing"];
}
actions.forEach((group, i) => {
  for (const word of group.split(" ")) for (const form of forms(word)) if (!verbs.has(form)) verbs.set(form, i);
});
const ignore = new Set(("an and the at for from across in on our their this that your to with of or as by than through new into using including " +
  "used via also are was were has other being ensuring while throughout each under most closely help those several toward " +
  "strategic efficient effectively ensure among necessary continuous timely clearly enabling enable all own will would we " +
  "you can us such about up out make have more key ongoing highly per over them core work use who how end high large day " +
  "scale level strong multiple business team teams teammembers company diverse various existing successful effective " +
  "cross functional internal external global world class leading best great skills working experience needs opportunities " +
  "ability required focus responsible requirements role years looking passionate job projects project stakeholders " +
  "partners members organization based within people results quality different well related complex collaborate provide " +
  "drive support tools tool solutions solution process processes initiatives products product services service activities " +
  "technology technologies technical strategy strategies delivery practices development").split(" "));
const reject = /\b(?:not|no|without|never|unable to|didn['’]t|haven['’]t|(?:want|hope|aim|plan|planning|intend|seek|willing|eager|excited|aspiring|looking|learning|learn|would like) to|learn(?:ed|ing)? how to|interested in|exposure to|experience (?:with|in|of)|(?:willingness|opportunity|ability|desire) to|knowledge of|passion for|optional|preferred|nice to have|a plus|familiarity|training in|coursework|benefits|compensation)\b/i;
export function sentences(text) {
  return text.split(/\n+|(?<=[.!?;])\s+/).map(line => line.replace(/^[\s•*–-]+/, "").trim()).filter(line => line.length >= 10 && line.length <= 320 && !reject.test(line));
}
export function parseWork(line) {
  const words = line.toLowerCase().match(/[a-z]+/g) || [];
  // An action early on, including "you'll …", not "a chance to learn to build …".
  const start = words.slice(0, 5).findIndex(word => verbs.has(word));
  if (start < 0) return;
  const action = verbs.get(words[start]), objects = [];
  for (const word of words.slice(start + 1, start + 15)) {
    if (word.length < 3 || ignore.has(word) || verbs.has(word) && !/^(?:reports?|reporting|tests?|testing|research|interviews?|training|support|design|deployments?|care|sales?|outreach|recruiting|forecasting)$/.test(word)) continue;
    objects.push(word.replace(/ies$/, "y").replace(/(?<![sui])s$/, ""));
  }
  if (objects.length) return { action, objects, phrase:words.slice(start, start + 10).join(" ") };
}
