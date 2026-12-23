// A listing's clock starts at publication, never at the last board refresh.
export const day = 86400000;
export function retentionDays(value) {
  const days = Number(value);
  return Number.isInteger(days) && days >= 7 && days <= 30 ? days : 30;
}

// A collection runs every day. When one is missed, keep showing the last good
// board with its date for up to a week instead of emptying the page. Every
// listing still ends on its own expiry date.
export const catalogDays = 7;
export function catalogAge(checked, now = Date.now()) {
  const age = now - Date.parse(checked);
  if (!(age >= -300000 && age < catalogDays * day)) return "expired";
  return age < 26 * 3600000 ? "fresh" : "late";
}

export function expiresAt(job, days) {
  const posted = Date.parse(job.posted);
  const start = job.firstSeen ? Math.min(posted, Date.parse(job.firstSeen)) : posted;
  return Math.min(start + retentionDays(days) * day,
    job.expires ? Date.parse(job.expires) : Infinity,
    job.staleUntil ? Date.parse(job.staleUntil) : Infinity);
}

export function freshJobs(rows, days, now) {
  return rows.filter(job => Date.parse(job.posted) <= now && now < expiresAt(job, days));
}

export function countBoards(boards, jobs) {
  const counts = new Map();
  for (const job of jobs) {
    const key = job.provider + ":" + job.source;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return boards.map(board => ({...board, count: counts.get(board.key) || 0}));
}
