"""Build the Terraform learning site.
Usage: python build.py <source_dir> <practice_test_dir> <out_dir>
source_dir holds topics.py, learn/NN.md, test/NN.md, own_questions.py, assets/.
"""
import html, json, os, re, shutil, sys, glob, importlib.util

SRC, PT, OUT = (os.path.abspath(a) for a in sys.argv[1:4])

def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(SRC, name + ".py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

T = load("topics").TOPICS
OWN = load("own_questions").QUESTIONS

# ---------------------------------------------------------------- mini markdown
def inline(s):
    codes = []
    def keep(m):
        codes.append("<code>" + html.escape(m.group(1)) + "</code>"); return "\x00%d\x00" % (len(codes) - 1)
    p = re.sub(r"`([^`]+)`", keep, s)
    p = html.escape(p, quote=False)
    p = re.sub(r"&lt;(/?(?:kbd|br|span|sup|sub)(?:\s[^&]*)?)&gt;", r"<\1>", p)   # allowed raw inline tags
    p = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", p)
    p = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", p)
    p = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: '<a href="%s"%s>%s</a>' % (
        m.group(2), ' target="_blank" rel="noopener"' if m.group(2).startswith("http") else "", m.group(1)), p)
    return re.sub(r"\x00(\d+)\x00", lambda m: codes[int(m.group(1))], p)

def md(text):
    lines, out, i = text.replace("\r", "").split("\n"), [], 0
    def para(buf):
        if buf: out.append("<p>" + inline(" ".join(x.strip() for x in buf)) + "</p>")
    buf = []
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("```"):
            para(buf); buf = []
            lang = ln[3:].strip(); code = []; i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                code.append(lines[i]); i += 1
            i += 1
            label = {"hcl": "HCL", "powershell": "PowerShell", "bash": "Bash / zsh", "text": "Output", "json": "JSON", "shell": "Any shell", "sentinel": "Sentinel"}.get(lang, lang)
            out.append('<div class="code"><div class="code-head"><span>%s</span><button class="copy" type="button">Copy</button></div><pre><code class="lang-%s">%s</code></pre></div>'
                       % (html.escape(label), html.escape(lang or "text"), html.escape("\n".join(code))))
            continue
        if ln.strip().startswith("<") and not ln.strip().startswith("<kbd"):   # raw html line
            para(buf); buf = []; out.append(ln); i += 1; continue
        m = re.match(r"^(#{1,4})\s+(.*)", ln)
        if m:
            para(buf); buf = []
            lvl = len(m.group(1)); txt = m.group(2)
            slug = re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", txt.lower())).strip("-")
            out.append('<h%d id="%s">%s</h%d>' % (lvl, slug, inline(txt), lvl)); i += 1; continue
        if re.match(r"^\s*\|", ln):
            para(buf); buf = []
            rows = []
            while i < len(lines) and re.match(r"^\s*\|", lines[i]):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")]); i += 1
            h = rows[0]; body = [r for r in rows[2:]] if len(rows) > 1 and set("".join(rows[1])) <= set("-: ") else rows[1:]
            t = '<div class="table"><table><thead><tr>' + "".join("<th>%s</th>" % inline(c) for c in h) + "</tr></thead><tbody>"
            t += "".join("<tr>" + "".join("<td>%s</td>" % inline(c) for c in r) + "</tr>" for r in body)
            out.append(t + "</tbody></table></div>"); continue
        m = re.match(r"^>\s?(.*)", ln)
        if m:
            para(buf); buf = []
            q = []
            while i < len(lines) and re.match(r"^>\s?(.*)", lines[i]):
                q.append(re.match(r"^>\s?(.*)", lines[i]).group(1)); i += 1
            kind = "note"
            if q and re.match(r"^\*\*(Exam tip|Warning|Cost|Tip|Note|Remember)", q[0]):
                kind = {"Exam": "exam", "Warning": "warn", "Cost": "warn"}.get(q[0][2:].split()[0].rstrip(":*"), "note")
            out.append('<div class="callout %s">%s</div>' % (kind, md("\n".join(q)))); continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", ln)
        if m:
            para(buf); buf = []
            ordered = m.group(2)[0].isdigit(); items = []
            while i < len(lines):
                mm = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", lines[i])
                if mm and len(mm.group(1)) < 2:
                    items.append([mm.group(3)]); i += 1
                elif items and lines[i].startswith("   ") and lines[i].strip():
                    items[-1].append(lines[i][3:] if not lines[i].startswith("    ") else lines[i][4:]); i += 1
                elif items and not lines[i].strip() and i + 1 < len(lines) and re.match(r"^(\s{2,})([-*]|\d+\.|\S)", lines[i + 1]) and lines[i+1].startswith("   "):
                    items[-1].append(""); i += 1
                else:
                    break
            tag = "ol" if ordered else "ul"
            lis = []
            for it in items:
                if len(it) == 1: lis.append("<li>%s</li>" % inline(it[0]))
                else: lis.append("<li>%s</li>" % md("\n".join(it)))
            out.append("<%s>%s</%s>" % (tag, "".join(lis), tag)); continue
        if not ln.strip():
            para(buf); buf = []; i += 1; continue
        buf.append(ln); i += 1
    para(buf)
    return "\n".join(out)

# ---------------------------------------------------------------- questions
LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)]+)\)")
def clean(h):
    h = re.sub(r"<script.*?</script>", "", h, flags=re.S | re.I)
    h = re.sub(r"\son\w+\s*=\s*(\"[^\"]*\"|'[^']*')", "", h, flags=re.I)
    h = re.sub(r"<img ", '<img loading="lazy" alt="exhibit (needs internet)" ', h)
    h = re.sub(r"<a ", '<a target="_blank" rel="noopener" ', h)
    return h

qs, obj_of = [], {}
for t in T:
    for o in t["objectives"]: obj_of[o] = t["id"]
for f in sorted(glob.glob(os.path.join(PT, "*.html"))):
    exam = int(re.match(r"(\d+)\.", os.path.basename(f)).group(1))
    d = json.loads(re.search(r"const quizData = (\{.*?\});\s*\n", open(f, encoding="utf-8").read(), flags=re.S).group(1))
    for n, q in enumerate(d["questions"], 1):
        p = q["prompt"]
        m = re.search(r"Objective\s*([0-9][a-z])", re.sub("<[^>]+>", " ", p["explanation"]))
        obj = m.group(1) if m else "7c"          # the one unlabelled question is about terraform graph
        qs.append({
            "id": "e%d-%02d" % (exam, n), "exam": exam, "obj": obj, "topic": obj_of[obj],
            "multi": q["assessment_type"] == "multi-select",
            "q": clean(p["question"]), "a": [clean(a) for a in p["answers"]],
            "c": sorted("abcdefgh".index(x) for x in q["correct_response"]),
            "fb": [clean(x or "") for x in p.get("feedbacks", [])],
            "ex": clean(p["explanation"]),
            "links": [{"t": m.group(1), "u": m.group(2)} for l in p.get("links", []) for m in [LINK.search(l)] if m],
        })
bank = len(qs)
for n, q in enumerate(OWN, 1):
    qs.append({"id": "g-%03d" % n, "exam": 0, "obj": q.get("obj", ""), "topic": q["topic"], "multi": len(q["c"]) > 1,
               "q": md(q["q"]), "a": [inline(a) for a in q["a"]], "c": q["c"], "fb": [inline(x) for x in q.get("fb", [])],
               "ex": md(q["ex"]), "links": [{"t": a, "u": b} for a, b in q.get("links", [])]})

# ---------------------------------------------------------------- pages
if os.path.isdir(OUT):
    for x in ["index.html", "learn", "test", "assets"]:
        p = os.path.join(OUT, x)
        if os.path.isdir(p): shutil.rmtree(p)
        elif os.path.exists(p): os.remove(p)
os.makedirs(os.path.join(OUT, "learn")); os.makedirs(os.path.join(OUT, "test"))
shutil.copytree(os.path.join(SRC, "assets"), os.path.join(OUT, "assets"))
with open(os.path.join(OUT, "assets", "data.js"), "w", encoding="utf-8") as fh:
    meta = [{k: t[k] for k in ("id", "slug", "title", "short", "level", "objectives", "minutes")} for t in T]
    fh.write("window.TOPICS=" + json.dumps(meta, ensure_ascii=False) + ";\n")
    fh.write("window.QUESTIONS=" + json.dumps(qs, ensure_ascii=False, separators=(",", ":")) + ";\n")

def page(title, body, depth, kind, topic=None):
    up = "../" * depth
    data = ' data-topic="%d"' % topic if topic else ""
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · Terraform: Learn &amp; Test</title>
<link rel="stylesheet" href="{up}assets/style.css"></head>
<body data-page="{kind}" data-root="{up}"{data}>
<header class="top"><a class="brand" href="{up}index.html">Terraform <span>Learn &amp; Test</span></a>
<nav><a href="{up}index.html#learn">1 · Learn</a><a href="{up}index.html#test">2 · Test</a><a href="{up}test/exam.html">Exam simulator</a></nav></header>
<main>{body}</main>
<footer>Built for Terraform 1.12+ and AWS provider 6.x · progress is saved in this browser only</footer>
<script src="{up}assets/data.js"></script><script src="{up}assets/app.js"></script></body></html>"""

def read(p):
    with open(p, encoding="utf-8") as fh: return fh.read()

for i, t in enumerate(T):
    num = "%02d" % t["id"]
    prev_t, next_t = (T[i - 1] if i else None), (T[i + 1] if i + 1 < len(T) else None)
    lesson = md(read(os.path.join(SRC, "learn", num + ".md")))
    objs = ", ".join(t["objectives"]) or "not an exam objective (practical skill)"
    head = f'<div class="crumb"><a href="../index.html#learn">Learn</a> › Topic {t["id"]}</div><h1><span class="num">{t["id"]}</span>{html.escape(t["title"])}</h1><p class="meta"><span class="lvl {t["level"].lower()}">{t["level"]}</span> · about {t["minutes"]} min · exam objectives: {objs}</p>'
    nav = '<div class="pager">' + (f'<a href="{prev_t["slug"]}.html">← {html.escape(prev_t["short"])}</a>' if prev_t else "<span></span>") + \
          f'<button class="done-btn" data-key="learn-{t["id"]}" type="button">Mark lesson as done</button>' + \
          f'<a class="go" href="../test/{t["slug"]}.html">Test yourself on this topic →</a></div>'
    toc = '<aside class="toc" aria-label="On this page"></aside>'
    with open(os.path.join(OUT, "learn", t["slug"] + ".html"), "w", encoding="utf-8") as fh:
        fh.write(page(t["title"], head + '<div class="with-toc">' + toc + '<article class="lesson">' + lesson + "</article></div>" + nav, 1, "learn", t["id"]))
    chal = md(read(os.path.join(SRC, "test", num + ".md")))
    n_q = sum(1 for q in qs if q["topic"] == t["id"])
    thead = f'<div class="crumb"><a href="../index.html#test">Test</a> › Topic {t["id"]}</div><h1><span class="num">{t["id"]}</span>{html.escape(t["title"])}</h1><p class="meta">Part A: hands-on challenges · Part B: quiz ({n_q} questions) · <a href="../learn/{t["slug"]}.html">re-read the lesson</a></p>'
    tnav = '<div class="pager">' + (f'<a href="{prev_t["slug"]}.html">← {html.escape(prev_t["short"])}</a>' if prev_t else "<span></span>") + \
           (f'<a class="go" href="../learn/{next_t["slug"]}.html">Next lesson: {html.escape(next_t["short"])} →</a>' if next_t else '<a class="go" href="exam.html">Exam simulator →</a>') + "</div>"
    body = thead + '<section class="challenges"><h2 id="part-a">Part A · Challenges</h2>' + chal + '</section><section class="quiz-wrap"><h2 id="part-b">Part B · Quiz</h2><div id="quiz"></div></section>' + tnav
    with open(os.path.join(OUT, "test", t["slug"] + ".html"), "w", encoding="utf-8") as fh:
        fh.write(page("Test: " + t["title"], body, 1, "test", t["id"]))

with open(os.path.join(OUT, "test", "exam.html"), "w", encoding="utf-8") as fh:
    fh.write(page("Exam simulator", '<div class="crumb"><a href="../index.html#test">Test</a> › Exam simulator</div><h1>Exam simulator</h1><div id="exam"></div>', 1, "exam"))
with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as fh:
    fh.write(page("Home", md(read(os.path.join(SRC, "home.md"))) + '<div id="home"></div>', 0, "home"))

from collections import Counter
c = Counter(q["topic"] for q in qs)
print("bank", bank, "own", len(OWN), "per topic", sorted(c.items()))
