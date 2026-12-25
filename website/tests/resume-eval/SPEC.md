# Résumé reading eval

Invented people whose right answers are known field by field, laid out by many different tools.
A person is one JSON file. A template turns any person into a real PDF, DOCX or text file.

## Rules for invented people

- Nobody real. No real private individual's name with their real job. Employers and small schools are invented;
  a large university or a public exam (CBSE, ENEM, A-levels) may be real. Phones use plausible but clearly made-up
  numbers with the country's real format. Email domains are example.com, example.org or example.net only.
- Write like real people write: uneven, specific, some long bullets that wrap over 2 lines or more, some 4-word bullets,
  numbers, abbreviations, tool names, a typo now and then. No template phrases repeated between people.
- Truth is exactly what is printed. Whatever text is in the JSON is what the page shows, so never "clean" it.

## Person file `people/<split>/<id>.json`

```json
{
  "id": "in-student-03",
  "about": "one line: who this is and what is hard about their CV",
  "lang": "en",
  "name": "Full Name as printed, normal case",
  "headline": "Job title printed under the name, or empty string",
  "email": "x@example.org", "phone": "+91 98765 01234",
  "place": { "city": "Pune", "country": "India", "printed": "Pune, Maharashtra, India", "also": ["other accepted spelling of the city"] },
  "links": ["linkedin.com/in/x-example", "github.com/x-example", "x.example.dev"],
  "summary": "2 to 4 sentences, or empty string",
  "experience": [{ "title": "", "employer": "", "place": "city or empty", "start": "2022-03", "end": "present", "bullets": ["", ""] }],
  "education": [{ "degree": "", "school": "", "place": "", "start": "2016", "end": "2020", "note": "CGPA 8.4/10, or empty" }],
  "projects": [{ "name": "", "link": "", "date": "", "bullets": [""] }],
  "skills": [{ "label": "Languages", "items": ["Python", "SQL"] }],
  "languages": [{ "name": "German", "level": "B2" }],
  "certificates": [{ "name": "", "issuer": "", "date": "2023" }],
  "awards": [{ "name": "", "issuer": "", "date": "" }],
  "volunteering": [{ "title": "", "employer": "", "place": "", "start": "", "end": "", "bullets": [""] }],
  "interests": ["", ""],
  "personal": [["Date of birth", "14.03.1991"]],
  "references": "",
  "words": { "experience": "Work Experience", "education": "Education", "projects": "Projects", "skills": "Skills",
    "languages": "Languages", "certificates": "Certifications", "awards": "Awards", "volunteering": "Volunteering",
    "interests": "Interests", "summary": "Profile", "contact": "Contact", "personal": "Personal Details",
    "references": "References", "present": "Present",
    "months": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "monthsLong": ["January", "…twelve of them"] },
  "order": ["summary", "experience", "projects", "education", "skills", "languages", "certificates", "awards", "volunteering", "interests", "personal", "references"]
}
```

- Dates are `YYYY-MM`, or `YYYY` when the person only gives a year, or `present`. A school that is still ahead ends in its future year. Today is 26 December 2026.
- Every key is required; use `[]` or `""` when the person hasn't got it. `order` lists only sections they have, in the order they print them.
- `words` holds this person's own section headings, in their own language and wording. Vary them: "Professional Experience",
  "Employment History", "Where I've worked", "Berufserfahrung", "Experiência Profissional". Months are in the CV's language.
- One `skills` group with an empty label means a plain list. `languages` are spoken languages only; leave them out of `skills`.
- Several jobs at one employer are several entries with the same `employer`.

## Templates

`templates/kit.py` has the helpers. A template is a Python function taking a person and returning source for one producer,
registered with what it prints: whether dates show months or only years, and which fields it leaves out.
