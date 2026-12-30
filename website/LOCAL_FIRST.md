# JustHireMe in the browser

A daily collection gives every visitor the same public jobs. Matching, document preparation, saved jobs and notes work in the browser without an account. Optional writing and form filling have separate permissions.

Never log a visitor’s search, profile, matches or opened job. The only content sent to our writing endpoint is the task and the exact text the visitor reviews and chooses to send. Never send the entire profile, search history or job ID alongside it.

## Commands

Run these in `website/`.

| Command | What it does |
| --- | --- |
| `npm run dev` | The site with hot reload, using the jobs in `data/openings.br` |
| `npm run collect` | Reads every employer and writes `data/openings.br`. About 90 seconds |
| `npm test` | Every quick check: collecting, storing, matching, résumé reading, documents |
| `npm run build` | The production site |
| `npm run test:browser` | Every main journey in Chromium, against the build, with a made-up board. Needs `npx playwright install chromium` once |
| `npm run test:live` | Read-only check of justhireme.ai after a release |

Set `BOARD_URL=<url>` to point the browser or live test at another copy. `SHOTS=<folder>` keeps screenshots from the browser test. `node tests/relevance-eval.mjs` prints the first five matches for eight made-up people on the collected jobs. Its count of matching titles is a rough signal, not a hiring rate.

Three checks need extra setup. `tests/analytics-browser.mjs` takes a saved copy of [Vercel’s script](https://va.vercel-scripts.com/v1/script.js). `tests/jobs-browser.mjs` needs PostgreSQL (see the README). `TEST_QUEUE=1 npm run test:live` also sends one made-up entry per form to a separate queue that forgets them after ten minutes.

## Jobs

### Collecting

Optional [Exa discovery](EXA.md) uses one public search on the daily run to find new employer boards. It checks individual openings against the hiring platform and proposes leads for manual review. It cannot publish jobs or change rankings.

Employers are read by a timer on the maintainer’s laptop, not by Vercel. It runs `npm run nightly` at 05:32 IST and again at 09:32. The second run does nothing after a complete day. Otherwise it retries only the employers that didn’t answer. One whose board no longer exists is not retried. If the laptop is off, it catches up when it is next on, and until then the site keeps the last list. The database allows one attempt per run per day.

After each run the laptop calls `/api/new-list` on Vercel, which puts the stored list where visitors read it. It never visits an employer. `vercel.json` calls it once more at 05:00 UTC in case the first call was lost. With `CRON_SECRET` set, only the scheduler can call it.

By hand, from a folder linked to the project:

```sh
vercel env run -e production -- npm --prefix website run nightly   # reads employers and stores the list
vercel crons run /api/new-list                                     # hands it to visitors
```

The first line also collects at once when `boards.js` has gained employers, once a day at most. It needs the code that is live: a list read by newer code can hold what the page doesn’t know yet. The database address is given to the program and never shown.

A home line loses requests now and then, so `server/patient.js` asks again and checks whether a lost answer had already done its work. It also keeps the last list in `~/.local/share/justhireme/collected`, which saves downloading it back from the database.

Ten workers share 120 seconds. Reading the postings and storing them takes one or two minutes more. A run on 18,000 jobs needs about 1.1 GB of memory and still finishes with 700 MB. To keep it there, `collect` lets go of old postings as each employer is read, `runCollection` lets go of the last collection before it packs the new one, and `phrases.js` reads one employer at a time. `npm run collect` does the same work without the database and allows 15 minutes.

`server/boards.js` lists 492 employer boards on Ashby, Greenhouse, Lever, Recruitee and Workday. A few rules keep the list useful.

- **Window.** 60 days by default. Employers that post hundreds of jobs a month keep 30, so none fills the board.
- **Newest first.** Workday needs one request per job, so an employer there is limited to its newest 150. Jobs already known are not requested again.
- **Duplicates.** Postings with the same employer, title, place and text appear once.
- **Links.** Every job must open on its employer’s registered address (`src/jobs/openingLinks.js`, `src/jobs/employerLinks.js`).

Most Workday sites refuse automated readers, and SmartRecruiters lets only LinkedIn read its site. Leave those out. Do not work around the block. A job someone saved from SmartRecruiters still opens.

`server/listingFacts.js` fills in pay, workplace and hours only from explicit text. If a posting contradicts itself, the field stays empty.

### Pay currency

The board infers a currency from the device’s time zone, then its language region, with US dollars as the fallback. **Settings → Pay currency** overrides that choice in this browser. The public directory and RSS use USD. The underlying job, description and salary filters keep the employer’s amounts.

The daily collector requests one USD reference table from [Frankfurter](https://frankfurter.dev/) for the last complete UTC day and stores it with the job list. No visitor requests rates. A dated copy covers older lists during rollout. The same seven-day expiry applies to both. If the chosen rate is missing, the board uses dollars where possible. If the source is unclear or there’s no usable source rate, open the job to read the original pay.

Converted amounts carry **≈**. The job shows the posted range, period and date of the estimate. Check a non-USD listing in two currencies, reload, and compare the range with the employer’s text. `tests/currency.mjs` covers source currencies, expiry and public pages.

**Adding an employer.** Find its board on one of the five platforms, confirm on the company’s own site that the board belongs to it (its careers page links to the board or loads its jobs from there), add it to `boards.js`, then run `npm run collect` and `npm test`. Record the company page, exact board slug and a current job ID in [Employer coverage](EMPLOYER_COVERAGE.md). `server/careers.js` looks for board links on some company career pages and reports them under `runs[].discovery` in `/api/collection-status`. It never adds one by itself.

### How long a job stays

A job’s clock starts when it was published or first seen, whichever is earlier. Editing the posting does not restart it. `JOB_RETENTION_DAYS` can shorten 60 days to as few as 7. An employer’s own deadline, a successful read without the job, or two days of failed reads end it sooner.

If collection stops, the last good board stays up with its date for seven days. Each job still ends on its own day.

### Storing and sending

The database is Postgres on [Neon](https://neon.com), and [server/store.sql](server/store.sql) is all of it. To set it up, run that file once in Neon’s SQL editor or with `psql`, set `DATABASE_URL` in Vercel for Production only, and release. The address contains the password, so never print it. The nightly run loads it on the laptop with `vercel env run`, which can’t read values marked Secret, so leave this one as the Neon integration sets it. Set `COUNTER_HASH_SALT` once too, to any long random text, so a new password doesn’t count returning visitors again. Any other Postgres works the same way, with no change to the code. Only the server connects, through `server/store.js` and the functions in that file.

Each collection is one unchanging revision, stored as compressed files: the feed in slices, an index for the public pages, and about 256 small shelves that hold the public job pages in the order of their IDs. The catalog row names the first ID on each shelf. The catalog row names the live revision, and changes only after everything is written. The previous revision stays for requests already reading it. A 30-minute lease prevents two runs at once.

**Staying inside the free plan.** Neon’s free plan gives each project 100 compute-hours and 5 GB of traffic a month, and stops the whole project when either runs out. It sleeps after five quiet minutes. Search engines open about 14 job pages an hour, which would keep it awake for some 125 compute-hours. So visitors read from Vercel’s cache, which `/api/new-list` fills, and Neon is left for the run, the forms and the counters.

- Vercel’s cache is free up to 1,000,000 read units and 200,000 write units of 8 KB a month. A list of 18,000 jobs writes about 4,100 a night, or 128,000 in a month of 31 days. Descriptions come on top, because they are kept only once somebody asks for them. If every one were opened every day, that would be 2,500 more a night and slightly over the allowance. All projects on the Vercel team share it. Over it, Vercel pauses the cache for up to 30 days, so look at the real count in **Observability → Runtime Cache** before the list grows. At today’s traffic, reads should come to about half the allowance. That is an estimate.
- If that cache forgets or is paused, pages read from Neon, up to 120 MB a day (`dailyKilobytes` in `server/archive.js`). Filling the cache reads another 33 MB a night. Together that is at most 4.6 GB a month. After that the board shows its shipped copy until the next day. If the list is still in the cache and only its descriptions are refused, the shipped copy lends them, job by job, logged as `JOBS_PART_LENT`. Only jobs newer than the release are then without one, so release often enough to keep that copy recent. Each new list costs about 24 MB in descriptions, so publishing one five times in a day uses up the 120 MB. The limit is there so that a busy month can’t also stop the forms.
- Each read that reaches Neon is logged as `STORE_READ` with its size.

A page must never load the whole feed to show one job. The earlier version did, at about 5 MB a visit, and is the likely cause of the December 2026 outage.

Every release carries `data/openings.br`. If the database is unavailable, that copy is served. Run `npm run collect` before a release so it is recent.

`/api/openings` is every job without its description, with compact facts for ranking. Each job carries what its posting asks for (`facts.js`), read once by the collector. That is enough to draw the board and to rank every job. Descriptions are in parts, `?part=3&revision=…`, one country at a time. Once the board is drawn, the browser takes its own country’s and the ones open to several countries. It takes the rest when someone searches, asks a question, or opens a job from elsewhere. With data saver on, only the last of those. `?part=skills&revision=…` is one file for everyone. It says which jobs name each of the 14,000 or so skills our own list doesn’t know (`server/phrases.js`). The browser looks someone’s own skills up in it, so no address says which skill was meant. A collection from before the list carried facts still works: the page then reads every description, as it used to. Every description carries its job’s ID and every address its revision, so a list and a part from different days cannot be mixed. What was read is kept in Cache Storage until the next collection. Vercel’s edge holds the list until a collection clears it, and parts for two days. Its cache takes at most 10 MB per answer, which is why no part comes near that.

**Testing the database.** `npm test` runs one scenario against an in-memory stand-in and against a real Postgres, which it starts in `/var/tmp` and throws away. That needs the `postgresql` package. Without it, the real half is skipped.

**The old store.** Until December 2026 this was Upstash, which refused every request once its traffic ran out. `server/carryover.js` copies its counters, waitlist and submissions across on the first night it answers. When the log shows `OLD_STORE_CARRIED`, delete that file and the two `UPSTASH` variables.

### Watching it

`/api/collection-status` shows the revision, each employer’s last read, failures and the last 30 runs. It answers 503 when a run failed or the board is over 26 hours old. Point an uptime check at it. Nothing sends an alert otherwise. `code` says what is wrong: `STORE_QUOTA`, `STORE_AUTH`, `STORE_SETUP` (run `store.sql`), `STORE_DATA` or `STORE_UNREACHABLE`.

### Public pages

`/openings`, each job page, `/sitemap.xml` and `/jobs.xml` are for search engines and sharing. They leave out unverified jobs, and `JobPosting` data needs a clear city and country. Edit About, How it works and Web privacy in `scripts/public-info.mjs`, then run that script.

`public/pageviews.js` counts one page view per visit to the live site through Vercel Web Analytics. It sends a fixed address without the query or fragment, and skips the demo, offline visits and previews. Web Analytics must be on in the Vercel project.

## Matching

The collector reads each posting once and puts what it asks for in the list: skills and how firmly, years, level, kinds of work, languages and conditions. One worker on the device compares every job with the person, in one pass. The page never needs a description to rank. When someone opens a job, its posting is read again to show the lines behind the match.

### How evidence affects the order

The collector keeps up to ten responsibilities per posting as compact lists of numbers. The browser matches them against individual work and project sentences. It compares the action with its object, so building a dashboard differs from selling it. Common activities have explicit paraphrases. For other work, two separate terms must align, including one shared term. A second term can come from the semantic graph. For instance, investigating billing fraud can match analysing payment fraud.

The matcher also learns which tasks distinguish each specialty across employers. Two terms in one responsibility must point to the same skill. For example, managing content marketing can connect to maintaining an editorial calendar. Showing a pair of sentences through this route requires a matching action, a practice described in a work example, and two strong associations. Listing a skill alone can affect the order but cannot supply a work example.

The ranking considers how much of the job the person can cover and how much of their experience they would use. The three strongest direct skills and the duty associations inform 35% of the coverage estimate when available. Missing requirements limit the lift. The strongest paired example adds up to 32% of the remaining score for ability. Distinct duties add a small bonus within that limit. Repeated lines cannot stack. Within a step, the order also favours meeting a stated experience minimum. A shared tool counts less when several requirements are missing. The weights are heuristics. They never clear gaps or override eligibility rules. The English action vocabulary and graph are incomplete.

**Why this fits** shows the résumé sentence and, when available, the corresponding employer sentence. For selected families of tools, demonstrated experience can keep a posting in **Filter by skill** even if the employer uses another tool. Turn off **Include related tools** for direct matches. Only the original profile supplies candidate skills and document claims.

Run `node scripts/learn-work.mjs [feed.br]` to refresh the term graph from public duties with MiniLM. The model runs offline during preparation. Only the resulting graph goes to the browser. Keep action and activity IDs stable. Publish a fresh collection with a new graph. Stored lists with a different dictionary ignore the duty column until refreshed, and the bundled backup fills it from descriptions in memory. Run `node tests/work.mjs` for evidence, conflict, transfer and feed compatibility checks.

After refreshing the term graph, run `node scripts/learn-specialties.mjs [feed.br]` on the same public feed. Each link needs support from at least four employers. The script discounts terms that appear everywhere and repeated listings across cities. To compare rankings, keep the same feed and set `RANK_AT` to the same ISO timestamp for both runs of `node tests/relevance-eval.mjs`. Repeat with `--additional` for the second set of profiles. Inspect the duties and requirements of jobs that changed places. The title patterns alone miss jobs with unconventional names.

A skill on a résumé that our own list doesn’t know (“triage”, “month-end close”) is looked up in the file about skills. A word that employers use everywhere, such as “leadership” or “communication”, can’t tell jobs apart and isn’t in it. Nor is one that fewer than four employers name.

There is no language model in the page. Until December 2026 a 34 MB one settled ties. Judged with and without it, the lists scored the same.

Each job is placed on a step, and the best chance comes first within a step (`chance.js`):

1. **At level.** The person's kind of work, at their rung, somewhere they can work.
2. **Close by.** A neighbouring kind of work at their rung.
3. **Stretch.** Their own kind of work that asks for more years than they have. At most ten are shown, last, and marked.

Anything else is not shown on **For you**, which holds at most 50 jobs. It can still be found under **All jobs**.

The chance is a weighted answer to five questions: kind of work, rung, skills, place and age of the posting. The weights were fitted on pairs of invented people and real jobs that AI judges had graded, with each person left out in turn. They have not been checked against real hiring.

- **Kinds** (`kinds.js`) reads about 50 kinds of work from a title. Licensed work, such as nursing, never counts as close to anything else.
- **Closeness** (`closeness.js`) is a map of which kinds are neighbours and which skills go together. `node scripts/learn-closeness.mjs [feed.br]` learns it from public postings in about five minutes. Run it again when the mix of jobs changes a lot.
- **The person** (`person.js`) is their years, whether they are still studying, and what their work, projects and goal say they do. A headline counts, but no longer decides alone.
- **Places** (`places.js`) reads the many ways employers write a city, state, country or region. An unknown place is left unknown.
- **Languages** (`languages.js`) come from the title and required lines, never from “nice to have”. If a résumé lists no language at all, the local one is assumed.
- **Occupations** (`occupation.js`) are the groups in the filters. Ranking does not use them.
- **Labels.** *Role match*, *Check details*, *Other role* and *Outside preferences*. A strong similarity cannot cancel a conflict of place or experience.

A match is a suggestion. It is not a prediction of an interview. Visa rules and degree requirements are shown for the person to check, not decided.

**Ask about jobs** turns a question such as “remote Python jobs from Bengaluru with 4 years of experience” into ordinary filters. It uses rules, not a paid model.

## Résumé and documents

Import reads PDF (up to 30 pages), Word and text up to 10 MB, and JSON Résumé up to 1 MB. A scan without a text layer cannot be read, and the page says so. The person reviews the fields before anything is saved. The original file is kept unless they untick the box.

Each job, project, course and certificate becomes one entry with its own points. A skill connects to the entries that show it in use. This is the profile graph, and both matching and documents read it. Nothing inferred ever becomes a claim.

**My profile** opens with an example and the choice to upload a résumé or type it in. Once saved, the same editable sheet (`Resume.jsx`) stays in place across three views. **Résumé** hides the annotations. **Work matches** reveals examples under the relevant work and project lines. It draws examples from the same shortlist as **For you**, skipping passed jobs. It pairs a highlighted work or project sentence with an employer responsibility. Only the selected posting needs its text loaded, and its quote must still match the ranked sentence and duty. Related tools are identified separately. If there are no such connections, a skill demonstrated in a work example can still be shown with the posting that names it. A skill list alone never supplies an example.

**Skill demand and gaps** shows up to five skills present and three missing above the résumé, using the same counts as Skill gaps (`demand.js`). Counts and highlights stay hidden until requested. A word is marked only where the ranking would count it, so “go to market” is not Go.

**More → How it works** and [the public guide](public/how-it-works/index.html) share the steps in `src/jobs/howItWorks.js`. After editing them, run `node scripts/public-info.mjs` from this folder to refresh the public pages. The guide follows the person from search through drafting and applying on the employer’s site to tracking a role in **My jobs**.

The marks are drawn on a second copy of the line, under the box someone types in. That copy is made of `attr()` text, so searching the page or reading it aloud finds each word once. Both copies share one padding and one font rule in `resume.css`: change one and change the other, or the strokes drift off their words.

`compose.js` writes the résumé, CV, cover letter, cold email and message on the device, from the person’s own sentences. The résumé chooses the points nearest the job. The CV keeps everything. Edits stay until the person rebuilds. Documents can be copied, printed or downloaded as PDF or Word.

### Optional AI

With [sponsored writing](NEON_AI.md) enabled, visitors can request a draft, improve one résumé or CV bullet, explain a job requirement or draft eligible application answers without a personal key. The browser checks availability without sending any text. **Send to JustHireMe** sends the reviewed text and task to `/api/assist`, which reserves a daily allowance in Postgres before calling Neon AI Gateway. A suggestion only replaces the local draft when accepted. Requirement explanations never affect ranking.

For writing, visitors can also connect OpenRouter or paste a key for OpenAI, Anthropic, Gemini, DeepSeek, Groq, Mistral, xAI, Together AI or Cerebras. The key lives in the tab’s memory and is gone on reload. The browser sends approved text straight to the selected provider. Both writing paths mask known contact details, but the person should still remove anything sensitive before sending. The suggested models in `generation.js` go out of date. Check them every few months.

## Applying with Greenhouse

The [desktop Chromium add-on](../addon/README.md) prepares answers locally. Opening a supported application requests the employer’s public questions. The visitor reviews the fields and can separately choose to attach the original résumé. If selected, the upload starts when the form opens. The visitor submits on Greenhouse. The add-on records a completed application only after confirmation. Other browsers and hiring platforms keep the ordinary application link.

## Offline and storage

The first visit installs only the page. The résumé readers, PDF writer and 34 MB matching model are kept as they are used, or together once a person has their first matches. After that, matching, documents and saved work all function without a connection. Tools → Settings shows what is ready.

Personal data is in IndexedDB, under `justhireme.webtest`. The name is old. Renaming it would lose people’s profiles. Tabs tell each other about changes, and an older tab cannot overwrite a newer edit. **Delete local data** removes all of it in every tab. There is no sync or backup, so clearing site data erases everything. **Export profile** saves a copy.

## Post a job and Sponsor

Both forms send only what was typed, limited to six attempts an hour per address. Entries are private, expire after 30 days and send no notification, so read them regularly:

1. In Neon’s SQL editor, run `select received, box, fields from jhm.inbox order by received desc;`. `box` is `job` or `sponsor`; a name starting `test-` is a test.
2. Confirm the company and the opening on the employer’s own site. Never open a submitted link without checking it.
3. If the employer uses a supported platform, add its board to `boards.js`. Otherwise add approved public text to `src/jobs/reviewed.js`, with a unique `id` starting `reviewed:`, plus `company`, `title`, `location`, `workplace`, `commitment`, `pay`, `url`, `description`, and ISO dates in `posted` and `expires`. Use “Not listed” for an unknown workplace or commitment, and an empty string for missing pay.
4. Never commit the raw entry or a contact email. Remove withdrawn jobs promptly.

## Releasing

1. `npm run collect`, `npm test`, `npm run build`, `npm run test:browser`.
2. From the repository root, `vercel build --prod`, then `vercel deploy --prebuilt --prod`. Never a plain `vercel deploy`. It uploads private folders.
3. `npm run test:live`.

## Known limits

- The collector reads only the five supported platforms. The board covers technology, finance, sales and design best. Hospitals, schools, shops and offices have fewer employers, mostly in the US, UK and India.
- The matching model handles English best.
- The `/jobs/` pages are an older version that can send data to Supabase if configured. Keep it off.
- The desktop app’s interface in the repository’s `src/web/` still needs its Python service. It is not part of this site.
