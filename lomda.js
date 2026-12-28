/* לומדת תרגול לסוגיה. אין ציון.
   אחרי כל תשובה מופיע הסבר. «נסו שוב» מנקה את השאלה הנוכחית.
   «התחל מחדש» מוחק את התרגול של הסוגיה הזו בלבד. */
(function () {
  "use strict";
  var DATA = window.KIDDUSHIN_LOMDA || {};
  var KEY = "kiddushin-lomda-v2";
  var AREAS = { flow: "מהלך", terms: "מושג", reason: "נימוק", end: "מסקנה", apply: "יישום" };
  var KINDS = {
    mc: "רב־ברירה", tf: "נכון / לא נכון", order: "סידור", match: "התאמה",
    sort: "מיון", bins: "גרירה לקבוצות", bank: "מחסן מילים", table: "טבלת השלמה",
    fill: "השלמה", open: "כתיבה", quiz: "שאלה"
  };
  var PC = ["#1e3a5f", "#9a3412", "#6b21a8", "#0f766e", "#a16207", "#1d4ed8", "#be185d"];
  var FIN = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
  var S = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function nz(s) {
    return String(s || "").replace(/[\u0591-\u05C7]/g, "").replace(/[ךםןףץ]/g, function (c) { return FIN[c]; })
      .replace(/['"`׳״’“”.,:;!?()\-–—־]/g, " ").replace(/\s+/g, " ").trim();
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var x = seed || 1;
    return function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  }
  function shuf(a, key) {
    a = a.slice();
    var r = rng(hash(key + "|" + (unit().seed || 1)));
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function shufNot(a, key) {
    var b = shuf(a, key);
    if (a.length > 1 && b.every(function (x, i) { return x === a[i]; })) b.push(b.shift());
    return b;
  }
  // הברייתא "איזהו מורא ואיזהו כיבוד" עברה מיחידה כו ליחידה כה:
  // התשובה לשאלה 26-1 עוברת אל 25-7, ושאר שאלות כו מוזזות במספור אחד.
  function migrateBoundary257() {
    if (S.boundary257) return;
    try {
      var u26 = S.units["26"];
      if (u26 && u26.ans) {
        var moved = u26.ans["26-1"];
        var next = {};
        Object.keys(u26.ans).forEach(function (qid) {
          var m = /^26-(\d+)$/.exec(qid);
          if (m && +m[1] >= 2) next["26-" + (+m[1] - 1)] = u26.ans[qid];
          else if (!m) next[qid] = u26.ans[qid];
        });
        u26.ans = next;
        if (typeof u26.qi === "number" && u26.qi > 0) u26.qi -= 1;
        if (moved) {
          if (!S.units["25"]) S.units["25"] = { seed: (Date.now() ^ hash("25")) >>> 0, ans: {}, qi: 0, phase: "q" };
          S.units["25"].ans = S.units["25"].ans || {};
          if (!S.units["25"].ans["25-7"]) S.units["25"].ans["25-7"] = moved;
        }
      }
      S.boundary257 = 1;
      save();
    } catch (e) {}
  }
  function userKey() {
    var name = "_guest";
    try { if (typeof currentUsername === "function" && currentUsername()) name = currentUsername(); } catch (e) {}
    return KEY + ":" + name;
  }
  function load() {
    try { S = JSON.parse(localStorage.getItem(userKey()) || "null"); } catch (e) { S = null; }
    if (!S || S.v !== 2) S = { v: 2, units: {} };
    S.units = S.units || {};
    migrateBoundary257();
  }
  function save() {
    try { localStorage.setItem(userKey(), JSON.stringify(S)); } catch (e) {}
  }
  function sugyaId() { return typeof quizSugya === "string" ? quizSugya : ""; }
  function rowOfQuote(id, quote) {
    var bank = (typeof SUGYOT !== "undefined" && SUGYOT) ? SUGYOT : window.SUGYOT;
    var rows = (bank && bank[id] && bank[id].rows) || [];
    var q = nz(quote || "");
    if (!q) return 999;
    for (var i = 0; i < rows.length; i++) {
      var plain = nz(String(rows[i].html || "").replace(/<[^>]+>/g, " "));
      if (plain && (plain.indexOf(q) >= 0 || q.indexOf(plain) >= 0)) return i;
    }
    return 999;
  }
  function passageOfQuiz(item) {
    if (!item) return null;
    if (Array.isArray(item.citeRows) && item.citeRows.length) return Math.min.apply(null, item.citeRows);
    if (typeof item.citeRow === "number") return item.citeRow;
    return null;
  }
  function teacherItems(id) {
    var bank = (typeof QUESTIONS !== "undefined" && QUESTIONS) ? QUESTIONS : window.QUESTIONS;
    var all = (bank && bank[id]) || [];
    var out = [];
    all.forEach(function (item, i) {
      if (item.src && item.src !== "gemara") return;
      var row = passageOfQuiz(item);
      if (row == null || !String(item.q || "").trim()) return;
      out.push({
        id: "tq-" + id + "-" + i,
        k: "quiz",
        area: "apply",
        q: item.q,
        quote: "",
        why: item.note || "",
        row: row,
        quiz: item
      });
    });
    return out;
  }
  function isBlankCell(cell) {
    return !!(cell && typeof cell === "object" && !Array.isArray(cell) && Object.prototype.hasOwnProperty.call(cell, "blank"));
  }
  function cloneQ(q) {
    try { return JSON.parse(JSON.stringify(q)); } catch (e) { return q; }
  }
  function normalizeQ(q, sugya, index) {
    if (window.LomdaBank && typeof LomdaBank.normalize === "function") return LomdaBank.normalize(q, sugya, index);
    if (!q || typeof q !== "object") return q;
    var out = cloneQ(q);
    if (!out.id) out.id = String(sugya || "") + "-" + ((index || 0) + 1);
    if (!out.k && out.type) out.k = out.type;
    if (!out.why && out.exp) out.why = out.exp;
    if (out.k === "table") {
      if (!Array.isArray(out.headers)) out.headers = [];
      if (!Array.isArray(out.rows)) out.rows = [];
      if (!Array.isArray(out.distractors)) out.distractors = Array.isArray(out.extra) ? out.extra.slice() : [];
    }
    return out;
  }
  function list(id) {
    if (window.LomdaBank && typeof LomdaBank.compose === "function") return LomdaBank.compose(id);
    var base = (DATA[id] || []).map(function (q, i) { return normalizeQ(q, id, i); });
    var extra = teacherItems(id);
    if (!extra.length) return base;
    var out = base.slice();
    extra.forEach(function (q) {
      var at = out.length;
      for (var i = 0; i < out.length; i++) {
        var row = out[i].k === "quiz" ? out[i].row : rowOfQuote(id, out[i].quote);
        if (row !== 999 && row > q.row) { at = i; break; }
      }
      out.splice(at, 0, q);
    });
    return out;
  }
  function answerSig(q) {
    if (window.LomdaBank && typeof LomdaBank.answerSig === "function") return LomdaBank.answerSig(q);
    return "";
  }
  function syncPlace(u, items) {
    var ids = items.map(function (q) { return q.id; });
    var key = ids.join("\n");
    var changed = false;
    if (u.pendingId && ids.indexOf(u.pendingId) >= 0) {
      u.phase = "q";
      u.qi = ids.indexOf(u.pendingId);
      delete u.pendingId;
      changed = true;
    } else if (u.listKey && u.listKey !== key) {
      var prev = u.listKey.split("\n");
      if (u.phase === "sum") {
        var fresh = -1;
        for (var i = 0; i < ids.length; i++) {
          if (prev.indexOf(ids[i]) < 0) { fresh = i; break; }
        }
        if (fresh >= 0) { u.phase = "q"; u.qi = fresh; changed = true; }
      } else if (u.curId && ids.indexOf(u.curId) >= 0) {
        var at = ids.indexOf(u.curId);
        if (u.qi !== at) { u.qi = at; changed = true; }
      } else if (u.curId) {
        if (u.qi > ids.length - 1) { u.qi = Math.max(0, ids.length - 1); changed = true; }
        if (u.phase === "sum") { u.phase = "q"; changed = true; }
      }
    }
    if (!items.length) {
      if (u.listKey !== key || u.curId) changed = true;
      u.listKey = key;
      u.curId = "";
      return changed;
    }
    if (typeof u.qi !== "number" || u.qi < 0) { u.qi = 0; changed = true; }
    if (u.qi > items.length - 1) { u.qi = items.length - 1; changed = true; }
    if (u.listKey !== key) { u.listKey = key; changed = true; }
    var cur = items[u.qi] ? items[u.qi].id : "";
    if (u.curId !== cur) { u.curId = cur; changed = true; }
    return changed;
  }
  function unit(id) {
    id = id || sugyaId();
    if (!S.units[id]) S.units[id] = { seed: (Date.now() ^ hash(id)) >>> 0, ans: {}, qi: 0, phase: "q" };
    var u = S.units[id];
    u.ans = u.ans || {};
    return u;
  }
  function rec(q) {
    var u = unit();
    return u.ans[q.id] || (u.ans[q.id] = { done: false, sc: null });
  }
  function clearQ(q) {
    delete unit().ans[q.id];
    save();
  }
  function finish(q, a, sc) {
    a.done = true;
    a.sc = sc;
    a.sig = answerSig(q);
    save();
  }
  function whyH(q) {
    var why = (q && (q.why || q.exp)) || "";
    return why ? "<span class=\"why\">" + esc(why) + "</span>" : "";
  }
  function fb(kind, html) {
    var e = $("lomdaFb");
    if (!e) return;
    e.className = "lomda-fb is-" + kind;
    e.innerHTML = html;
  }
  function unlock() {
    var n = $("lomdaNext");
    if (n) n.disabled = false;
  }
  function missed(id) {
    return list(id).filter(function (q) {
      var a = S.units[id] && S.units[id].ans[q.id];
      return a && a.done && a.sc === 0;
    });
  }

  function resetUnit() {
    var id = sugyaId();
    if (!window.confirm("להתחיל מחדש את הלומדה של הסוגיה הזו?\nהתשובות שלה יימחקו. שאר הסוגיות לא ישתנו.")) return;
    delete S.units[id];
    save();
    renderLomda();
  }
  window.resetCurrentLomda = resetUnit;
  function crumb(q) {
    var u = unit();
    var n = list(sugyaId()).length;
    var area = q && AREAS[q.area] ? "<i class=\"lomda-pill\">" + AREAS[q.area] + "</i>" : "<i class=\"lomda-pill\">סיכום</i>";
    var kind = q ? "<i class=\"lomda-pill" + (q.k === "open" || q.k === "fill" ? " is-write" : "") + "\">" + esc(KINDS[q.k] || "") + "</i>" : "";
    var step = q ? "<span class=\"lomda-step\">שאלה " + (u.qi + 1) + " מתוך " + n + "</span>" : "";
    return "<div class=\"lomda-crumb\">" + area + kind + step + "</div>";
  }
  function quoteHTML(q) {
    if (!q || !q.quote) return "";
    return "<figure class=\"lomda-quote\"><figcaption>לשון הגמרא</figcaption>" + esc(q.quote) + "</figure>";
  }
  function sourceHTML(q) {
    var src = q && q.source != null ? String(q.source) : "";
    if (!src.trim()) return "";
    var title = q.sourceTitle ? "<b class=\"lomda-source-title\">" + esc(q.sourceTitle) + "</b>" : "";
    return "<aside class=\"lomda-source\" dir=\"rtl\">" + title +
      "<div class=\"lomda-source-text\">" + esc(src) + "</div></aside>";
  }
  function nav(answered) {
    var u = unit();
    var last = u.qi >= list(sugyaId()).length - 1;
    return "<div class=\"lomda-nav\"><button type=\"button\" class=\"lomda-prev\" id=\"lomdaPrev\"" + (u.qi <= 0 ? " disabled" : "") + ">הקודם</button>" +
      "<button type=\"button\" class=\"lomda-again\" id=\"lomdaRetry\"" + (answered ? "" : " hidden") + ">נסו שוב</button>" +
      "<button type=\"button\" class=\"lomda-next\" id=\"lomdaNext\">" + (last ? "לסיום" : "הבא") + "</button></div>";
  }
  function bindNav(q) {
    var u = unit();
    var p = $("lomdaPrev"), n = $("lomdaNext"), again = $("lomdaRetry");
    if (p) p.onclick = function () {
      if (u.qi > 0) { u.qi--; u.phase = "q"; save(); renderLomda(); }
    };
    if (n) n.onclick = function () {
      var items = list(sugyaId());
      if (u.qi < items.length - 1) { u.qi++; u.phase = "q"; save(); renderLomda(); }
      else { u.phase = "sum"; save(); renderLomda(); }
    };
    if (again && q) again.onclick = function () { clearQ(q); renderLomda(); };
  }

  function renderQ() {
    var u = unit();
    var items = list(sugyaId());
    var q = items[u.qi];
    if (!q) { u.phase = "sum"; return renderSum(); }
    var prev = u.ans[q.id];
    var sig = answerSig(q);
    if (prev && prev.sig && prev.sig !== sig) {
      delete u.ans[q.id];
      save();
    }
    var a = rec(q);
    $("sugyaLomda").innerHTML = "<article class=\"lomda-card\">" + crumb(q) + quoteHTML(q) + sourceHTML(q) +
      "<p class=\"lomda-q\">" + esc(q.q) + "</p><div id=\"lomdaBody\"></div><div class=\"lomda-nav\" id=\"lomdaAct\"></div>" +
      "<div id=\"lomdaFb\"></div>" + nav(!!a.done) + "</article>";
    bindNav(q);
    var fn = { mc: qMC, tf: qMC, bank: qBank, table: qTable, match: qMatch, sort: qSort, bins: qBins, order: qOrder, open: qOpen, fill: qFill, quiz: qQuiz }[q.k];
    if (fn) fn(q, a, $("lomdaBody"), $("lomdaAct"));
    else $("lomdaBody").innerHTML = "<p>סוג שאלה לא מוכר.</p>";
  }

  function qMC(q, a, body, act) {
    var tf = q.k === "tf", opts, correct;
    if (tf) { opts = ["נכון", "לא נכון"]; correct = q.a ? 0 : 1; }
    else {
      var o = shuf(q.opts.map(function (x, i) { return i; }), "o-" + q.id);
      opts = o.map(function (i) { return q.opts[i]; });
      correct = o.indexOf(0);
    }
    a.pick = a.done ? a.pick : null;
    body.innerHTML = "<div class=\"lomda-opts\">" + opts.map(function (text, i) {
      return "<button type=\"button\" class=\"lomda-opt\" data-i=\"" + i + "\">" +
        (tf ? "" : "<span class=\"L\">" + "אבגד"[i] + "</span>") + "<span>" + esc(text) + "</span></button>";
    }).join("") + "</div>";
    var bs = body.querySelectorAll(".lomda-opt");
    function paint() {
      bs.forEach(function (b, i) {
        if (!a.done) return;
        b.disabled = true;
        if (i === correct) b.classList.add("is-right");
        else if (i === a.pick) b.classList.add("is-wrong");
      });
    }
    if (!a.done && q.hint) {
      act.innerHTML = "<button type=\"button\" class=\"lomda-hint\" id=\"lomdaHint\">רמז</button>";
      $("lomdaHint").onclick = function () { fb("info", esc(q.hint)); };
    }
    paint();
    if (a.done) fb(a.sc > 0 ? "ok" : "bad", (a.sc > 0 ? "נכון." : "לא נכון.") + whyH(q));
    bs.forEach(function (b, i) {
      b.onclick = function () {
        if (a.done) return;
        a.pick = i;
        finish(q, a, i === correct ? 1 : 0);
        paint();
        fb(a.sc > 0 ? "ok" : "bad", (a.sc > 0 ? "נכון." : "לא נכון.") + whyH(q));
        act.innerHTML = "";
        unlock();
        var again = $("lomdaRetry");
        if (again) again.hidden = false;
      };
    });
  }

  function twoTry(q, a, act, isOk, mark, reveal) {
    if (a.done) {
      mark(true); reveal();
      fb(a.sc > 0 ? "ok" : "bad", (a.sc > 0 ? "נכון." : "לא נכון. כך זה מסתדר.") + whyH(q));
      return;
    }
    act.innerHTML = "<button type=\"button\" class=\"lomda-check\" id=\"lomdaChk\">בדיקה</button>";
    $("lomdaChk").onclick = function () {
      var res = isOk();
      if (res === null) { fb("info", "השלימו את כל החלקים קודם."); return; }
      finish(q, a, res ? 1 : 0);
      if (!res) reveal();
      mark(true);
      fb(res ? "ok" : "bad", (res ? "נכון." : "לא נכון. כך זה מסתדר.") + whyH(q));
      act.innerHTML = "";
      unlock();
      var again = $("lomdaRetry");
      if (again) again.hidden = false;
    };
  }

  function qBank(q, a, body, act) {
    var ans = [], parts = q.text.split(/\[([^\]]+)\]/);
    for (var i = 1; i < parts.length; i += 2) ans.push(parts[i]);
    var chips = shuf(ans.concat(q.extra || []), "b-" + q.id);
    a.v = a.v || ans.map(function () { return null; });
    var sel = a.v.indexOf(null), marks = null;
    function draw() {
      var h = "<div class=\"lomda-bank\">", k = 0;
      for (var i = 0; i < parts.length; i++) {
        if (i % 2 === 0) h += esc(parts[i]);
        else {
          var v = a.v[k];
          var cls = "lomda-slot" + (sel === k && !a.done ? " is-sel" : "") + (marks ? (marks[k] ? " is-ok" : " is-bad") : "");
          h += "<span class=\"" + cls + "\" data-k=\"" + k + "\">" + (v === null ? " " : esc(chips[v])) + "</span>";
          k++;
        }
      }
      h += "</div><div class=\"lomda-chips\"><span class=\"lbl\">מחסן:</span>" + chips.map(function (c, i) {
        return "<button type=\"button\" class=\"lomda-chip" + (a.v.indexOf(i) >= 0 ? " is-used" : "") + "\" data-c=\"" + i + "\">" + esc(c) + "</button>";
      }).join("") + "</div>";
      body.innerHTML = h;
      body.querySelectorAll(".lomda-slot").forEach(function (s) {
        s.onclick = function () {
          if (a.done) return;
          var k = +s.getAttribute("data-k");
          if (a.v[k] !== null) a.v[k] = null;
          sel = k; marks = null; save(); draw();
        };
      });
      body.querySelectorAll(".lomda-chip").forEach(function (c) {
        c.onclick = function () {
          if (a.done) return;
          var i = +c.getAttribute("data-c");
          if (sel < 0 || a.v[sel] !== null) sel = a.v.indexOf(null);
          if (sel < 0) return;
          a.v[sel] = i; sel = a.v.indexOf(null); marks = null; save(); draw();
        };
      });
    }
    draw();
    twoTry(q, a, act, function () {
      if (a.v.indexOf(null) >= 0) return null;
      return a.v.every(function (v, k) { return chips[v] === ans[k]; });
    }, function () { marks = a.v.map(function (v, k) { return v !== null && chips[v] === ans[k]; }); draw(); },
    function () { a.v = ans.map(function (x) { return chips.indexOf(x); }); draw(); });
  }

  function tableBlanks(q) {
    var blanks = [];
    (q.rows || []).forEach(function (row, r) {
      (Array.isArray(row) ? row : []).forEach(function (cell, c) {
        if (isBlankCell(cell)) blanks.push({ r: r, c: c, ans: String(cell.blank == null ? "" : cell.blank) });
      });
    });
    return blanks;
  }
  function qTable(q, a, body, act) {
    var headers = Array.isArray(q.headers) ? q.headers : [];
    var rows = Array.isArray(q.rows) ? q.rows : [];
    var blanks = tableBlanks(q);
    var chips = shuf(blanks.map(function (b) { return b.ans; }).concat(q.distractors || q.extra || []), "t-" + q.id);
    if (!Array.isArray(a.v) || a.v.length !== blanks.length) a.v = blanks.map(function () { return null; });
    var sel = a.v.indexOf(null), marks = null;
    function draw() {
      var blankAt = {};
      blanks.forEach(function (b, k) { blankAt[b.r + ":" + b.c] = k; });
      var h = "<div class=\"lomda-fill-table-wrap\"><table class=\"lomda-fill-table\" dir=\"rtl\"><thead><tr>" +
        headers.map(function (head) { return "<th>" + esc(head) + "</th>"; }).join("") +
        "</tr></thead><tbody>";
      rows.forEach(function (row, r) {
        h += "<tr>";
        var cells = Array.isArray(row) ? row : [];
        var cols = Math.max(headers.length, cells.length);
        for (var c = 0; c < cols; c++) {
          var cell = cells[c];
          var k = blankAt[r + ":" + c];
          if (k == null) {
            h += "<td class=\"is-static\">" + esc(cell == null ? "" : (isBlankCell(cell) ? cell.blank : cell)) + "</td>";
          } else {
            var v = a.v[k];
            var cls = "lomda-tslot" + (sel === k && !a.done ? " is-sel" : "") + (marks ? (marks[k] ? " is-ok" : " is-bad") : "");
            h += "<td class=\"is-blank\"><button type=\"button\" class=\"" + cls + "\" data-k=\"" + k + "\">" +
              (v === null || v === undefined ? " " : esc(chips[v])) + "</button></td>";
          }
        }
        h += "</tr>";
      });
      h += "</tbody></table></div><div class=\"lomda-chips\"><span class=\"lbl\">מחסן:</span>" + chips.map(function (chip, i) {
        return "<button type=\"button\" class=\"lomda-chip" + (a.v.indexOf(i) >= 0 ? " is-used" : "") + "\" data-c=\"" + i + "\">" + esc(chip) + "</button>";
      }).join("") + "</div><p class=\"lomda-sub\">לחצו על פתק ואז על משבצת ריקה. לחיצה על משבצת מלאה מחזירה את הפתק למחסן.</p>";
      body.innerHTML = h;
      body.querySelectorAll(".lomda-tslot").forEach(function (s) {
        s.onclick = function () {
          if (a.done) return;
          var k = +s.getAttribute("data-k");
          if (a.v[k] !== null) a.v[k] = null;
          sel = k; marks = null; save(); draw();
        };
      });
      body.querySelectorAll(".lomda-chip").forEach(function (c) {
        c.onclick = function () {
          if (a.done) return;
          var i = +c.getAttribute("data-c");
          if (sel < 0 || a.v[sel] !== null) sel = a.v.indexOf(null);
          if (sel < 0) return;
          a.v[sel] = i; sel = a.v.indexOf(null); marks = null; save(); draw();
        };
      });
    }
    function resultText(ok) {
      var extra = "";
      if (!ok) extra = "<span class=\"why\">התשובות הנכונות: " + blanks.map(function (b) { return esc(b.ans); }).join(" · ") + "</span>";
      return (ok ? "נכון." : "לא נכון. כך זה מסתדר.") + extra + whyH(q);
    }
    draw();
    if (a.done) {
      marks = a.v.map(function (v, k) { return v !== null && chips[v] === blanks[k].ans; });
      draw();
      fb(a.sc > 0 ? "ok" : "bad", resultText(a.sc > 0));
      return;
    }
    act.innerHTML = "<button type=\"button\" class=\"lomda-check\" id=\"lomdaChk\">בדיקה</button>";
    $("lomdaChk").onclick = function () {
      if (blanks.length && a.v.indexOf(null) >= 0) { fb("info", "השלימו את כל החלקים קודם."); return; }
      var ok = !blanks.length || a.v.every(function (v, k) { return chips[v] === blanks[k].ans; });
      finish(q, a, ok ? 1 : 0);
      marks = a.v.map(function (v, k) { return v !== null && chips[v] === blanks[k].ans; });
      draw();
      fb(ok ? "ok" : "bad", resultText(ok));
      act.innerHTML = "";
      unlock();
      var again = $("lomdaRetry");
      if (again) again.hidden = false;
    };
  }

  function qMatch(q, a, body, act) {
    var n = q.pairs.length;
    var rights = shufNot(q.pairs.map(function (p, i) { return i; }), "mr-" + q.id);
    var lefts = shuf(q.pairs.map(function (p, i) { return i; }), "ml-" + q.id);
    a.p = a.p || {};
    var selL = null, marks = null;
    function draw() {
      var h = "<div class=\"lomda-match\"><div class=\"head\">" + esc(q.heads[0]) + "</div><div class=\"head\">" + esc(q.heads[1]) + "</div>";
      for (var r = 0; r < n; r++) {
        var l = lefts[r], ri = rights[r];
        var own = Object.keys(a.p).filter(function (x) { return a.p[x] === ri; })[0];
        var lm = marks && a.p[l] !== undefined ? (marks[l] ? " is-ok" : " is-bad") : "";
        var rm = marks && own !== undefined ? (marks[own] ? " is-ok" : " is-bad") : "";
        h += "<button type=\"button\" class=\"lomda-mi" + (selL === l ? " is-sel" : "") + lm + "\" data-l=\"" + l + "\">" +
          (a.p[l] !== undefined ? "<span class=\"n\" style=\"background:" + PC[l % PC.length] + "\">" + (l + 1) + "</span>" : "") + esc(q.pairs[l][0]) + "</button>";
        h += "<button type=\"button\" class=\"lomda-mi" + rm + "\" data-r=\"" + ri + "\">" +
          (own !== undefined ? "<span class=\"n\" style=\"background:" + PC[(+own) % PC.length] + "\">" + (+own + 1) + "</span>" : "") + esc(q.pairs[ri][1]) + "</button>";
      }
      body.innerHTML = h + "</div><p class=\"lomda-sub\">לחצו על פריט בעמודה הימנית, ואז על המתאים לו בשמאלית.</p>";
      body.querySelectorAll("[data-l]").forEach(function (b) {
        b.onclick = function () {
          if (a.done) return;
          var l = +b.getAttribute("data-l");
          delete a.p[l]; selL = l; marks = null; draw();
        };
      });
      body.querySelectorAll("[data-r]").forEach(function (b) {
        b.onclick = function () {
          if (a.done || selL === null) return;
          var ri = +b.getAttribute("data-r");
          Object.keys(a.p).forEach(function (x) { if (a.p[x] === ri) delete a.p[x]; });
          a.p[selL] = ri; selL = null;
          for (var k = 0; k < n; k++) if (a.p[lefts[k]] === undefined) { selL = lefts[k]; break; }
          marks = null; save(); draw();
        };
      });
    }
    selL = a.done ? null : lefts.filter(function (l) { return a.p[l] === undefined; })[0];
    if (selL === undefined) selL = null;
    draw();
    twoTry(q, a, act, function () {
      if (Object.keys(a.p).length < n) return null;
      return q.pairs.every(function (p, i) { return +a.p[i] === i; });
    }, function () { marks = {}; for (var i = 0; i < n; i++) marks[i] = +a.p[i] === i; draw(); },
    function () { a.p = {}; for (var i = 0; i < n; i++) a.p[i] = i; draw(); });
  }

  function qSort(q, a, body, act) {
    var order = shuf(q.items.map(function (x, i) { return i; }), "s-" + q.id);
    a.v = a.v || {};
    var marks = null;
    function draw() {
      body.innerHTML = "<div class=\"lomda-sort\">" + order.map(function (i) {
        var it = q.items[i];
        var m = marks ? (a.v[i] === it[1] ? " is-ok" : " is-bad") : "";
        return "<div class=\"lomda-srow" + m + "\"><span class=\"t\">" + esc(it[0]) + "</span><span class=\"lomda-cats\">" +
          q.cats.map(function (c, ci) {
            return "<button type=\"button\" class=\"lomda-cb" + (a.v[i] === ci ? " is-on" : "") + "\" data-i=\"" + i + "\" data-c=\"" + ci + "\">" + esc(c) + "</button>";
          }).join("") + "</span></div>";
      }).join("") + "</div>";
      body.querySelectorAll(".lomda-cb").forEach(function (b) {
        b.onclick = function () {
          if (a.done) return;
          a.v[+b.getAttribute("data-i")] = +b.getAttribute("data-c");
          marks = null; save(); draw();
        };
      });
    }
    draw();
    twoTry(q, a, act, function () {
      if (Object.keys(a.v).length < q.items.length) return null;
      return q.items.every(function (it, i) { return a.v[i] === it[1]; });
    }, function () { marks = 1; draw(); }, function () { q.items.forEach(function (it, i) { a.v[i] = it[1]; }); draw(); });
  }

  function qBins(q, a, body, act) {
    var chips = shuf(q.items.map(function (x, i) { return i; }), "bin-" + q.id);
    a.v = a.v || {};
    var sel = null, marks = null;
    function draw() {
      var prompt = (q.binsPrompt && String(q.binsPrompt).trim()) || "מיינו כל פריט אל הקבוצה המתאימה";
      var h = "<div class=\"lomda-binbank\"><span class=\"lbl\">" + esc(prompt) + "</span><div class=\"lomda-binchips\">";
      chips.forEach(function (i) {
        if (a.v[i] !== undefined) return;
        h += "<button type=\"button\" class=\"lomda-binchip" + (sel === i ? " is-sel" : "") + "\" draggable=\"true\" data-chip=\"" + i + "\">" + esc(q.items[i][0]) + "</button>";
      });
      h += "</div></div><div class=\"lomda-bins\">" + q.cats.map(function (c, ci) {
        var inside = chips.filter(function (i) { return a.v[i] === ci; });
        return "<div class=\"lomda-bin\" data-bin=\"" + ci + "\"><h4>" + esc(c) + "</h4><div class=\"lomda-binchips\">" +
          inside.map(function (i) {
            var m = marks ? (a.v[i] === q.items[i][1] ? " is-ok" : " is-bad") : "";
            return "<button type=\"button\" class=\"lomda-binchip is-in" + m + "\" data-chip=\"" + i + "\">" + esc(q.items[i][0]) + "</button>";
          }).join("") + "</div></div>";
      }).join("") + "</div><p class=\"lomda-sub\">אפשר גם ללחוץ על פריט ואחר כך על הקבוצה. לחיצה על פריט שכבר שובץ מחזירה אותו.</p>";
      body.innerHTML = h;
      function place(i, ci) {
        if (a.done) return;
        a.v[i] = ci; sel = null; marks = null; save(); draw();
      }
      body.querySelectorAll("[data-chip]").forEach(function (b) {
        b.onclick = function () {
          if (a.done) return;
          var i = +b.getAttribute("data-chip");
          if (a.v[i] !== undefined) { delete a.v[i]; sel = null; marks = null; save(); draw(); return; }
          sel = sel === i ? null : i; draw();
        };
        b.ondragstart = function (e) { e.dataTransfer.setData("text/plain", b.getAttribute("data-chip")); };
      });
      body.querySelectorAll("[data-bin]").forEach(function (bin) {
        bin.ondragover = function (e) { e.preventDefault(); bin.classList.add("is-over"); };
        bin.ondragleave = function () { bin.classList.remove("is-over"); };
        bin.ondrop = function (e) {
          e.preventDefault(); bin.classList.remove("is-over");
          place(+e.dataTransfer.getData("text/plain"), +bin.getAttribute("data-bin"));
        };
        bin.onclick = function (e) {
          if (e.target.closest("[data-chip]")) return;
          if (sel === null) return;
          place(sel, +bin.getAttribute("data-bin"));
        };
      });
    }
    draw();
    twoTry(q, a, act, function () {
      if (Object.keys(a.v).length < q.items.length) return null;
      return q.items.every(function (it, i) { return a.v[i] === it[1]; });
    }, function () { marks = 1; draw(); }, function () { q.items.forEach(function (it, i) { a.v[i] = it[1]; }); draw(); });
  }

  function qQuiz(q, a, body, act) {
    var item = q.quiz || {};
    if (item.type === "tf" || item.type === "mc" || item.type === "cloze" || item.type === "stage") {
      var fake = {
        id: q.id, k: item.type === "tf" ? "tf" : "mc",
        a: !!item.answer,
        opts: item.type === "tf" ? null : (item.choices || []).slice(),
        why: q.why, hint: item.hint
      };
      if (item.type !== "tf") {
        var correct = item.choices && item.choices[item.answer];
        fake.opts = (item.choices || []).slice();
        fake._correctText = correct;
      }
      if (item.type === "tf") return qMC(fake, a, body, act);
      var opts = shuf(fake.opts.map(function (x, i) { return i; }), "o-" + q.id);
      a.pick = a.done ? a.pick : null;
      body.innerHTML = "<div class=\"lomda-opts\">" + opts.map(function (orig, i) {
        return "<button type=\"button\" class=\"lomda-opt\" data-i=\"" + orig + "\"><span class=\"L\">" + "אבגד"[i] + "</span><span>" + esc(fake.opts[orig]) + "</span></button>";
      }).join("") + "</div>";
      var bs = body.querySelectorAll(".lomda-opt");
      function paint() {
        bs.forEach(function (b) {
          if (!a.done) return;
          b.disabled = true;
          var orig = +b.getAttribute("data-i");
          if (orig === item.answer) b.classList.add("is-right");
          else if (orig === a.pick) b.classList.add("is-wrong");
        });
      }
      paint();
      if (a.done) fb(a.sc > 0 ? "ok" : "bad", (a.sc > 0 ? "נכון." : "לא נכון.") + whyH(q));
      bs.forEach(function (b) {
        b.onclick = function () {
          if (a.done) return;
          a.pick = +b.getAttribute("data-i");
          finish(q, a, a.pick === item.answer ? 1 : 0);
          paint();
          fb(a.sc > 0 ? "ok" : "bad", (a.sc > 0 ? "נכון." : "לא נכון.") + whyH(q));
          act.innerHTML = "";
          unlock();
          var again = $("lomdaRetry");
          if (again) again.hidden = false;
        };
      });
      return;
    }
    body.innerHTML = "<p class=\"lomda-sub\">פתרו את התרגיל, ואז סמנו שסיימתם.</p>";
    if (!a.done) {
      act.innerHTML = "<button type=\"button\" class=\"lomda-check\" id=\"lomdaQuizDone\">סימנתי שסיימתי</button>";
      $("lomdaQuizDone").onclick = function () {
        finish(q, a, 1);
        act.innerHTML = "";
        unlock();
        fb("info", "אפשר להמשיך." + whyH(q));
      };
    } else fb("ok", "סומן." + whyH(q));
  }

  function qOrder(q, a, body, act) {
    a.o = a.o || shufNot(q.items.map(function (x, i) { return i; }), "or-" + q.id);
    var marks = null;
    function mv(p, d) {
      if (a.done) return;
      var t = p + d;
      if (t < 0 || t >= a.o.length) return;
      var x = a.o[p]; a.o[p] = a.o[t]; a.o[t] = x;
      marks = null; save(); draw();
    }
    function draw() {
      body.innerHTML = "<div class=\"lomda-order\">" + a.o.map(function (ix, p) {
        var m = marks ? (ix === p ? " is-ok" : " is-bad") : "";
        return "<div class=\"lomda-oitem" + m + "\"><span class=\"num\">" + (p + 1) + "</span><span class=\"t\">" + esc(q.items[ix]) + "</span>" +
          (a.done ? "" : "<span class=\"lomda-mv\"><button type=\"button\" data-u=\"" + p + "\" aria-label=\"למעלה\">▲</button><button type=\"button\" data-d=\"" + p + "\" aria-label=\"למטה\">▼</button></span>") +
          "</div>";
      }).join("") + "</div><p class=\"lomda-sub\">סדרו מלמעלה למטה. ▲ מעלה את השורה, ▼ מורידה.</p>";
      body.querySelectorAll("[data-u]").forEach(function (b) { b.onclick = function () { mv(+b.getAttribute("data-u"), -1); }; });
      body.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () { mv(+b.getAttribute("data-d"), 1); }; });
    }
    draw();
    twoTry(q, a, act, function () { return a.o.every(function (ix, p) { return ix === p; }); },
      function () { marks = 1; draw(); }, function () { a.o = q.items.map(function (x, i) { return i; }); draw(); });
  }

  function qFill(q, a, body, act) {
    body.innerHTML = "<div class=\"lomda-fill\"><span>" + esc(q.before) + "</span><input id=\"lomdaFin\" autocomplete=\"off\" value=\"" + esc(a.v || "") + "\"" + (a.done ? " disabled" : "") + "><span>" + esc(q.after || "") + "</span></div>";
    var inp = $("lomdaFin");
    function ok(v) {
      var n = nz(v).replace(/ /g, "");
      return q.alts.some(function (x) { return nz(x).replace(/ /g, "") === n; });
    }
    twoTry(q, a, act, function () { a.v = inp.value; if (!nz(a.v)) return null; return ok(a.v); },
      function () { inp.style.borderColor = a.done && a.sc > 0 ? "#166534" : (a.done ? "#9a3412" : ""); if (a.done) inp.disabled = true; },
      function () { inp.value = q.alts[0]; inp.disabled = true; inp.style.borderColor = "#166534"; });
    if (!a.done) inp.onkeydown = function (e) { if (e.key === "Enter" && $("lomdaChk")) $("lomdaChk").click(); };
  }

  function qOpen(q, a, body, act) {
    body.innerHTML = "<textarea id=\"lomdaTx\" placeholder=\"כתבו כאן את התשובה\"" + (a.done ? " disabled" : "") + ">" + esc(a.v || "") + "</textarea><div id=\"lomdaModel\"></div>";
    var tx = $("lomdaTx");
    if (!a.done) tx.oninput = function () { a.v = tx.value; save(); };
    function show() {
      var t = nz(a.v || "");
      var hits = (q.kw || []).map(function (g) { return g.some(function (k) { return t.indexOf(nz(k)) >= 0; }); });
      $("lomdaModel").innerHTML = (q.kw ? "<div class=\"lomda-kw\">" + q.kw.map(function (g, i) {
        return "<span class=\"" + (hits[i] ? "y" : "n") + "\">" + (hits[i] ? "✔ " : "○ ") + esc(g[0]) + "</span>";
      }).join("") + "</div>" : "") + "<div class=\"lomda-model\"><b>תשובה לדוגמה. </b>" + esc(q.model) + "</div>";
      fb("info", "השוו את מה שכתבתם להסבר." + whyH(q));
    }
    if (a.done) { show(); return; }
    act.innerHTML = "<button type=\"button\" class=\"lomda-check\" id=\"lomdaShw\">הצג תשובה לדוגמה</button>";
    $("lomdaShw").onclick = function () {
      a.v = tx.value;
      if (nz(a.v).length < 8) { fb("info", "כתבו קודם תשובה, לפחות משפט קצר."); return; }
      finish(q, a, 1);
      tx.disabled = true;
      act.innerHTML = "";
      unlock();
      var again = $("lomdaRetry");
      if (again) again.hidden = false;
      show();
    };
  }

  function renderSum() {
    var id = sugyaId();
    var u = unit();
    u.phase = "sum";
    var bad = missed(id);
    var h = "<article class=\"lomda-card\">" + crumb(null) + "<p class=\"lomda-q\">סיימתם את שאלות הסוגיה.</p>";
    if (!bad.length) h += "<p class=\"lomda-sub\">אפשר לעבור שוב עם «התחל מחדש», או לחזור לשאלה וללחוץ «נסו שוב».</p>";
    else {
      h += "<p class=\"lomda-sub\">אלה שאלות שכדאי לחזור עליהן. לחצו, ואז «נסו שוב».</p><ol class=\"lomda-miss\">" +
        bad.map(function (q) {
          var i = list(id).indexOf(q);
          return "<li><button type=\"button\" class=\"lomda-link\" data-i=\"" + i + "\">" + esc(q.q) + "</button></li>";
        }).join("") + "</ol>";
    }
    h += "<div class=\"lomda-nav\"><button type=\"button\" class=\"lomda-prev\" id=\"lomdaBack\">חזרה לשאלות</button></div></article>";
    $("sugyaLomda").innerHTML = h;
    $("lomdaBack").onclick = function () { u.phase = "q"; u.qi = 0; save(); renderLomda(); };
    $("sugyaLomda").querySelectorAll("[data-i]").forEach(function (b) {
      b.onclick = function () { u.phase = "q"; u.qi = +b.getAttribute("data-i"); save(); renderLomda(); };
    });
  }

  function renderLomda() {
    var root = $("sugyaLomda");
    if (!root) return;
    load();
    var id = sugyaId();
    var items = list(id);
    if (!items.length) {
      root.innerHTML = "<article class=\"lomda-card\"><p class=\"lomda-q\">אין שאלות לסוגיה הזו.</p></article>";
      return;
    }
    var u = unit();
    if (syncPlace(u, items)) save();
    if (u.phase === "sum") return renderSum();
    u.phase = "q";
    renderQ();
  }

  function currentQuestion() {
    load();
    var id = sugyaId();
    var items = list(id);
    var u = S.units && S.units[id];
    if (!u || u.phase === "sum" || !items.length) return null;
    var i = u.qi || 0;
    if (i < 0 || i >= items.length) return null;
    return items[i];
  }
  function invalidate(sid, qid) {
    load();
    var u = S.units && S.units[sid];
    if (!u || !u.ans || !u.ans[qid]) return;
    delete u.ans[qid];
    save();
  }
  function noteAdded(sid, qid) {
    load();
    var u = S.units && S.units[sid];
    if (!u || u.phase !== "sum") return;
    u.pendingId = qid;
    u.phase = "q";
    save();
  }

  document.addEventListener("keydown", function (e) {
    var root = $("sugyaLomda");
    var quizPane = $("sugyaQuiz");
    if (!root || root.hidden || (quizPane && quizPane.hidden)) return;
    var more = $("moreQuiz");
    if (more && more.contains(e.target)) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    var next = $("lomdaNext"), prev = $("lomdaPrev");
    if (e.key === "ArrowLeft" && next && !next.disabled) next.click();
    if (e.key === "ArrowRight" && prev && !prev.disabled) prev.click();
  });

  window.renderLomda = renderLomda;
  window.LOMDA = { render: renderLomda, load: load, list: list, current: currentQuestion, invalidate: invalidate, noteAdded: noteAdded };
})();
