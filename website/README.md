# JustHireMe Website

Vercel project root: `website/`

The homepage at `/` is the local-first job board. `/#profile` opens the device profile, and `/desktop/` holds installer downloads. Legacy `/webtest` URLs redirect to the board in production. See [LOCAL_FIRST.md](LOCAL_FIRST.md) for the public release and verification steps.

## Separate Supabase notebook (`/jobs/`)

The optional `/jobs/` app uses Supabase directly. The desktop sidecar, desktop files, iOS wallet and cloud waitlist are separate. Browsing is public. A confirmed email lets the same person apply for jobs and post openings. There is no charge or subscription check on either side.

1. Use a dedicated staging Supabase project with email sign-up and email confirmation enabled. Configure the magic link template to include `{{ .Token }}` for [email codes](https://supabase.com/docs/guides/auth/auth-email-passwordless). Disable anonymous sign-ins.
2. Run [supabase/jobs.sql](supabase/jobs.sql) once in the SQL editor. Keep the `hiring` schema private. The Data API needs only the functions in `public`. They use the authenticated user ID, pin their search path and restrict execution to the intended roles. See [function permissions](https://supabase.com/docs/guides/database/functions).
3. In `website/.env.local` or the hosting build settings, set `VITE_JOBS_SUPABASE_URL` to the HTTPS project URL and `VITE_JOBS_PUBLISHABLE_KEY` to its [publishable key](https://supabase.com/docs/guides/api/api-keys) starting with `sb_publishable_`. Both values are public. Never put a secret or service role key in a Vite variable.
4. Run `npm ci` and `npm run dev` from `website/`. Open `/jobs/`. These values do not change the public homepage. Sessions last until the access token expires or the tab closes.

## Browser job board

Open `/` for the browser-only job search with published employer openings. Choose **Upload résumé**, select a PDF, DOCX or text file, check the extracted details and choose **Save & see matches**. For manual entry, open **My profile** and choose **Create my profile**. Results are ranked on the device. **Beyond my title** shows roles with project evidence outside the target title. **Why this match?** explains the connection. **View opening** links to the employer. The pipeline tracks progress manually. See [LOCAL_FIRST.md](LOCAL_FIRST.md) for the privacy boundary and limitations.

Open `/?demo=1` or `/jobs/?demo=1` for fictional job listings. The latter resets on reload.

`npm test` runs every quick check. After `npm run build`, `npm run test:browser` goes through every main journey in Chromium. `npm run test:live` checks the published site without changing anything. [LOCAL_FIRST.md](LOCAL_FIRST.md) lists each command and its options.

The homepage opens on **Find jobs**. **My profile** opens the illustrated profile page. Use **Tools** for documents, the profile graph, skill gaps, activity and settings. Hiring is in the simulation. A job’s **More job actions** menu opens tracking and document preparation for that role. **Pipeline** combines bookmarks, drafts, simulated applications and manually entered roles. Add notes, change the stage and set follow-up dates here. Those changes affect only the local tracker. **Settings** exports the pipeline as JSON. **Documents** prepares editable résumé, cover letter and outreach templates for board jobs and manually added roles. Download plain text or print to PDF. **Activity** shows up to 200 recent changes. Every explicit save on the board persists in the current browser profile, even before creating a profile. The simulation shares this storage. Saving a profile clears the sample pipeline and retains your own entries.

On [My profile](/#profile), you can search and bookmark real openings before creating a profile. Drop a résumé into the upload area, choose a file, or use **Create my profile** for manual entry. With a saved profile, the page shows up to four matching openings first. **Profile graph** opens your experience, projects, education, credentials and skills, even if there are no openings. Opening a recommendation goes to its listing.

**Upload résumé** and **Replace résumé** accept text-based PDF (up to 30 pages), DOCX or UTF-8 text files up to 10 MB. JSON Résumé backups up to 1 MB are still supported. Review the name, role and skills, then expand **Experience and preferences** to adjust the other fields. Saving stores the profile in IndexedDB. Replacing it preserves bookmarks, documents and the pipeline. Leave the copy option checked to retain the complete original file for **Download original résumé**. **Export profile** saves the profile fields as JSON, excluding other activity. **Delete local data** erases the local board. People using the same browser profile can see these details. [Profile graph](/#graph) opens an interactive network. With no saved profile it shows a read-only example, separate from matching and documents. Drag nodes, pan the background, zoom with the wheel or pinch, filter by type using the legend, or search by text. Selecting a node reveals its full statement and connections. Focus limits the graph to its immediate neighbours. The List view shows all examples for each skill. **Skill gaps** checks a small vocabulary and the skills listed on the profile against open jobs. The board compares text, project evidence and preferences. Only the demo simulates hiring.

On the configured `/jobs/` service, each listing has one owner. Company names are self-reported. Applying shares a name, the verified email and the submitted note with that owner. Closing a listing keeps the history accessible to its applicants. Withdrawing deletes the application from both views, including its status. The owner may have saved a copy outside the app. Deleting an auth account cascades to owned jobs and their applications, that account’s saved jobs and its own applications.

Search matches all keywords in any order across title, company, location, workplace, employment type and description. For example, `remote editor` can match an editor whose workplace is Remote. Filters and sorting run before pagination. Press Ctrl+K (⌘K on a Mac) to focus search. Enter moves from either text field to the matching list once the results are in. Use the up and down arrow keys to browse. Compare shows two jobs from the current page and preserves the employer’s currency and pay period.

Each notebook tab remembers its filters, page, selected role and reading position until reload, sign-out or session expiry. Returning to a tab refreshes the listings. On a phone, tap the active tab to return from a job to the list. Open the account initial to check which email is signed in or to sign out.

**Save search** stores the keywords, filters and sort order in the signed-in account. Open **Saved searches** to run one against current openings or remove it. Relative dates such as the past 24 hours are recalculated on each run. Deleting the account also deletes its searches.

**My profile** saves a private name, job preferences, up to 20 comma-separated skills, an introduction and an optional HTTPS résumé or portfolio link. **Best match** counts case-insensitive text matches for the target role in the title, region in the location, exact workplace and distinct skills in the title or description. It ranks the whole result set before pagination and shows the matching terms. The count is a search aid, not a qualification score.

When applying, choose **Write from my profile** on an empty note to insert an editable introduction and link. **Save draft** keeps one private copy per job. Reopen it in **Applications** under **Drafts**. The demo pre-fills a sample note. Sending replaces the draft with a submission in one transaction. Deleting a profile leaves drafts and submissions intact. Deleting the auth account removes its profile and drafts too.

Employers can edit listings while they have no submitted applications. A saved draft shows a warning when the listing has changed. The database rejects a draft or submission from an outdated tab. Candidates can filter submitted applications by status. Employers can filter applicants by status and update it.

### Upgrading a previous job notebook

New installations use the full script above. For an existing notebook with the nine-argument `notebook_jobs` function and saved searches, run the block from `-- Begin service upgrade` through `-- End service upgrade` in [supabase/jobs.sql](supabase/jobs.sql) once, between `begin;` and `commit;`, before updating the website. This adds profiles, drafts and listing revisions and replaces the affected functions and grants. If the previous notebook has no `hiring.searches` table, include the section from `-- Save only filter values` through `grant execute on function public.notebook_searches to authenticated;` first in the same transaction. Test on staging before production.

### Validation

With root and website dependencies installed, Playwright Chromium available, and PostgreSQL tools on PATH, run `node --test --test-concurrency=1 website/tests/jobs-browser.mjs` from the repository root on Linux. This starts a fresh private PostgreSQL cluster and loopback Vite server, runs [SQL checks](tests/jobs.sql), then exercises the page with separate browser sessions. The test intercepts email authentication and REST transport inside Playwright. It stops both services and reports the temporary database path. Never run the test SQL against an existing project.

Before public use, check code delivery, sign-out and the Data API in staging with separate accounts. Verify that only an owner can read applicants, a closed role rejects new applications, and withdrawal removes the note. Review anti-spam limits, employer verification, privacy disclosures, account deletion and data retention before collecting real applications.

## iPhone beta page (`/ios/`)

`ios/index.html` + `src/ios/` is a separate Vite entry, built to `dist/ios/index.html` and served at
`https://justhireme.ai/ios/`. Its look copies the iOS app (`ios/JustHireMe/NotebookDesign.swift`,
`Theme.swift`); fonts and screenshots live in `public/ios/`. The screenshots are the app's preview
data (`docs/mobile-ui/notebook-refined`), cropped to remove the status bar and preview banner.

Sign-ups post to `api/waitlist.js` with `list: "ios"` and a `source` (`?ref=` / `utm_source`, or
the referrer, e.g. `x` for t.co). They are kept in the `jhm.waitlist` table, which only the serverless
function reads or writes, and limited to 8 per address per hour. Launch-day queries are at the foot of
`server/store.sql`. Posts without a `list` go to the older `cloud` list.

## Database

Postgres holds the nightly job list, forms, waitlist and counters. The live one is on
[Neon](https://neon.com). Run `server/store.sql` in it once and set
`DATABASE_URL` in Vercel. Any other Postgres works the same way. See
[Storing and sending](LOCAL_FIRST.md#storing-and-sending).

## View Counter

The live unique-view counter is implemented in `api/views.js`.

Each browser gets a local visitor id and the API counts it once. Counter reads are cached by the API for 30 minutes and by the CDN for six hours, and the frontend keeps visible counters for six hours. A persistent `justhireme.views.counted` flag stops returning visitors from asking again. `VIEW_COUNT_BASELINE` and `DOWNLOAD_COUNT_BASELINE` are where the counters start.

Useful safety knobs:

```txt
COUNTER_WRITES_ENABLED=false
COUNTER_SERVER_CACHE_SECONDS=1800
COUNTER_CDN_CACHE_SECONDS=21600
COUNTER_VISITOR_TTL_DAYS=400
COUNTER_HASH_SALT=...
```

Set `COUNTER_WRITES_ENABLED=false` as an emergency brake. The page will keep showing the configured baseline or cached count while new writes are paused.

Visitor ids are hashed before they are stored. Set `COUNTER_HASH_SALT` to a stable secret to keep recognising returning visitors if the database password changes.

## Download Counter

The download counter is implemented in `api/downloads.js`. It uses the same visitor id, so one browser is counted once per platform when a real installer asset is clicked. It tracks total downloads plus individual Windows, macOS, and Linux counts. Set `DOWNLOAD_COUNT_BASELINE=0` for a fresh public launch.

## Release Downloads

The platform download buttons are powered by `api/releases.js`, which reads the latest GitHub release from `vasu-devs/JustHireMe` and maps release assets to:

- Windows: `.exe`, `.msi`, `.msix`, or asset names containing `windows`, `win32`, `win64`
- macOS: `.dmg`, `.pkg`, or asset names containing `mac`, `darwin`, `apple`
- Linux: `.AppImage`, `.deb`, `.rpm`, or asset names containing `linux`

If an asset is missing, that platform button stays disabled and says `Available soon`.

## Feedback And Reviews

The feedback and review forms post to `api/feedback.js`.

To create GitHub issues from submissions, add:

```txt
GITHUB_FEEDBACK_TOKEN=...
GITHUB_FEEDBACK_REPO=vasu-devs/JustHireMe
```

The token needs permission to create issues on the target repository. `GITHUB_FEEDBACK_REPO` is optional and defaults to `vasu-devs/JustHireMe`.

Create these labels in the repository for a cleaner feedback inbox:

```txt
website-feedback
feedback
review
```

Then use filtered issue pages:

- Feedback inbox: `https://github.com/vasu-devs/JustHireMe/issues?q=is%3Aissue%20label%3Awebsite-feedback`
- Reviews only: `https://github.com/vasu-devs/JustHireMe/issues?q=is%3Aissue%20label%3Areview`

Feedback and review submissions are delivered through GitHub issues only. If GitHub issue delivery is not configured, the endpoint returns `202` and the page tells the visitor that delivery setup is still needed.

Because GitHub issues are public, the API redacts the separate name/email fields and scrubs email addresses, phone numbers, bearer tokens, and common API-key formats from the message before creating an issue. Ask users not to paste private resumes, account credentials, or secrets into the public feedback form.
