from kit import *
import docx
from docx.enum.text import WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Cm, Pt


def start(font="Liberation Sans", size=10, margin=1.8):
    d = docx.Document(); d.styles["Normal"].font.name = font; d.styles["Normal"].font.size = Pt(size); d.styles["Normal"].paragraph_format.space_after = Pt(2)
    for s in d.sections: s.page_width, s.page_height = Cm(21), Cm(29.7); s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(margin)
    return d


def para(at, text="", bold=False, italic=False, size=None, style=None):
    x = at.add_paragraph(style=style); run = x.add_run(text); run.bold, run.italic = bold, italic
    if size: run.font.size = Pt(size)
    return x


def rest(p, k, at, bullet=lambda at, text: para(at, text, style="List Bullet")):
    """The sections most layouts treat alike."""
    if k == "skills":
        for a, b in groups(p):
            x = at.add_paragraph()
            if a: x.add_run(a + ": ").bold = True
            x.add_run(", ".join(b))
    elif k == "languages":
        for x in p[k]: para(at, join([x["name"], x["level"]], " – "))
    elif k in ("certificates", "awards"):
        for x in p[k]: bullet(at, join([x["name"], x["issuer"], x["date"]]))
    elif k == "projects":
        for x in p[k]:
            para(at, join([x["name"], x["date"]], " | "), bold=True)
            if x["link"]: para(at, x["link"])
            for b in x["bullets"]: bullet(at, b)
    elif k == "education":
        for s in p[k]: para(at, s["degree"], bold=True); para(at, join([s["school"], s["place"], span(p, s, "year")])); s["note"] and para(at, s["note"])
    elif k == "personal":
        for a, b in p[k]: para(at, f"{a}: {b}")
    else: para(at, ", ".join(p[k]) if isinstance(p[k], list) else p[k])


@template("d-docx-table", "docx", imitates="Word template: whole page is a two-column table, narrow column left")
def table(p):
    d = start(); left, right = d.add_table(1, 2).rows[0].cells; left.width, right.width = Cm(5.5), Cm(12)
    para(left, word(p, "contact").upper(), bold=True)
    for x in [p["phone"], p["email"], p["place"]["printed"], *p["links"]]: x and para(left, x)
    para(right, p["name"], bold=True, size=22); p["headline"] and para(right, p["headline"], size=12)
    for k in have(p):
        at = left if k in ("skills", "languages", "interests", "personal", "certificates") else right
        para(at, word(p, k).upper(), bold=True, size=11)
        if k in ("experience", "volunteering"):
            for x in p[k]:
                para(at, x["title"], bold=True); para(at, join([x["employer"], x["place"]])); para(at, span(p, x, "month", " - "), italic=True)
                for b in x["bullets"]: para(at, b, style="List Bullet")
        else: rest(p, k, at)
    return d


@template("d-docx-tabs", "docx", imitates="Word: contact details in the page header, dates at a right tab")
def tabs(p):
    d = start("Liberation Serif", 11); top = d.sections[0].header.paragraphs[0]; top.add_run(p["name"]).bold = True
    para(d.sections[0].header, join([p["place"]["printed"], p["phone"], p["email"], *p["links"]], " | "))
    if p["headline"]: para(d, p["headline"], italic=True)
    def line(a, b):
        x = d.add_paragraph(); x.paragraph_format.tab_stops.add_tab_stop(Cm(17.2), WD_TAB_ALIGNMENT.RIGHT); x.add_run(a).bold = True; x.add_run("\t" + b)
    for k in have(p):
        para(d, word(p, k).upper(), bold=True, size=12)
        if k in ("experience", "volunteering"):
            for x in p[k]:
                line(join([x["employer"], x["place"]]), span(p, x, "mon", " – ")); para(d, x["title"], italic=True)
                for b in x["bullets"]: para(d, "•  " + b)
        elif k == "education":
            for s in p[k]: line(join([s["school"], s["place"]]), span(p, s, "year", " – ")); para(d, join([s["degree"], s["note"]], " | "))
        else: rest(p, k, d, lambda at, text: para(at, "•  " + text))
    return d


BOX = """<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
 xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>
 <wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>360000</wp:posOffset></wp:positionH>
 <wp:positionV relativeFrom="page"><wp:posOffset>1800000</wp:posOffset></wp:positionV><wp:extent cx="1900000" cy="7800000"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="1" name="Text Box 1"/><wp:cNvGraphicFramePr/>
 <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1900000" cy="7800000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>
 <wps:txbx><w:txbxContent>%s</w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape type="#_x0000_t202" style="position:absolute;width:150pt;height:600pt"><v:textbox><w:txbxContent>%s</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>"""


def box(p):
    d = start("Open Sans", 10); d.sections[0].left_margin = Cm(7)
    side = [(word(p, "contact"), [x for x in [p["phone"], p["email"], p["place"]["printed"], *p["links"]] if x])]
    if p["skills"]: side.append((word(p, "skills"), [i for _, b in groups(p) for i in b]))
    if p["languages"]: side.append((word(p, "languages"), [join([x["name"], x["level"]], " – ") for x in p["languages"]]))
    text = "".join(f"<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>{e(a.upper())}</w:t></w:r></w:p>" + "".join(f"<w:p><w:r><w:t>{e(x)}</w:t></w:r></w:p>" for x in b) for a, b in side)
    first = d.add_paragraph(); first._p.append(parse_xml(BOX % (text, text)))
    para(d, p["name"], bold=True, size=24); p["headline"] and para(d, p["headline"], size=13)
    for k in have(p):
        if k in ("skills", "languages"): continue
        d.add_heading(word(p, k), 2)
        if k in ("experience", "volunteering"):
            for x in p[k]:
                para(d, f"{x['title']} | {x['employer']}", bold=True); para(d, join([span(p, x, "mon", " – "), x["place"]], " | "))
                for b in x["bullets"]: para(d, b, style="List Bullet")
        else: rest(p, k, d)
    return d
template("d-docx-box", "docx", imitates="Word: sidebar in a floating text box")(box)
template("d-office-box", "office", imitates="the same Word file, printed to PDF")(box)


@template("d-office-india", "office", imitates="Indian campus CV: labelled lines, marks table, declaration")
def india(p):
    d = start("Liberation Serif", 11); para(d, "CURRICULUM VITAE", bold=True, size=14).alignment = 1; para(d, p["name"].upper(), bold=True, size=13)
    for a, b in [("Mobile", p["phone"]), ("E-mail", p["email"]), ("Address", p["place"]["printed"]), ("LinkedIn", next((x for x in p["links"] if "linkedin" in x), ""))]: b and para(d, f"{a}: {b}")
    if p["headline"]: para(d, p["headline"], bold=True)
    for k in have(p):
        para(d, word(p, k).upper() + ":", bold=True)
        if k == "education":
            t = d.add_table(1, 4, style="Table Grid")
            for cell, x in zip(t.rows[0].cells, ["Degree", "Institution", "Year", "Marks"]): cell.text = x
            for s in p[k]:
                for cell, x in zip(t.add_row().cells, [s["degree"], join([s["school"], s["place"]]), span(p, s, "year", " - "), s["note"]]): cell.text = x
        elif k in ("experience", "volunteering"):
            for x in p[k]:
                para(d, f"{x['employer']}{', ' + x['place'] if x['place'] else ''}", bold=True); para(d, f"Designation: {x['title']}"); para(d, f"Duration: {span(p, x, 'mon', ' to ')}")
                for b in x["bullets"]: para(d, b, style="List Bullet")
        else: rest(p, k, d)
    para(d, "I hereby declare that the information given above is true to the best of my knowledge."); para(d, "Place: " + p["place"]["city"]); para(d, "Date: 12/12/2026"); return d


@template("d-office-plain", "office", imitates="Word résumé printed to PDF, title then employer and dates")
def plain(p):
    d = start("Liberation Sans", 11); d.add_heading(p["name"], 0); p["headline"] and para(d, p["headline"]); para(d, join([p["place"]["printed"], p["phone"], p["email"]], " • ")); p["links"] and para(d, " • ".join(p["links"]))
    for k in have(p):
        d.add_heading(word(p, k), 1)
        if k in ("experience", "volunteering"):
            for x in p[k]:
                para(d, x["title"], bold=True); para(d, join([x["employer"], span(p, x, "month", " – ")], " | "))
                for b in x["bullets"]: para(d, b, style="List Bullet")
        else: rest(p, k, d)
    return d
