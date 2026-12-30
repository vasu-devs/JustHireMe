# Find employers with Exa

The nightly collector can propose new Greenhouse, Ashby and Lever boards for review. Search never changes the employer registry, job feed, ranking or application links.

## Turn discovery on

Discovery is off by default. Set `EXA_DISCOVERY=1` and supply `EXA_API_KEY` through the private environment of the machine that runs [the nightly collection](LOCAL_FIRST.md#collecting). Keep the key out of source files, browser settings, logs and `VITE_*` variables. Unset the switch to stop new searches.

The existing daily lease allows one [Exa Lite search](https://exa.ai/docs/search/quickstart#lite) per UTC day. The collector rotates through [public topics](server/exa.js), requests up to ten results and never sends a visitor’s searches, résumé, profile or activity. It makes no paid retry. Recovery, registry expansion, website visits and local `npm run collect` runs do not call Exa.

At [the published Lite rate](https://exa.ai/pricing) of $4 per 1,000 searches, 30 daily calls cost $0.12. Check the current rate before enabling.

## Review a lead

1. Open the latest daily run under [collection status](https://justhireme.ai/api/collection-status). Inspect `runs[].discovery.exa` for the numbers of boards checked, unreachable and confirmed. The collector checks up to three new boards with their public listing APIs. A confirmation means the API still lists the same opening. The employer’s identity still needs review.
2. In `runs[].discovery.review`, entries with `source: "exa"` carry the provider, slug and confirmed job URL. If our careers monitor independently found the same board, its row keeps the official page in `url` and adds the job URL in `exa`.
3. Start at the employer’s own website. Check that its careers page links to that exact board or loads jobs from it. Verify the public company name and that the role still accepts applications. Discard ambiguous matches.
4. Follow [Adding an employer](LOCAL_FIRST.md#collecting) to add a verified source to [the registry](server/boards.js) via normal code review. The next collection skips registered boards in Exa results.

A missing `exa` field means this run did not attempt discovery. `missing-key` means the switch was enabled without a credential. `unavailable` means the Exa request failed. `partial` means one or more board checks failed. The regular employer collection can still publish in each case.

## Test offline

From `website/`, run `node tests/exa.mjs` with Node 24. The checks use a disposable in-memory store and simulated API responses. They need no API key or database and spend no credits.
