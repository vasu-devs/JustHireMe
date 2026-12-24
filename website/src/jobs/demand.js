import { implied } from "./fit.js";
import { mentions } from "./terms.js";

// Interviewing colleagues or planning is part of a job, not a skill to learn.
const chores = new Set(["recruiting", "training", "roadmaps", "partnerships"]);
const samples = ["React", "TypeScript", "Figma", "SQL", "Python", "PostgreSQL", "Node.js", "Go", "interviews", "research", "mentoring",
  "customer support", "accessibility", "order tracking", "debugging", "editorial", "communication", "product design", "analytics", "booking", "operations"];

// What employers ask for in this person's line of work, and which jobs ask.
// Skill gaps and the profile both read it, so they never disagree.
export function skillDemand(board) {
  const known = board.profile.skills.split(",").map(term => term.trim()).filter(Boolean);
  for (const node of board.graph?.nodes || []) if (node.kind === "skill") known.push(node.label);
  const onProfile = new Set([...known, ...implied(known)].map(s => s.toLowerCase()));
  const alike = board.live ? board.roles.filter(job => job.fit?.aligned && !job.fit.unread) : board.roles;
  const groups = new Map();
  for (const job of alike) {
    const terms = board.live ? [...job.fit.proof.map(item => item.skill), ...job.fit.listed, ...job.fit.gaps] :
      [...samples, ...known].filter(s => mentions(job.title + " " + job.description, s));
    for (const skill of terms) {
      const key = skill.toLowerCase();
      if (board.live && chores.has(key) && !onProfile.has(key)) continue;
      if (!groups.has(key)) groups.set(key, { skill, jobs:[] });
      const jobs = groups.get(key).jobs;
      if (jobs.at(-1) !== job) jobs.push(job);
    }
  }
  return { onProfile, compared:alike.length, groups:[...groups.values()].sort((a, b) => b.jobs.length - a.jobs.length) };
}
