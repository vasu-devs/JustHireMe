# JustHireMe

**[Find jobs at justhireme.ai](https://justhireme.ai/)** · [How it works](https://justhireme.ai/how-it-works/) · [Website source](website/) · [Run locally](#run-the-website-locally)

JustHireMe is a free, open-source job board. Browse openings from employers’ own careers pages, or add your résumé to see which roles match your experience. Matching runs in your browser. You can start without an account or a download.

[![The JustHireMe job board with job titles, employers, search and filters](docs/assets/job-board.png)](https://justhireme.ai/)

## Find a job

1. **Browse or add your résumé.** Search by role, employer or location. To get personal matches, choose **Add your résumé** or type in your experience.
2. **Check the fit.** Open a role to see which requirements your experience covers and what you still need to check.
3. **Save and apply.** Keep a shortlist in **My jobs**, prepare a tailored résumé or cover letter, then follow the link to apply on the employer’s site.

Your profile and saved jobs are kept in this browser. Clearing site data removes them. You can write documents locally or review text before sending it for AI help. [Read about privacy and storage](https://justhireme.ai/web-privacy/).

## Run the website locally

Use Node.js 24 and npm. From a clone of this repository, run the following commands.

```sh
cd website
npm ci
npm run dev
```

Open [the local demo](http://127.0.0.1:5175/?demo=1) for sample jobs. If Vite prints a different port, use that address with `?demo=1`. To browse real openings locally, run `npm run collect` in `website/` and open the server address without the query string. The collector writes a local copy to `data/openings.br`.

## Contribute

The **website is the active project**. Start with the [browser guide](website/LOCAL_FIRST.md) and [contribution guidelines](.github/CONTRIBUTING.md). Open focused pull requests against `main` as each change is tested.

| To work on | Start here |
| --- | --- |
| Search, matching and résumé import | [Browser code](website/src/jobs/) |
| Employer sources and job collection | [Employer list](website/server/boards.js) and [collector](website/server/collector.js) |
| Optional features | [Sponsored writing](website/NEON_AI.md), [employer discovery](website/EXA.md) and [Greenhouse form filling](addon/README.md) |
| Public listings and the feed | [Openings API](website/api/openings.js) |
| Tests | [Website tests](website/tests/) and [test commands](website/LOCAL_FIRST.md#commands) |

Run `npm test` and `npm run build` in `website/`. For browser changes, install Chromium with `npx playwright install chromium` and run `npm run test:browser` after the build. Use fictional résumés in tests and bug reports. [How to report security issues](.github/SECURITY.md).

## Desktop app

**Desktop development is on hold.** Existing [downloads](https://justhireme.ai/desktop/), [releases](https://github.com/vasu-devs/JustHireMe/releases/latest) and the [desktop guide](docs/desktop.md) remain available. The website runs independently of the desktop app.

## Sponsors

![Exa logo](https://exa.imgix.net/site/brand/exa-mark-email.png)

Sponsored by **Exa**, the search engine for AI. [Try Exa Search →](<https://exa.ai/?utm_source=github&utm_medium=readme&utm_campaign=oss_builder_grant&utm_content=oss_dee6503b467fdcba74b059f1d2baebd2>)

Exa provided free API credits for JustHireMe.

## Maintainer

Built by Vasudev Siddh. [Sponsor JustHireMe](https://github.com/sponsors/vasu-devs) to support the job board.

I take on small paid projects to fix slow or unreliable AI agents. [Email me one example](mailto:siddhvasudev1402@gmail.com?subject=Paid%20agent%20fix%20via%20JustHireMe&body=Please%20use%20made-up%20details.%20Leave%20out%20names%2C%20logs%2C%20recordings%20and%20API%20keys.%0D%0A%0D%0AWhat%20I%20expected%20the%20agent%20to%20do%0D%0A%0D%0AWhat%20happened%20instead%0D%0A%0D%0AStack%20or%20deadline%20%28optional%29%0D%0A) with private details removed.

## License

[AGPL-3.0-only](LICENSE) · [Commercial licensing](COMMERCIAL_LICENSE.md) · [Contributor agreement](CLA.md) · [Terms and privacy](docs/legal/)

<details>
<summary>Star history and project badges</summary>

<a href="https://www.star-history.com/?repos=vasu-devs%2FJustHireMe&type=timeline&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=vasu-devs/JustHireMe&type=timeline&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=vasu-devs/JustHireMe&type=timeline&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=vasu-devs/JustHireMe&type=timeline&legend=top-left" />
 </picture>
</a>

<p align="center">
  <a href="https://trendshift.io/repositories/30452?utm_source=trendshift-badge&utm_medium=badge&utm_campaign=badge-trendshift-30452" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/30452/daily?language=Python" alt="vasu-devs%2FJustHireMe | Trendshift" width="250" height="55"/></a>
  <a href="https://trendshift.io/repositories/30452?utm_source=trendshift-badge&utm_medium=badge&utm_campaign=badge-trendshift-30452" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/30452/daily" alt="vasu-devs%2FJustHireMe | Trendshift" width="250" height="55"/></a>
</p>

</details>
