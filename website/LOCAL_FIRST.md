# JustHireMe in the browser

A server collects public jobs once a day and gives every visitor the same list. Everything about the visitor stays in their browser: the résumé, matching, documents, saved jobs and notes. There are no accounts.

Keep that boundary. Never put a search, profile, match or opened job in a URL, a log or a request to our server.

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

`vercel.json` runs `/api/collect` at 00:00 UTC (05:30 IST) and `/api/collect-retry` at 04:00 UTC (09:30 IST). The second run does nothing after a complete day. Otherwise it retries only the employers that failed. The database allows one attempt per run per day, and no request can name a URL or force another. With `CRON_SECRET` set, only the scheduler can call either address.

Ten workers share 200 seconds of the function’s 300. `npm run collect` allows 15 minutes and does the same work without the database.

`server/boards.js` lists the employers: 334 on Ashby, Greenhouse, Lever, SmartRecruiters, Recruitee and Workday. A few rules keep the list useful.

- **Window.** 30 days by default. Employers that post hundreds of jobs a month keep 7 or 14, so none fills the board.
- **Country.** SmartRecruiters is read one country at a time. India unless `countries` in `boards.js` says otherwise.
- **Newest first.** SmartRecruiters and Workday need one request per job, so each employer is limited to its newest 150. Jobs already known are not requested again.
- **Duplicates.** Postings with the same employer, title, place and text appear once.
- **Links.** Every job must open on its employer’s registered address (`src/jobs/openingLinks.js`, `src/jobs/employerLinks.js`).

Most Workday sites refuse automated readers. Leave those out. Do not work around the block.

`server/listingFacts.js` fills in pay, workplace and hours only from explicit text. If a posting contradicts itself, the field stays empty.

**Adding an employer.** Find its board on one of the six platforms, confirm on the company’s own site that the board belongs to it, add it to `boards.js`, then run `npm run collect` and `npm test`. `server/careers.js` looks for board links on some company career pages and reports them under `runs[].discovery` in `/api/collection-status`. It never adds one by itself.

### How long a job stays

A job’s clock starts when it was published or first seen, whichever is earlier. Editing the posting does not restart it. `JOB_RETENTION_DAYS` can shorten 30 days to as few as 7. An employer’s own deadline, a successful read without the job, or two days of failed reads end it sooner.

If collection stops, the last good board stays up with its date for seven days. Each job still ends on its own day.

### Storing and sending

The database is Supabase, and [supabase/store.sql](supabase/store.sql) is all of it: paste the file into the project’s SQL editor once, then set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (as a Secret) in Vercel. Set `COUNTER_HASH_SALT` once too, to any long random text, so replacing the key later doesn’t count returning visitors again. New values reach the site with the next release. Only the server reaches it, through the functions in that file and `server/store.js`. The tables are in a schema the public API doesn’t expose, and the project’s public key can’t call the functions.

Each collection is one unchanging revision: two files in the private `jobs` bucket (the compressed feed, and an index for the public pages) and one row per public job page. The catalog row names the live one, and changes only after everything is written. The previous revision stays for requests already reading it. A 330-second lease prevents two runs at once.

The free plan allows 5 GB of traffic a month. The feed is 7 MB, and Vercel’s edge holds it for a day, so the database should send it only a few times a day: once for each region and each kind of browser compression, and again after a release. That is an estimate. Each read is logged as `STORE_READ` with its size, and Supabase’s usage page has the total. Past the allowance Supabase gives a grace period and then refuses requests until the next month, and the board falls back to its shipped copy.

Supabase pauses a free project that has “low activity” for 7 days. Its documentation says a few database requests a day are typically enough, which the nightly run and ordinary visits should cover. It emails a warning a week ahead, and a paused project can be restored for a year.

A page must never load the whole feed to show one job. The earlier version did, at about 5 MB a visit, and is the likely cause of the December 2026 outage.

Every release carries `data/openings.br`. If the database is unavailable, that copy is served. Run `npm run collect` before a release so it is recent.

The first line of `/api/openings` is every job without its description, about 4% of the bytes. That is enough to browse, search and save. Descriptions follow, newest 40 first. The board keeps the complete list in Cache Storage and compares revisions on return. Vercel’s edge holds one copy until the next collection clears it.

**Testing the database.** `npm test` uses a stand-in. To check the real thing, start a local Supabase (`supabase init` and `supabase start` in an empty folder), run `supabase/store.sql` in it, then `TEST_SUPABASE=1 node --test tests/store.mjs` with its address and secret key set, and its publishable key as `PUBLIC_TEST`. The same scenario runs against both.

**The old store.** Until December 2026 this was Upstash, which refused every request once its traffic ran out. `server/carryover.js` copies its counters, waitlist and submissions across on the first night it answers. When the log shows `OLD_STORE_CARRIED`, delete that file and the two `UPSTASH` variables.

### Watching it

`/api/collection-status` shows the revision, each employer’s last read, failures and the last 30 runs. It answers 503 when a run failed or the board is over 26 hours old. Point an uptime check at it. Nothing sends an alert otherwise. `code` says what is wrong: `STORE_QUOTA`, `STORE_AUTH`, `STORE_SETUP` (run `store.sql`), `STORE_DATA` or `STORE_UNREACHABLE`.

### Public pages

`/openings`, each job page, `/sitemap.xml` and `/jobs.xml` are for search engines and sharing. They leave out unverified jobs, and `JobPosting` data needs a clear city and country. Edit About, How it works and Web privacy in `scripts/public-info.mjs`, then run that script.

`public/pageviews.js` counts one page view per visit to the live site through Vercel Web Analytics. It sends a fixed address without the query or fragment, and skips the demo, offline visits and previews. Web Analytics must be on in the Vercel project.

## Matching

One worker ranks the jobs on the device. It reads only those the person could take, going by place, so most of the feed is skipped. Everything else is placed by its title, place and level.

1. The 96 likeliest titles are ranked first and shown.
2. The rest are read and ranked.
3. MiniLM compares the top 40 with the résumé by meaning. Without the model, or with Data Saver on, the second ranking stands.

The ranking is kept on the device and reused until the jobs, profile or build change.

What counts, roughly in order: the occupation and title, skills shown in real work, skills only listed, similar wording, then priorities the person typed under **Adjust match**. A job drops when it is in another place or country, is the wrong level, asks for more years, asks for a language the profile does not list, or has a different working arrangement. Older postings lose a little.

- **Places** (`places.js`) reads the many ways employers write a city, state, country or region. An unknown place is left unknown.
- **Languages** (`languages.js`) come from the title and required lines, never from “nice to have”. If a résumé lists no language at all, the local one is assumed.
- **Occupations** (`occupation.js`) keep a sales engineer apart from a software engineer.
- **Labels.** *Role match*, *Check details*, *Other role* and *Outside preferences*. A strong similarity cannot cancel a conflict of place or experience.

A match is a suggestion. It is not a prediction of an interview. Visa rules and degree requirements are shown for the person to check, not decided.

**Ask about jobs** turns a question such as “remote Python jobs from Bengaluru with 4 years of experience” into ordinary filters. It uses rules, not a paid model.

## Résumé and documents

Import reads PDF (up to 30 pages), Word and text up to 10 MB, and JSON Résumé up to 1 MB. A scan without a text layer cannot be read, and the page says so. The person reviews the fields before anything is saved. The original file is kept unless they untick the box.

Each job, project, course and certificate becomes one entry with its own points. A skill connects to the entries that show it in use. This is the profile graph, and both matching and documents read it. Nothing inferred ever becomes a claim.

**My profile** hangs those entries up as posters (`wall.js` decides, `Wall.jsx` draws). Every word on a poster is the person’s own. A line’s strongest figure is set large. Years, versions and names such as “ISO 27001” are not figures. Tally marks and dots appear only when they show the number exactly. Behind each poster are the open jobs that ask for the skills in that line, counted the same way as Skill gaps (`demand.js`). One space is always left, for a skill that jobs like theirs want and no line shows. The counts need the job list, so opening My profile loads it once there is a profile.

Letters are fitted from a table of widths in `wall.js`, not measured. If Sofia Sans Extra Condensed is ever replaced, remake that table.

`compose.js` writes the résumé, CV, cover letter, cold email and message on the device, from the person’s own sentences. The résumé chooses the points nearest the job. The CV keeps everything. Edits stay until the person rebuilds. Documents can be copied, printed or downloaded as PDF or Word.

### Optional AI

A person can connect OpenRouter or paste a key for OpenAI, Anthropic, Gemini, DeepSeek, Groq, Mistral, xAI, Together AI or Cerebras. The key lives in the tab’s memory and is gone on reload. Names, email and phone are masked, the exact text is shown first, and only **Send** posts it, straight to that provider. The suggested models in `generation.js` go out of date. Check them every few months.

## Offline and storage

The first visit installs only the page. The résumé readers, PDF writer and 34 MB matching model are kept as they are used, or together once a person has their first matches. After that, matching, documents and saved work all function without a connection. Tools → Settings shows what is ready.

Personal data is in IndexedDB, under `justhireme.webtest`. The name is old. Renaming it would lose people’s profiles. Tabs tell each other about changes, and an older tab cannot overwrite a newer edit. **Delete local data** removes all of it in every tab. There is no sync or backup, so clearing site data erases everything. **Export profile** saves a copy.

## Post a job and Sponsor

Both forms send only what was typed, limited to six attempts an hour per address. Entries are private, expire after 30 days and send no notification, so read them regularly:

1. In Supabase’s SQL editor, run `select received, box, fields from jhm.inbox order by received desc;`. `box` is `job` or `sponsor`; a name starting `test-` is a test.
2. Confirm the company and the opening on the employer’s own site. Never open a submitted link without checking it.
3. If the employer uses a supported platform, add its board to `boards.js`. Otherwise add approved public text to `src/jobs/reviewed.js`, with a unique `id` starting `reviewed:`, plus `company`, `title`, `location`, `workplace`, `commitment`, `pay`, `url`, `description`, and ISO dates in `posted` and `expires`. Use “Not listed” for an unknown workplace or commitment, and an empty string for missing pay.
4. Never commit the raw entry or a contact email. Remove withdrawn jobs promptly.

## Releasing

1. `npm run collect`, `npm test`, `npm run build`, `npm run test:browser`.
2. From the repository root, `vercel build --prod`, then `vercel deploy --prebuilt --prod`. Never a plain `vercel deploy`. It uploads private folders.
3. `npm run test:live`.

## Known limits

- Only employers on six platforms are read. The board covers technology, finance, sales and design best. Hospitals, schools, shops and offices have fewer employers, mostly in the US, UK and India.
- The matching model handles English best.
- The `/jobs/` pages are an older version that can send data to Supabase if configured. Keep it off.
- The desktop app’s interface in the repository’s `src/web/` still needs its Python service. It is not part of this site.
