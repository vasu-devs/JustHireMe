"""Shared helpers for turning an invented person into a real résumé file. Run through render.py."""
import html as _html, re

TEMPLATES = {}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
LONG = "January February March April May June July August September October November December".split()


def template(name, kind, precision="month", omits=(), imitates="", latin=False, merges=False):
    """kind: chrome | weasy (HTML source) | tex | typst (source text) | docx (return a python-docx Document, kept as Word)
    | office (a Document, printed to PDF by LibreOffice) | pdf (return finished PDF bytes, e.g. from reportlab) | txt.
    precision: "month" or "year", what the dates show. omits: person keys this layout never prints
    (headline, summary, projects, links, languages, certificates, awards, volunteering, interests, personal, references, place, phone).
    latin: True when the fonts only cover Latin letters. imitates: the tool or format this layout copies."""
    def wrap(make):
        TEMPLATES[name] = dict(name=name, kind=kind, precision=precision, omits=list(omits), imitates=imitates, latin=latin, make=make)
        return make
    return wrap


def e(text):
    return _html.escape(str(text or ""), quote=False)


def tex(text):
    marks = {"\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#", "_": r"\_", "{": r"\{", "}": r"\}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}"}
    return "".join(marks.get(letter, letter) for letter in str(text or ""))


def word(p, key):
    default = dict(experience="Experience", education="Education", projects="Projects", skills="Skills", languages="Languages", certificates="Certifications",
                   awards="Awards", volunteering="Volunteering", interests="Interests", summary="Summary", contact="Contact", personal="Personal Details", references="References", present="Present")
    return p["words"].get(key) or default[key]


def date(p, iso, style="mon"):
    """mon "Mar 2022", month "March 2022", slash "03/2022", dot "03.2022", iso "2022-03", short "Mar ’22", comma "Mar, 2022", year "2022"."""
    if not iso:
        return ""
    if iso == "present":
        return word(p, "present")
    year, _, month = iso.partition("-")
    if not month or style == "year":
        return year
    at = int(month) - 1
    short, long = p["words"].get("months") or MONTHS, p["words"].get("monthsLong") or LONG
    return {"mon": f"{short[at]} {year}", "month": f"{long[at]} {year}", "slash": f"{month}/{year}", "dot": f"{month}.{year}", "iso": f"{year}-{month}",
            "short": f"{short[at]} ’{year[2:]}", "comma": f"{short[at]}, {year}"}[style]


def span(p, item, style="mon", sep=" – "):
    """The printed date range of a job, school or volunteer post. One date stands alone."""
    a, b = date(p, item.get("start"), style), date(p, item.get("end"), style)
    return a + sep + b if a and b else a or b


def join(parts, by=", "):
    return by.join(part for part in parts if part)


def have(p, omits=()):
    """The person's sections in their own order, only those with something in them."""
    return [key for key in p["order"] if p.get(key) and key not in omits]


def groups(p):
    """Skill groups as (label, items)."""
    return [(group.get("label") or "", group["items"]) for group in p["skills"]]


def url(link):
    return link if link.startswith("http") else "https://" + link
