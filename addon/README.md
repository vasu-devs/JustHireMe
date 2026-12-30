# Greenhouse form filling

JustHireMe can prepare a Greenhouse application in a desktop Chromium browser. You can fill the form without an AI account. You decide when to open the employer’s form, whether to upload your original résumé, and when to submit.

## Using the add-on

1. Load the `addon` folder as an unpacked extension in Chrome, Edge or Brave. Save a profile on JustHireMe and choose **Apply** on a Greenhouse job. Without the extension, or for a different hiring platform, the link opens the employer’s page as usual.
2. Review the answers from your profile and saved choices. Answer questions in the employer’s words or leave them for Greenhouse. You can forget individual saved answers.
3. For eligible questions, you can use your own provider or a sponsored draft if the site has [Neon AI Gateway configured](../website/NEON_AI.md). Choose **Review**, remove any identifying details, and then choose **Send**. You can cancel and keep writing by hand. Each batch needs fresh approval. Orange marks suggested answers for review.
4. **Attach my original résumé** is off by default for every form. Selecting it and choosing **Open and fill form** uploads that file to Greenhouse as soon as the form opens, before submission. Leave it off to choose a tailored document yourself. JSON profiles and originals over 7 MB must be handled manually.
5. Check every answer on the employer’s form. The extension never presses Submit. An application is marked Applied after you submit and Greenhouse confirms it.

## What gets shared

- Greenhouse receives a request for its published questions when you choose Apply with the add-on. The job ID must match. No answers or résumé are included in this request.
- Profile matching, saved answers and basic form preparation run in your browser. The website gives the extension only the selected job, the fields to fill and the file you explicitly chose. A file is delivered once to that job’s tab. Reloading does not upload it again.
- If you send a request with your own provider, the browser contacts it directly. Sponsored requests go to JustHireMe and then through Neon AI Gateway. Databricks may retain content for safety for up to 30 days. See [web privacy](https://justhireme.ai/web-privacy/). The site masks known contact details, but free text can still identify you.
- The website remembers reusable answers in your browser. You can choose to decline demographic questions across forms. The actual demographic responses and portfolio passwords are not saved for reuse. Signatures and binding declarations stay on the employer’s form. A missing employer on your résumé is insufficient evidence of never having worked there.
- Drafting skips questions it identifies as asking about personal preferences, permits, pay and declarations, and applications with recognised restrictions on AI. Check the employer’s full policy before using AI. Short answers need a supporting quote. A longer answer can have numbers or quotations highlighted for checking. Neither check guarantees factual accuracy.
- On Greenhouse, blue indicates fields filled from your information. Orange marks items needing review, including inferred answers and suggestions. The applicant can change them. The extension uses storage, listens to JustHireMe, and runs on Greenhouse’s embedded application and job-board pages.

## Earlier evaluation

These figures describe a previous version. The current version asks for confirmation before attaching the résumé and leaves prior employment questions to the applicant.

Scored once, on saved copies of 17 employers' forms neither half was built against (26 Dec 2026, version `7e7c3af`), for an invented designer with one page of résumé. Every answer the site gave by itself was read by hand. Of 209 required boxes:

| | Boxes |
|---|---|
| Filled by the site alone, correctly | 126 (60%) |
| Filled by the site alone, wrongly | 2 (1%) |
| Asked in the sheet first, then typed in | 79 (38%) |
| Left on the form (a sworn statement, and one privacy notice with no plain "yes") | 2 (1%) |

90 of the 126 are the easy ones: name, email, phone, its country code and the résumé. The sheet's answers were stand-ins here, so this says they reach the right boxes, not that they're good answers. It assumes the person allowed privacy notices and "prefer not to say".

The two wrong ones: "Other - Event" for where they heard of a job, and a yes to recruiting texts, taken for a privacy notice. Changed since, so the next honest score needs new forms:

- Both of those.
- "City" said "Chicago, IL" twice. That was counted as right, and now says "Chicago".
- "Have you worked for BILL, Invoice2Go or Divvy?" was answered No from the résumé without looking for the other two names. It was true for this person and wouldn't be for everyone. Questions that reach past the employer itself are now asked.

Two of the 17 stayed blank on the first go because the test rig replayed shared scripts wrongly. They were run again with the rig mended and the add-on untouched.

Over all 46 saved forms in a row, 29 of them ones it was built on, someone whose answers are kept is asked about four questions a form, and one of the four is something the AI may draft.

## Files

| File | Job |
|---|---|
| `background.js` | Takes a job from the site, opens the form, remembers which tab is whose, tells the site what was confirmed |
| `greenhouse.js` | How Greenhouse builds its fields, and how to fill one |
| `form.js` | Fills, colours, and shows the strip |
| `bird.js` | The pigeon on the strip |

## Tests

From this folder, these two tests need no saved pages, browser, API key or employer access.

```sh
node tests/background.mjs
node ../website/tests/form.mjs
```

The following checks drive a real browser over local copies of employer forms with an invented applicant. The employer pages are not in this repository. Use a folder of `.har` and `.json` pairs and a second folder containing Greenhouse’s published questions under matching names. The site test expects the Figma FigJam and Mercury Art Director fixtures. The extension journey also uses Affirm.

```sh
export PLAYWRIGHT=…/website/package.json FORMS=…/forms QUESTIONS=…/questions SITE=…/website RESUME=…/invented.pdf CONFIRMATION=…/confirmation.html
OUT=…/out node tests/fill.mjs   # fills every form and writes down what went where; PART=0/3 splits the work
node tests/journey.mjs          # the add-on alone, and what must not happen
node tests/site.mjs             # the whole way round, needs a built site with the patch
```

`fill.mjs` takes the résumé as text. Add `BROWSER_PATH=/opt/brave-bin/brave` to use Brave, hidden and with an empty profile. `WRITER="a command"` has a real model write the drafts in `site.mjs`.

Storage upload, city and school look-up, the captcha and the submit reply are stand-ins there. No test has ever sent anything to an employer, and neither should yours.

## Not proven

- OpenRouter's real sign-in and its free model. Drafts were read from another model through the same code.
- A live form, and a real application.
- Forms with their own upload boxes beyond the résumé. Those are left for the person.
