from kit import *
import docx
from docx.shared import Pt


@template("chrome-plain", "chrome", imitates="one column, printed from an online builder")
def plain(p):
    out = [f"<h1>{e(p['name'])}</h1>", f"<p class=h>{e(p['headline'])}</p>", "<p class=c>" + e(join([p["email"], p["phone"], p["place"]["printed"], *p["links"]], " | ")) + "</p>"]
    for key in have(p):
        out.append(f"<h2>{e(word(p, key))}</h2>")
        if key == "summary": out.append(f"<p>{e(p['summary'])}</p>")
        elif key in ("experience", "volunteering"):
            for job in p[key]:
                out.append(f"<div class=r><b>{e(job['title'])}</b><span>{e(span(p, job))}</span></div><div>{e(join([job['employer'], job['place']]))}</div><ul>" + "".join(f"<li>{e(b)}</li>" for b in job["bullets"]) + "</ul>")
        elif key == "education":
            for s in p[key]: out.append(f"<div class=r><b>{e(s['degree'])}</b><span>{e(span(p, s, 'year'))}</span></div><div>{e(join([s['school'], s['place']]))}</div><div>{e(s['note'])}</div>")
        elif key == "projects":
            for s in p[key]: out.append(f"<div class=r><b>{e(s['name'])}</b><span>{e(s['date'])}</span></div><div>{e(s['link'])}</div><ul>" + "".join(f"<li>{e(b)}</li>" for b in s["bullets"]) + "</ul>")
        elif key == "skills":
            for label, items in groups(p): out.append(f"<p>{'<b>' + e(label) + ':</b> ' if label else ''}{e(', '.join(items))}</p>")
        elif key == "languages": out.append("<p>" + e(", ".join(join([x["name"], f"({x['level']})" if x["level"] else ""], " ") for x in p[key])) + "</p>")
        elif key in ("certificates", "awards"): out.append("<ul>" + "".join(f"<li>{e(join([x['name'], x['issuer'], x['date']], ', '))}</li>" for x in p[key]) + "</ul>")
        elif key == "interests": out.append("<p>" + e(", ".join(p[key])) + "</p>")
        elif key == "personal": out.append("".join(f"<p>{e(a)}: {e(b)}</p>" for a, b in p[key]))
        elif key == "references": out.append(f"<p>{e(p[key])}</p>")
    return """<meta charset=utf8><style>@page{size:A4;margin:16mm 17mm}body{font:10.5pt/1.4 'Open Sans';margin:0}h1{font-size:22pt;margin:0}h2{font-size:12pt;border-bottom:1px solid #999;margin:14px 0 6px}
    p{margin:2px 0}ul{margin:3px 0 8px;padding-left:18px}.r{display:flex;justify-content:space-between}</style>""" + "".join(out)


@template("word-plain", "docx", imitates="Word, headings and bulleted lists")
def word_plain(p):
    d = docx.Document(); d.styles["Normal"].font.name = "Liberation Sans"; d.styles["Normal"].font.size = Pt(10.5)
    d.add_heading(p["name"], 0)
    if p["headline"]: d.add_paragraph(p["headline"])
    d.add_paragraph(join([p["email"], p["phone"], p["place"]["printed"], *p["links"]], " | "))
    for key in have(p):
        d.add_heading(word(p, key), 1)
        if key in ("summary", "references"): d.add_paragraph(p[key])
        elif key in ("experience", "volunteering"):
            for job in p[key]:
                line = d.add_paragraph(); line.add_run(job["title"]).bold = True; line.add_run("\t" + span(p, job, "month", " - "))
                d.add_paragraph(join([job["employer"], job["place"]]))
                for b in job["bullets"]: d.add_paragraph(b, style="List Bullet")
        elif key == "education":
            for s in p[key]:
                line = d.add_paragraph(); line.add_run(s["degree"]).bold = True; line.add_run("\t" + span(p, s, "year", " - "))
                d.add_paragraph(join([s["school"], s["place"], s["note"]]))
        elif key == "projects":
            for s in p[key]:
                d.add_paragraph(join([s["name"], s["date"], s["link"]], " | "))
                for b in s["bullets"]: d.add_paragraph(b, style="List Bullet")
        elif key == "skills":
            for label, items in groups(p): d.add_paragraph((label + ": " if label else "") + ", ".join(items))
        elif key == "languages": d.add_paragraph(", ".join(join([x["name"], x["level"] and f"– {x['level']}"], " ") for x in p[key]))
        elif key in ("certificates", "awards"):
            for x in p[key]: d.add_paragraph(join([x["name"], x["issuer"], x["date"]], ", "), style="List Bullet")
        elif key == "interests": d.add_paragraph(", ".join(p[key]))
        elif key == "personal":
            for a, b in p[key]: d.add_paragraph(f"{a}: {b}")
    return d
