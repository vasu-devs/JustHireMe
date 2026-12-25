import io
from kit import *


@template("d-tex-rows", "tex", imitates="LaTeX one-page engineer résumé, title left and dates right", latin=True)
def tex_rows(p):
    row = lambda a, b, c, d: rf"\begin{{tabular*}}{{\textwidth}}[t]{{l@{{\extracolsep{{\fill}}}}r}}\textbf{{{tex(a)}}} & {tex(b)} \\ \textit{{\small {tex(c)}}} & \textit{{\small {tex(d)}}} \\\end{{tabular*}}\vspace{{2pt}}" + "\n\n"
    items = lambda b: r"\begin{itemize}[leftmargin=0.15in,itemsep=1pt,topsep=2pt]" + "".join(r"\item \small " + tex(x) + "\n" for x in b) + r"\end{itemize}" if b else ""
    out = []
    for k in have(p):
        out.append(rf"\section{{{tex(word(p, k))}}}")
        if k in ("experience", "volunteering"): out += [row(x["title"], span(p, x, "mon", " -- "), x["employer"], x["place"]) + items(x["bullets"]) for x in p[k]]
        elif k == "education": out += [row(s["school"], s["place"], join([s["degree"], s["note"]]), span(p, s, "year", " -- ")) for s in p[k]]
        elif k == "projects": out += [rf"\textbf{{{tex(x['name'])}}} $|$ \emph{{{tex(x['link'])}}} \hfill {tex(x['date'])}" + items(x["bullets"]) for x in p[k]]
        elif k == "skills": out.append(r"\small " + r" \\ ".join((rf"\textbf{{{tex(a)}}}: " if a else "") + tex(", ".join(b)) for a, b in groups(p)))
        elif k == "languages": out.append(tex(", ".join(join([x["name"], x["level"] and f"({x['level']})"], " ") for x in p[k])))
        elif k in ("certificates", "awards"): out.append(items([join([x["name"], x["issuer"], x["date"]]) for x in p[k]]))
        elif k == "personal": out.append(r" \\ ".join(tex(f"{a}: {b}") for a, b in p[k]))
        else: out.append(tex(", ".join(p[k]) if isinstance(p[k], list) else p[k]))
    head = rf"\begin{{center}}\textbf{{\Huge \scshape {tex(p['name'])}}} \\ \vspace{{3pt}} " + (tex(p['headline']) + r" \\ " if p['headline'] else "") + r"\small " + " $|$ ".join(r"\underline{" + tex(x) + "}" for x in [p["phone"], p["email"], *p["links"], p["place"]["printed"]] if x) + r"\end{center}"
    return r"""\documentclass[letterpaper,11pt]{article}\usepackage[empty]{fullpage}\usepackage{titlesec,enumitem,fontspec}\usepackage[hidelinks]{hyperref}
\titleformat{\section}{\vspace{-4pt}\scshape\raggedright\large}{}{0em}{}[\titlerule \vspace{-5pt}]\setlength{\parindent}{0pt}\begin{document}
""" + head + "\n".join(out) + r"\end{document}"


@template("d-tex-moderncv", "tex", imitates="moderncv class, casual style", latin=True)
def moderncv(p):
    items = lambda b: r"\begin{itemize}" + "".join(r"\item " + tex(x) for x in b) + r"\end{itemize}" if b else ""
    first, _, last = p["name"].rpartition(" ")
    out = [rf"\name{{{tex(first)}}}{{{tex(last)}}}", rf"\title{{{tex(p['headline'])}}}" if p["headline"] else "", rf"\address{{{tex(p['place']['printed'])}}}{{}}{{}}", rf"\phone[mobile]{{{tex(p['phone'])}}}" if p["phone"] else "", rf"\email{{{tex(p['email'])}}}" if p["email"] else "",
           rf"\homepage{{{tex(p['links'][-1])}}}" if p["links"] else "", r"\begin{document}\makecvtitle"]
    for k in have(p):
        out.append(rf"\section{{{tex(word(p, k))}}}")
        if k in ("experience", "volunteering"): out += [rf"\cventry{{{tex(span(p, x, 'slash', '--'))}}}{{{tex(x['title'])}}}{{{tex(x['employer'])}}}{{{tex(x['place'])}}}{{}}{{{items(x['bullets'])}}}" for x in p[k]]
        elif k == "education": out += [rf"\cventry{{{tex(span(p, s, 'year', '--'))}}}{{{tex(s['degree'])}}}{{{tex(s['school'])}}}{{{tex(s['place'])}}}{{\textit{{{tex(s['note'])}}}}}{{}}" for s in p[k]]
        elif k == "projects": out += [rf"\cvitem{{{tex(x['date'])}}}{{\textbf{{{tex(x['name'])}}} {tex(x['link'])}{items(x['bullets'])}}}" for x in p[k]]
        elif k == "skills": out += [rf"\cvitem{{{tex(a)}}}{{{tex(', '.join(b))}}}" for a, b in groups(p)]
        elif k == "languages": out += [rf"\cvitemwithcomment{{{tex(x['name'])}}}{{{tex(x['level'])}}}{{}}" for x in p[k]]
        elif k in ("certificates", "awards"): out += [rf"\cvitem{{{tex(x['date'])}}}{{{tex(join([x['name'], x['issuer']]))}}}" for x in p[k]]
        elif k == "personal": out += [rf"\cvitem{{{tex(a)}}}{{{tex(b)}}}" for a, b in p[k]]
        else: out.append(rf"\cvitem{{}}{{{tex(', '.join(p[k]) if isinstance(p[k], list) else p[k])}}}")
    return r"\documentclass[11pt,a4paper,sans]{moderncv}\moderncvstyle{casual}\moderncvcolor{green}\usepackage[scale=0.8]{geometry}" + "\n".join(out) + r"\end{document}"


@template("d-tex-icons", "tex", imitates="Awesome-CV: icons before contact details, employer first, dates right", latin=True)
def icons(p):
    items = lambda b: r"\begin{itemize}[leftmargin=2ex,itemsep=0pt,topsep=1pt]" + "".join(r"\item " + tex(x) for x in b) + r"\end{itemize}" if b else ""
    marks = [(r"\faMapMarker*", p["place"]["printed"]), (r"\faMobile*", p["phone"]), (r"\faEnvelope", p["email"])] + [(r"\faGithub" if "github" in x else r"\faLinkedin" if "linkedin" in x else r"\faHome", x) for x in p["links"]]
    out = [r"\begin{center}{\fontsize{26}{30}\selectfont " + tex(p["name"]) + r"}\\[2pt]{\small\scshape " + tex(p["headline"]) + r"}\\[3pt]\footnotesize " + r" \enskip|\enskip ".join(a + r"~" + tex(b) for a, b in marks if b) + r"\end{center}"]
    for k in have(p):
        out.append(rf"\medskip{{\Large\bfseries {tex(word(p, k))}}}\,\hrulefill\par\smallskip")
        if k in ("experience", "volunteering"): out += [rf"\textbf{{{tex(x['employer'])}}} \hfill \textit{{{tex(x['place'])}}}\\ {{\small\scshape {tex(x['title'])}}} \hfill \textit{{\small {tex(span(p, x, 'comma', ' - '))}}}\par {items(x['bullets'])}\smallskip" for x in p[k]]
        elif k == "education": out += [rf"\textbf{{{tex(s['school'])}}} \hfill \textit{{{tex(s['place'])}}}\\ {{\small\scshape {tex(s['degree'])}}} \hfill \textit{{\small {tex(span(p, s, 'year', ' - '))}}}\par {tex(s['note'])}\smallskip" for s in p[k]]
        elif k == "projects": out += [rf"\textbf{{{tex(x['name'])}}} \hfill {tex(x['date'])}\\ {tex(x['link'])}\par {items(x['bullets'])}" for x in p[k]]
        elif k == "skills": out.append(r"\begin{tabular}{r@{\hspace{3ex}}p{0.75\textwidth}}" + r" \\ ".join(rf"\textbf{{{tex(a)}}} & {tex(', '.join(b))}" for a, b in groups(p)) + r"\end{tabular}\par")
        elif k == "languages": out.append(tex(" · ".join(join([x["name"], x["level"]], " ") for x in p[k])) + r"\par")
        elif k in ("certificates", "awards"): out += [rf"{tex(x['date'])} \quad \textbf{{{tex(x['name'])}}}, {tex(x['issuer'])}\par" for x in p[k]]
        elif k == "personal": out += [tex(f"{a}: {b}") + r"\par" for a, b in p[k]]
        else: out.append(tex(", ".join(p[k]) if isinstance(p[k], list) else p[k]) + r"\par")
    return r"\documentclass[10pt,a4paper]{article}\usepackage[margin=16mm]{geometry}\usepackage{fontspec,enumitem,fontawesome5}\setlength{\parindent}{0pt}\pagestyle{empty}\begin{document}" + "\n".join(out) + r"\end{document}"


def typ(text): return "#" + '"' + str(text or "").replace("\\", "\\\\").replace('"', '\\"') + '"'


@template("d-typst", "typst", imitates="Typst résumé, skills in a grid")
def typst_cv(p):
    row = lambda a, b: f"#grid(columns: (1fr, auto), [{a}], [{b}])\n"
    items = lambda b: "".join(f"- {typ(x)}\n" for x in b) + "\n"
    out = ['#set page(paper: "a4", margin: 1.6cm)\n#set text(font: "Liberation Sans", size: 10pt)\n#set par(justify: true)\n#show heading.where(level: 2): it => [#v(4pt) #upper(it.body) #line(length: 100%, stroke: .5pt)]\n',
           f"= {typ(p['name'])}\n{typ(p['headline'])}\n\n{typ(join([p['email'], p['phone'], p['place']['printed'], *p['links']], '  |  '))}\n\n"]
    for k in have(p):
        out.append(f"== {typ(word(p, k))}\n")
        if k in ("experience", "volunteering"): out += [row(f"*{typ(x['title'])}* {typ('| ' + x['employer'])}", typ(span(p, x, "short", " – "))) + (f"_{typ(x['place'])}_\n\n" if x["place"] else "") + items(x["bullets"]) for x in p[k]]
        elif k == "education": out += [row(f"*{typ(s['degree'])}* {typ('| ' + s['school'])}", typ(span(p, s, "year", " – "))) + (typ(s["note"]) + "\n\n" if s["note"] else "") for s in p[k]]
        elif k == "projects": out += [row(f"*{typ(x['name'])}* {typ(x['link'])}", typ(x["date"])) + items(x["bullets"]) for x in p[k]]
        elif k == "skills": out.append("#grid(columns: (3.2cm, 1fr), row-gutter: 5pt," + ",".join(f"[*{typ(a)}*],[{typ(', '.join(b))}]" for a, b in groups(p)) + ")\n\n")
        elif k == "languages": out.append(typ(", ".join(join([x["name"], x["level"]], ": ") for x in p[k])) + "\n\n")
        elif k in ("certificates", "awards"): out += [row(typ(join([x["name"], x["issuer"]])), typ(x["date"])) for x in p[k]]
        elif k == "personal": out += [typ(f"{a}: {b}") + "\n\n" for a, b in p[k]]
        else: out.append(typ(", ".join(p[k]) if isinstance(p[k], list) else p[k]) + "\n\n")
    return "".join(out)


def lasted(p, x):
    end = (2026, 12) if x["end"] == "present" else tuple(map(int, (x["end"] + "-12").split("-")[:2])); start = tuple(map(int, (x["start"] + "-01").split("-")[:2]))
    n = (end[0] - start[0]) * 12 + end[1] - start[1] + 1
    return join([f"{n // 12} year{'s' * (n >= 24)}" if n >= 12 else "", f"{n % 12} month{'s' * (n % 12 > 1)}" if n % 12 else ""], " ")


@template("d-linkedin", "pdf", imitates="LinkedIn “Save to PDF”", omits=["projects", "interests", "personal", "references", "volunteering", "phone", "skills", "awards"])
def linkedin(p):
    from reportlab.lib.pagesizes import LETTER
    from reportlab.pdfgen import canvas
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    import glob
    pdfmetrics.registerFont(TTFont("LS", glob.glob("/usr/share/fonts/**/LiberationSans-Regular.ttf", recursive=True)[0]))
    data = io.BytesIO(); c = canvas.Canvas(data, pagesize=LETTER); w, h = LETTER; grey = (.16, .18, .2)
    def wrap(text, size, width):
        out, line = [], ""
        for piece in text.split():
            if pdfmetrics.stringWidth(line + " " + piece, "LS", size) > width and line: out.append(line); line = piece
            else: line = (line + " " + piece).strip()
        return out + [line] if line else out
    def head():
        c.setFillColorRGB(*grey); c.rect(0, 0, 210, h, stroke=0, fill=1)
    head(); y = h - 50
    def left(text, size=10.5, gap=14, bold=False):
        nonlocal y
        for line in wrap(text, size, 170): c.setFillColorRGB(1, 1, 1); c.setFont("LS", size); c.drawString(22, y, line); y -= gap
    left("Contact", 13, 20)
    if p["phone"]: left(p["phone"] + " (Mobile)")
    left(p["email"]); y -= 4
    for x in p["links"]: left(("www." if "linkedin" in x else "") + x + (" (LinkedIn)" if "linkedin" in x else " (Personal)"))
    y -= 14; left("Top Skills", 13, 20)
    for x in [i for _, b in groups(p) for i in b][:3]: left(x)
    if p["languages"]:
        y -= 14; left("Languages", 13, 20)
        for x in p["languages"]: left(x["name"] + (f" ({x['level']})" if x["level"] else ""))
    if p["certificates"]:
        y -= 14; left("Certifications", 13, 20)
        for x in p["certificates"]: left(x["name"])
    y = h - 58; number = 1
    def right(text, size=12, gap=16, color=(.1, .1, .1), before=0):
        nonlocal y, number
        y -= before
        for line in wrap(text, size, 340):
            if y < 60:
                c.setFont("LS", 9); c.setFillColorRGB(.4, .4, .4); c.drawString(380, 28, f"Page {number} of 9"); c.showPage(); head(); number += 1; y = h - 50
            c.setFillColorRGB(*color); c.setFont("LS", size); c.drawString(232, y, line); y -= gap
    right(p["name"], 26, 28); right(p["headline"]); right(p["place"]["printed"], color=(.4, .4, .4))
    if p["summary"]: right("Summary", 16, 22, before=18); right(p["summary"])
    if p["experience"]: right("Experience", 16, 22, before=18)
    jobs, i = p["experience"], 0
    while i < len(jobs):
        n = 1
        while i + n < len(jobs) and jobs[i + n]["employer"] == jobs[i]["employer"]: n += 1
        right(jobs[i]["employer"], before=8)
        if n > 1: right(lasted(p, dict(start=jobs[i + n - 1]["start"], end=jobs[i]["end"])), 10.5, 15)
        for x in jobs[i:i + n]:
            right(x["title"], 11.5); right(f"{span(p, x, 'month', ' - ')} ({lasted(p, x)})", 10.5, 15)
            if x["place"]: right(x["place"], 10.5, 15, (.4, .4, .4))
            for b in x["bullets"]: right(b, 10.5, 15)
        i += n
    if p["education"]: right("Education", 16, 22, before=18)
    for s in p["education"]: right(s["school"], before=6); right(f"{s['degree']} · ({span(p, s, 'year', ' - ')})", 10.5, 15)
    c.setFont("LS", 9); c.setFillColorRGB(.4, .4, .4); c.drawString(380, 28, f"Page {number} of {number}"); c.save()
    return data.getvalue()


@template("d-text", "txt", imitates="plain text, bullets as dashes")
def text(p):
    out = [p["name"], p["headline"], join([p["email"], p["phone"], p["place"]["printed"]], " | "), " | ".join(p["links"]), ""]
    for k in have(p):
        out += [word(p, k).upper(), ""]
        if k in ("experience", "volunteering"):
            for x in p[k]: out += [join([x["title"], x["employer"], x["place"]]), span(p, x, "mon", " - "), *["- " + b for b in x["bullets"]], ""]
        elif k == "education":
            for s in p[k]: out += [join([s["degree"], s["school"], s["place"]]), join([span(p, s, "year", " - "), s["note"]], " | "), ""]
        elif k == "projects":
            for x in p[k]: out += [join([x["name"], x["date"], x["link"]], " | "), *["- " + b for b in x["bullets"]], ""]
        elif k == "skills": out += [(a + ": " if a else "") + ", ".join(b) for a, b in groups(p)] + [""]
        elif k == "languages": out += ["- " + join([x["name"], x["level"]], " - ") for x in p[k]] + [""]
        elif k in ("certificates", "awards"): out += ["- " + join([x["name"], x["issuer"], x["date"]]) for x in p[k]] + [""]
        elif k == "personal": out += [f"{a}: {b}" for a, b in p[k]] + [""]
        else: out += [", ".join(p[k]) if isinstance(p[k], list) else p[k], ""]
    return "\n".join(out)
