# JustHireMe

The job board in `website/` is the active product. Desktop development is on hold. Keep the existing desktop releases and checks working.

## Website changes

- Start new work from the latest `origin/main`. Use a short-lived branch for each focused change. Leave unrelated work in other checkouts alone.
- Follow [the website guide](website/LOCAL_FIRST.md#commands). Run the relevant tests and build, then exercise the changed flow. Keep personal data, credentials and generated job feeds out of commits.
- Bring each completed change back to `main` through a pull request as soon as it is approved. Do not accumulate releases on a separate website branch. Follow the maintainer’s approval rules for pushes, pull requests and merges.
- Merge only after all checks pass on the current revision. Verify that the change reached `origin/main` and report anything still pending.
- A merge and a production release are separate actions. Keep the existing manual promotion process.
