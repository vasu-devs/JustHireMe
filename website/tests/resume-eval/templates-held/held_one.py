"""Held-out layouts, set one: sidebar, right rail, Docs-like, LinkedIn export, typst academic, one-page LaTeX, table CV."""
import io, json
from kit import *


def lang_level(x):
    return join([x["name"], x["level"] and f"({x['level']})"], " ")


def cred(x):
    return join([x["name"], x["issuer"], x["date"]])


def ul(bullets):
    return "<ul>" + "".join(f"<li>{e(b)}</li>" for b in bullets) + "</ul>" if bullets else ""


def div(cls, text):
    return f"<div class={cls}>{e(text)}</div>" if text else ""


def plain_section(p, key):
    """The inside of every section that isn't a job, school or project, for the HTML layouts."""
    if key in ("summary", "references"):
        return f"<p>{e(p[key])}</p>"
    if key == "skills":
        return "".join(f"<p>{'<b>' + e(label) + ':</b> ' if label else ''}{e(', '.join(items))}</p>" for label, items in groups(p))
    if key == "languages":
        return "".join(f"<p>{e(lang_level(x))}</p>" for x in p[key])
    if key in ("certificates", "awards"):
        return "".join(f"<p class=cred>{e(cred(x))}</p>" for x in p[key])
    if key == "interests":
        return f"<p>{e(', '.join(p[key]))}</p>"
    return "".join(f"<p>{e(a)}: {e(b)}</p>" for a, b in p["personal"])


# 1. Canva-like coloured sidebar ------------------------------------------------
@template("h1-canva-sidebar", "chrome", imitates="Canva two-column design, coloured left sidebar")
def canva(p):
    side_keys = ("skills", "languages", "certificates")
    contact = [p["email"], p["phone"], p["place"]["printed"], *p["links"]]
    side = f"<h3>{e(word(p, 'contact'))}</h3>" + "".join(f"<p>{e(c)}</p>" for c in contact if c)
    for key in have(p):
        if key not in side_keys:
            continue
        side += f"<h3>{e(word(p, key))}</h3>"
        if key == "skills":
            for label, items in groups(p):
                side += (f"<h4>{e(label)}</h4>" if label else "") + "".join(f"<p>{e(i)}</p>" for i in items)
        else:
            side += plain_section(p, key)
    keep = " style='text-transform:none'" if "ı" in p["name"] else ""  # capitals would lose a dotless i
    main = f"<h1{keep}>{e(p['name'])}</h1>" + div("hl", p["headline"])
    for key in have(p, side_keys):
        main += f"<h2>{e(word(p, key))}</h2>"
        if key in ("experience", "volunteering"):
            for j in p[key]:
                main += "<div class=job>" + div("d", span(p, j)) + div("t", j["title"]) + div("em", join([j["employer"], j["place"]], " | ")) + ul(j["bullets"]) + "</div>"
        elif key == "education":
            for s in p[key]:
                main += "<div class=job>" + div("d", span(p, s, "year")) + div("t", s["degree"]) + div("em", join([s["school"], s["place"]], " | ")) + div("n", s["note"]) + "</div>"
        elif key == "projects":
            for s in p[key]:
                main += "<div class=job>" + div("d", s["date"]) + div("t", s["name"]) + div("em", s["link"]) + ul(s["bullets"]) + "</div>"
        else:
            main += plain_section(p, key)
    return f"""<meta charset=utf8><style>@page{{size:A4;margin:0}}
    html{{background:linear-gradient(90deg,#1f4e5f 0 68mm,#fff 68mm)}}table{{width:100%;border-collapse:collapse;table-layout:fixed}}td{{padding:0;vertical-align:top}}.gap{{height:12mm}}
    body{{margin:0;font:9.6pt/1.45 'Open Sans';color:#222;-webkit-print-color-adjust:exact}}
    .g{{display:grid;grid-template-columns:68mm 1fr}}aside{{color:#eef4f5;padding:0 7mm;overflow-wrap:break-word;min-width:0}}main{{padding:0 11mm 0 9mm;min-width:0}}
    h1{{font:300 23pt/1.15 'Inter';letter-spacing:.2em;text-transform:uppercase;margin:0;color:#1f4e5f}}.hl{{font-size:12pt;margin-top:4px;color:#666}}
    h2{{font:600 11pt 'Inter';letter-spacing:.18em;text-transform:uppercase;color:#1f4e5f;border-bottom:2px solid #d6e2e5;padding-bottom:3px;margin:15px 0 7px;break-after:avoid}}
    h3{{font:600 10pt 'Inter';letter-spacing:.16em;text-transform:uppercase;border-bottom:1px solid #7fa3ae;padding-bottom:3px;margin:0 0 7px;break-after:avoid}}aside p+h3{{margin-top:17px}}
    h4{{margin:7px 0 1px;font-size:9.6pt;break-after:avoid}}p{{margin:0 0 3px}}ul{{margin:3px 0 0;padding-left:16px}}
    .job{{margin-bottom:9px}}.d{{font-size:8.6pt;color:#888;letter-spacing:.06em;break-after:avoid}}.t{{font-weight:700;font-size:10.4pt;break-after:avoid}}.em{{color:#1f4e5f;break-after:avoid}}</style>
    <table><thead><tr><td><div class=gap></div></td></tr></thead><tfoot><tr><td><div class=gap></div></td></tr></tfoot>
    <tbody><tr><td><div class=g><aside>{side}</aside><main>{main}</main></div></td></tr></tbody></table>"""


# 2. Narrow rail on the right, icons, dates in a gutter --------------------------
def icon(path):
    return f'<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="#b4462f" stroke-width="1.4"><path d="{path}"/></svg>'


ICONS = dict(mail="M1.5 3.5h13v9h-13z M1.5 4l6.5 5 6.5-5", phone="M4 1.5h8v13H4z M7 12.5h2", place="M8 15C4 10 3 8 3 6a5 5 0 0110 0c0 2-1 4-5 9z M8 4.5v3",
             link="M6.5 9.5l3-3 M7 4l2-2a3 3 0 014 4l-2 2 M9 12l-2 2a3 3 0 01-4-4l2-2")


@template("h1-right-rail", "chrome", imitates="modern two-column online builder, narrow column on the right")
def right_rail(p):
    rail_keys = ("skills", "languages", "certificates", "awards", "interests", "personal")
    lines = [("mail", p["email"]), ("phone", p["phone"]), ("place", p["place"]["printed"]), *[("link", l) for l in p["links"]]]
    rail = f"<h2>{e(word(p, 'contact'))}</h2>" + "".join(f"<div class=c>{icon(ICONS[kind])}<span>{e(text)}</span></div>" for kind, text in lines if text)
    for key in have(p):
        if key in rail_keys:
            rail += f"<h2>{e(word(p, key))}</h2>" + plain_section(p, key)

    def row(when, body):
        return f"<div class=row><div class=when>{e(when)}</div><div>{body}</div></div>"

    main = ""
    for key in have(p, rail_keys):
        main += f"<h2>{e(word(p, key))}</h2>"
        if key in ("experience", "volunteering"):
            for j in p[key]:
                main += row(span(p, j, "slash"), f"<div><b>{e(j['employer'])}</b>" + (f"<span class=pl>{e(j['place'])}</span>" if j["place"] else "") + "</div>" + div("ti", j["title"]) + ul(j["bullets"]))
        elif key == "education":
            for s in p[key]:
                main += row(span(p, s, "year"), f"<b>{e(s['school'])}</b>" + (f"<span class=pl>{e(s['place'])}</span>" if s["place"] else "") + div("ti", s["degree"]) + div("n", s["note"]))
        elif key == "projects":
            for s in p[key]:
                main += row(s["date"], f"<b>{e(s['name'])}</b>" + div("pl0", s["link"]) + ul(s["bullets"]))
        else:
            main += plain_section(p, key)
    return f"""<meta charset=utf8><style>@page{{size:A4;margin:13mm}}body{{margin:0;font:9.4pt/1.45 'Inter';color:#232323}}
    header{{border-bottom:3px solid #b4462f;padding-bottom:9px;margin-bottom:4px}}h1{{margin:0;font-size:24pt;line-height:1.15}}.hl{{color:#b4462f;font-size:12pt}}
    .g{{display:grid;grid-template-columns:1fr 53mm;column-gap:8mm}}aside{{border-left:1px solid #ddd;padding-left:5mm;overflow-wrap:break-word;min-width:0}}main{{min-width:0}}
    h2{{font-size:10pt;text-transform:uppercase;letter-spacing:.08em;color:#b4462f;margin:13px 0 6px;break-after:avoid}}p{{margin:0 0 4px}}ul{{margin:2px 0 0;padding-left:14px}}
    .row{{display:grid;grid-template-columns:27mm 1fr;margin-bottom:9px}}.when{{font-size:8.2pt;color:#777;padding-top:1px;padding-right:3mm}}.ti{{font-style:italic}}.pl{{color:#777;margin-left:8px}}
    .c{{display:flex;gap:6px;margin-bottom:4px;font-size:8.8pt}}.c svg{{flex:none;margin-top:2px}}.c span{{min-width:0}}</style>
    <header><h1>{e(p['name'])}</h1>{div('hl', p['headline'])}</header><div class=g><main>{main}</main><aside>{rail}</aside></div>"""


# 3. Typed in Google Docs ---------------------------------------------------------
@template("h1-gdocs", "chrome", imitates="Google Docs resume template")
def gdocs(p):
    def bl(bullets):
        return "".join(f"<div class=b><span class=dot>●</span><span>{e(b)}</span></div>" for b in bullets)

    def head(strong, rest):
        return f"<div class=eh><b>{e(strong)}</b>{' — <i>' + e(rest) + '</i>' if rest else ''}</div>"

    out = f"<h1>{e(p['name'])}</h1>" + div("hl", p["headline"]) + "".join(div("c", x) for x in (p["place"]["printed"], join([p["phone"], p["email"]], "  •  "), join(p["links"], "  •  ")))
    for key in have(p):
        out += f"<h2>{e(word(p, key).upper())}</h2>"
        if key in ("experience", "volunteering"):
            for j in p[key]:
                out += "<div class=x>" + head(join([j["employer"], j["place"]]), j["title"]) + div("d", span(p, j, "month", " - ").upper()) + bl(j["bullets"]) + "</div>"
        elif key == "education":
            for s in p[key]:
                out += "<div class=x>" + head(join([s["school"], s["place"]]), s["degree"]) + div("d", span(p, s, "year", " - ").upper()) + div("n", s["note"]) + "</div>"
        elif key == "projects":
            for s in p[key]:
                out += "<div class=x>" + head(s["name"], s["link"]) + div("d", s["date"].upper()) + bl(s["bullets"]) + "</div>"
        else:
            out += plain_section(p, key)
    return """<meta charset=utf8><style>@page{size:letter;margin:19mm 21mm}body{margin:0;font:10.5pt/1.38 'Liberation Sans';color:#111}h1{font-size:23pt;margin:0;color:#000}
    .hl{color:#1a73e8;font-size:13pt;margin-bottom:3px}.c{color:#555;font-size:9.5pt;white-space:pre-wrap}h2{font-size:11pt;color:#1a73e8;margin:18px 0 7px;break-after:avoid}p{margin:0 0 3px}
    .x{margin-bottom:11px}.eh{font-size:11.5pt;break-after:avoid}.d{font-size:8.8pt;color:#666;margin:2px 0 4px;break-after:avoid}
    .b{position:relative;padding-left:24px;break-inside:avoid}.dot{position:absolute;left:7px;font-size:7pt;top:2px}</style>""" + out


# 4. LinkedIn "Save to PDF" ---------------------------------------------------------
def duration(start, end):
    """LinkedIn counts both end months; nothing when only years are known."""
    end = "2026-12" if end == "present" else end
    if "-" not in (start or "") or "-" not in (end or ""):
        return ""
    (a, b), (c, d) = (map(int, x.split("-")) for x in (start, end))
    years, months = divmod((c - a) * 12 + d - b + 1, 12)
    return join([years and f"{years} year{'s' * (years > 1)}", months and f"{months} month{'s' * (months > 1)}"], " ")


@template("h1-linkedin-pdf", "pdf", omits=("skills", "projects", "volunteering", "interests", "personal", "references"), imitates="LinkedIn profile, Save to PDF", latin=True, merges=True)
def linkedin(p):
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen import canvas as canvases
    from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, PageBreak, Spacer
    from reportlab.lib.styles import ParagraphStyle
    for name, file in (("LS", "Regular"), ("LSB", "Bold")):
        pdfmetrics.registerFont(TTFont(name, f"/usr/share/fonts/liberation/LiberationSans-{file}.ttf"))
    pdfmetrics.registerFont(TTFont("Rupee", "/usr/share/fonts/noto/NotoSans-Regular.ttf"))  # Liberation has no rupee sign
    english = p.get("lang") == "en"

    def style(size, color="#000000", bold=False, before=0, after=2):
        return ParagraphStyle(f"s{size}{color}{bold}{before}{after}", fontName="LSB" if bold else "LS", fontSize=size, leading=size * 1.32, textColor=color, spaceBefore=before, spaceAfter=after)

    def head(key, english_word):
        return english_word if english else word(p, key)

    def para(text, st):
        return Paragraph(e(text).replace("₹", "<font name='Rupee'>₹</font>"), st)

    def side_story():
        h, t = style(12.5, "#181818", True, 14, 6), style(9.5, "#2b2b2b", after=3)
        out = [para(head("contact", "Contact"), h)]
        if p["phone"]:
            out.append(Paragraph(f"{e(p['phone'])} <font color='#777777'>(Mobile)</font>", t))
        out.append(para(p["email"], t))
        for link in p["links"]:
            kind = "LinkedIn" if "linkedin" in link else "Other" if "github" in link else "Personal"
            out.append(Paragraph(f"{e(link)} <font color='#777777'>({kind})</font>", t))
        skills = [i for _, items in groups(p) for i in items][:3]
        if skills:
            out += [para(head("skills", "Top Skills"), h), *[para(i, t) for i in skills]]
        if p["languages"]:
            out += [para(head("languages", "Languages"), h), *[para(lang_level(x), t) for x in p["languages"]]]
        for key, title in (("certificates", "Certifications"), ("awards", "Honors-Awards")):
            if p[key]:
                out += [para(head(key, title), h), *[para(cred(x), t) for x in p[key]]]
        return out

    def main_story():
        h = style(16, "#000000", False, 16, 8)
        body, grey, bold = style(10.3, "#222222", after=3), style(9.8, "#8a8a8a", after=2), style(12, "#000000", True, 7, 1)
        out = [para(p["name"], style(25, after=4))]
        if p["headline"]:
            out.append(para(p["headline"], style(12, after=3)))
        out.append(para(p["place"]["printed"], grey))
        for key in [k for k in ("summary", "experience", "education") if p[k]]:
            out.append(para(head(key, key.title()), h))
            if key == "summary":
                out.append(para(p[key], body))
            elif key == "education":
                for s in p[key]:
                    out.append(para(s["school"], bold))
                    years = span(p, s, "year", " - ")
                    out.append(para(join([s["degree"], years and f"({years})"], " · "), body))
                    out += [para(x, grey) for x in (s["place"], s["note"]) if x]
            else:
                jobs, i = p[key], 0
                while i < len(jobs):
                    n = i + 1
                    while n < len(jobs) and jobs[n]["employer"] == jobs[i]["employer"]:
                        n += 1
                    out.append(para(jobs[i]["employer"], bold))
                    if n - i > 1 and english:
                        ends = [j["end"] for j in jobs[i:n]]
                        total = duration(min(j["start"] for j in jobs[i:n]), "present" if "present" in ends else max(ends))
                        if total:
                            out.append(para(total, style(10.3, after=4)))
                    for j in jobs[i:n]:
                        out.append(para(j["title"], style(11.3, before=3, after=1)))
                        long = duration(j["start"], j["end"]) if english else ""
                        out.append(para(join([span(p, j, "month", " - "), long and f"({long})"], " "), body))
                        if j["place"]:
                            out.append(para(j["place"], grey))
                        out += [para(b, body) for b in j["bullets"]]
                        out.append(Spacer(1, 7))
                    i = n
        return out

    width, height, col = 612, 792, 196

    class Numbered(canvases.Canvas):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            self.pages = []

        def showPage(self):
            self.pages.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            for state in self.pages:
                self.__dict__.update(state)
                self.setFont("LS", 8.5)
                self.setFillColor("#999999")
                self.drawCentredString((col + width) / 2, 24, f"Page {self._pageNumber} of {len(self.pages)}")
                super().showPage()
            super().save()

    extra = 0
    while True:
        side = side_story()

        def paint(canvas, doc):
            canvas.setFillColor("#f1f3f4")
            canvas.rect(0, 0, col, height, stroke=0, fill=1)
            Frame(12, 36, col - 22, height - 60, 6, 6, 6, 6).addFromList(side, canvas)

        out = io.BytesIO()
        doc = BaseDocTemplate(out, pagesize=(width, height), title="Resume", author=p["name"])
        doc.addPageTemplates([PageTemplate("p", [Frame(col + 16, 40, width - col - 40, height - 68, 4, 4, 4, 4)], onPage=paint)])
        doc.build(main_story() + [x for _ in range(extra) for x in (PageBreak(), Spacer(1, 1))], canvasmaker=Numbered)
        if not side or extra > 5:
            return out.getvalue()
        extra += 1


# 5. Academic CV in Typst --------------------------------------------------------------
def q(text):
    return "#" + json.dumps(str(text), ensure_ascii=False) + ";"


@template("h1-typst-academic", "typst", imitates="academic CV set in Typst")
def academic(p):
    out = ["""#set page(paper: "a4", margin: (x: 22mm, y: 20mm), numbering: "1")
#set text(font: "Libertinus Serif", size: 10.8pt, hyphenate: false)
#set par(leading: 0.55em, spacing: 0.7em)
#set list(indent: 0.4em, spacing: 0.55em)
#let sec(t) = block(above: 1.3em, below: 0.8em, sticky: true, width: 100%, stroke: (bottom: 0.5pt), inset: (bottom: 3.5pt))[#text(size: 12.5pt, tracking: 0.04em)[#smallcaps(t)]]
#let row(l, r) = block(below: 0.6em, sticky: true, grid(columns: (1fr, auto), column-gutter: 1em, l, align(right, r)))
"""]
    contact = [p["place"]["printed"], p["phone"], p["email"], *p["links"]]
    out.append(f"#align(center)[#text(size: 21pt)[#smallcaps[{q(p['name'])}]]\n\n" + (f"#emph[{q(p['headline'])}]\n\n" if p["headline"] else "") + "#text(size: 9.6pt)[" + " #h(0.5em) · #h(0.5em) ".join(f"#box[{q(c)}]" for c in contact if c) + "]]\n")

    def bl(bullets):
        return "".join(f"#list.item[{q(b)}]\n" for b in bullets)

    for key in have(p):
        out.append(f"#sec[{q(word(p, key))}]\n")
        if key in ("experience", "volunteering"):
            for j in p[key]:
                out.append(f"#row([*{q(j['title'])}*], [{q(span(p, j, 'mon'))}])\n#emph[{q(join([j['employer'], j['place']]))}]\n\n{bl(j['bullets'])}\n#v(0.35em)\n")
        elif key == "education":
            for s in p[key]:
                out.append(f"#row([*{q(s['school'])}*{q(', ' + s['place'] if s['place'] else '')}], [{q(span(p, s, 'year'))}])\n#emph[{q(s['degree'])}]\n\n" + (f"{q(s['note'])}\n\n" if s["note"] else ""))
        elif key == "projects":
            for s in p[key]:
                out.append(f"#row([*{q(s['name'])}*], [{q(s['date'])}])\n" + (f"{q(s['link'])}\n\n" if s["link"] else "") + bl(s["bullets"]) + "\n")
        elif key in ("certificates", "awards"):
            for x in p[key]:
                out.append(f"#row([{q(join([x['name'], x['issuer']]))}], [{q(x['date'])}])\n")
        elif key == "skills":
            for label, items in groups(p):
                out.append((f"*{q(label + ':')}* " if label else "") + q(", ".join(items)) + "\n\n")
        elif key == "languages":
            out.append(q("; ".join(lang_level(x) for x in p[key])) + "\n")
        elif key == "interests":
            out.append(q(", ".join(p[key])) + "\n")
        elif key == "personal":
            for a, b in p[key]:
                out.append(q(f"{a}: {b}") + "\n\n")
        else:
            out.append(q(p[key]) + "\n")
    return "".join(out)


# 6. One-page software engineer LaTeX ------------------------------------------------------
@template("h1-tex-swe", "tex", latin=True, imitates="the popular one-page software engineer LaTeX resume")
def swe(p):
    def items(bullets):
        return "\\begin{itemize}\n" + "".join(f"\\item\\small {{{tex(b)}}}\n" for b in bullets) + "\\end{itemize}\n" if bullets else ""

    def entry(title, right, sub="", subright=""):
        rows = [f"\\textbf{{{tex(title)}}} & {tex(right)}"]
        if sub or subright:
            rows.append(f"\\textit{{\\small {tex(sub)}}} & \\textit{{\\small {tex(subright)}}}")
        return "\\entry{" + " \\\\\n".join(rows) + "}\n"

    out = [r"""\documentclass[letterpaper,11pt]{article}
\usepackage[margin=0.55in]{geometry}
\usepackage{titlesec,enumitem}
\usepackage{fontspec}\newfontfamily\fallback{Noto Serif}
\usepackage[hidelinks]{hyperref}
\raggedright\raggedbottom\setlength{\tabcolsep}{0pt}\setlength{\parindent}{0pt}
\titleformat{\section}{\vspace{-4pt}\scshape\raggedright\large}{}{0em}{}[\titlerule\vspace{-4pt}]
\setlist[itemize]{leftmargin=0.25in,itemsep=-1pt,topsep=1pt,parsep=1pt}
\newcommand{\entry}[1]{\vspace{3pt}\begin{tabular*}{\textwidth}{@{}p{0.72\textwidth}@{\extracolsep{\fill}}r@{}}#1\end{tabular*}\par}
\begin{document}
\begin{center}
"""]
    out.append(f"{{\\Huge\\scshape {tex(p['name'])}}}\\par\\vspace{{3pt}}\n")
    if p["headline"]:
        out.append(f"{{\\large {tex(p['headline'])}}}\\par\\vspace{{2pt}}\n")
    contact = [p["phone"], p["email"], *p["links"], p["place"]["printed"]]
    out.append("{\\small " + " $|$ ".join(f"\\mbox{{{tex(c)}}}" for c in contact if c) + "\\par}\n\\end{center}\n")
    for key in have(p):
        out.append(f"\\section{{{tex(word(p, key))}}}\n")
        if key in ("experience", "volunteering"):
            for j in p[key]:
                out.append(entry(j["title"], span(p, j, "mon"), j["employer"], j["place"]) + items(j["bullets"]))
        elif key == "education":
            for s in p[key]:
                out.append(entry(s["school"], s["place"], s["degree"], span(p, s, "year")))
                if s["note"]:
                    out.append(f"{{\\small {tex(s['note'])}}}\\par\n")
        elif key == "projects":
            for s in p[key]:
                link = f" $|$ \\textit{{{tex(s['link'])}}}" if s["link"] else ""
                out.append(f"\\entry{{\\textbf{{{tex(s['name'])}}}{link} & {tex(s['date'])}}}\n" + items(s["bullets"]))
        elif key == "skills":
            out.append("\\vspace{4pt}{\\small\n" + "".join((f"\\textbf{{{tex(label)}}}{{: }}" if label else "") + tex(", ".join(its)) + "\\par\n" for label, its in groups(p)) + "}\n")
        elif key in ("certificates", "awards"):
            out.append(items([cred(x) for x in p[key]]))
        elif key == "languages":
            out.append("\\vspace{4pt}{\\small " + tex(", ".join(lang_level(x) for x in p[key])) + "\\par}\n")
        elif key == "interests":
            out.append("\\vspace{4pt}{\\small " + tex(", ".join(p[key])) + "\\par}\n")
        elif key == "personal":
            out.append("\\vspace{4pt}" + "".join(f"{{\\small {tex(a + ': ' + b)}\\par}}\n" for a, b in p[key]))
        else:
            out.append(f"\\vspace{{4pt}}{{\\small {tex(p[key])}\\par}}\n")
    # Latin Modern lacks these two
    return "".join(out).replace("₹", "{\\fallback ₹}").replace("≥", "{\\fontspec{Liberation Serif}≥}") + "\\end{document}\n"


# 7. European table CV in WeasyPrint -------------------------------------------------------------
LABELS = dict(en=("Address", "Telephone", "E-mail", "Web"), de=("Anschrift", "Telefon", "E-Mail", "Web"), fr=("Adresse", "Téléphone", "Courriel", "Web"),
              es=("Dirección", "Teléfono", "Correo", "Web"), pt=("Morada", "Telefone", "E-mail", "Web"), it=("Indirizzo", "Telefono", "E-mail", "Web"),
              nl=("Adres", "Telefoon", "E-mail", "Web"), pl=("Adres", "Telefon", "E-mail", "Strona"))


@template("h1-europass-table", "weasy", imitates="European-style table CV, dates in the left column")
def europass(p):
    def row(left, right, cls=""):
        return f"<tr class='{cls}'><td class=l>{e(left)}</td><td>{right}</td></tr>"

    address, phone, mail, web = LABELS.get(p.get("lang"), LABELS["en"])
    data = [(address, p["place"]["printed"]), (phone, p["phone"]), (mail, p["email"]), *[(web if i == 0 else "", l) for i, l in enumerate(p["links"])]]
    if "personal" in p["order"]:
        data += [tuple(x) for x in p["personal"]]
    out = f"<h1>{e(p['name'])}</h1>" + div("hl", p["headline"])
    title = p["words"].get("personal") or p["words"].get("contact")  # never an English heading the person didn't write
    out += (f"<h2>{e(title)}</h2>" if title else "") + "<table class=pd>" + "".join(row(a, e(b)) for a, b in data if b) + "</table>"
    for key in have(p, ("personal",)):
        if key in ("experience", "volunteering"):
            rows = [row(span(p, j, "dot"), f"<b>{e(j['title'])}</b>" + div("em", join([j["employer"], j["place"]])) + ul(j["bullets"])) for j in p[key]]
        elif key == "education":
            rows = [row(span(p, s, "year"), f"<b>{e(s['degree'])}</b>" + div("em", join([s["school"], s["place"]])) + div("n", s["note"])) for s in p[key]]
        elif key == "projects":
            rows = [row(s["date"], f"<b>{e(s['name'])}</b>" + div("em", s["link"]) + ul(s["bullets"])) for s in p[key]]
        elif key == "skills":
            rows = [row(label, e(", ".join(items)), "tight") for label, items in groups(p)]
        elif key == "languages":
            rows = [row(x["name"], e(x["level"]), "tight") for x in p[key]]
        elif key in ("certificates", "awards"):
            rows = [row(x["date"], e(join([x["name"], x["issuer"]])), "tight") for x in p[key]]
        else:
            rows = [row("", plain_section(p, key))]
        out += f"<h2>{e(word(p, key))}</h2><table>" + "".join(rows) + "</table>"
    return """<meta charset=utf-8><style>@page{size:A4;margin:16mm 16mm 18mm;@bottom-right{content:counter(page) " / " counter(pages);font:8pt 'Liberation Sans';color:#777}}
    body{font:10pt/1.42 'Noto Serif';color:#1a1a1a;margin:0}h1{font-size:20pt;margin:0;color:#0b3a75}.hl{font-size:11.5pt;color:#444}
    h2{font:bold 10.5pt 'Liberation Sans';text-transform:uppercase;color:#0b3a75;border-bottom:1.6pt solid #0b3a75;margin:13px 0 0;padding-bottom:2px;break-after:avoid}
    table{width:100%;border-collapse:collapse;table-layout:fixed}td{vertical-align:top;padding:6px 0;border-bottom:.5pt solid #bbb}td.l{width:36mm;padding-right:4mm;color:#555;font-size:9pt;overflow-wrap:break-word}
    tr:last-child td{border-bottom:0}.pd td{padding:2px 0;border:0}.tight td{padding:3px 0}ul{margin:3px 0 0;padding-left:15px}p{margin:0}.em{font-style:italic}</style>""" + out
