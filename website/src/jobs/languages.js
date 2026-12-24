// Spoken languages, and the countries where someone living there probably
// speaks them. Case matters: "Polish" is a language and "polish" is not.
const spokenIn = {
  Afrikaans:"za", Arabic:"ae sa qa kw bh om eg jo lb ma tn dz iq", Bengali:"in bd", Bulgarian:"bg", Cantonese:"hk cn", Catalan:"es", Chinese:"cn tw hk sg", Croatian:"hr", Czech:"cz",
  Danish:"dk", Dutch:"nl be", Estonian:"ee", Farsi:"ir", Filipino:"ph", Finnish:"fi", Flemish:"be", French:"fr be ch lu", German:"de at ch", Greek:"gr cy", Gujarati:"in", Hebrew:"il", Hindi:"in",
  Hungarian:"hu", Icelandic:"is", Indonesian:"id", Italian:"it", Japanese:"jp", Kannada:"in", Khmer:"kh", Korean:"kr", Latvian:"lv", Lithuanian:"lt", Malay:"my", Malayalam:"in", Mandarin:"cn tw sg",
  Marathi:"in", Norwegian:"no", Persian:"ir", Polish:"pl", Portuguese:"pt br", Punjabi:"in pk", Romanian:"ro md", Russian:"ru by kz", Serbian:"rs", Slovak:"sk", Slovenian:"si",
  Spanish:"es mx ar co cl pe uy ec cr", Swahili:"ke tz", Swedish:"se", Tagalog:"ph", Tamil:"in lk", Telugu:"in", Thai:"th", Turkish:"tr", Ukrainian:"ua", Urdu:"pk in", Vietnamese:"vn",
};
const names = Object.keys(spokenIn).join("|");
export const spoken = new RegExp("\\b(?:English|" + names + ")\\b", "i");
const only = new RegExp("^(?:English|" + names + ")$", "i");
export const isLanguage = text => only.test(text);
// "Polish the interface" is a verb.
const found = "\\b(?!Polish(?:ing)? (?:the|your|our|its|up|every|each|an?)\\b)(?:" + names + ")\\b";
const named = new RegExp(found, "g"), any = new RegExp(found);
const same = { Chinese:"Mandarin", Filipino:"Tagalog", Flemish:"Dutch", Persian:"Farsi" };
const read = text => [...new Set((text.match(named) || []).map(name => same[name] || name))];

const required = /\b(?:fluen(?:t|cy)|proficien(?:t|cy)|(?<!\b(?:cloud|digital|AI)[- ])native(?! (?:apps?|mobile|ads?|advertising|cloud|ios|android|integrations?|applications?|code|content|platforms?|experiences?|digital)\b)|bilingual|trilingual|mother tongue|business[- ]level|full professional|[BC][12]|speak(?:s|ing|ers?)?|language (?:skills|requirements?)|spoken|written and verbal|verbal and written|command of)\b/i;
const optional = /\b(?:prefer\w*|plus|pluses|bonus|advantage\w*|nice[- ]to[- ]have|desir\w+|ideal\w*|asset|helpful|optional|beneficial|compensation|differential|welcome|useful|appreciated|valued?|not (?:required|essential|necessary|mandatory)|such as|would be|another|additional|other languages?|may|can be|great if|English(?: and)?\s*(?:\/|or)|or English)\b/i;
const kitchen = /\b(?:chef|commis|cook|kitchen|cuisine|restaurant)\b/i;

export const namesLanguage = text => any.test(text);

// Each entry is one demand, and any language in it will do: "Danish, Swedish
// or Norwegian".
export function languagesNeeded(title, lines = []) {
  const needs = any.test(title) && !kitchen.test(title) ? [read(title)] : [];
  for (const line of lines) {
    if (!any.test(line)) continue;
    for (const clause of line.split(/[.;!?]\s/)) {
      if (any.test(clause) && required.test(clause) && !optional.test(clause)) needs.push(read(clause));
    }
  }
  return needs;
}

// What the profile says. Someone who lists no language at all is taken to speak
// what people speak in the places they asked for.
export function languagesOf(profile, places) {
  const skills = profile.skills || "", listed = spoken.test(skills);
  const known = read(skills.replace(/(?<!\p{L})\p{Ll}/gu, letter => letter.toUpperCase()));
  for (const text of [profile.goal, profile.introduction, profile.experience, profile.projects, profile.education, profile.certificates]) known.push(...read(text || ""));
  if (!listed) for (const [name, countries] of Object.entries(spokenIn))
    if (places.some(place => place.country && countries.split(" ").includes(place.country))) known.push(same[name] || name);
  return new Set(known);
}
