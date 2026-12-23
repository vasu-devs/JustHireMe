// A listing's clock starts at publication, never at the last board refresh.
export const day = 86400000;
export function retentionDays(value) {
  const days = Number(value);
  return Number.isInteger(days) && days >= 7 && days <= 30 ? days : 30;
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
