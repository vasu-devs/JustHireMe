// The names people give the parts of a résumé, in the languages most of them
// are written in. A line is a heading when every word on it belongs here.
export const fold = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ł/g, "l").replace(/ı/g, "i").replace(/[’‘`´]/g, "'");

// Earlier rows win: "Project experience" is projects, "Skills summary" is skills.
const vocabulary = [
  ["other", "interests interest hobbies hobby references referees reference referral declaration interessen hobbys referenzen interets loisirs intereses aficiones referencias interesses referencia interessi referenze hobbies hobbyer intressen referenser zainteresowania ilgi"],
  ["volunteer", "outreach volunteering volunteer voluntary ehrenamt ehrenamtliches ehrenamtliche benevolat associatif associatifs voluntariado voluntario volontariato vrijwilligerswerk"],
  ["languages", "langues sprachen sprachkenntnisse fremdsprachen idiomas linguas lingue talen sprak jezyki diller"],
  ["experience", "experience experiences employment jobs roles internship internships positions engagements berufserfahrung berufserfahrungen berufspraxis praxiserfahrung erfahrung erfahrungen placements appointments praktika praktikum arbeitserfahrung werdegang berufstatigkeit stages experiencia experiencias empleo empleos esperienza esperienze werkervaring arbetslivserfarenhet erhvervserfaring arbeidserfaring lavorative doswiadczenie deneyimi deneyim emprego empregos estagios articleship"],
  ["projects", "projects project portfolio capstone thesis dissertation projekte projekt projets projet proyectos proyecto projetos projeto progetti progetto projecten abschlussarbeit bachelorarbeit masterarbeit"],
  ["skills", "skills skill skillset competencies competency competences technologies technology tools expertise proficiencies proficiency stack software toolkit strengths frameworks platforms abilities specialties specialities specialisations specializations aptitudes conocimientos kenntnisse edv-kenntnisse it-kenntnisse edv fahigkeiten kompetenzen fachkenntnisse competence outils logiciels habilidades competencias herramientas conhecimentos ferramentas aptidoes competenze abilita vaardigheden kompetenser fardigheter kompetencer umiejetnosci beceriler qualificacoes informatique informatica"],
  ["introduction", "summary objective about overview statement introduction bio profile profil kurzprofil zusammenfassung ziel resume propos presentation objectif accroche resumen perfil objetivo resumo sobre sintese profilo sommario obiettivo profiel samenvatting sammanfattning"],
  ["certificates", "designations designation certifications certification certificates certificate licenses licences license licence licensure tickets certs credentials workshops seminars cpd courses course coursework training trainings zertifikate zertifizierungen zertifikat weiterbildung weiterbildungen fortbildung fortbildungen fuhrerschein schulungen accreditation accreditations certificats habilitations permis certificaciones certificacion cursos certificados certificacoes certificado certificazioni corsi certificaten cursussen registrations"],
  ["education", "education educational schule schulische qualifications qualification academics degrees scholastic schooling studies ausbildung bildungsweg studium schulbildung bildung hochschulbildung schulausbildung formation formations diplomes etudes scolarite educacion formacion estudios educacao formacao escolaridade istruzione formazione opleiding opleidingen utbildning uddannelse utdanning wyksztalcenie egitim"],
  ["awards", "awards award rewards grants accolades talks presentations papers articles posters achievements achievement honours honors honor accomplishments scholarships publications publication patents recognition prizes prize fellowships auszeichnungen preise stipendien publikationen veroffentlichungen distinctions prix recompenses premios reconocimientos logros publicaciones premiacoes reconhecimentos conquistas publicacoes premi riconoscimenti pubblicazioni prijzen"],
  ["contact", "contact contacts kontakt kontaktdaten coordonnees contacto contato contatos contatti contactgegevens iletisim"],
  ["other", "personal details detail information activities extracurricular extra-curricular curricular miscellaneous availability memberships affiliations traits personliche daten angaben informations personnelles datos personales dados pessoais dati personali persoonlijke gegevens informacion informacoes informazioni leadership clubs societies"],
  ["education", "academic academique academica akademische"],
  ["languages", "language languages"],
  ["experience", "work background history career beruflicher berufliche professionnel professionnelles professionnelle laboral laborales profissional profissionais professionale professionali lavorativa parcours trayectoria"],
].map(([section, words]) => [section, new Set(words.split(" "))]);
const modifiers = new Set(("a an and of the my me some in for to other relevant professional personal career executive work working key core technical soft hard selected notable i've i have done what where can do do's so far " +
  "industry industrial early earlier earliest summer winter driving site field consulting contract contracting part-time full-time highlights record set year undertaken handled contributions credentials scholastic laboratory lab methods strength funding peer-reviewed journal conference invited linguistic health safety community engagement charity leadership social zawodowe additional recent previous past current clinical teaching research corporate paid related areas area top main special " +
  "programming tech known spoken it computer digital functional professional's major minor academic open source side freelance continuing vocational military service public extra " +
  "co field business life brief short general online completed on job in-house secondary higher post-graduate postgraduate undergraduate school university degree degrees commercial trade client " +
  "und der die das im meine weitere sonstige besondere beruflich beruflicher berufliche berufliches akademische schulische personliche fachliche praktische praktischen berufspraktische akademischer schulischer universitare universitarer " +
  "et de des du d'interet interet centres centre les la le l' mes a en professionnel professionnelle professionnels professionnelles technique techniques autres personnels personnelles principales cles d' engagement experience " +
  "y e o os as da do das dos e/ou el los las mis otros otras profesional profesionales tecnicas tecnicos tecnica academica academicas academicos academico academicas profissional profissionais adicionais adicional adicionales complementar complementares complementaria outras outros atividades actividades trabalho laboral laborales personales pessoal pessoais relevantes principais " +
  "professionale professionali personali tecniche di del della delle dei altre altri en overige professionele persoonlijke").split(" "));
const keyWords = new Set(vocabulary.flatMap(([, words]) => [...words]));
// Some of these words also belong in job titles, so they only count as the whole line.
const whole = new Map(Object.entries({
  experience:"teaching;research positions;academic positions;military service;career highlights;industrial training;internships & training;internships and training;work placement;work placements;contract work;part-time work;casual work;freelance work",
  education:"study;uni;education & study;education and study;study & qualifications;study and qualifications;studies & training;studies and training;tertiary education;formal education;academic record;academic details;academic credentials;academic profile;academic history;akademischer werdegang;schulischer werdegang;schule;school;education & certifications;education and certifications;education & training;education and training",
  projects:"open source;open-source;open source contributions;open source work;builds;final year project;uni projects;case study",
  skills:"toolbox;programming languages;methods;research methods;languages & frameworks;languages and frameworks;skills & interests;skills and interests;areas of strength;technical proficiencies",
  certificates:"registration;registrations;professional registration;professional registrations;continuing education;workshops attended;seminars attended;accreditation",
  volunteer:"service;professional service;academic service;service and outreach;community engagement;social engagement;charity work;board service;leadership & volunteering;leadership and volunteering",
  introduction:"research interests;research interest",
  other:"personal data;work authorization;work authorisation;outros;leadership and activities",
}).flatMap(([section, names]) => names.split(";").map(name => [name, section])));
const phrases = [[/^(?:my )?job$|^(?:career|employment|work|jobs?)(?: history)? (?:to date|so far)$/, "experience"], [/^helping (?:out|others)$/, "volunteer"], [/^shout-?outs?$|^kudos$/, "awards"], [/^(?:things )?i'?m good at$|^good (?:at|with)$|^(?:tools|things) i (?:know|use)$|^can do$/, "skills"], [/^zur person$/, "other"], [/^(?:positions|roles|jobs|posts) held$|^(?:employment|work|career|job) (?:record|details)$|^(?:employment|work) summary$/, "experience"], [/^giving back$|^(?:in the )?community$/, "volunteer"], [/^(?:where|what) i(?:'ve| have) (?:worked|done)|^(?:places|jobs) i(?:'ve| have)/, "experience"], [/^what i(?:'m| am)? ?(?:can do|do well|know|bring|good at|use)|^(?:things )?i(?:'m| am) good at|^i can/, "skills"], [/^(?:who i am|in (?:short|brief)|a bit about me|hello|hi there)$/, "introduction"],
  [/^(?:where|what) i(?:'ve)? (?:studied|learned|learnt)$/, "education"], [/^(?:things|stuff) i(?:'ve| have)? (?:built|made)$|^(?:selected|recent|personal|sample|my) works?$|^case studies$|^work samples$|^side projects$|^research$/, "projects"], [/^centres? d'interets?$/, "other"], [/^a propos(?: de moi)?$|^uber mich$|^sobre mi(?:m)?$|^acerca de mi$|^chi sono$|^over mij$|^om mig$/, "introduction"],
  [/^say (?:hello|hi)$|^let'?s talk$|^talk to me$|^get in touch$|^reach me$|^find me$/, "contact"], [/^(?:outside|beyond|away from)(?: of)?(?: the| my)? (?:work|classroom|office|desk|job|lab|kitchen|studio|field|ward|site|day job|screen)$|^when i'?m not \S+$|^off (?:the clock|duty)$|^(?:in|for) my (?:spare|free|own) time$|^(?:spare|free) time$|^a (?:little|bit) more about me$/, "other"], [/^what i do$/, "introduction"], [/^how i work$|^extras?$/, "other"], [/^(?:i )?speak$/, "languages"], [/^(?:i )?can do$/, "skills"], [/^positions? of responsibility$|^voluntary (?:roles|work)$|^community (?:service|work|involvement)$|^volunteer (?:roles|work|experience)$/, "volunteer"], [/^(?:continuing )?professional development$/, "certificates"], [/^languages? (?:i speak|spoken|known)$|^spoken languages?$|^language (?:skills|proficiency)$/, "languages"], [/^sprachen und edv$|^edv und sprachen$/, "skills"]];

// German builds one word out of two: "Schul- und Berufsausbildung".
const compounds = [[/(?:weiter|fort)bildung(?:en)?$/, "certificates"], [/(?:aus|berufs|schul)bildung(?:en)?$|bildungs(?:weg|gang)$|studien(?:gang)?$/, "education"], [/(?:berufs|arbeits|praxis|praktische)erfahrung(?:en)?$|(?:berufs|arbeits)(?:praxis|leben|stationen)$|(?:lebens|berufs)?werdegang$/, "experience"], [/sprach(?:kenntnisse|en)$/, "languages"], [/(?:kenntnisse|fahigkeiten|kompetenzen|fertigkeiten)$/, "skills"]];

export function headingOf(label) {
  if (!label || label.length > 60) return;
  const text = fold(label).replace(/^\s*(?:[ivx]+|\d{1,2})[.)]\s+/, "").replace(/[:.\s]+$/, "").trim();
  if (whole.has(text)) return whole.get(text);
  const phrase = phrases.find(([test]) => test.test(text));
  if (phrase) return phrase[1];
  const words = text.replace(/[&+/,|–—]/g, " ").replace(/[^\p{L}'\- ]/gu, " ").split(/\s+/).filter(word => /\p{L}/u.test(word));
  const compound = !/^(?:interessen|hobb)/.test(text) && words.length < 5 && words.map(word => compounds.find(([test]) => test.test(word))?.[1]);
  if (compound && compound.some(Boolean) && words.every((word, i) => compound[i] || /-$/.test(word) || keyWords.has(word) || modifiers.has(word))) return compound.find(Boolean);
  if (!words.length || words.length > 6 || !words.some(word => keyWords.has(word)) || !words.every(word => keyWords.has(word) || modifiers.has(word))) return;
  const all = words.join(" ");
  if (/^projects? experience$|^(?:relevant|selected|key|personal|academic) projects?/.test(all)) return "projects";
  if (words.includes("summary") && /qualifications|career|professional|experience/.test(all)) return "introduction";
  if (/^(?:professional|career|personal) (?:profile|background|statement|objective)$/.test(all)) return "introduction";
  if (/\b(?:volunteer|volunteering|voluntary)\b/.test(all)) return "volunteer";
  if (/^(?:formacao|formacion|formation|desarrollo) (?:complementar|complementaria|continue|professionnelle continue)$/.test(all)) return "certificates";
  if (/\b(?:education|qualifications?)\b/.test(all) && words.includes("training")) return "education";
  if (/^professional (?:qualifications?|development)$/.test(all)) return "certificates";
  return vocabulary.find(([, names]) => words.some(word => names.has(word)))?.[0];
}

// "E X P E R I E N C E" and "W O R K  E X P E R I E N C E", as design tools export them.
// Some lose the wider gap between two words, and tight pairs such as "TA" lose the narrow one.
export function closeUp(text) {
  const clean = text.trim(), parts = clean.split(/\s+/);
  if (parts.length < 4 || clean !== clean.toUpperCase() || parts.some(part => Array.from(part).length > 4) || parts.filter(part => /^\p{L}$/u.test(part)).length < parts.length * 0.6) return text;
  const words = clean.split(/\s{2,}|\t/).map(word => word.replaceAll(" ", ""));
  if (words.length > 1) return words.join(" ");
  const joined = words[0];
  if (headingOf(joined)) return joined;
  const all = [...keyWords, ...modifiers].filter(word => word.length > 1).sort((a, b) => b.length - a.length), low = fold(joined);
  const split = rest => {
    if (!rest) return [];
    for (const word of all) if (rest.startsWith(word)) { const tail = split(rest.slice(word.length)); if (tail) return [word, ...tail]; }
  };
  return split(low)?.join(" ").toUpperCase() || joined;
}
