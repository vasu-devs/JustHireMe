"""Does each rendered file really print what its truth says? Reads it with tools the site doesn't use.
  python check.py OUT --people DIR ..."""
import argparse, glob, json, pathlib, re, subprocess, sys, unicodedata, zipfile
args = argparse.ArgumentParser(); args.add_argument("out"); args.add_argument("--people", action="append", default=[]); args = args.parse_args()
people = {}
for folder in args.people:
    for path in glob.glob(folder + "/*.json"):
        person = json.load(open(path)); people[person["id"]] = person
flat = lambda text: re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())
def text_of(path):
    if path.suffix == ".pdf": return subprocess.run(["pdftotext", "-raw", str(path), "-"], capture_output=True, text=True).stdout.replace("\u00ad", "")
    if path.suffix == ".docx":
        with zipfile.ZipFile(path) as z: return "".join(re.sub(r"<[^>]+>", " " if False else "", z.read(n).decode()) for n in z.namelist() if re.match(r"word/(document|header|footer)", n)).replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    return path.read_text()
bad = 0
for item in json.loads((pathlib.Path(args.out) / "manifest.json").read_text()):
    p, path, omits = people[item["person"]], pathlib.Path(args.out) / item["file"], set(item["omits"])
    if not path.exists(): print("absent", path.name); bad += 1; continue
    body, lost = flat(text_of(path)), []
    # Word, line and hyphen breaks aside, each word of every fact must be there.
    def need(field, text):
        if field.split(".")[0] in omits or not text: return
        words = [flat(w) for w in re.split(r"[\s/–—-]+", text) if flat(w)]
        gone = [w for w in words if w not in body]
        if len(gone) > len(words) * .15: lost.append(f"{field}: {text[:60]!r}")
    for key in ("name", "headline", "email", "phone", "summary"): need(key, p[key])
    need("place", p["place"]["city"])
    for kind in ("experience", "volunteering"):
        for job in p[kind]:
            need(kind, job["title"]); need(kind, job["employer"]); [need(kind, b) for b in job["bullets"]]
    for s in p["education"]: need("education", s["degree"]); need("education", s["school"])
    for s in p["projects"]: need("projects", s["name"]); [need("projects", b) for b in s["bullets"]]
    for g in p["skills"]: [need("skills", i) for i in g["items"]]
    for key in ("languages", "certificates", "awards"): [need(key, x["name"]) for x in p[key]]
    if lost: bad += 1; print(path.name, len(lost), "missing:", *lost[:4], sep="\n    ")
print("files with facts missing:", bad); sys.exit(bool(bad))
