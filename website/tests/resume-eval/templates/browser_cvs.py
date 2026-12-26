from kit import *


def lis(items): return "<ul>" + "".join(f"<li>{e(b)}</li>" for b in items) + "</ul>" if items else ""
def spoken(p, by=", "): return by.join(join([x["name"], f"({x['level']})" if x["level"] else ""], " ") for x in p["languages"])
def lines(p, key): return [join([x["name"], x["issuer"], x["date"]], ", ") for x in p[key]]


def section(p, key, job, tag="h2", skills=None):
    """One section, headed in the person's own words. `job` draws one job."""
    out = [f"<{tag}>{e(word(p, key))}</{tag}>"]
    if key in ("summary", "references"): out.append(f"<p>{e(p[key])}</p>")
    elif key in ("experience", "volunteering"): out += [job(p, x) for x in p[key]]
    elif key == "education": out += [f"<div class=item><b>{e(s['degree'])}</b><div>{e(join([s['school'], s['place']]))}</div><div class=d>{e(span(p, s, 'year'))}</div>{'<div>' + e(s['note']) + '</div>' if s['note'] else ''}</div>" for s in p[key]]
    elif key == "projects": out += [f"<div class=item><b>{e(s['name'])}</b>{' <i>' + e(s['link']) + '</i>' if s['link'] else ''}{lis(s['bullets'])}</div>" for s in p[key]]
    elif key == "skills": out += [skills(p) if skills else "".join(f"<p>{'<b>' + e(a) + ':</b> ' if a else ''}{e(', '.join(b))}</p>" for a, b in groups(p))]
    elif key == "languages": out.append(f"<p>{e(spoken(p))}</p>")
    elif key in ("certificates", "awards"): out.append(lis(lines(p, key)))
    elif key == "interests": out.append(f"<p>{e(', '.join(p[key]))}</p>")
    elif key == "personal": out.append("".join(f"<p>{e(a)}: {e(b)}</p>" for a, b in p[key]))
    return "<section>" + "".join(out) + "</section>"


def page(css, body, font="'Open Sans'"):
    return f"<meta charset=utf8><style>@page{{size:A4;margin:0}}*{{box-sizing:border-box}}body{{margin:0;font:10pt/1.42 {font}}}p{{margin:0 0 4px}}ul{{margin:3px 0 8px;padding-left:16px}}{css}</style>{body}"


side = ("skills", "languages", "certificates", "awards", "interests", "personal")


def stacked(p, x, style="mon"):
    return f"<div class=item><b>{e(x['title'])}</b><div>{e(join([x['employer'], x['place']]))}</div><div class=d>{e(span(p, x, style))}</div>{lis(x['bullets'])}</div>"


@template("d-sidebar-left", "chrome", imitates="Canva: coloured sidebar on the left, spaced capitals")
def sidebar_left(p):
    pills = lambda p: "".join((f"<h3>{e(a)}</h3>" if a else "") + "<ul>" + "".join(f"<li>{e(i)}</li>" for i in b) + "</ul>" for a, b in groups(p))
    contact = f"<section><h2>{e(word(p, 'contact'))}</h2>" + "".join(f"<p>{e(x)}</p>" for x in [p["phone"], p["email"], p["place"]["printed"], *p["links"]] if x) + "</section>"
    left = contact + "".join(section(p, k, stacked, skills=pills) for k in have(p) if k in side)
    right = f"<h1>{e(p['name'].upper())}</h1><div class=role>{e(p['headline'].upper())}</div>" + "".join(section(p, k, stacked) for k in have(p) if k not in side)
    return page("""body{display:grid;grid-template-columns:64mm 1fr;min-height:297mm;background:linear-gradient(90deg,#1f3a4d 64mm,#fff 64mm)}aside{color:#fff;padding:14mm 7mm;overflow-wrap:anywhere}main{padding:14mm 10mm}
      h1{font-size:27pt;letter-spacing:5px;margin:0;line-height:1.15}.role{letter-spacing:3px;font-size:11pt;margin:6px 0 14px}h2{font-size:12pt;letter-spacing:3px;text-transform:uppercase;margin:16px 0 6px}h3{font-size:9.5pt;margin:6px 0 2px}.item{break-inside:avoid;margin-bottom:8px}""",
                f"<aside>{left}</aside><main>{right}</main>", "'Inter'")


@template("d-sidebar-right", "chrome", imitates="modern online builder, narrow column on the right")
def sidebar_right(p):
    def job(p, x): return f"<div class=item><div class=d>{e(span(p, x, 'slash', ' - '))}</div><b>{e(x['title'])}</b><div class=b>{e(x['employer'])}{' · ' + e(x['place']) if x['place'] else ''}</div>{lis(x['bullets'])}</div>"
    tags = lambda p: "<div class=tags>" + "".join(f"<span>{e(i)}</span>" for _, b in groups(p) for i in b) + "</div>"
    right = "".join(section(p, k, job, skills=tags) for k in have(p) if k in side)
    top = f"<header><h1>{e(p['name'])}</h1><p class=role>{e(p['headline'])}</p><div class=c>" + "".join(f"<span>{e(x)}</span>" for x in [p["email"], p["phone"], p["place"]["printed"], *p["links"]] if x) + "</div></header>"
    return page("""header{padding:14mm 12mm 4mm}h1{margin:0;font-size:24pt}.role{color:#2b6;font-weight:600;font-size:12pt}.c{display:flex;flex-wrap:wrap;gap:2px 16px;font-size:9pt}.cols{display:flex;padding:0 12mm 12mm;gap:9mm}
      main{flex:1}aside{width:56mm}h2{font-size:12.5pt;color:#2b6;margin:14px 0 6px}.d{font-size:9pt;color:#666}.b{color:#333;font-style:italic}.tags{display:flex;flex-wrap:wrap;gap:5px}.tags span{border:1px solid #bbb;border-radius:4px;padding:1px 7px}""",
                f"{top}<div class=cols><main>{''.join(section(p, k, job) for k in have(p) if k not in side)}</main><aside>{right}</aside></div>")


@template("d-gutter", "chrome", imitates="dates in a column on the left, on the same line as the title")
def gutter(p):
    row = lambda d, b: f"<div class=row><div class=d>{e(d)}</div><div>{b}</div></div>"
    def job(p, x): return row(span(p, x, "mon", " – "), f"<b>{e(x['title'])}</b><div class=i>{e(join([x['employer'], x['place']]))}</div>{lis(x['bullets'])}")
    out = []
    for k in have(p):
        if k == "education": out.append(f"<h2>{e(word(p, k))}</h2>" + "".join(row(span(p, s, "year"), f"<b>{e(s['degree'])}</b><div class=i>{e(join([s['school'], s['place']]))}</div><div>{e(s['note'])}</div>") for s in p[k]))
        else: out.append(section(p, k, job))
    head = f"<h1>{e(p['name'])}</h1><p class=role>{e(p['headline'])}</p><p>{e(join([p['place']['printed'], p['phone'], p['email']], ' • '))}<br>{e(' • '.join(p['links']))}</p>"
    return page("body{padding:15mm 16mm}h1{margin:0;font-size:22pt}h2{font-size:11pt;text-transform:uppercase;letter-spacing:1px;margin:15px 0 7px;color:#734}.row{display:grid;grid-template-columns:38mm 1fr}.d{color:#666;font-size:9.5pt}.i{font-style:italic}", head + "".join(out), "'Liberation Sans'")


@template("d-employer-first", "chrome", imitates="employer in bold with dates right, title in italics below")
def employer_first(p):
    def job(p, x): return f"<div class=item><div class=r><b>{e(x['employer'])}</b><span>{e(x['place'])}</span></div><div class=r><i>{e(x['title'])}</i><span>{e(span(p, x, 'month', ' – '))}</span></div>{lis(x['bullets'])}</div>"
    def edu(p): return f"<h2>{e(word(p, 'education'))}</h2>" + "".join(f"<div class=r><b>{e(s['school'])}</b><span>{e(s['place'])}</span></div><div class=r><i>{e(s['degree'])}</i><span>{e(span(p, s, 'year'))}</span></div><div>{e(s['note'])}</div>" for s in p["education"])
    head = f"<h1>{e(p['name'])}</h1><p class=c>{e(join([p['headline']]))}</p><p class=c>{e(join([p['phone'], p['email'], *p['links'], p['place']['printed']], ' | '))}</p>"
    return page("body{padding:14mm 18mm}h1{text-align:center;margin:0;font-size:20pt}.c{text-align:center}.r{display:flex;justify-content:space-between}h2{font-size:11.5pt;border-bottom:1.2px solid #000;margin:13px 0 5px;font-variant:small-caps}",
                head + "".join(edu(p) if k == "education" else section(p, k, job) for k in have(p)), "'Liberation Serif'")


@template("d-gdocs", "chrome", imitates="Google Docs résumé template: employer, place — title, dates in capitals below")
def gdocs(p):
    def job(p, x): return f"<h3><b>{e(x['employer'])}{', ' + e(x['place']) if x['place'] else ''}</b> — <i>{e(x['title'])}</i></h3><div class=d>{e(span(p, x, 'month', ' - ').upper())}</div>" + "".join(f"<div class=li><span>●</span><p>{e(b)}</p></div>" for b in x["bullets"])
    def edu(p): return f"<h2>{e(word(p, 'education')).upper()}</h2>" + "".join(f"<h3><b>{e(join([s['school'], s['place']]))}</b> — <i>{e(s['degree'])}</i></h3><div class=d>{e(span(p, s, 'year', ' - '))}</div><p>{e(s['note'])}</p>" for s in p["education"])
    head = f"<h1>{e(p['name'])}</h1><p>{e(p['headline'])}</p><p>{e(p['place']['printed'])}<br>{e(p['phone'])}<br>{e(p['email'])}<br>{'<br>'.join(map(e, p['links']))}</p>"
    return page("body{padding:18mm 20mm}h1{font-size:30pt;margin:0;font-weight:400}h2{font-size:9pt;color:#2079c7;margin:18px 0 4px;text-transform:uppercase}h3{font-size:11pt;margin:9px 0 0;font-weight:400}.d{font-size:8pt;color:#666}.li{position:relative;padding-left:24px}.li span{position:absolute;left:8px}",
                head + "".join(edu(p) if k == "education" else section(p, k, job) for k in have(p)), "'Noto Serif'")


@template("d-one-line", "weasy", imitates="title at employer with dates in brackets, all on one line")
def one_line(p):
    def job(p, x): return f"<p class=j><b>{e(x['title'])}, {e(join([x['employer'], x['place']]))} ({e(span(p, x, 'mon', ' - '))})</b></p>{lis(x['bullets'])}"
    def edu(p): return f"<h2>{e(word(p, 'education'))}</h2>" + "".join(f"<p>{e(join([s['degree'], s['school'], span(p, s, 'year', '-'), s['note']]))}</p>" for s in p["education"])
    head = f"<h1>{e(p['name'])}</h1><p>{e(p['headline'])}</p><p>{e(join([p['place']['printed'], p['phone'], p['email'], *p['links']], ' · '))}</p>"
    return page("body{padding:16mm 18mm}h1{font-size:18pt;margin:0}h2{font-size:12pt;margin:14px 0 4px;text-decoration:underline}.j{margin-top:8px}", head + "".join(edu(p) if k == "education" else section(p, k, job) for k in have(p)), "'Liberation Serif'")


@template("d-europass", "weasy", imitates="Europass and tabular CVs: labels left, facts right")
def europass(p):
    row = lambda a, b: f"<tr><td class=a>{a}</td><td>{b}</td></tr>"
    rows = [row(e(word(p, "contact")), "<br>".join(e(x) for x in [p["place"]["printed"], p["phone"], p["email"], *p["links"]] if x))]
    for k in have(p):
        rows.append(f"<tr><td colspan=2 class=s>{e(word(p, k))}</td></tr>")
        if k in ("experience", "volunteering"): rows += [row(e(span(p, x, "dot", " – ")), f"<b>{e(x['title'])}</b><br>{e(join([x['employer'], x['place']]))}{lis(x['bullets'])}") for x in p[k]]
        elif k == "education": rows += [row(e(span(p, s, "year", " – ")), f"<b>{e(s['degree'])}</b><br>{e(join([s['school'], s['place']]))}<br>{e(s['note'])}") for s in p[k]]
        elif k == "skills": rows += [row(e(a), e(", ".join(b))) for a, b in groups(p)]
        elif k == "languages": rows += [row(e(x["name"]), e(x["level"])) for x in p[k]]
        elif k == "personal": rows += [row(e(a), e(b)) for a, b in p[k]]
        elif k in ("certificates", "awards"): rows += [row(e(x["date"]), e(join([x["name"], x["issuer"]]))) for x in p[k]]
        elif k == "projects": rows += [row(e(x["date"]), f"<b>{e(x['name'])}</b> {e(x['link'])}{lis(x['bullets'])}") for x in p[k]]
        else: rows.append(row("", e(", ".join(p[k]) if isinstance(p[k], list) else p[k])))
    return page("body{padding:15mm}h1{font-size:19pt;margin:0}table{border-spacing:0;width:100%}td{vertical-align:top;padding:3px 0}.a{width:42mm;color:#456;padding-right:5mm;text-align:right}.s{font-weight:700;color:#0e4194;border-bottom:1px solid #0e4194;padding-top:10px;font-size:11.5pt}",
                f"<h1>{e(p['name'])}</h1><p>{e(p['headline'])}</p><table>{''.join(rows)}</table>")
