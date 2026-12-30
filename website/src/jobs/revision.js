// Edit only the selected point, even when it occurs more than once.
import { isMarked, unmark } from "./entries.js";
import { sameFigures, unsupported } from "./backed.js";
import { prepareRequest } from "./generation.js";
import { analyzePosting } from "./requirements.js";

export function pointsIn(text) {
  const points = [];
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    if (!isMarked(match[0])) continue;
    const line = unmark(match[0]);
    if (line) points.push({ start:match.index + match[0].indexOf(line), line });
  }
  return points;
}

export function writingReview(draft, hosted, point) {
  const { role, text, kind } = draft;
  // A single point needs the relevant work, not the rest of the person's profile.
  let request = draft;
  if (point) {
    const posting = analyzePosting(role);
    request = { ...draft, text:point.line, role:{ title:role.title, company:role.company,
      description:(role.fit?.excerpt || posting.role || posting.qualifications).slice(0,700) } };
  }
  return { ...prepareRequest(request), original:text, hosted, point, kind:point ? "Résumé bullet" : kind };
}

export function suggestion(review, output) {
  const text = review.restore(output,review.source);
  if (!text.trim()) throw new Error("The reply is empty. Your original is unchanged.");
  if (/\[\[PRIVATE_\d+\]\]/.test(text)) throw new Error("The reply has unresolved private fields. Your original is unchanged.");
  if (review.point) {
    const value = unmark(text);
    if (!value || /[\r\n]/.test(value) || value.length > 800) throw new Error("The reply must be a single résumé point.");
    if (value.replace(/\s+/g," ") === review.point.line.replace(/\s+/g," ")) throw new Error("No change suggested. Your original bullet is unchanged.");
    if (!sameFigures(review.point.line,value)) throw new Error("The reply must keep the original numbers and percentages. Your original is unchanged.");
    if (unsupported(value,review.point.line).length) throw new Error("The reply introduced a new number or quote. Keep the original or try again.");
    return value;
  }
  if (text.length > 40000 || (review.kind === "X DM" && Array.from(text).length > 280))
    throw new Error("The reply is too long. Shorten the input and try again.");
  return text;
}

export function revisedText(review, result) {
  if (!review.point) return result;
  const { start, line } = review.point;
  return review.original.slice(0,start) + result + review.original.slice(start+line.length);
}
