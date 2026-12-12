(function () {
  "use strict";
  var body = document.body, PAGE = body.dataset.page, ROOT = body.dataset.root || "";
  var TOPIC = body.dataset.topic ? +body.dataset.topic : null;
  var T = window.TOPICS || [], Q = window.QUESTIONS || [];

  // ---------- storage (per browser) ----------
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("tfg:" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("tfg:" + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem("tfg:" + k); } catch (e) {} }
  };
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === "class") e.className = attrs[k]; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function topicById(id) { for (var i = 0; i < T.length; i++) if (T[i].id === id) return T[i]; }
  function source(q) { return q.exam ? "Practice exam " + q.exam + " · Q" + (+q.id.split("-")[1]) : "Guide question"; }
  function sameSet(a, b) { if (a.length !== b.length) return false; a = a.slice().sort(); b = b.slice().sort(); for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  // ---------- code blocks: copy + light highlighting ----------
  function highlight(code) {
    var lang = (code.className.match(/lang-(\w+)/) || [])[1];
    if (["hcl", "sentinel"].indexOf(lang) < 0) return;
    var kw = lang === "sentinel" ? "import|as|main|rule|filter|all|any|is|not|and|or|in|contains|true|false|null|keys"
      : "resource|data|variable|output|locals|module|provider|terraform|required_providers|backend|cloud|import|moved|removed|check|run|assert|mock_provider|lifecycle|dynamic|for_each|count|depends_on|provisioner|connection|ephemeral|true|false|null|for|in|if";
    var src = code.textContent, out = "", re = new RegExp('(#[^\\n]*|\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|("(?:[^"\\\\\\n]|\\\\.)*")|(?:^|(?<=[\\s{(\\[=,!]))(' + kw + ')\\b(?![.\\-])|\\b(\\d+)\\b', "g"), last = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      out += '<span class="' + (m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? "tk-k" : "tk-n") + '">' + esc(m[0]) + "</span>";
      last = re.lastIndex;
    }
    code.innerHTML = out + esc(src.slice(last));
  }
  document.querySelectorAll(".code").forEach(function (box) {
    var code = box.querySelector("code"); highlight(code);
    var b = box.querySelector(".copy");
    b.addEventListener("click", function () {
      var txt = code.textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () {
        var r = document.createRange(); r.selectNodeContents(code); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Selected – press Ctrl+C";
      });
      setTimeout(function () { b.textContent = "Copy"; }, 1800);
    });
  });

  // ---------- table of contents ----------
  var toc = document.querySelector(".toc");
  if (toc) {
    var hs = document.querySelectorAll(".lesson h2");
    if (hs.length) { toc.appendChild(el("b", null, "On this page")); hs.forEach(function (h) { toc.appendChild(el("a", { href: "#" + h.id }, h.textContent)); }); }
  }

  // ---------- done buttons / challenge checkboxes ----------
  function bindDone(btn, key, onLabel, offLabel) {
    function paint() { var d = store.get(key, false); btn.classList.toggle("is-done", !!d); if (btn.tagName === "BUTTON") btn.textContent = d ? onLabel : offLabel; else btn.querySelector("input").checked = !!d; }
    btn.addEventListener(btn.tagName === "BUTTON" ? "click" : "change", function () { store.set(key, !store.get(key, false)); paint(); });
    paint();
  }
  document.querySelectorAll(".done-btn").forEach(function (b) { bindDone(b, b.dataset.key, "✓ Lesson done", "Mark lesson as done"); });
  if (PAGE === "test") {
    document.querySelectorAll(".challenges h3").forEach(function (h, i) {
      var key = "ch-" + TOPIC + "-" + (i + 1);
      var lab = el("label", { class: "chk" }, '<input type="checkbox"> I finished this challenge');
      var next = h.nextElementSibling; h.parentNode.insertBefore(lab, next);
      bindDone(lab, key);
    });
  }

  // ---------- question card (shared by quiz + exam) ----------
  // opts: {mode:"quiz"|"exam"|"review", picked:[], onPick:fn, number, total}
  function renderQuestion(q, opts) {
    var wrap = el("div", { class: "qcard" });
    var t = topicById(q.topic);
    wrap.appendChild(el("div", { class: "qhead" }, "<span>Question " + opts.number + " of " + opts.total + (q.multi ? " · <b>select " + q.c.length + "</b>" : "") + "</span><span>" + esc(source(q)) + (t ? " · " + esc(t.short) : "") + (q.obj ? " · obj " + q.obj : "") + "</span>"));
    wrap.appendChild(el("div", { class: "qtext" }, q.q));
    var list = el("div", { class: "opts", role: q.multi ? "group" : "radiogroup" });
    var picked = (opts.picked || []).slice();
    var reveal = opts.mode === "review" || (opts.mode === "quiz" && opts.checked);
    q.a.forEach(function (a, i) {
      var isPicked = picked.indexOf(i) >= 0, cls = "opt";
      if (reveal) { if (q.c.indexOf(i) >= 0) cls += " right"; else if (isPicked) cls += " wrong"; }
      else if (isPicked) cls += " sel";
      var o = el("label", { class: cls });
      var inp = el("input", { type: q.multi ? "checkbox" : "radio", name: "q-" + q.id });
      inp.checked = isPicked; if (reveal) inp.disabled = true;
      o.appendChild(inp);
      o.appendChild(el("span", { class: "l" }, String.fromCharCode(65 + i)));
      var body = el("div", null, a);
      if (reveal && q.fb[i]) body.appendChild(el("span", { class: "fb" }, q.fb[i]));
      o.appendChild(body);
      if (!reveal) inp.addEventListener("change", function () {
        if (q.multi) { var p = picked.indexOf(i); if (p >= 0) picked.splice(p, 1); else picked.push(i); }
        else picked = [i];
        opts.onPick(picked.slice());
      });
      list.appendChild(o);
    });
    wrap.appendChild(list);
    if (reveal) {
      var ok = sameSet(picked, q.c);
      wrap.appendChild(el("div", { class: "result " + (ok ? "ok" : "bad") }, ok ? "✓ Correct" : (picked.length ? "✗ Not quite" : "– Not answered") + " — correct answer: " + q.c.map(function (i) { return String.fromCharCode(65 + i); }).join(", ")));
      var ex = el("div", { class: "explain" }, "<b>Explanation</b>" + q.ex);
      if (q.links && q.links.length) ex.appendChild(el("div", { class: "links" }, q.links.map(function (l) { return '<a target="_blank" rel="noopener" href="' + esc(l.u) + '">' + esc(l.t) + " ↗</a>"; }).join("")));
      wrap.appendChild(ex);
    }
    return wrap;
  }

  // ---------- topic quiz ----------
  function topicQuiz(root, topicId) {
    var all = Q.filter(function (q) { return q.topic === topicId; });
    var KEY = "quiz-" + topicId;
    var st = store.get(KEY, null);
    var byId = {}; all.forEach(function (q) { byId[q.id] = q; });
    if (st && st.order) st.order = st.order.filter(function (id) { return byId[id]; });
    if (!st || !st.order || !st.order.length) st = { order: all.map(function (q) { return q.id; }), ans: {}, cur: 0 };
    if (st.cur >= st.order.length) st.cur = 0;
    function save() { store.set(KEY, st); }
    function score() {
      var a = 0, c = 0; for (var id in st.ans) if (byId[id] && st.ans[id].checked) { a++; if (st.ans[id].ok) c++; }
      return { a: a, c: c };
    }
    function draw() {
      root.innerHTML = "";
      if (!all.length) { root.textContent = "No questions for this topic yet."; return; }
      var s = score();
      var best = store.get("best-" + topicId, null);
      if (s.a === st.order.length && (best === null || s.c / s.a > best)) store.set("best-" + topicId, s.c / s.a);
      var bar = el("div", { class: "qbar" });
      bar.appendChild(el("div", { class: "qstats" }, "Answered <b>" + s.a + "</b>/" + st.order.length + " · correct <b>" + s.c + "</b>" + (s.a ? " (" + Math.round(100 * s.c / s.a) + "%)" : "")));
      var tools = el("div");
      tools.appendChild(el("button", { class: "btn", type: "button", onclick: function () { st = { order: shuffle(all.map(function (q) { return q.id; })), ans: {}, cur: 0 }; save(); draw(); } }, "Restart (shuffled)"));
      var wrong = st.order.filter(function (id) { return st.ans[id] && st.ans[id].checked && !st.ans[id].ok; });
      var rb = el("button", { class: "btn", type: "button", style: "margin-left:.5rem", onclick: function () { st = { order: shuffle(wrong), ans: {}, cur: 0 }; save(); draw(); } }, "Retry the " + wrong.length + " I got wrong");
      rb.disabled = !wrong.length; tools.appendChild(rb);
      if (st.order.length !== all.length) tools.appendChild(el("button", { class: "btn", type: "button", style: "margin-left:.5rem", onclick: function () { st = { order: all.map(function (q) { return q.id; }), ans: {}, cur: 0 }; save(); draw(); } }, "Back to all questions"));
      bar.appendChild(tools); root.appendChild(bar);
      var dots = el("div", { class: "dots" });
      st.order.forEach(function (id, i) {
        var a = st.ans[id], c = (i === st.cur ? "cur " : "") + (a && a.checked ? (a.ok ? "ok" : "bad") : "");
        dots.appendChild(el("button", { type: "button", class: c, title: "Question " + (i + 1), onclick: function () { st.cur = i; save(); draw(); } }, String(i + 1)));
      });
      root.appendChild(dots);
      var q = byId[st.order[st.cur]], a = st.ans[q.id] || { picked: [] };
      var card = renderQuestion(q, { mode: "quiz", checked: a.checked, picked: a.picked, number: st.cur + 1, total: st.order.length,
        onPick: function (p) { st.ans[q.id] = { picked: p }; save(); checkBtn.disabled = !p.length; } });
      root.appendChild(card);
      var nav = el("div", { class: "qnav" });
      nav.appendChild(el("button", { class: "btn", type: "button", onclick: function () { if (st.cur > 0) { st.cur--; save(); draw(); } } }, "← Previous"));
      var checkBtn = el("button", { class: "btn primary", type: "button", onclick: function () {
        var p = (st.ans[q.id] || {}).picked || []; st.ans[q.id] = { picked: p, checked: true, ok: sameSet(p, q.c) }; save(); draw();
      } }, "Check answer");
      checkBtn.disabled = a.checked || !(a.picked && a.picked.length);
      if (!a.checked) nav.appendChild(checkBtn);
      nav.appendChild(el("button", { class: "btn" + (a.checked ? " primary" : ""), type: "button", onclick: function () {
        if (st.cur < st.order.length - 1) { st.cur++; save(); draw(); root.scrollIntoView({ behavior: "smooth" }); } else { draw(); }
      } }, st.cur < st.order.length - 1 ? "Next →" : "Last question"));
      root.appendChild(nav);
      root.appendChild(el("p", { class: "hint" }, "Your answers are saved in this browser. Questions marked “Practice exam” come from the 004 practice tests; “Guide question” ones were written for this guide."));
    }
    draw();
  }

  // ---------- exam simulator ----------
  var WEIGHT = { 1: 22, 2: 44, 3: 59, 4: 75, 5: 37, 6: 41, 7: 28, 8: 36 }; // share of each exam objective in the bank
  function randomExam(n) {
    var pool = Q.filter(function (q) { return q.exam; }), groups = {};
    pool.forEach(function (q) { var o = q.obj.charAt(0); (groups[o] = groups[o] || []).push(q); });
    var total = 0, k; for (k in WEIGHT) total += WEIGHT[k];
    var pick = [];
    for (k in groups) pick = pick.concat(shuffle(groups[k]).slice(0, Math.round(n * WEIGHT[k] / total)));
    pick = shuffle(pick);
    if (pick.length > n) pick = pick.slice(0, n);
    while (pick.length < n) { var extra = shuffle(pool).find(function (q) { return pick.indexOf(q) < 0; }); pick.push(extra); }
    return pick.map(function (q) { return q.id; });
  }
  function exam(root) {
    var byId = {}; Q.forEach(function (q) { byId[q.id] = q; });
    var run = null, timerId = null;
    function setup() {
      clearInterval(timerId); window.onbeforeunload = null; root.innerHTML = "";
      var hist = store.get("exam-history", []);
      root.appendChild(el("div", { class: "card" },
        "<p>The real <b>Terraform Associate (004)</b> exam is <b>1 hour</b> of multiple-choice, multi-select and true/false questions on <b>Terraform 1.12</b>. HashiCorp doesn't publish the pass mark or the exact number of questions, so aim for <b>80% or more</b> here before you book.</p>" +
        "<p>Each simulator exam has 57 questions. You only see answers after you submit, like the real exam. Use <b>Flag</b> to mark questions to come back to.</p>" +
        '<label class="chk"><input type="checkbox" id="use-timer" checked> 60-minute timer</label>'));
      var grid = el("div", { class: "grid" });
      for (var e = 1; e <= 6; e++) (function (e) {
        var ids = Q.filter(function (q) { return q.exam === e; }).map(function (q) { return q.id; });
        var last = hist.filter(function (h) { return h.name === "Practice exam " + e; }).pop();
        var t = el("a", { class: "tile", href: "#", onclick: function (ev) { ev.preventDefault(); start("Practice exam " + e, ids); } },
          '<div class="t">Practice exam ' + e + (last ? ' <span class="badge ' + (last.pct >= 80 ? "ok" : "mid") + '">last ' + last.pct + "%</span>" : "") + '</div><div class="s">' + ids.length + " questions, fixed set</div>");
        grid.appendChild(t);
      })(e);
      grid.appendChild(el("a", { class: "tile", href: "#", onclick: function (ev) { ev.preventDefault(); start("Random exam", randomExam(57)); } },
        '<div class="t">Random exam</div><div class="s">57 questions drawn from all 342, weighted like the exam objectives. Different every time.</div>'));
      root.appendChild(grid);
      if (hist.length) {
        var rows = hist.slice(-10).reverse().map(function (h) { return "<tr><td>" + esc(h.date) + "</td><td>" + esc(h.name) + "</td><td>" + h.right + "/" + h.total + "</td><td><b>" + h.pct + "%</b></td></tr>"; }).join("");
        root.appendChild(el("div", { class: "card", style: "margin-top:1rem" }, "<h3 style='margin-top:0'>Your recent attempts</h3><div class='table'><table><thead><tr><th>Date</th><th>Exam</th><th>Score</th><th>%</th></tr></thead><tbody>" + rows + "</tbody></table></div>"));
      }
    }
    function start(name, ids) {
      var timed = document.getElementById("use-timer").checked;
      run = { name: name, ids: ids, ans: {}, flag: {}, cur: 0, end: timed ? Date.now() + 60 * 60 * 1000 : null };
      window.onbeforeunload = function () { return "Leave the exam? Your answers will be lost."; };
      if (timed) timerId = setInterval(tick, 1000);
      draw(); window.scrollTo(0, 0);
    }
    function tick() {
      var t = document.getElementById("timer"); if (!t || !run) return;
      var left = Math.max(0, run.end - Date.now()), m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
      t.textContent = m + ":" + (s < 10 ? "0" : "") + s; t.classList.toggle("low", left < 5 * 60000);
      if (!left) finish(true);
    }
    function draw() {
      root.innerHTML = "";
      var answered = Object.keys(run.ans).filter(function (k) { return run.ans[k].length; }).length;
      var bar = el("div", { class: "qbar" });
      bar.appendChild(el("div", { class: "qstats" }, "<b>" + esc(run.name) + "</b> · answered " + answered + "/" + run.ids.length + (run.end ? ' · time left <span id="timer" class="timer">60:00</span>' : "")));
      bar.appendChild(el("button", { class: "btn primary", type: "button", onclick: function () {
        var un = run.ids.length - answered;
        if (!un || confirm(un + " question(s) are unanswered. Submit anyway?")) finish(false);
      } }, "Submit exam"));
      root.appendChild(bar);
      var dots = el("div", { class: "dots" });
      run.ids.forEach(function (id, i) {
        var c = (i === run.cur ? "cur " : "") + (run.ans[id] && run.ans[id].length ? "ans " : "") + (run.flag[id] ? "flag" : "");
        dots.appendChild(el("button", { type: "button", class: c, title: run.flag[id] ? "Flagged" : "", onclick: function () { run.cur = i; draw(); } }, String(i + 1)));
      });
      root.appendChild(dots);
      var q = byId[run.ids[run.cur]];
      root.appendChild(renderQuestion(q, { mode: "exam", picked: run.ans[q.id] || [], number: run.cur + 1, total: run.ids.length, onPick: function (p) { run.ans[q.id] = p; var d = dots.children[run.cur]; d.classList.toggle("ans", !!p.length); } }));
      var nav = el("div", { class: "qnav" });
      nav.appendChild(el("button", { class: "btn", type: "button", onclick: function () { if (run.cur > 0) { run.cur--; draw(); } } }, "← Previous"));
      nav.appendChild(el("button", { class: "btn", type: "button", onclick: function () { run.flag[q.id] = !run.flag[q.id]; draw(); } }, run.flag[q.id] ? "Unflag" : "⚑ Flag for review"));
      nav.appendChild(el("button", { class: "btn primary", type: "button", onclick: function () { if (run.cur < run.ids.length - 1) { run.cur++; draw(); } } }, "Next →"));
      root.appendChild(nav);
      if (run.end) tick();
    }
    function finish(timeUp) {
      clearInterval(timerId); window.onbeforeunload = null;
      var right = 0, per = {};
      run.ids.forEach(function (id) {
        var q = byId[id], ok = sameSet(run.ans[id] || [], q.c);
        if (ok) right++;
        var p = per[q.topic] = per[q.topic] || { r: 0, n: 0 }; p.n++; if (ok) p.r++;
      });
      var pct = Math.round(100 * right / run.ids.length);
      var hist = store.get("exam-history", []);
      hist.push({ date: new Date().toLocaleString(), name: run.name, right: right, total: run.ids.length, pct: pct }); store.set("exam-history", hist.slice(-50));
      root.innerHTML = "";
      var head = el("div", { class: "card" }, (timeUp ? "<p><b>Time's up.</b> Your exam was submitted automatically.</p>" : "") +
        '<div class="score-big">' + pct + '%</div><p>' + right + " of " + run.ids.length + " correct · " +
        (pct >= 80 ? "Great — you're in a good place for the real exam." : pct >= 70 ? "Close. Review the weak topics below, then try another exam." : "Keep going: re-read the weak topics below and redo their quizzes.") + "</p>");
      var rows = Object.keys(per).map(Number).sort(function (a, b) { return a - b; }).map(function (k) {
        var t = topicById(k), p = per[k], pc = Math.round(100 * p.r / p.n);
        return "<tr><td>" + k + ". " + '<a href="../learn/' + t.slug + '.html">' + esc(t.short) + "</a></td><td>" + p.r + "/" + p.n + "</td><td><div class='bar'><i style='width:" + pc + "%'></i></div></td></tr>";
      }).join("");
      head.appendChild(el("div", { class: "table breakdown" }, "<table><thead><tr><th>Topic</th><th>Score</th><th></th></tr></thead><tbody>" + rows + "</tbody></table>"));
      head.appendChild(el("button", { class: "btn primary", type: "button", onclick: setup }, "Back to exam list"));
      root.appendChild(head);
      var rev = el("div", { class: "card", style: "margin-top:1rem" }, "<h3 style='margin-top:0'>Review every question</h3><p class='hint'>Wrong and unanswered questions are open; correct ones are folded.</p>");
      run.ids.forEach(function (id, i) {
        var q = byId[id], ok = sameSet(run.ans[id] || [], q.c);
        var d = el("details", { class: "review-item" }); if (!ok) d.open = true;
        d.appendChild(el("summary", null, (ok ? "✓ " : "✗ ") + "Question " + (i + 1) + (run.flag[id] ? " ⚑" : "")));
        d.appendChild(renderQuestion(q, { mode: "review", picked: run.ans[id] || [], number: i + 1, total: run.ids.length }));
        rev.appendChild(d);
      });
      root.appendChild(rev); window.scrollTo(0, 0);
    }
    setup();
  }

  // ---------- home ----------
  function home(root) {
    var learnDone = 0, quizSum = 0, quizN = 0, chDone = 0;
    function tile(t, kind) {
      var a, badge = "";
      if (kind === "learn") {
        var d = store.get("learn-" + t.id, false); if (d) learnDone++;
        badge = d ? '<span class="badge ok">✓ done</span>' : "";
        a = el("a", { class: "tile", href: "learn/" + t.slug + ".html" }, '<div class="t"><span class="n">' + t.id + "</span>" + esc(t.title) + badge + '</div><div class="s">' + t.level + " · ~" + t.minutes + " min" + (t.objectives.length ? " · obj " + t.objectives.join(", ") : "") + "</div>");
      } else {
        var n = Q.filter(function (q) { return q.topic === t.id; }).length;
        var st = store.get("quiz-" + t.id, null), right = 0, done = 0;
        if (st && st.ans) for (var k in st.ans) if (st.ans[k].checked) { done++; if (st.ans[k].ok) right++; }
        if (done) { quizSum += right; quizN += done; }
        var ch = 0; for (var i = 1; i <= 6; i++) if (store.get("ch-" + t.id + "-" + i, false)) ch++;
        chDone += ch;
        var pct = done ? Math.round(100 * right / done) : null;
        badge = pct === null ? "" : '<span class="badge ' + (pct >= 80 ? "ok" : "mid") + '">' + pct + "%</span>";
        a = el("a", { class: "tile", href: "test/" + t.slug + ".html" }, '<div class="t"><span class="n">' + t.id + "</span>" + esc(t.short) + badge + '</div><div class="s">challenges done: ' + ch + " · quiz: " + done + "/" + n + ' answered</div><div class="bar"><i style="width:' + Math.round(100 * done / Math.max(n, 1)) + '%"></i></div>');
      }
      return a;
    }
    var learn = el("section"); learn.appendChild(el("h2", { id: "learn" }, "Section 1 · Learn"));
    learn.appendChild(el("p", null, "Read the topics in order. Each one explains the concept, shows working code and tells you exactly what to type. When you finish a topic, press <b>Mark lesson as done</b> and go to its test."));
    var g1 = el("div", { class: "grid" }); T.forEach(function (t) { g1.appendChild(tile(t, "learn")); }); learn.appendChild(g1);
    var test = el("section"); test.appendChild(el("h2", { id: "test" }, "Section 2 · Test yourself"));
    test.appendChild(el("p", null, "Each topic has <b>Part A: hands-on challenges</b> (solutions hidden until you open them) and <b>Part B: a quiz</b> that marks itself and explains every answer. Finish with the <b>exam simulator</b>."));
    var g2 = el("div", { class: "grid" }); T.forEach(function (t) { g2.appendChild(tile(t, "test")); });
    g2.appendChild(el("a", { class: "tile", href: "test/exam.html", style: "border-color:var(--accent)" }, '<div class="t"><span class="n">★</span>Exam simulator</div><div class="s">6 full practice exams + a random exam · 60-minute timer · score by topic</div>'));
    test.appendChild(g2);
    var ov = el("div", { class: "overall" },
      "<div><b>" + learnDone + "/" + T.length + "</b>lessons done</div><div><b>" + chDone + "</b>challenges done</div><div><b>" + (quizN ? Math.round(100 * quizSum / quizN) + "%" : "–") + "</b>quiz accuracy (" + quizN + " answered)</div>");
    root.appendChild(ov); root.appendChild(learn); root.appendChild(test);
    root.appendChild(el("p", { class: "hint", style: "margin-top:2rem" }, 'Progress is stored in this browser only. <a href="#" id="reset">Reset all progress</a>'));
    document.getElementById("reset").addEventListener("click", function (e) {
      e.preventDefault(); if (!confirm("Delete all saved progress, quiz answers and exam history in this browser?")) return;
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf("tfg:") === 0) localStorage.removeItem(k); }); location.reload();
    });
  }

  if (PAGE === "test" && TOPIC) topicQuiz(document.getElementById("quiz"), TOPIC);
  if (PAGE === "exam") exam(document.getElementById("exam"));
  if (PAGE === "home") home(document.getElementById("home"));
})();
