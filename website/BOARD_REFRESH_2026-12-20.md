# Live board: demo look + proper filters (20 Dec 2026)

Status: **live on justhireme.ai** (deployed 20 Dec 2026 with `vercel build --prod` + `vercel deploy --prebuilt --prod` from the repo root, so only the build output was uploaded). `website/src/jobs/` is untracked in git; the untouched original is at `/var/tmp/jhm-jobs-backup-2026-12-20`.

## What changed
- **Look:** removed the live-only `.job-board` overrides in `src/jobs/board.css` (short hero, boxed list, flat rows, inline facts, green pay). The live board now uses the same styles as the demo (`?demo=1`).
- **Employer tiles:** companies without a public icon get a steady colour tile with initials (`markTint` in `main.jsx`). No made-up logos.
- **Strip under the search bar:** removed Post a job, Sponsor, Desktop app and Buy me a coffee (all still in the Tools menu; Coffee also in the footer), "Set up my profile" (header has Upload résumé; nav has My profile), "124 companies" and "Checked 19 Dec". Kept the "new since last visit" chip, the loading and error lines, and the "Some employer listings are unavailable" caveat.
- **Filters:** the Filters sheet now has Category, Experience level and Company (with live counts), plus Employment type, Date posted and Pay listed. Active filters show as removable chips; saved searches include them.
  - `src/jobs/facets.js` derives category and level from the job title (the feed has no department or seniority field). It reuses `occupation()` and `level()` and covers 92% of the 3,180 live titles; the rest fall under "Other roles".
- **Tests updated** for the new paths: `business`, `daily`, `generation`, `homepage` and `supply` browser tests.

## Revert one piece
- Strip: restore `shortcuts`, `profile-intro` and the companies button from the backup's `main.jsx` and `Contact.jsx`.
- Everything: copy the backup folder back over `src/jobs/`. The tests are untracked too, so revert them by hand using this note.

## Known limits
- 2,000+ jobs have type "Other", so the Full-time chip hides about two thirds of the board (feed data).
- Filter counts are board-wide by design and don't narrow with other active filters.

## Test status (on justhireme.ai after deploy)
- Pass: `homepage`, `generation`, `supply` browser tests and the filter run on production; `business` and `daily` passed locally.
- Deploy again the same way: from the repo root, `vercel build --prod` then `vercel deploy --prebuilt --prod`. Don't run a plain `vercel deploy` from the root; it would upload the whole repo, including private folders.

## Production rollback · 20 Dec 2026
GitHub main at e92c577 (PR #197) deployed the legacy download homepage over the board. Restored the tested OpenRouter release dpl_8xXZdky78q95UKb5CnCni6aiueQA with Vercel Instant Rollback. Confirmed autoAssignCustomDomains=false and the production target ID. The root, www and Vercel domains returned main-B9mIExoo.js. The feed, desktop page and sign-in callback returned HTTP 200. The five-document browser suite passed with simulated AI replies.

Keep automatic domain assignment paused until the board source is represented on main and its Git build is verified on a preview. A promotion re-enables automatic assignment. The local website/src/jobs tree is untracked. Review website files individually for private material before publishing any source.

## Local header revision
The custom lowercase wordmark in public/shortlist.svg circles “me” in red, like a recruiter marking a shortlist. Its companion browser icon in public/shortlist-icon.svg repeats the stroke around the initial. Both assets are cached for offline use. The street scene, navigation and board controls are unchanged.

The local production build was checked in Chrome at 320, 376, 390, 761, 768, 961, 1000 and 1440 pixels with a saved job feed. At 320px the file chooser, primary tabs and Tools → Settings worked. The public site remains on its restored release.
