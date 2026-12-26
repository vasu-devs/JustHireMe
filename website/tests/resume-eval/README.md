# How well does the site read a résumé?

Everyone in here is invented. Each person is a file of facts; each template turns those facts into a real PDF or Word file, the way a résumé builder, LaTeX, Word or a browser would. The reader opens the file in a real browser, and the score compares what it read with the facts.

Every fact is **right**, **wrong** or **missing**. Wrong is counted apart from missing because it hurts more: a blank gets filled in, a wrong date gets sent. **Invented** counts things the reader added that nobody wrote. A **leak** is a private fact (birth date, religion, ID number, marital status, a referee's phone) that reached the profile.

## Run it

```sh
cd website/tests/resume-eval
python render.py dev.json OUT --templates templates --templates templates-held   # needs reportlab, python-docx and LibreOffice; tectonic and typst for some
node run.mjs OUT OUT/new.json                      # --base URL, --engine firefox|webkit, --only NAME
node score.mjs OUT/new.json --people people/dev    # --by template, --show FIELD

# the second exam
python render.py fresh.json OUT2 --people people/fresh --templates templates --templates templates-held --templates templates-fresh
```

`SPEC.md` says what each fact file holds and how each field is compared. `check.py` checks a rendered file really contains its facts. The reader's own quick tests are `tests/resume*.mjs` and run with `npm test`.

## The sets

| Set | What it's for |
| --- | --- |
| `dev` | Worked on freely. |
| `val` | Looked at rarely, to see whether a fix travels. |
| `test`, `people/fresh` + `fresh.json` + `templates-fresh` | Sealed until the reader was frozen. Scored once. |

After a sealed set has been scored it stops being an exam. Its mistakes were read and fixed, so any later score on it only shows that nothing broke.

## Results, 26 December 2026

The first score on each sealed exam, with the site as it was (`e141291`) beside it:

| | Exam 1: 12 people, 180 files | | Exam 2: 10 people, 140 files | |
| --- | --- | --- | --- | --- |
| | before | after | before | after |
| Facts right | 51.9% | **91.2%** | 51.4% | **91.4%** |
| Facts wrong | 20.5% | **3.7%** | 18.8% | **3.4%** |
| Facts missing | 27.6% | 5.1% | 29.8% | 5.2% |
| Invented | 1,390 | 406 | 1,399 | 306 |
| Name, contact and every job right | 12 files | 98 files | 0 files | 79 files |
| Leaks | 43 | 12 | 79 | **0** |

Exam 1 ran at `2a73be8`, exam 2 at `5250773`. The 12 leaks in exam 1 were the reason for the second exam.

What the exams don't show:

- Projects, awards and years were the weakest on exam 1: 43% of project names, 47% of project points, 67% of awards and 76% of years.
- The scorer is frozen and strict about years. Someone who writes "eight years" is read as eight, and marked wrong when their dates add up to something else. That is most of what is still wrong there.
- In exam 1 every person was new, but 12 of its 15 layouts had been seen in `dev` or `val`. In exam 2, 4 of 14 layouts were new.
- A layout the reader has never met reads worse. The four new ones in exam 2 scored 59% (a timeline), 80% (a job portal's form), 82% (coloured bands) and 98% (Word with bands).
- An earlier run of the first `test` files at `f34d905` scored 79.2% right against 49.1%. Those files were then split into opened and sealed by a fixed rule, and exam 1 used only the sealed people.
- Canva, LinkedIn, Google Docs and Microsoft Word layouts are imitations. No real export from them was available. LaTeX, Typst, LibreOffice and Chrome files are the real thing.
- A scan or a photo of a résumé has no text in it, so it can't be read. The site says so and offers to type it in.

After both exams the reader was improved on what they showed. At the end the working sets score between 98.4% and 98.8%, exam 1 scores 97.2% and exam 2 scores 96.9%, with no leaks. `dev` reads the same, 98.8%, in Chromium, Firefox and WebKit.

## Other résumé readers

None of their code is used here, and none has been scored on these files.

- **OpenResume** (AGPL-3.0, like this project) also runs in the browser. Its own source says it only works for single-column résumés in English, and it reads PDFs only.
- **pyresparser** (GPL-3.0) is Python, so it would need a server, and a résumé here never leaves the device.
