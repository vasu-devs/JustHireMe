import copy, re
from kit import *
import docx
from docx.shared import Pt, Mm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn

GREY = RGBColor(0x55, 0x55, 0x55)
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def when(p, value, style):
    """A project, certificate or award date: formatted when it is a date, else as typed."""
    return date(p, value, style) if re.fullmatch(r"\d{4}(-\d\d)?|present", value or "") else value or ""


def lang(x, how="{} ({})"):
    return how.format(x["name"], x["level"]) if x["level"] else x["name"]


def new(font, size, top=16, side=18, after=2):
    """A blank A4 document in one typeface, theme fonts removed so headings follow it too."""
    d = docx.Document()
    s = d.sections[0]
    s.page_width, s.page_height = Mm(210), Mm(297)
    s.top_margin = s.bottom_margin = Mm(top)
    s.left_margin = s.right_margin = Mm(side)
    for fonts in d.styles.element.iter(qn("w:rFonts")):
        fonts.attrib.clear()
        for slot in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
            fonts.set(qn(slot), font)
    normal = d.styles["Normal"]
    normal.font.name, normal.font.size = font, Pt(size)
    normal.paragraph_format.space_after, normal.paragraph_format.space_before = Pt(after), Pt(0)
    normal.paragraph_format.line_spacing = 1.05
    return d


def para(box, text="", bold=False, italic=False, size=None, colour=None, align=None, before=None, after=None, style=None, keep=False):
    q = box.add_paragraph(style=style)
    if text:
        r = q.add_run(text)
        r.bold, r.italic = bold or None, italic or None
        if size: r.font.size = Pt(size)
        if colour: r.font.color.rgb = colour
    if align is not None: q.alignment = align
    if before is not None: q.paragraph_format.space_before = Pt(before)
    if after is not None: q.paragraph_format.space_after = Pt(after)
    if keep: q.paragraph_format.keep_with_next = True
    return q


def labelled(box, label, value, sep=": "):
    q = box.add_paragraph()
    if label: q.add_run(label + sep).bold = True
    q.add_run(value)
    return q


def link(q, text, target, size=None):
    holder = OxmlElement("w:hyperlink")
    holder.set(qn("r:id"), q.part.relate_to(target, RT.HYPERLINK, is_external=True))
    r = q.add_run(text)
    r.font.color.rgb, r.font.underline = RGBColor(0x05, 0x4F, 0xA8), True
    if size: r.font.size = Pt(size)
    holder.append(r._r)
    q._p.append(holder)


def bottom_rule(q, colour="888888"):
    q._p.get_or_add_pPr().insert_element_before(parse_xml(f'<w:pBdr {W}><w:bottom w:val="single" w:sz="6" w:space="1" w:color="{colour}"/></w:pBdr>'),
        "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:spacing", "w:ind", "w:jc", "w:rPr", "w:sectPr")


def widths(table, *mm):
    table.autofit = False
    for column, size in zip(table.columns, mm):
        column.width = Mm(size)
        for cell in column.cells: cell.width = Mm(size)


def common(box, p, key, style, bullet):
    """Sections that look alike in the Word layouts. bullet(box, text) prints one bullet."""
    if key in ("summary", "references"):
        para(box, p[key])
    elif key == "projects":
        for x in p[key]:
            para(box, join([x["name"], when(p, x["date"], style)], " | "), bold=True, before=3, keep=bool(x["link"] or x["bullets"]))
            if x["link"]: link(para(box), x["link"], url(x["link"]))
            for b in x["bullets"]: bullet(box, b)
    elif key == "skills":
        for label, items in groups(p): labelled(box, label, ", ".join(items))
    elif key == "languages":
        for x in p[key]: para(box, lang(x, "{} – {}"), after=0)
    elif key in ("certificates", "awards"):
        for x in p[key]: bullet(box, join([x["name"], x["issuer"], when(p, x["date"], style)]))
    elif key == "interests":
        para(box, ", ".join(p[key]))
    elif key == "personal":
        for a, b in p[key]: labelled(box, a, b)


def list_bullet(box, text):
    return para(box, text, style="List Bullet", after=1)


# 1 ------------------------------------------------------------------ everything inside one borderless table
@template("h2-two-column-table", "docx", imitates="Word, whole CV inside a borderless two-column table")
def two_column(p):
    d = new("Open Sans", 9.5, top=12, side=12)
    table = d.add_table(rows=1, cols=2)
    widths(table, 60, 126)
    left, right = table.rows[0].cells
    navy = RGBColor(0x1F, 0x3A, 0x5F)

    def head(cell, text):
        bottom_rule(para(cell, text, bold=True, size=11, colour=navy, before=9, after=4, keep=True), "1F3A5F")

    para(left, p["name"], bold=True, size=17, colour=navy, after=2)
    if p["headline"]: para(left, p["headline"], colour=GREY)
    head(left, word(p, "contact"))
    for text in (p["email"], p["phone"], p["place"]["printed"]):
        if text: para(left, text, size=8.5, after=1)
    for one in p["links"]: link(para(left, after=1), one, url(one), size=8)
    aside = ("skills", "languages", "interests")
    for key in have(p):
        if key not in aside: continue
        head(left, word(p, key))
        if key == "skills":
            for label, items in groups(p):
                if label: para(left, label, bold=True, after=0, before=3, keep=True)
                for item in items: para(left, item, after=0)
        else:
            common(left, p, key, "mon", list_bullet)
    for key in have(p, aside):
        head(right, word(p, key))
        if key in ("experience", "volunteering"):
            for job in p[key]:
                para(right, job["title"], bold=True, before=5, after=0, keep=True)
                para(right, join([job["employer"], job["place"], span(p, job)], " · "), italic=True, colour=GREY, keep=bool(job["bullets"]))
                for b in job["bullets"]: list_bullet(right, b)
        elif key == "education":
            for s in p[key]:
                para(right, s["degree"], bold=True, before=4, after=0, keep=True)
                para(right, join([s["school"], s["place"]]), after=0)
                line = join([span(p, s), s["note"]], " · ")
                if line: para(right, line, colour=GREY)
        else:
            common(right, p, key, "mon", list_bullet)
    for cell in (left, right):
        first = cell.paragraphs[0]._p
        first.getparent().remove(first)
    d.add_paragraph().paragraph_format.line_spacing = Pt(1)
    return d


# 2 ------------------------------------------------------------------ name in the page header, typed bullets
@template("h2-header-typed-bullets", "docx", imitates="Word, contact details in the page header, hand-typed bullets and tab-aligned dates")
def header_typed(p):
    d = new("Liberation Sans", 10.5, top=14, side=20)
    mark = "• " if sum(map(ord, p["id"])) % 2 else "- "
    header = d.sections[0].header
    first = header.paragraphs[0]
    r = first.add_run(p["name"]); r.bold = True; r.font.size = Pt(17)
    first.alignment = WD_ALIGN_PARAGRAPH.CENTER
    lines = [p["headline"], join([p["place"]["printed"], p["phone"], p["email"]], "  |  "), join(p["links"], "  |  ")]
    for text in filter(None, lines):
        para(header, text, size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=0)
    bottom_rule(header.paragraphs[-1], "000000")
    para(header, after=4)

    def dated(left, right, bold=True, before=5):
        q = para(d, before=before, after=0, keep=True)
        q.paragraph_format.tab_stops.add_tab_stop(Mm(170), WD_TAB_ALIGNMENT.RIGHT)
        q.add_run(left).bold = bold
        if right: q.add_run("\t" + right)
        return q

    def typed(box, text):
        q = para(box, mark + text, after=1)
        q.paragraph_format.left_indent, q.paragraph_format.first_line_indent = Mm(7), Mm(-3.5)

    for key in have(p):
        para(d, word(p, key).upper(), bold=True, before=10, after=3, keep=True)
        if key in ("experience", "volunteering"):
            for job in p[key]:
                dated(job["title"], span(p, job, "month"))
                para(d, join([job["employer"], job["place"]]), italic=True, keep=bool(job["bullets"]))
                for b in job["bullets"]: typed(d, b)
        elif key == "education":
            for s in p[key]:
                dated(s["degree"], span(p, s, "month"))
                para(d, join([s["school"], s["place"]]), keep=bool(s["note"]))
                if s["note"]: para(d, s["note"])
        elif key == "projects":
            for x in p[key]:
                dated(x["name"], when(p, x["date"], "month"))
                if x["link"]: para(d, x["link"], keep=bool(x["bullets"]))
                for b in x["bullets"]: typed(d, b)
        elif key in ("certificates", "awards"):
            for x in p[key]: dated(join([x["name"], x["issuer"]]), when(p, x["date"], "month"), bold=False, before=0).paragraph_format.keep_with_next = False
        else:
            common(d, p, key, "month", typed)
    return d


# 3 ------------------------------------------------------------------ one small table per job
@template("h2-table-per-job", "docx", imitates="Word, a two-by-two table heading each job")
def table_per_job(p):
    d = new("Liberation Serif", 11, top=16, side=19)
    s = d.styles["Heading 1"]
    s.font.size, s.font.color.rgb = Pt(13), RGBColor(0x7A, 0x1F, 0x1F)
    s.paragraph_format.space_before, s.paragraph_format.space_after = Pt(10), Pt(4)
    para(d, p["name"], bold=True, size=22, after=0)
    if p["headline"]: para(d, p["headline"], italic=True, size=12)
    para(d, join([p["phone"], p["email"], p["place"]["printed"]], "  ·  "), after=0)
    if p["links"]: para(d, join(p["links"], "  ·  "))
    for key in have(p):
        d.add_heading(word(p, key), 1)
        if key in ("experience", "volunteering"):
            for job in p[key]:
                table = d.add_table(rows=2, cols=2)
                widths(table, 122, 50)
                cells = [(job["employer"], span(p, job, "slash")), (job["title"], job["place"])]
                for row, pair in enumerate(cells):
                    for at, text in enumerate(pair):
                        q = table.rows[row].cells[at].paragraphs[0]
                        q.paragraph_format.space_after = Pt(0)
                        q.paragraph_format.keep_with_next = True
                        run = q.add_run(text)
                        run.bold = (row, at) == (0, 0) or None
                        run.italic = row == 1 or None
                        if at: q.alignment = WD_ALIGN_PARAGRAPH.RIGHT
                for b in job["bullets"]: list_bullet(d, b)
                para(d, after=0).paragraph_format.line_spacing = 0.6
        elif key == "education":
            for s in p[key]:
                para(d, join([s["school"], s["place"]]), bold=True, after=0, keep=True)
                para(d, join([s["degree"], span(p, s, "slash", " - ")], " | "), after=0, keep=bool(s["note"]))
                if s["note"]: para(d, s["note"])
        else:
            common(d, p, key, "slash", list_bullet)
    return d


# 4 ------------------------------------------------------------------ floating text box sidebar
NS = " ".join(f'xmlns:{k}="{v}"' for k, v in {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "mc": "http://schemas.openxmlformats.org/markup-compatibility/2006",
    "wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "wps": "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
    "v": "urn:schemas-microsoft-com:vml", "o": "urn:schemas-microsoft-com:office:office"}.items())


def textbox(anchor, paragraphs, x, y, width, height, fill):
    """Move ready-made paragraphs into a floating box anchored to `anchor`: DrawingML with a VML fallback, as Word saves it."""
    emu = lambda mm: int(mm * 36000)
    pt = lambda mm: f"{mm * 2.8346:.1f}pt"
    run = parse_xml(f'''<w:r {NS}><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>
<wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>{emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>{emu(y)}</wp:posOffset></wp:positionV>
<wp:extent cx="{emu(width)}" cy="{emu(height)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="7" name="Text Box 2"/><wp:cNvGraphicFramePr/>
<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/>
<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{emu(width)}" cy="{emu(height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="{fill}"/></a:solidFill><a:ln><a:noFill/></a:ln></wps:spPr>
<wps:txbx><w:txbxContent/></wps:txbx><wps:bodyPr rot="0" wrap="square" lIns="91440" tIns="91440" rIns="91440" bIns="91440" anchor="t"><a:spAutoFit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic>
</wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict>
<v:rect id="Text Box 2" style="position:absolute;margin-left:{pt(x)};margin-top:{pt(y)};width:{pt(width)};height:{pt(height)};z-index:251659264;mso-position-horizontal-relative:page;mso-position-vertical-relative:page" fillcolor="#{fill}" stroked="f">
<v:textbox style="mso-fit-shape-to-text:t"><w:txbxContent/></v:textbox></v:rect></w:pict></mc:Fallback></mc:AlternateContent></w:r>''')
    choice, fallback = run.iter(qn("w:txbxContent"))
    for q in paragraphs:
        fallback.append(copy.deepcopy(q._p))
        choice.append(q._p)
    anchor._p.append(run)


@template("h2-textbox-sidebar", "docx", imitates="Word, sidebar in a floating text box")
def text_box(p):
    d = new("Liberation Sans", 10, top=14, side=14)
    d.sections[0].left_margin = Mm(73)
    side, rows = [], [0]

    def add(text="", **how):
        side.append(para(d, text, after=how.pop("after", 1), **how))
        rows[0] += 1 + len(text) // 28
        return side[-1]

    teal = RGBColor(0x0B, 0x5C, 0x63)
    add(word(p, "contact"), bold=True, size=12, colour=teal)
    if p["email"]:
        link(add(), p["email"], "mailto:" + p["email"], size=9.5)
    if p["phone"]: add(p["phone"])
    if p["place"]["printed"]: add(p["place"]["printed"])
    for one in p["links"]:
        shown = "LinkedIn" if "linkedin.com" in one else one
        link(add(), shown, url(one), size=9.5)
        rows[0] += len(shown) // 28
    if p["skills"]:
        add(word(p, "skills"), bold=True, size=12, colour=teal, before=10)
        for label, items in groups(p):
            if label: add(label, bold=True, before=4, after=0)
            add(", ".join(items))
    name = para(d, p["name"], bold=True, size=23, colour=teal, after=0)
    if p["headline"]: para(d, p["headline"], size=12, colour=GREY)
    textbox(name, side, 8, 14, 59, min(268, rows[0] * 5 + 14), "EAF2F3")

    for key in have(p, ("skills",)):
        bottom_rule(para(d, word(p, key), bold=True, size=12, colour=teal, before=10, after=4, keep=True), "0B5C63")
        if key in ("experience", "volunteering"):
            for job in p[key]:
                para(d, join([job["title"], job["employer"]], " — "), bold=True, before=4, after=0, keep=True)
                para(d, join([span(p, job, "short"), job["place"]], " | "), colour=GREY, keep=bool(job["bullets"]))
                for b in job["bullets"]: list_bullet(d, b)
        elif key == "education":
            for s in p[key]:
                para(d, s["degree"], bold=True, before=3, after=0, keep=True)
                para(d, join([s["school"], s["place"], span(p, s, "short")]), after=0, keep=bool(s["note"]))
                if s["note"]: para(d, s["note"])
        else:
            common(d, p, key, "short", list_bullet)
    return d


# 5 ------------------------------------------------------------------ Indian "Curriculum Vitae"
@template("h2-indian-cv", "office", imitates="Indian CV with labelled blocks, marks table and declaration")
def indian(p):
    d = new("Liberation Serif", 11.5, top=16, side=20)
    q = para(d, "CURRICULUM VITAE", bold=True, size=16, align=WD_ALIGN_PARAGRAPH.CENTER, after=10)
    q.runs[0].underline = True
    para(d, p["name"], bold=True, size=14, after=0)
    if p["headline"]: para(d, p["headline"], italic=True, after=0)
    for label, value in (("Address", p["place"]["printed"]), ("Mobile", p["phone"]), ("E-mail", p["email"])):
        if value: labelled(d, label, value).paragraph_format.space_after = Pt(0)
    for one in p["links"]:
        label = "LinkedIn" if "linkedin.com" in one else "GitHub" if "github.com" in one else "Website"
        labelled(d, label, one).paragraph_format.space_after = Pt(0)
    bottom_rule(para(d, after=0), "000000")

    def head(text):
        q = para(d, text, bold=True, size=12, before=10, after=5, keep=True)
        q._p.get_or_add_pPr().insert_element_before(parse_xml(f'<w:shd {W} w:val="clear" w:color="auto" w:fill="D9D9D9"/>'),
            "w:tabs", "w:suppressAutoHyphens", "w:spacing", "w:ind", "w:jc", "w:rPr", "w:sectPr")

    def tabbed(text, at, how=WD_TAB_ALIGNMENT.LEFT, **more):
        q = para(d, **more)
        q.paragraph_format.tab_stops.add_tab_stop(Mm(at), how)
        q.add_run(text)

    for key in have(p, ("personal", "references")):
        head("Career Objective" if key == "summary" else word(p, key))
        if key in ("experience", "volunteering"):
            for job in p[key]:
                rows = (("Company", join([job["employer"], job["place"]])), ("Designation", job["title"]), ("Duration", span(p, job, "mon", " to ")))
                for label, value in rows:
                    if value:
                        q = labelled(d, label, value)
                        q.paragraph_format.space_after, q.paragraph_format.keep_with_next = Pt(0), True
                if job["bullets"]:
                    para(d, "Responsibilities:", bold=True, after=1, keep=True)
                    for b in job["bullets"]: list_bullet(d, b)
                para(d, after=0)
        elif key == "education":
            table = d.add_table(rows=1, cols=4)
            table.style = "Table Grid"
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            for cell, title in zip(table.rows[0].cells, ("Degree", "Institution", "Year", "Marks")):
                cell.paragraphs[0].add_run(title).bold = True
            for s in p[key]:
                for cell, value in zip(table.add_row().cells, (s["degree"], join([s["school"], s["place"]]), span(p, s, "mon", " - "), s["note"])):
                    cell.text = value
            widths(table, 50, 62, 28, 30)
        elif key == "languages":
            labelled(d, "Languages Known", ", ".join(lang(x) for x in p[key]))
        else:
            common(d, p, key, "mon", list_bullet)
    if p["personal"]:
        head(word(p, "personal"))
        for a, b in p["personal"]:
            tabbed(f"{a}\t: {b}", 55, after=1)
    if p["references"]:
        head(word(p, "references"))
        para(d, p["references"])
    head("Declaration")
    para(d, "I hereby declare that all the information furnished above is true to the best of my knowledge and belief.", keep=True)
    tabbed("Date:", 170, before=18, keep=True)
    tabbed(f"Place: {p['place']['city']}\t({p['name']})", 170, WD_TAB_ALIGNMENT.RIGHT)
    return d


# 6 ------------------------------------------------------------------ classic serif, one bold line per post
@template("h2-serif-one-line", "office", imitates="classic serif CV, justified, page number in the footer")
def serif(p):
    d = new("Liberation Serif", 11, top=20, side=24)
    para(d, p["name"], size=20, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
    if p["headline"]: para(d, p["headline"], italic=True, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
    para(d, join([p["place"]["printed"], p["phone"], p["email"]], " • "), size=10, align=WD_ALIGN_PARAGRAPH.CENTER, after=0)
    if p["links"]: para(d, join(p["links"], " • "), size=10, align=WD_ALIGN_PARAGRAPH.CENTER)
    foot = d.sections[0].footer.paragraphs[0]
    foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for tag, attr, value in (("w:fldChar", "w:fldCharType", "begin"), ("w:instrText", None, " PAGE "), ("w:fldChar", "w:fldCharType", "separate"),
                             ("w:t", None, "1"), ("w:fldChar", "w:fldCharType", "end")):
        el = OxmlElement(tag)
        if attr: el.set(qn(attr), value)
        else: el.text = value
        foot.add_run()._r.append(el)
    J = WD_ALIGN_PARAGRAPH.JUSTIFY

    def bullet(box, text):
        return para(box, text, style="List Bullet", align=J, after=1)

    def one_line(parts, dates, keep):
        para(d, join([join(parts), f"({dates})" if dates else ""], " "), bold=True, before=6, after=2, keep=keep)

    for key in have(p):
        bottom_rule(para(d, word(p, key), bold=True, size=12.5, before=12, after=4, keep=True), "000000")
        if key in ("experience", "volunteering"):
            for job in p[key]:
                one_line([job["title"], job["employer"], job["place"]], span(p, job, "month"), bool(job["bullets"]))
                for b in job["bullets"]: bullet(d, b)
        elif key == "education":
            for s in p[key]:
                one_line([s["degree"], s["school"], s["place"]], span(p, s, "month"), bool(s["note"]))
                if s["note"]: para(d, s["note"], align=J)
        elif key == "projects":
            for x in p[key]:
                one_line([x["name"], x["link"]], when(p, x["date"], "month"), bool(x["bullets"]))
                for b in x["bullets"]: bullet(d, b)
        elif key == "skills":
            for label, items in groups(p): labelled(d, label, ", ".join(items) + ".").alignment = J
        elif key == "languages":
            para(d, "; ".join(lang(x) for x in p[key]) + ".", align=J)
        elif key in ("certificates", "awards"):
            for x in p[key]: bullet(d, join([x["name"], x["issuer"], when(p, x["date"], "month")]))
        else:
            common(d, p, key, "month", bullet)
            d.paragraphs[-1].alignment = J
    return d


# 7 ------------------------------------------------------------------ moderncv
def t(text):
    """Escape for moderncv, keep typed quotes and double hyphens as typed, set symbols Latin Modern lacks in DejaVu."""
    text = re.sub(r"([-`'])(?=\1)", r"\1{}", tex(text)).replace('"', r"\textquotedbl{}")
    return re.sub("[\u0370-\u1dff\u2070-\u2bff]+", lambda m: r"{\fontspec{DejaVu Sans}" + m[0] + "}", text)


def href(one):
    return r"\href{" + url(one).replace("%", r"\%").replace("#", r"\#") + "}{" + t(one) + "}"


def itemize(bullets):
    return r"\begin{itemize}" + "".join(r"\item{} " + t(b) for b in bullets) + r"\end{itemize}" if bullets else ""


@template("h2-moderncv-classic", "tex", imitates="LaTeX moderncv, classic style", latin=True)
def moderncv(p):
    first, _, last = p["name"].rpartition(" ")
    out = [r"""\documentclass[11pt,a4paper,sans]{moderncv}
\moderncvstyle{classic}
\moderncvcolor{blue}
\usepackage{fontspec}
\usepackage{needspace}
\usepackage[scale=0.82]{geometry}
\setlength{\hintscolumnwidth}{3.9cm}""", r"\name{%s}{%s}" % (t(first or last), t(last if first else ""))]
    if p["headline"]: out.append(r"\title{%s}" % t(p["headline"]))
    if p["place"]["printed"]: out.append(r"\address{%s}{}{}" % t(p["place"]["printed"]))
    if p["phone"]: out.append(r"\phone[mobile]{%s}" % t(p["phone"]))
    if p["email"]: out.append(r"\email{%s}" % t(p["email"]))
    rest, taken = [], set()
    for one in p["links"]:
        found = re.fullmatch(r"(linkedin\.com/in|github\.com)/([A-Za-z0-9-]+)", one)
        site = found and ("linkedin" if found[1].startswith("linkedin") else "github")
        if site and site not in taken:
            taken.add(site); out.append(r"\social[%s]{%s}" % (site, found[2]))
        else:
            rest.append(href(one))
    out.append(r"\begin{document}" + "\n" + r"\makecvtitle")
    out += [r"\cvitem{}{%s}" % one for one in rest]
    for key in have(p):
        out.append(r"\needspace{4\baselineskip}\section{%s}" % t(word(p, key)))
        if key in ("summary", "references"): out.append(r"\cvitem{}{%s}" % t(p[key]))
        elif key in ("experience", "volunteering"):
            out += [r"\cventry{%s}{%s}{%s}{%s}{}{%s}" % (t(span(p, j)), t(j["title"]), t(j["employer"]), t(j["place"]), itemize(j["bullets"])) for j in p[key]]
        elif key == "education":
            out += [r"\cventry{%s}{%s}{%s}{%s}{%s}{}" % (t(span(p, s)), t(s["degree"]), t(s["school"]), t(s["place"]), t(s["note"])) for s in p[key]]
        elif key == "projects":
            out += [r"\cventry{%s}{%s}{%s}{}{}{%s}" % (t(when(p, x["date"], "mon")), t(x["name"]), href(x["link"]) if x["link"] else "", itemize(x["bullets"])) for x in p[key]]
        elif key == "skills": out += [r"\cvitem{%s}{%s}" % (t(label), t(", ".join(found))) for label, found in groups(p)]
        elif key == "languages": out += [r"\cvitem{%s}{%s}" % (t(x["name"]), t(x["level"])) for x in p[key]]
        elif key in ("certificates", "awards"): out += [r"\cvitem{%s}{%s}" % (t(when(p, x["date"], "mon")), t(join([x["name"], x["issuer"]]))) for x in p[key]]
        elif key == "interests": out.append(r"\cvitem{}{%s}" % t(", ".join(p[key])))
        elif key == "personal": out += [r"\cvitem{%s}{%s}" % (t(a), t(b)) for a, b in p[key]]
    out.append(r"\end{document}")
    return "\n".join(out)
