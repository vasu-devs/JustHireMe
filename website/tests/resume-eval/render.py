"""Turn invented people into résumé files.
  python render.py CASES.json OUT [--people DIR ...] [--templates DIR ...] [--only TEXT]
CASES is [{"person": id, "template": name}]. Writes OUT/<person>__<template>.<ext> and OUT/manifest.json."""
import argparse, concurrent.futures as futures, glob, hashlib, importlib.util, json, os, pathlib, subprocess, sys, tempfile

here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here / "templates"))
import kit

args = argparse.ArgumentParser()
args.add_argument("cases"); args.add_argument("out")
args.add_argument("--people", action="append", default=[]); args.add_argument("--templates", action="append", default=[]); args.add_argument("--only", default="")
args = args.parse_args()

for folder in args.templates or [here / "templates"]:
    for path in sorted(glob.glob(str(folder) + "/*.py")):
        if os.path.basename(path) == "kit.py": continue
        spec = importlib.util.spec_from_file_location("t_" + hashlib.md5(path.encode()).hexdigest(), path)
        spec.loader.exec_module(importlib.util.module_from_spec(spec))
people = {}
for folder in args.people or [here / "people/dev"]:
    for path in glob.glob(str(folder) + "/*.json"):
        person = json.load(open(path)); people[person["id"]] = person

out = pathlib.Path(args.out); out.mkdir(parents=True, exist_ok=True)
tools = pathlib.Path(os.environ.get("RESUME_EVAL_TOOLS", os.path.expanduser("~/.cache/jhm-web/profile/tools")))
work = pathlib.Path(tempfile.mkdtemp(dir=tools)); chrome, office, failed, manifest, slow = [], [], [], [], []
for case in json.load(open(args.cases)):
    name = case["person"] + "__" + case["template"]
    if args.only not in name: continue
    person, how = people[case["person"]], kit.TEMPLATES[case["template"]]
    ext = {"docx":"docx", "txt":"txt"}.get(how["kind"], "pdf"); target = out / f"{name}.{ext}"
    manifest.append({ **case, "file":target.name, **{ key:how[key] for key in ("kind", "precision", "omits", "imitates") } })
    try:
        made = how["make"](person); kind = how["kind"]
        if kind == "chrome":
            (work / (name + ".html")).write_text(made, "utf8"); chrome.append([str(work / (name + ".html")), str(target)])
        elif kind == "weasy":
            import weasyprint; weasyprint.HTML(string=made).write_pdf(str(target))
        elif kind == "typst":
            import typst; (work / (name + ".typ")).write_text(made, "utf8"); typst.compile(str(work / (name + ".typ")), output=str(target))
        elif kind == "tex":
            folder = work / name; folder.mkdir(); (folder / "cv.tex").write_text(made, "utf8"); slow.append((name, folder, target))
        elif kind == "docx": made.save(str(target))
        elif kind == "office":
            made.save(str(work / (name + ".docx"))); office.append(name)
        elif kind == "pdf": target.write_bytes(made)
        elif kind == "txt": target.write_text(made, "utf8")
    except Exception as error: failed.append((name, repr(error)[:300]))

def latex(job):
    name, folder, target = job
    run = subprocess.run([str(tools / "tect/tectonic"), "-X", "compile", "--untrusted", "cv.tex"], cwd=folder, capture_output=True, text=True, timeout=600)
    if run.returncode: failed.append((name, run.stderr[-400:]))
    else: (folder / "cv.pdf").replace(target)
with futures.ThreadPoolExecutor(3) as pool: list(pool.map(latex, slow))
if office:
    run = subprocess.run(["soffice", f"-env:UserInstallation=file://{tools}/office-profile", "--headless", "--convert-to", "pdf", "--outdir", str(work), *[str(work / (n + ".docx")) for n in office]], capture_output=True, text=True, timeout=600)
    for name in office:
        made = work / (name + ".pdf")
        if made.exists(): made.replace(out / (name + ".pdf"))
        else: failed.append((name, run.stderr[-300:]))
if chrome:
    (work / "print.json").write_text(json.dumps(chrome))
    run = subprocess.run(["node", str(here / "print.mjs"), str(work / "print.json")], capture_output=True, text=True, timeout=600)
    if run.returncode: failed.append(("chrome", run.stderr[-600:]))
for item in manifest:
    path = out / item["file"]
    item["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
(out / "manifest.json").write_text(json.dumps(manifest, indent=1))
import shutil; shutil.rmtree(work)
print(len(manifest) - len({name for name, _ in failed}), "made,", len(failed), "failed")
for name, why in failed: print("  ", name, why)
sys.exit(bool(failed))
