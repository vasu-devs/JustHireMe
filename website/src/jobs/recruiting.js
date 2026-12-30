// Only use a channel an employer explicitly provides for hiring. In particular,
// don't classify every address on a careers page as a recruiter.
const avoid = /\b(?:accommodations?|accessibility|fraud|scams?|suspicious|privacy|disabilit(?:y|ies)|phishing|data protection|do not (?:contact|email|send)|no (?:dms|emails|agencies)|report spam)\b/i;
const invitation = /(?:\bapply (?:at|to|by|via)|\bhow to apply|\brecruiter\b|\bhiring (?:team|manager)|\bsend\b.{0,60}\b(?:resume|résumé|cv|application|portfolio)|\b(?:resume|résumé|cv|application|portfolio) to\b)/i;

export function hiringContact(role) {
  const text = role.description || "";
  let email = "", handle = "", name = "";
  for (const match of text.matchAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi)) {
    const address = match[0];
    const context = text.slice(Math.max(0,match.index - 135),match.index+address.length+80);
    if (avoid.test(context) || /^(?:support|privacy|security|press|accommodations?|noreply|no-reply|legal|dpo|help|sales|abuse)[.+@_-]/i.test(address)) continue;
    if (/^(?:careers?|recruiting|recruitment|jobs|hiring|talent)@/i.test(address) || invitation.test(context)) {
      email = address;
      // Only pair a person with an address if the posting explicitly labels
      // them on that line. Never turn an email local part into a name.
      const before = text.slice(text.lastIndexOf("\n", match.index) + 1, match.index);
      const person = before.match(/^\s*(?:recruiter|hiring manager|recruiting contact)\s*:\s*([\p{L}’'-]+(?: [\p{L}’'-]+){1,3})\s*[,·–—(<-]*\s*$/iu);
      if (person && !/\b(?:team|contact|recruiting|hr|email|at)\b/i.test(person[1])) name = person[1];
      break;
    }
  }
  for (const line of text.split(/\n/)) {
    if (avoid.test(line) || !/\b(?:dm|message|reach out|contact|apply|recruiter|hiring manager)\b/i.test(line)) continue;
    const match = line.match(/(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/|(?:\b(?:X|Twitter)\s*[:(–-]?\s*@))([a-z0-9_]{1,15})(?![\w./])/i)
      || line.match(/@(\w{1,15})\s+on (?:X|Twitter)\b/i);
    if (match && !/^(?:share|intent|home|search|i)$/i.test(match[1])) { handle = "@" + match[1]; break; }
  }
  // Composio's "Join us" invitation points to its company X account.
  // Restrict this mapping to its actual board. A manually supplied company
  // name or a similarly named employer must never inherit these details.
  const composio = role.provider === "ashby" && role.source === "composio";
  const source = composio ? "https://composio.dev/blog/series-a" : "";
  return { name, email: email || (composio ? "hiring@composio.dev" : ""),
    handle: handle || (composio ? "@composiohq" : ""),
    emailSource: email ? role.url : source, handleSource: handle ? role.url : source,
    companyChannel: composio && !handle };
}

export function personalContact(fields) {
  const name = fields.name.trim();
  const handle = fields.handle.trim().replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, "").replace(/^@|\/$/g, "");
  if (fields.handle.trim() && !/^[a-z0-9_]{1,15}$/i.test(handle)) throw new Error("Use an X handle such as @alex or a link to the profile.");
  const email = fields.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Check the contact email address.");
  if (!name && !email && !handle) throw new Error("Add a name, email or X handle.");
  return { name, email, handle: handle && "@" + handle, manual: true };
}
