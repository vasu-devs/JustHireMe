import io
from kit import *
import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Cm, Pt, RGBColor


def contacts(p):
    return [x for x in [p["email"], p["phone"], p["place"]["printed"], *p["links"]] if x]


def lang(x):
    return join([x["name"], x["level"]], " – ")


@template("f-docx-bands", "docx", imitates="Word ATS-friendly template: shaded heading bars, right-aligned header, date line above 'title | employer | place', hand-typed bullets")
def bands(p):
    d = docx.Document()
    d.styles["Normal"].font.name = "Carlito"; d.styles["Normal"].font.size = Pt(11); d.styles["Normal"].paragraph_format.space_after = Pt(1)
    for s in d.sections:
        s.page_width, s.page_height = Cm(21), Cm(29.7); s.left_margin = s.right_margin = Cm(2); s.top_margin = s.bottom_margin = Cm(1.6)

    def para(text="", bold=False, size=None, right=False, before=0, italic=False):
        x = d.add_paragraph(); r = x.add_run(text); r.bold, r.italic = bold, italic
        if size: r.font.size = Pt(size)
        if right: x.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        x.paragraph_format.space_before = Pt(before)
        return x

    def bullet(text):
        x = para("•\t" + text); f = x.paragraph_format; f.left_indent, f.first_line_indent = Cm(0.9), Cm(-0.45); f.tab_stops.add_tab_stop(Cm(0.9))

    def bar(text):
        x = para(text, bold=True, size=12, before=9); x.paragraph_format.keep_with_next = True
        x._p.get_or_add_pPr().insert(0, parse_xml(f'<w:shd {nsdecls("w")} w:val="clear" w:color="auto" w:fill="D9E2F3"/>'))

    para(p["name"], bold=True, size=24, right=True)
    if p["headline"]: para(p["headline"], size=13, right=True)
    for c in contacts(p): para(c, size=10, right=True)
    for k in have(p):
        bar(word(p, k))
        if k in ("summary", "references"): para(p[k])
        elif k in ("experience", "volunteering"):
            for j in p[k]:
                para(span(p, j, "comma", " to "), italic=True, before=5).paragraph_format.keep_with_next = True
                para(join([j["title"], j["employer"], j["place"]], " | "), bold=True).paragraph_format.keep_with_next = True
                for b in j["bullets"]: bullet(b)
        elif k == "education":
            for s in p[k]:
                para(span(p, s, "comma", " to "), italic=True, before=5)
                para(join([s["degree"], s["school"], s["place"]], " | "), bold=True)
                if s["note"]: para(s["note"])
        elif k == "projects":
            for s in p[k]:
                para(join([s["name"], date(p, s["date"], "comma"), s["link"]], " | "), bold=True, before=4)
                for b in s["bullets"]: bullet(b)
        elif k == "skills":
            for label, items in groups(p): para((label + ": " if label else "") + "; ".join(items))
        elif k == "languages": para("; ".join(lang(x) for x in p[k]))
        elif k in ("certificates", "awards"):
            for x in p[k]: bullet(join([x["name"], x["issuer"], date(p, x["date"], "comma")], " | "))
        elif k == "interests": para("; ".join(p[k]))
        elif k == "personal":
            for a, b in p[k]: para(f"{a}: {b}")
    return d


@template("f-timeline", "weasy", imitates="infographic online builder: initials circle, vertical timeline with dots, date above title, skill chips")
def timeline(p):
    def bl(items): return "<ul>" + "".join(f"<li>{e(b)}</li>" for b in items) + "</ul>" if items else ""
    def node(when, title, sub, extra=""):
        return f"<div class=n><i></i><div class=w>{e(when)}</div><div class=t>{e(title)}</div><div class=s>{e(sub)}</div>{extra}</div>"
    initials = "".join(part[0] for part in p["name"].split()[:2])
    out = [f"<header><div class=o>{e(initials)}</div><div><h1>{e(p['name'])}</h1><div class=hl>{e(p['headline'])}</div><div class=c>" + "".join(f"<span>{e(c)}</span>" for c in contacts(p)) + "</div></div></header>"]
    for k in have(p):
        out.append(f"<h2>{e(word(p, k))}</h2>")
        if k in ("summary", "references"): out.append(f"<p>{e(p[k])}</p>")
        elif k in ("experience", "volunteering"):
            out.append("<div class=l>" + "".join(node(span(p, j, "month"), j["title"], join([j["employer"], j["place"]], " · "), bl(j["bullets"])) for j in p[k]) + "</div>")
        elif k == "education":
            out.append("<div class=l>" + "".join(node(span(p, s, "month"), s["degree"], join([s["school"], s["place"]], " · "), f"<div>{e(s['note'])}</div>") for s in p[k]) + "</div>")
        elif k == "projects":
            out.append("<div class=l>" + "".join(node(date(p, s["date"], "month"), s["name"], s["link"], bl(s["bullets"])) for s in p[k]) + "</div>")
        elif k == "skills":
            for label, items in groups(p):
                out.append("<div class=g>" + (f"<b>{e(label)}</b> " if label else "") + " ".join(f"<span class=k>{e(i)}</span>" for i in items) + "</div>")
        elif k == "languages": out.append("<div class=g>" + " ".join(f"<span class=k>{e(lang(x))}</span>" for x in p[k]) + "</div>")
        elif k == "interests": out.append("<div class=g>" + " ".join(f"<span class=k>{e(x)}</span>" for x in p[k]) + "</div>")
        elif k in ("certificates", "awards"):
            for x in p[k]: out.append(f"<div class=a><b>{e(x['name'])}</b><br>{e(join([x['issuer'], date(p, x['date'], 'month')], ' · '))}</div>")
        elif k == "personal": out.append("".join(f"<p><b>{e(a)}</b> &nbsp; {e(b)}</p>" for a, b in p[k]))
    return """<meta charset=utf8><style>@page{size:A4;margin:13mm 15mm}body{font:10pt/1.4 'Inter','DejaVu Sans';margin:0;color:#222}
header{display:flex;gap:14px;align-items:center}.o{width:52px;height:52px;border-radius:26px;background:#0f766e;color:#fff;font-size:19pt;text-align:center;line-height:52px;flex:none}
h1{margin:0;font-size:21pt;line-height:1.2}.hl{color:#0f766e;font-size:11.5pt}.c{font-size:8.8pt}.c span{margin-right:14px;display:inline-block}
h2{font-size:12pt;color:#0f766e;margin:13px 0 6px;break-after:avoid}.l{border-left:2px solid #99c9c3;margin-left:4px;padding-left:14px}
.n{position:relative;margin-bottom:8px;break-inside:avoid}.n i{position:absolute;left:-19px;top:3px;width:8px;height:8px;border-radius:4px;background:#0f766e}
.w{font-size:8.5pt;color:#666}.t{font-weight:700}.s{color:#444}ul{margin:2px 0;padding-left:15px}p{margin:2px 0}.g{margin:3px 0;line-height:2}
.k{background:#e6f2f0;border-radius:9px;padding:1px 8px;white-space:nowrap;display:inline-block;line-height:1.5}.k{white-space:normal}.a{margin-bottom:4px;break-inside:avoid}</style>""" + "".join(out)


@template("f-band", "chrome", imitates="Canva/Novoresume: full-width dark header band, work history across the page, the rest in two equal columns below")
def band(p):
    icons = ["✉", "✆", "⌂"]
    marks = [icons[i] for i, key in enumerate((p["email"], p["phone"], p["place"]["printed"])) if key] + ["↗"] * len(p["links"])
    head = f"<header><h1>{e(p['name'])}</h1><div class=hl>{e(p['headline'])}</div><div class=c>" + "".join(f"<div><em>{m}</em> {e(c)}</div>" for m, c in zip(marks, contacts(p))) + "</div></header>"
    def section(k):
        out = [f"<h2>{e(word(p, k))}</h2>"]
        if k in ("summary", "references"): out.append(f"<p>{e(p[k])}</p>")
        elif k in ("experience", "volunteering"):
            for j in p[k]:
                out.append(f"<div class=j><div class=r><b>{e(j['employer'])}</b><span>{e(j['place'])}</span></div><div class=r><i>{e(j['title'])}</i><span>{e(span(p, j, 'short'))}</span></div><ul>" + "".join(f"<li>{e(b)}</li>" for b in j["bullets"]) + "</ul></div>")
        elif k == "education":
            for s in p[k]: out.append(f"<div class=j><b>{e(s['degree'])}</b><div>{e(s['school'])}</div><div class=m>{e(join([span(p, s, 'short'), s['place']], ' | '))}</div><div>{e(s['note'])}</div></div>")
        elif k == "projects":
            for s in p[k]: out.append(f"<div class=j><b>{e(s['name'])}</b><div class=m>{e(join([date(p, s['date'], 'short'), s['link']], ' | '))}</div><ul>" + "".join(f"<li>{e(b)}</li>" for b in s["bullets"]) + "</ul></div>")
        elif k == "skills":
            for label, items in groups(p): out.append((f"<h3>{e(label)}</h3>" if label else "") + f"<p>{e('  •  '.join(items))}</p>")
        elif k == "languages": out.append("".join(f"<div class=r><span>{e(x['name'])}</span><span>{e(x['level'])}</span></div>" for x in p[k]))
        elif k in ("certificates", "awards"):
            out.append("".join(f"<div class=j><b>{e(x['name'])}</b><div class=m>{e(join([x['issuer'], date(p, x['date'], 'short')], ', '))}</div></div>" for x in p[k]))
        elif k == "interests": out.append(f"<p>{e('  •  '.join(p[k]))}</p>")
        elif k == "personal": out.append("".join(f"<p>{e(a)}: {e(b)}</p>" for a, b in p[k]))
        return "<section>" + "".join(out) + "</section>"
    wide = [k for k in have(p) if k in ("summary", "experience", "projects")]
    rest = [k for k in have(p) if k not in wide]
    sizes = {k: len(str(p[k])) + 150 for k in rest}
    cols, fill = [[], []], [0, 0]
    for k in rest:
        at = 0 if fill[0] <= fill[1] else 1
        cols[at].append(k); fill[at] += sizes[k]
    return """<meta charset=utf8><style>@page{size:A4;margin:12mm 0}@page:first{margin-top:0}body{font:9.8pt/1.4 'DejaVu Sans';margin:0;color:#1d1d1f;-webkit-print-color-adjust:exact}
header{background:#22304a;color:#fff;padding:11mm 15mm 7mm}h1{margin:0;font-size:24pt}.hl{color:#f0b429;font-size:12pt}.c{display:grid;grid-template-columns:1fr 1fr;gap:2px 20px;margin-top:8px;font-size:9pt}em{font-style:normal;color:#f0b429}
main{padding:0 15mm}h2{font-size:12pt;color:#22304a;border-bottom:2px solid #f0b429;margin:13px 0 6px;break-after:avoid}h3{font-size:9.8pt;margin:4px 0 0}
.r{display:flex;justify-content:space-between;gap:12px}.m{color:#666;font-size:8.8pt}.j{margin-bottom:7px;break-inside:avoid}ul{margin:2px 0;padding-left:16px}p{margin:2px 0}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 9mm;align-items:start}</style>""" + head + "<main>" + "".join(map(section, wide)) + "<div class=cols>" + "".join("<div>" + "".join(map(section, c)) + "</div>" for c in cols) + "</div></main>"


LABELS = {
    "en": ["Full name", "Desired position", "E-mail", "Telephone", "Address", "Web", "Employer", "Position held", "Location", "Period", "Duties", "Institution", "Qualification", "Result", "Title", "Issued by", "Date", "Level", "Page"],
    "de": ["Name", "Angestrebte Stelle", "E-Mail", "Telefon", "Anschrift", "Web", "Arbeitgeber", "Tätigkeit", "Ort", "Zeitraum", "Aufgaben", "Einrichtung", "Abschluss", "Ergebnis", "Bezeichnung", "Aussteller", "Datum", "Niveau", "Seite"],
    "es": ["Nombre completo", "Puesto deseado", "Correo", "Teléfono", "Domicilio", "Web", "Empresa", "Cargo", "Localidad", "Periodo", "Funciones", "Centro", "Titulación", "Calificación", "Título", "Entidad", "Fecha", "Nivel", "Página"],
}


@template("f-portal-form", "pdf", imitates="job-portal / government application builder export: every fact in a labelled field, boxed section headers")
def form(p):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, Spacer, CondPageBreak
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    for name, file in (("FS", "DejaVuSans"), ("FSB", "DejaVuSans-Bold")):
        pdfmetrics.registerFont(TTFont(name, f"/usr/share/fonts/TTF/{file}.ttf"))
    body = ParagraphStyle("b", fontName="FS", fontSize=9, leading=12.5)
    bold = ParagraphStyle("k", parent=body, fontName="FSB")
    head = ParagraphStyle("h", parent=bold, fontSize=10.5, leading=15, backColor="#e8e8e8", borderPadding=(3, 4, 3, 4), spaceBefore=12, spaceAfter=9)
    L = LABELS.get(p["lang"], LABELS["en"])
    flow = []

    def rows(pairs):
        data = [[Paragraph(e(a) + ":", bold), Paragraph(e(b), body)] for a, b in pairs if b]
        if data:
            flow.append(Table(data, colWidths=[120, 375], style=[("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))

    def duties(items):
        if items:
            flow.append(Paragraph(L[10] + ":", bold))
            flow.extend(Paragraph(e(b), ParagraphStyle("d", parent=body, leftIndent=24, bulletIndent=12), bulletText="-") for b in items)

    rows([(L[0], p["name"]), (L[1], p["headline"]), (L[2], p["email"]), (L[3], p["phone"]), (L[4], p["place"]["printed"]), (L[5], " ; ".join(p["links"]))])
    for k in have(p):
        flow.append(CondPageBreak(90)); flow.append(Paragraph(e(word(p, k)), head))
        if k in ("summary", "references"): flow.append(Paragraph(e(p[k]), body))
        elif k in ("experience", "volunteering"):
            for j in p[k]:
                flow.append(CondPageBreak(80)); rows([(L[9], span(p, j, "slash", " - ")), (L[7], j["title"]), (L[6], j["employer"]), (L[8], j["place"])]); duties(j["bullets"]); flow.append(Spacer(1, 7))
        elif k == "education":
            for s in p[k]: rows([(L[9], span(p, s, "slash", " - ")), (L[12], s["degree"]), (L[11], s["school"]), (L[8], s["place"]), (L[13], s["note"])]); flow.append(Spacer(1, 7))
        elif k == "projects":
            for s in p[k]: rows([(L[14], s["name"]), (L[16], date(p, s["date"], "slash")), (L[5], s["link"])]); duties(s["bullets"]); flow.append(Spacer(1, 7))
        elif k == "skills": 
            for label, items in groups(p): rows([(label or word(p, k), ", ".join(items))])
        elif k == "languages": rows([(x["name"], x["level"] or "–") for x in p[k]])
        elif k in ("certificates", "awards"):
            for x in p[k]: rows([(L[14], x["name"]), (L[15], x["issuer"]), (L[16], date(p, x["date"], "slash"))]); flow.append(Spacer(1, 4))
        elif k == "interests": flow.append(Paragraph(e(", ".join(p[k])), body))
        elif k == "personal": rows(p[k])

    out = io.BytesIO()
    def foot(c, doc):
        c.setFont("FS", 8); c.drawRightString(A4[0] - 48, 28, f"{L[18]} {doc.page}")
    SimpleDocTemplate(out, pagesize=A4, leftMargin=48, rightMargin=48, topMargin=44, bottomMargin=46).build(flow, onFirstPage=foot, onLaterPages=foot)
    return out.getvalue()
