/* בנק שאלות אחיד לסוגיה: שאלות המקור + מה שהמורה הוסיף, ערך, מחק או סידר.
   נשמר רק מה שהמורה שינה, לפי משתמש. שאלות שלא נגעו בהן נשארות בקובץ המקור,
   כדי שעדכון עתידי של הסוגיות עדיין יגיע. */
(function (root) {
  "use strict";
  var KEY = "kiddushin-lomda-edits-v1:";
  var STATE = { v: 1, sugyot: {} };
  var uiOpen = null;

  var KINDS = [
    ["mc", "רב־ברירה"],
    ["tf", "נכון / לא נכון"],
    ["open", "כתיבה"],
    ["order", "סידור"],
    ["match", "התאמה"],
    ["bank", "מחסן מילים"],
    ["table", "טבלת השלמה"],
    ["sort", "מיון"],
    ["bins", "גרירה לקבוצות"],
    ["fill", "השלמה"]
  ];
  var AREAS = [
    ["flow", "מהלך"],
    ["terms", "מושג"],
    ["reason", "נימוק"],
    ["end", "מסקנה"],
    ["apply", "יישום"]
  ];
  var KIND_LABEL = {};
  KINDS.forEach(function (row) { KIND_LABEL[row[0]] = row[1]; });
  KIND_LABEL.quiz = "תרגיל";

  function kindLabel(k) { return KIND_LABEL[k] || "שאלה"; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function uid() {
    return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }
  function userName() {
    try { if (typeof currentUsername === "function" && currentUsername()) return currentUsername(); } catch (e) {}
    return "_guest";
  }
  function storageKey() { return KEY + userName(); }
  function questionsBank() {
    if (typeof QUESTIONS !== "undefined" && QUESTIONS) return QUESTIONS;
    return root.QUESTIONS || {};
  }
  function sugyotBank() {
    if (typeof SUGYOT !== "undefined" && SUGYOT) return SUGYOT;
    return root.SUGYOT || {};
  }
  function isBlankCell(cell) {
    return !!(cell && typeof cell === "object" && !Array.isArray(cell) && Object.prototype.hasOwnProperty.call(cell, "blank"));
  }
  function plainHtml(html) {
    return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  function rowWords(html) {
    var text = plainHtml(html);
    return text ? text.split(" ") : [];
  }
  function safeDivine(text) {
    return String(text || "")
      .replace(/יְהוָה|יהוה/g, "ה'")
      .replace(/אֱלֹהֵיכֶם|אלהיכם|אלוהיכם/g, "א-להיכם")
      .replace(/אֱלֹהֶיךָ|אלהיך|אלוהיך|אֱלֹקֶיךָ/g, "א-להיך")
      .replace(/אֱלֹהָיו|אלהיו/g, "א-להיו")
      .replace(/אֱלֹהִים|אלהים|אלוהים|אֱלֹקִים/g, "א-להים");
  }
  function gemaraParts(sugya) {
    var sug = sugyotBank()[sugya];
    var rows = (sug && sug.rows) || [];
    return rows.map(function (row, i) {
      var words = rowWords(row && row.html);
      return {
        row: i,
        tag: (row && row.tag) || "חלק",
        words: words,
        text: words.join(" ")
      };
    });
  }
  function spanText(sugya, ref) {
    if (!ref) return "";
    var parts = gemaraParts(sugya);
    function one(item) {
      if (!item || item.row == null || !parts[item.row]) return "";
      var startRow = item.row;
      var endRow = item.endRow == null ? item.row : item.endRow;
      var start = item.start || 0;
      var end = item.end;
      var out = [];
      for (var r = startRow; r <= endRow; r++) {
        if (!parts[r]) return "";
        var words = parts[r].words;
        var from = r === startRow ? start : 0;
        var to = r === endRow ? (end == null ? words.length - 1 : end) : words.length - 1;
        if (from < 0 || to >= words.length || from > to) return "";
        out.push(words.slice(from, to + 1).join(" "));
      }
      return out.join(" ");
    }
    if (Array.isArray(ref.parts)) {
      var bits = ref.parts.map(one);
      if (bits.some(function (bit) { return !bit; })) return "";
      return safeDivine(bits.join(" "));
    }
    return safeDivine(one(ref));
  }
  function sameQuote(a, b) {
    function fold(s) {
      return String(s || "").replace(/[\u0591-\u05C7]/g, "").replace(/[^\u05D0-\u05EA]/g, "");
    }
    return fold(a) && fold(a) === fold(b);
  }
  function resolveSource(sugya, q) {
    var stored = q && q.source ? String(q.source) : "";
    if (!q || !q.sourceRef) return { text: stored, stale: false };
    var live = spanText(sugya, q.sourceRef);
    if (live && (!stored || sameQuote(live, stored))) return { text: live, stale: false };
    return { text: stored, stale: true };
  }

  function normalize(q, sugya, index) {
    if (!q || typeof q !== "object") return q;
    var out = clone(q);
    if (!out.id) out.id = String(sugya || "") + "-" + ((index || 0) + 1);
    if (!out.k && out.type) out.k = out.type;
    if ((out.why == null || out.why === "") && out.exp) out.why = out.exp;
    var resolved = resolveSource(sugya, out);
    if (resolved.text) out.source = resolved.text;
    out.sourceStale = !!resolved.stale;
    if (out.k === "table") {
      if (!Array.isArray(out.headers)) out.headers = [];
      if (!Array.isArray(out.rows)) out.rows = [];
      if (!Array.isArray(out.distractors)) out.distractors = Array.isArray(out.extra) ? out.extra.slice() : [];
    }
    return out;
  }
  function shipped(id) {
    var data = root.KIDDUSHIN_LOMDA || {};
    return (data[id] || []).map(function (q, i) { return normalize(q, id, i); });
  }
  function persist() {
    try { localStorage.setItem(storageKey(), JSON.stringify(STATE)); } catch (e) {}
  }
  function editOf(id) { return STATE.sugyot && STATE.sugyot[id]; }
  function ensure(id) {
    STATE.sugyot = STATE.sugyot || {};
    if (!STATE.sugyot[id]) {
      STATE.sugyot[id] = { hidden: [], overrides: {}, added: [], order: null, absorbed: [] };
    }
    var e = STATE.sugyot[id];
    e.hidden = Array.isArray(e.hidden) ? e.hidden : [];
    e.overrides = e.overrides && typeof e.overrides === "object" ? e.overrides : {};
    e.added = Array.isArray(e.added) ? e.added : [];
    e.absorbed = Array.isArray(e.absorbed) ? e.absorbed : [];
    if (e.order && !Array.isArray(e.order)) e.order = null;
    return e;
  }
  function prune(id) {
    var e = editOf(id);
    if (!e) return;
    var over = e.overrides && Object.keys(e.overrides).length;
    var dirty = (e.hidden && e.hidden.length) || (e.added && e.added.length) || over || (e.order && e.order.length) || (e.absorbed && e.absorbed.length);
    if (!dirty) delete STATE.sugyot[id];
  }
  function hasEdits(id) {
    var e = editOf(id);
    if (!e) return false;
    return !!((e.hidden && e.hidden.length) || (e.added && e.added.length) ||
      (e.overrides && Object.keys(e.overrides).length) || (e.order && e.order.length));
  }
  function legacyKey(item, index) {
    return (item && item.type || "") + "|" + (item && item.q || "") + "|" + index;
  }
  function isAbsorbed(sugya, item, index) {
    var e = editOf(sugya);
    if (!e || !e.absorbed) return false;
    return e.absorbed.indexOf(legacyKey(item, index)) >= 0;
  }
  function srcGemara(item) {
    return item && (!item.src || item.src === "gemara") && String(item.q || "").trim();
  }
  function passageOf(item) {
    if (!item) return null;
    if (Array.isArray(item.citeRows) && item.citeRows.length) return Math.min.apply(null, item.citeRows);
    if (typeof item.citeRow === "number") return item.citeRow;
    return null;
  }
  var FIN = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
  function nz(s) {
    return String(s || "").replace(/[\u0591-\u05C7]/g, "").replace(/[ךםןףץ]/g, function (c) { return FIN[c]; })
      .replace(/['"`׳״’“”.,:;!?()\-–—־]/g, " ").replace(/\s+/g, " ").trim();
  }
  function rowOfQuote(id, quote) {
    var rows = ((sugyotBank()[id] || {}).rows) || [];
    var q = nz(quote || "");
    if (!q) return 999;
    for (var i = 0; i < rows.length; i++) {
      var plain = nz(String(rows[i].html || "").replace(/<[^>]+>/g, " "));
      if (plain && (plain.indexOf(q) >= 0 || q.indexOf(plain) >= 0)) return i;
    }
    return 999;
  }
  function rowOfItem(sugya, item) {
    if (!item) return 999;
    if (item.k === "quiz" && typeof item.row === "number") return item.row;
    if (typeof item._row === "number") return item._row;
    return rowOfQuote(sugya, item.quote);
  }
  function answerSig(q) {
    if (!q) return "";
    var quiz = q.quiz || null;
    return JSON.stringify({
      k: q.k || q.type || "",
      q: q.q || "",
      a: q.a === undefined ? null : q.a,
      opts: q.opts || null,
      items: q.items || null,
      pairs: q.pairs || null,
      heads: q.heads || null,
      cats: q.cats || null,
      text: q.text || "",
      extra: q.extra || null,
      headers: q.headers || null,
      rows: q.rows || null,
      distractors: q.distractors || null,
      model: q.model || "",
      kw: q.kw || null,
      before: q.before || "",
      after: q.after || "",
      alts: q.alts || null,
      quizType: quiz ? quiz.type || "" : "",
      quizAnswer: quiz ? quiz.answer : null,
      quizChoices: quiz ? quiz.choices || null : null,
      quizItems: quiz ? quiz.items || null : null,
      quizPairs: quiz ? quiz.pairs || null : null,
      quizRows: quiz ? quiz.rows || null : null
    });
  }
  function fillDefaults(q) {
    if (q.k === "mc" && (!Array.isArray(q.opts) || !q.opts.length)) q.opts = ["", "", "", ""];
    if (q.k === "tf" && typeof q.a !== "boolean") q.a = true;
    if (q.k === "order" && (!Array.isArray(q.items) || q.items.length < 2)) q.items = ["", "", ""];
    if (q.k === "match") {
      if (!Array.isArray(q.heads) || q.heads.length < 2) q.heads = ["עמודה א", "עמודה ב"];
      if (!Array.isArray(q.pairs) || q.pairs.length < 2) q.pairs = [["", ""], ["", ""]];
    }
    if (q.k === "bank") {
      if (typeof q.text !== "string") q.text = "";
      if (!Array.isArray(q.extra)) q.extra = [];
    }
    if (q.k === "table") {
      if (!Array.isArray(q.headers) || !q.headers.length) q.headers = ["עמודה א", "עמודה ב", "עמודה ג"];
      if (!Array.isArray(q.rows) || !q.rows.length) {
        q.rows = [
          ["", { blank: "" }, ""],
          ["", { blank: "" }, ""]
        ];
      }
      if (!Array.isArray(q.distractors)) q.distractors = Array.isArray(q.extra) ? q.extra.slice() : [];
    }
    if (q.k === "sort" || q.k === "bins") {
      if (!Array.isArray(q.cats) || q.cats.length < 2) q.cats = ["קבוצה א", "קבוצה ב"];
      if (!Array.isArray(q.items) || !q.items.length) q.items = [["", 0], ["", 1]];
    }
    if (q.k === "open") {
      if (typeof q.model !== "string") q.model = "";
      if (!Array.isArray(q.kw)) q.kw = [];
    }
    if (q.k === "fill") {
      if (typeof q.before !== "string") q.before = "";
      if (typeof q.after !== "string") q.after = "";
      if (!Array.isArray(q.alts) || !q.alts.length) q.alts = [""];
    }
  }
  function blank(sugya, kind) {
    var q = {
      id: "tq-" + sugya + "-" + uid(),
      k: kind || "mc",
      area: "apply",
      q: "",
      why: "",
      quote: ""
    };
    fillDefaults(q);
    return q;
  }
  function fromLegacy(sugya, item, index) {
    var q = {
      id: "tq-" + sugya + "-" + index,
      k: "quiz",
      area: "apply",
      q: item.q || "",
      why: item.note || "",
      quote: "",
      hint: item.hint || ""
    };
    var row = passageOf(item);
    if (row != null) q._row = row;
    if (item.type === "mc" || item.type === "stage") {
      var choices = (item.choices || []).slice();
      var ans = item.answer | 0;
      if (ans > 0 && ans < choices.length) {
        var picked = choices.splice(ans, 1)[0];
        choices.unshift(picked);
      }
      q.k = "mc";
      q.opts = choices.length ? choices : ["", "", "", ""];
      if (item.type === "stage" && item.phrase && !q.quote) q.quote = item.phrase;
      return q;
    }
    if (item.type === "tf") { q.k = "tf"; q.a = !!item.answer; return q; }
    if (item.type === "order") { q.k = "order"; q.items = (item.items || []).slice(); return q; }
    if (item.type === "match") {
      q.k = "match";
      q.heads = [item.leftLabel || "מושג", item.rightLabel || "משמעות"];
      q.pairs = (item.pairs || []).map(function (p) { return [p.ar || p[0] || "", p.he || p[1] || ""]; });
      return q;
    }
    if (item.type === "typein") { q.k = "open"; q.model = item.answer || ""; q.kw = []; return q; }
    if (item.type === "cloze") {
      var correct = (item.choices || [])[item.answer | 0] || "";
      var sentence = item.sentence || "";
      q.k = "bank";
      q.text = sentence.indexOf("___") >= 0 ? sentence.replace("___", "[" + correct + "]") : (sentence + " [" + correct + "]");
      q.extra = (item.choices || []).filter(function (c, i) { return i !== (item.answer | 0) && String(c || "").trim(); });
      return q;
    }
    q.k = "quiz";
    q.quiz = clone(item);
    return q;
  }
  function saveQuestionBank() {
    if (typeof root.saveQuestionBankOnly === "function") root.saveQuestionBankOnly();
  }
  function absorb(id) {
    var bank = questionsBank();
    var all = bank[id];
    if (!Array.isArray(all) || !all.length) return false;
    var e = null;
    var taken = [];
    var newcomers = [];
    all.forEach(function (item, index) {
      if (!srcGemara(item)) return;
      var key = legacyKey(item, index);
      if (!e) e = ensure(id);
      if (e.absorbed.indexOf(key) >= 0) {
        taken.push(index);
        return;
      }
      var q = fromLegacy(id, item, index);
      var used = {};
      shipped(id).forEach(function (b) { if (b && b.id) used[b.id] = 1; });
      (e.added || []).forEach(function (b) { if (b && b.id) used[b.id] = 1; });
      if (used[q.id]) q.id = "tq-" + id + "-" + index + "-" + uid();
      e.added.push(q);
      e.absorbed.push(key);
      newcomers.push(q);
      taken.push(index);
    });
    if (!taken.length) return false;
    for (var i = taken.length - 1; i >= 0; i--) all.splice(taken[i], 1);
    if (!all.length) delete bank[id];
    if (newcomers.some(function (q) { return typeof q._row === "number"; }) && e && !e.order) {
      e.order = interleavedOrder(id, e);
    }
    saveQuestionBank();
    persist();
    return true;
  }
  function interleavedOrder(sugya, e) {
    var out = shipped(sugya).map(function (q) { return q; });
    (e.added || []).forEach(function (q) {
      var row = typeof q._row === "number" ? q._row : null;
      if (row == null) { out.push(q); return; }
      var at = out.length;
      for (var i = 0; i < out.length; i++) {
        var other = rowOfItem(sugya, out[i]);
        if (other !== 999 && other > row) { at = i; break; }
      }
      out.splice(at, 0, q);
    });
    return out.map(function (q) { return q.id; });
  }
  function absorbAll() {
    var bank = questionsBank();
    Object.keys(bank).forEach(absorb);
  }
  function loadForCurrentUser() {
    STATE = { v: 1, sugyot: {} };
    try {
      var raw = JSON.parse(localStorage.getItem(storageKey()) || "null");
      if (raw && raw.sugyot && typeof raw.sugyot === "object") {
        STATE = { v: 1, sugyot: raw.sugyot };
        Object.keys(STATE.sugyot).forEach(function (id) { ensure(id); });
      }
    } catch (e) { STATE = { v: 1, sugyot: {} }; }
    absorbAll();
  }
  function baseById(sugya) {
    var map = {};
    shipped(sugya).forEach(function (q) { if (q && q.id) map[q.id] = q; });
    return map;
  }
  function compose(id) {
    absorb(id);
    var base = shipped(id).filter(function (q) { return q && q.id; });
    var e = editOf(id);
    if (!e) return base.slice();
    var hidden = {};
    (e.hidden || []).forEach(function (hid) { hidden[hid] = 1; });
    var byId = {};
    base.forEach(function (q) { byId[q.id] = q; });
    Object.keys(e.overrides || {}).forEach(function (qid) {
      if (!byId[qid] || hidden[qid]) return;
      var over = e.overrides[qid];
      if (over && over.id === qid) byId[qid] = over;
    });
    (e.added || []).forEach(function (q) { if (q && q.id && !hidden[q.id]) byId[q.id] = q; });
    var baseIds = base.map(function (q) { return q.id; }).filter(function (qid) { return !hidden[qid] && byId[qid]; });
    var addedIds = (e.added || []).map(function (q) { return q && q.id; }).filter(function (qid) { return qid && byId[qid]; });
    var ids = [];
    var seen = {};
    function push(qid) {
      if (!qid || seen[qid] || hidden[qid] || !byId[qid]) return;
      ids.push(qid);
      seen[qid] = 1;
    }
    if (!e.order || !e.order.length) {
      baseIds.forEach(push);
      addedIds.forEach(push);
    } else {
      e.order.forEach(push);
      base.forEach(function (q, i) {
        if (seen[q.id] || hidden[q.id] || !byId[q.id]) return;
        var at = ids.length;
        var placed = false;
        for (var j = i - 1; j >= 0; j--) {
          var idx = ids.indexOf(base[j].id);
          if (idx >= 0) { at = idx + 1; placed = true; break; }
        }
        if (!placed) {
          for (var k = i + 1; k < base.length; k++) {
            var idx2 = ids.indexOf(base[k].id);
            if (idx2 >= 0) { at = idx2; break; }
          }
        }
        ids.splice(at, 0, q.id);
        seen[q.id] = 1;
      });
      addedIds.forEach(push);
    }
    return ids.map(function (qid, i) { return normalize(byId[qid], id, i); });
  }
  function writable(sugya, id) {
    var e = ensure(sugya);
    var added = null;
    (e.added || []).forEach(function (q) { if (q && q.id === id) added = q; });
    if (added) return added;
    if (e.overrides[id]) return e.overrides[id];
    var base = baseById(sugya)[id];
    if (!base) return null;
    e.overrides[id] = clone(base);
    return e.overrides[id];
  }
  function change(sugya, id, fn) {
    var cur = null;
    compose(sugya).forEach(function (q) { if (q.id === id) cur = q; });
    if (!cur) return;
    var before = answerSig(cur);
    var target = writable(sugya, id);
    if (!target) return;
    fn(target);
    if (answerSig(target) !== before && root.LOMDA && root.LOMDA.invalidate) root.LOMDA.invalidate(sugya, id);
    prune(sugya);
    persist();
  }
  function idsNow(sugya) { return compose(sugya).map(function (q) { return q.id; }); }
  function move(sugya, id, dir) {
    var ids = idsNow(sugya);
    var i = ids.indexOf(id);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    var tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
    ensure(sugya).order = ids;
    persist();
  }
  function reorder(sugya, fromId, toId) {
    var ids = idsNow(sugya);
    var from = ids.indexOf(fromId);
    var to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    var item = ids.splice(from, 1)[0];
    ids.splice(to, 0, item);
    ensure(sugya).order = ids;
    persist();
  }
  function insertNatural(sugya, qid) {
    var e = editOf(sugya);
    if (!e || !e.order) return;
    if (e.order.indexOf(qid) >= 0) return;
    var base = shipped(sugya);
    var bi = -1;
    for (var i = 0; i < base.length; i++) if (base[i] && base[i].id === qid) bi = i;
    if (bi < 0) { e.order.push(qid); return; }
    var at = e.order.length;
    var placed = false;
    for (var j = bi - 1; j >= 0; j--) {
      var idx = e.order.indexOf(base[j].id);
      if (idx >= 0) { at = idx + 1; placed = true; break; }
    }
    if (!placed) {
      for (var k = bi + 1; k < base.length; k++) {
        var idx2 = e.order.indexOf(base[k].id);
        if (idx2 >= 0) { at = idx2; break; }
      }
    }
    e.order.splice(at, 0, qid);
  }
  function remove(sugya, id) {
    var e = ensure(sugya);
    var wasAdded = (e.added || []).some(function (q) { return q && q.id === id; });
    if (wasAdded) e.added = e.added.filter(function (q) { return q && q.id !== id; });
    else if (e.hidden.indexOf(id) < 0) e.hidden.push(id);
    if (e.order) e.order = e.order.filter(function (x) { return x !== id; });
    if (uiOpen === id) uiOpen = null;
    prune(sugya);
    persist();
  }
  function restoreOne(sugya, id) {
    var e = ensure(sugya);
    e.hidden = e.hidden.filter(function (x) { return x !== id; });
    insertNatural(sugya, id);
    prune(sugya);
    persist();
  }
  function restoreDefaults(sugya) {
    var e = editOf(sugya);
    if (!e) return;
    var hidden = (e.hidden || []).slice();
    e.hidden = [];
    e.overrides = {};
    hidden.forEach(function (id) { insertNatural(sugya, id); });
    prune(sugya);
    persist();
  }
  function add(sugya, kind) {
    var e = ensure(sugya);
    var q = blank(sugya, kind || "mc");
    e.added.push(q);
    if (e.order) e.order.push(q.id);
    if (root.LOMDA && root.LOMDA.noteAdded) root.LOMDA.noteAdded(sugya, q.id);
    persist();
    return q.id;
  }
  function clearSugya(id) {
    if (STATE.sugyot) delete STATE.sugyot[id];
    if (uiOpen) uiOpen = null;
    persist();
  }
  function originOf(sugya, q) {
    var e = editOf(sugya);
    if (e && (e.added || []).some(function (item) { return item && item.id === q.id; })) return "added";
    if (e && e.overrides && e.overrides[q.id]) return "edited";
    return "shipped";
  }
  function setKind(q, kind) {
    q.k = kind;
    fillDefaults(q);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function field(label, value, onInput, area) {
    var wrap = el("label", "editor-field");
    wrap.appendChild(el("span", "", label));
    var input = document.createElement(area ? "textarea" : "input");
    if (!area) input.type = "text";
    input.value = value || "";
    input.addEventListener("input", function () { onInput(input.value); });
    wrap.appendChild(input);
    return wrap;
  }
  function commit(sugya, id, fn) {
    change(sugya, id, fn);
  }
  function lines(value) { return String(value || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean); }

  function formFor(sugya, q, rerender) {
    var box = el("div", "q-form");
    var kindRow = el("label", "editor-field");
    kindRow.appendChild(el("span", "", "סוג השאלה"));
    var kindSel = document.createElement("select");
    var options = KINDS.slice();
    if (q.k === "quiz" || q.quiz) options.push(["quiz", "תרגיל שמור"]);
    options.forEach(function (row) {
      var opt = document.createElement("option");
      opt.value = row[0];
      opt.textContent = row[1];
      kindSel.appendChild(opt);
    });
    kindSel.value = options.some(function (row) { return row[0] === q.k; }) ? q.k : "mc";
    kindSel.addEventListener("change", function () {
      commit(sugya, q.id, function (item) { setKind(item, kindSel.value); });
      uiOpen = q.id;
      rerender();
    });
    kindRow.appendChild(kindSel);
    box.appendChild(kindRow);

    var areaRow = el("label", "editor-field");
    areaRow.appendChild(el("span", "", "תחום"));
    var areaSel = document.createElement("select");
    AREAS.forEach(function (row) {
      var opt = document.createElement("option");
      opt.value = row[0];
      opt.textContent = row[1];
      areaSel.appendChild(opt);
    });
    areaSel.value = AREAS.some(function (row) { return row[0] === q.area; }) ? q.area : "apply";
    areaSel.addEventListener("change", function () {
      commit(sugya, q.id, function (item) { item.area = areaSel.value; });
    });
    areaRow.appendChild(areaSel);
    box.appendChild(areaRow);

    box.appendChild(passagePicker(sugya, q, rerender));
    box.appendChild(field("כותרת המקור (רשות)", q.sourceTitle, function (v) {
      commit(sugya, q.id, function (item) { item.sourceTitle = v; });
    }));
    box.appendChild(field("לשון המקור (רשות)", q.source, function (v) {
      commit(sugya, q.id, function (item) {
        item.source = v;
        item.sourceRef = null;
      });
    }, true));
    box.appendChild(field("לשון השאלה", q.q, function (v) {
      commit(sugya, q.id, function (item) {
        item.q = v;
        if (item.quiz) item.quiz.q = v;
      });
    }, true));
    box.appendChild(field("לשון הגמרא (רשות)", q.quote, function (v) {
      commit(sugya, q.id, function (item) { item.quote = v; });
    }, true));

    if (q.k === "mc") box.appendChild(mcEditor(sugya, q, rerender));
    else if (q.k === "tf") box.appendChild(tfEditor(sugya, q));
    else if (q.k === "order") box.appendChild(linesEditor(sugya, q, "הפריטים לפי הסדר הנכון — שורה לכל פריט", (q.items || []).join("\n"), function (item, v) {
      item.items = lines(v);
    }));
    else if (q.k === "match") box.appendChild(matchEditor(sugya, q, rerender));
    else if (q.k === "bank") box.appendChild(bankEditor(sugya, q));
    else if (q.k === "table") box.appendChild(tableEditor(sugya, q, rerender));
    else if (q.k === "sort" || q.k === "bins") box.appendChild(sortEditor(sugya, q, rerender));
    else if (q.k === "open") box.appendChild(openEditor(sugya, q));
    else if (q.k === "fill") box.appendChild(fillEditor(sugya, q));
    else if (q.k === "quiz") box.appendChild(el("p", "q-help", "סוג התרגיל נשמר כמו שהוא. אפשר לערוך את לשון השאלה ואת ההסבר בלי לאבד את שאר השדות."));

    box.appendChild(field("הסבר אחרי התשובה (רשות)", q.why, function (v) {
      commit(sugya, q.id, function (item) {
        item.why = v;
        if (item.quiz) item.quiz.note = v;
      });
    }, true));
    return box;
  }

  function passagePicker(sugya, q, rerender) {
    var wrap = el("div", "q-passage");
    wrap.appendChild(el("span", "edit-cap", "קטע מהגמרא של הסוגיה"));
    var parts = gemaraParts(sugya);
    if (!parts.length) {
      wrap.appendChild(el("p", "q-help", "אין חלוקה של לשון הגמרא בסוגיה הזו."));
      return wrap;
    }
    if (q.sourceStale) {
      wrap.appendChild(el("p", "q-passage-flag", "הקטע שנשמר כבר לא תואם את חלוקת הסוגיה. מוצג הנוסח השמור, ואפשר לבחור קטע מחדש."));
    }
    var sel = document.createElement("select");
    sel.setAttribute("aria-label", "חלק מהגמרא");
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "בחרו חלק מהסוגיה";
    sel.appendChild(blank);
    parts.forEach(function (part) {
      var opt = document.createElement("option");
      opt.value = String(part.row);
      var preview = part.text.length > 42 ? part.text.slice(0, 42) + "…" : part.text;
      opt.textContent = (part.row + 1) + ". " + part.tag + " — " + preview;
      sel.appendChild(opt);
    });
    var current = q.sourceRef && q.sourceRef.row != null ? String(q.sourceRef.row) : "";
    if (q.sourceRef && q.sourceRef.parts && q.sourceRef.parts[0]) current = String(q.sourceRef.parts[0].row);
    sel.value = current;
    wrap.appendChild(sel);

    var startSel = document.createElement("select");
    var endSel = document.createElement("select");
    startSel.setAttribute("aria-label", "מילה ראשונה");
    endSel.setAttribute("aria-label", "מילה אחרונה");
    var range = el("div", "q-passage-range");
    range.appendChild(el("span", "", "מתחילת המילה"));
    range.appendChild(startSel);
    range.appendChild(el("span", "", "עד המילה"));
    range.appendChild(endSel);
    wrap.appendChild(range);

    var preview = el("p", "q-passage-preview");
    preview.setAttribute("dir", "rtl");
    wrap.appendChild(preview);

    function fillRange() {
      var part = parts[Number(sel.value)];
      startSel.innerHTML = "";
      endSel.innerHTML = "";
      if (!part) {
        preview.textContent = "";
        range.hidden = true;
        return;
      }
      range.hidden = part.words.length < 8;
      part.words.forEach(function (word, i) {
        var a = document.createElement("option");
        a.value = String(i);
        a.textContent = (i + 1) + ". " + word;
        startSel.appendChild(a);
        var b = document.createElement("option");
        b.value = String(i);
        b.textContent = (i + 1) + ". " + word;
        endSel.appendChild(b);
      });
      var ref = q.sourceRef;
      if (ref && !ref.parts && ref.row === part.row) {
        startSel.value = String(ref.start || 0);
        endSel.value = String(ref.end == null ? part.words.length - 1 : ref.end);
      } else {
        startSel.value = "0";
        endSel.value = String(Math.max(0, part.words.length - 1));
      }
      showPreview();
    }
    function showPreview() {
      var part = parts[Number(sel.value)];
      if (!part) { preview.textContent = ""; return; }
      var start = Number(startSel.value || 0);
      var end = Number(endSel.value || 0);
      if (end < start) end = start;
      preview.textContent = safeDivine(part.words.slice(start, end + 1).join(" "));
    }
    sel.addEventListener("change", fillRange);
    startSel.addEventListener("change", showPreview);
    endSel.addEventListener("change", showPreview);
    fillRange();

    var apply = el("button", "edit-btn primary", "שבצו את הקטע כמקור");
    apply.type = "button";
    apply.addEventListener("click", function () {
      var part = parts[Number(sel.value)];
      if (!part) return;
      var start = Number(startSel.value || 0);
      var end = Number(endSel.value || 0);
      if (end < start) end = start;
      var text = safeDivine(part.words.slice(start, end + 1).join(" "));
      commit(sugya, q.id, function (item) {
        item.source = text;
        item.sourceTitle = part.tag || "גמרא";
        item.sourceRef = { row: part.row, start: start, endRow: part.row, end: end };
      });
      rerender();
    });
    wrap.appendChild(apply);
    return wrap;
  }

  function mcEditor(sugya, q, rerender) {
    var wrap = el("div", "");
    wrap.appendChild(el("span", "edit-cap", "האפשרות הראשונה היא הנכונה. «זו הנכונה» מעבירה שורה לראש."));
    var opts = (q.opts || []).slice();
    opts.forEach(function (text, i) {
      var line = el("div", "choice-row");
      var mark = el("button", "edit-btn" + (i === 0 ? " primary" : ""), i === 0 ? "נכונה" : "זו הנכונה");
      mark.type = "button";
      mark.disabled = i === 0;
      mark.addEventListener("click", function () {
        commit(sugya, q.id, function (item) {
          var next = (item.opts || []).slice();
          var picked = next.splice(i, 1)[0];
          next.unshift(picked);
          item.opts = next;
        });
        rerender();
      });
      var input = document.createElement("input");
      input.type = "text";
      input.value = text || "";
      input.placeholder = "תשובה " + (i + 1);
      input.addEventListener("input", function () {
        var value = input.value;
        commit(sugya, q.id, function (item) {
          if (!Array.isArray(item.opts)) item.opts = [];
          item.opts[i] = value;
        });
      });
      var del = el("button", "edit-btn danger", "הסר");
      del.type = "button";
      del.disabled = opts.length < 3;
      del.addEventListener("click", function () {
        commit(sugya, q.id, function (item) {
          item.opts = (item.opts || []).slice();
          item.opts.splice(i, 1);
        });
        rerender();
      });
      line.appendChild(mark);
      line.appendChild(input);
      line.appendChild(del);
      wrap.appendChild(line);
    });
    var addBtn = el("button", "edit-btn", "הוספת אפשרות");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.opts = (item.opts || []).slice();
        item.opts.push("");
      });
      rerender();
    });
    wrap.appendChild(addBtn);
    return wrap;
  }
  function tfEditor(sugya, q) {
    var wrap = el("div", "editor-field");
    wrap.appendChild(el("span", "", "התשובה הנכונה"));
    var row = el("div", "tf-row");
    [["true", "נכון"], ["false", "לא נכון"]].forEach(function (pair) {
      var lab = document.createElement("label");
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "tf-" + sugya + "-" + q.id;
      radio.checked = String(!!q.a) === pair[0];
      radio.addEventListener("change", function () {
        commit(sugya, q.id, function (item) { item.a = pair[0] === "true"; });
      });
      lab.appendChild(radio);
      lab.appendChild(document.createTextNode(" " + pair[1]));
      row.appendChild(lab);
    });
    wrap.appendChild(row);
    return wrap;
  }
  function linesEditor(sugya, q, label, value, apply) {
    return field(label, value, function (v) {
      commit(sugya, q.id, function (item) { apply(item, v); });
    }, true);
  }
  function matchEditor(sugya, q, rerender) {
    var wrap = el("div", "");
    var heads = q.heads || ["עמודה א", "עמודה ב"];
    var headRow = el("div", "pair-row");
    [0, 1].forEach(function (i) {
      var input = document.createElement("input");
      input.type = "text";
      input.value = heads[i] || "";
      input.placeholder = i === 0 ? "כותרת ימנית" : "כותרת שמאלית";
      input.addEventListener("input", function () {
        var value = input.value;
        commit(sugya, q.id, function (item) {
          item.heads = (item.heads || ["", ""]).slice();
          item.heads[i] = value;
        });
      });
      headRow.appendChild(input);
    });
    wrap.appendChild(el("span", "edit-cap", "כותרות העמודות"));
    wrap.appendChild(headRow);
    wrap.appendChild(el("span", "edit-cap", "זוגות תואמים"));
    (q.pairs || []).forEach(function (pair, i) {
      var row = el("div", "pair-row");
      [0, 1].forEach(function (side) {
        var input = document.createElement("input");
        input.type = "text";
        input.value = pair[side] || "";
        input.addEventListener("input", function () {
          var value = input.value;
          commit(sugya, q.id, function (item) {
            item.pairs = (item.pairs || []).map(function (p) { return p.slice(); });
            if (!item.pairs[i]) item.pairs[i] = ["", ""];
            item.pairs[i][side] = value;
          });
        });
        row.appendChild(input);
      });
      var del = el("button", "edit-btn danger", "הסר");
      del.type = "button";
      del.disabled = (q.pairs || []).length < 3;
      del.addEventListener("click", function () {
        commit(sugya, q.id, function (item) {
          item.pairs = (item.pairs || []).slice();
          item.pairs.splice(i, 1);
        });
        rerender();
      });
      row.appendChild(del);
      wrap.appendChild(row);
    });
    var addBtn = el("button", "edit-btn", "הוספת זוג");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.pairs = (item.pairs || []).slice();
        item.pairs.push(["", ""]);
      });
      rerender();
    });
    wrap.appendChild(addBtn);
    return wrap;
  }
  function bankEditor(sugya, q) {
    var wrap = el("div", "");
    wrap.appendChild(el("p", "q-help", "כתבו את המשפט, וסמנו כל תשובה בסוגריים מרובעים: בן עשרים [ולא נשא]."));
    wrap.appendChild(field("המשפט", q.text, function (v) {
      commit(sugya, q.id, function (item) { item.text = v; });
    }, true));
    wrap.appendChild(field("מילים מיותרות במחסן — שורה לכל מילה", (q.extra || []).join("\n"), function (v) {
      commit(sugya, q.id, function (item) { item.extra = lines(v); });
    }, true));
    return wrap;
  }
  function cellValue(cell) {
    if (isBlankCell(cell)) return String(cell.blank == null ? "" : cell.blank);
    return cell == null ? "" : String(cell);
  }
  function padRow(row, cols) {
    var next = Array.isArray(row) ? row.slice() : [];
    while (next.length < cols) next.push("");
    if (next.length > cols) next = next.slice(0, cols);
    return next;
  }
  function tableEditor(sugya, q, rerender) {
    var wrap = el("div", "");
    wrap.appendChild(el("p", "q-help", "תא רגיל מוצג כטקסט. סמנו «חסר» כדי שהתלמיד ישלים את התא מהמחסן."));
    var headers = (q.headers || []).slice();
    if (!headers.length) headers = ["עמודה א", "עמודה ב"];
    wrap.appendChild(el("span", "edit-cap", "כותרות העמודות"));
    var headRow = el("div", "table-edit-heads");
    headers.forEach(function (head, i) {
      var input = document.createElement("input");
      input.type = "text";
      input.value = head || "";
      input.placeholder = "כותרת " + (i + 1);
      input.addEventListener("input", function () {
        var value = input.value;
        commit(sugya, q.id, function (item) {
          item.headers = (item.headers || []).slice();
          item.headers[i] = value;
        });
      });
      headRow.appendChild(input);
    });
    wrap.appendChild(headRow);
    var headBtns = el("div", "table-edit-actions");
    var addCol = el("button", "edit-btn", "הוספת עמודה");
    addCol.type = "button";
    addCol.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.headers = (item.headers || []).slice();
        item.headers.push("");
        item.rows = (item.rows || []).map(function (row) { return padRow(row, item.headers.length); });
      });
      rerender();
    });
    var delCol = el("button", "edit-btn danger", "הסרת עמודה");
    delCol.type = "button";
    delCol.disabled = headers.length < 2;
    delCol.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.headers = (item.headers || []).slice();
        if (item.headers.length < 2) return;
        item.headers.pop();
        item.rows = (item.rows || []).map(function (row) { return padRow(row, item.headers.length); });
      });
      rerender();
    });
    headBtns.appendChild(addCol);
    headBtns.appendChild(delCol);
    wrap.appendChild(headBtns);

    wrap.appendChild(el("span", "edit-cap", "שורות הטבלה"));
    (q.rows || []).forEach(function (row, ri) {
      var line = el("div", "table-edit-row");
      line.style.gridTemplateColumns = "repeat(" + headers.length + ", minmax(7rem, 1fr)) auto";
      padRow(row, headers.length).forEach(function (cell, ci) {
        var box = el("div", "table-edit-cell");
        var input = document.createElement("input");
        input.type = "text";
        input.value = cellValue(cell);
        input.placeholder = isBlankCell(cell) ? "התשובה הנכונה" : "טקסט קבוע";
        input.addEventListener("input", function () {
          var value = input.value;
          commit(sugya, q.id, function (item) {
            item.headers = (item.headers || headers).slice();
            item.rows = (item.rows || []).map(function (r) { return padRow(r, item.headers.length); });
            if (!item.rows[ri]) item.rows[ri] = padRow([], item.headers.length);
            item.rows[ri][ci] = isBlankCell(item.rows[ri][ci]) ? { blank: value } : value;
          });
        });
        var lab = document.createElement("label");
        lab.className = "table-blank-toggle";
        var chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = isBlankCell(cell);
        chk.addEventListener("change", function () {
          var on = chk.checked;
          commit(sugya, q.id, function (item) {
            item.headers = (item.headers || headers).slice();
            item.rows = (item.rows || []).map(function (r) { return padRow(r, item.headers.length); });
            if (!item.rows[ri]) item.rows[ri] = padRow([], item.headers.length);
            var cur = item.rows[ri][ci];
            item.rows[ri][ci] = on ? { blank: cellValue(cur) } : cellValue(cur);
          });
          rerender();
        });
        lab.appendChild(chk);
        lab.appendChild(document.createTextNode(" חסר"));
        box.appendChild(input);
        box.appendChild(lab);
        line.appendChild(box);
      });
      var del = el("button", "edit-btn danger", "הסר");
      del.type = "button";
      del.disabled = (q.rows || []).length < 2;
      del.addEventListener("click", function () {
        commit(sugya, q.id, function (item) {
          item.rows = (item.rows || []).slice();
          item.rows.splice(ri, 1);
        });
        rerender();
      });
      line.appendChild(del);
      wrap.appendChild(line);
    });
    var addRow = el("button", "edit-btn", "הוספת שורה");
    addRow.type = "button";
    addRow.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.headers = (item.headers || headers).slice();
        item.rows = (item.rows || []).slice();
        item.rows.push(padRow([], item.headers.length));
      });
      rerender();
    });
    wrap.appendChild(addRow);
    wrap.appendChild(field("מסיחים במחסן — שורה לכל מסיח (רשות)", (q.distractors || []).join("\n"), function (v) {
      commit(sugya, q.id, function (item) { item.distractors = lines(v); });
    }, true));
    return wrap;
  }
  function sortEditor(sugya, q, rerender) {
    var wrap = el("div", "");
    if (q.k === "bins") {
      wrap.appendChild(field("הוראת המיון (רשות)", q.binsPrompt, function (v) {
        commit(sugya, q.id, function (item) { item.binsPrompt = v; });
      }));
    }
    var catsField = field("הקבוצות — שורה לכל קבוצה", (q.cats || []).join("\n"), function (v) {
      commit(sugya, q.id, function (item) {
        var cats = lines(v);
        if (cats.length >= 2) item.cats = cats;
        (item.items || []).forEach(function (row) {
          if (row[1] >= (item.cats || []).length) row[1] = 0;
        });
      });
    }, true);
    catsField.querySelector("textarea").addEventListener("change", function () { rerender(); });
    wrap.appendChild(catsField);
    wrap.appendChild(el("span", "edit-cap", "כל פריט, והקבוצה שלו"));
    var cats = q.cats || ["קבוצה א", "קבוצה ב"];
    (q.items || []).forEach(function (row, i) {
      var line = el("div", "pair-row");
      var input = document.createElement("input");
      input.type = "text";
      input.value = row[0] || "";
      input.addEventListener("input", function () {
        var value = input.value;
        commit(sugya, q.id, function (item) {
          item.items = (item.items || []).map(function (r) { return r.slice(); });
          item.items[i][0] = value;
        });
      });
      var sel = document.createElement("select");
      cats.forEach(function (cat, ci) {
        var opt = document.createElement("option");
        opt.value = String(ci);
        opt.textContent = cat;
        sel.appendChild(opt);
      });
      sel.value = String(row[1] || 0);
      sel.addEventListener("change", function () {
        commit(sugya, q.id, function (item) {
          item.items = (item.items || []).map(function (r) { return r.slice(); });
          item.items[i][1] = parseInt(sel.value, 10) || 0;
        });
      });
      var del = el("button", "edit-btn danger", "הסר");
      del.type = "button";
      del.addEventListener("click", function () {
        commit(sugya, q.id, function (item) {
          item.items = (item.items || []).slice();
          item.items.splice(i, 1);
        });
        rerender();
      });
      line.appendChild(input);
      line.appendChild(sel);
      line.appendChild(del);
      wrap.appendChild(line);
    });
    var addBtn = el("button", "edit-btn", "הוספת פריט");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      commit(sugya, q.id, function (item) {
        item.items = (item.items || []).slice();
        item.items.push(["", 0]);
      });
      rerender();
    });
    wrap.appendChild(addBtn);
    return wrap;
  }
  function openEditor(sugya, q) {
    var wrap = el("div", "");
    wrap.appendChild(field("תשובה לדוגמה", q.model, function (v) {
      commit(sugya, q.id, function (item) { item.model = v; });
    }, true));
    var kw = (q.kw || []).map(function (group) { return (group || []).join(" | "); }).join("\n");
    wrap.appendChild(field("מילות מפתח — שורה לקבוצה, מילים נרדפות מופרדות ב־|", kw, function (v) {
      commit(sugya, q.id, function (item) {
        item.kw = String(v || "").split("\n").map(function (line) {
          return line.split("|").map(function (s) { return s.trim(); }).filter(Boolean);
        }).filter(function (group) { return group.length; });
      });
    }, true));
    return wrap;
  }
  function fillEditor(sugya, q) {
    var wrap = el("div", "");
    wrap.appendChild(field("לפני החסר", q.before, function (v) {
      commit(sugya, q.id, function (item) { item.before = v; });
    }, false));
    wrap.appendChild(field("אחרי החסר", q.after, function (v) {
      commit(sugya, q.id, function (item) { item.after = v; });
    }, false));
    wrap.appendChild(field("תשובות שמתקבלות — שורה לכל ניסוח", (q.alts || []).join("\n"), function (v) {
      commit(sugya, q.id, function (item) { item.alts = lines(v); });
    }, true));
    return wrap;
  }

  function preview(q) {
    var text = String(q.q || "").replace(/\s+/g, " ").trim();
    if (!text) return "שאלה בלי לשון";
    return text.length > 88 ? text.slice(0, 88) + "…" : text;
  }
  function badge(origin) {
    if (origin === "added") return ["נוספה", "is-added"];
    if (origin === "edited") return ["נערכה", "is-edited"];
    return ["מקור", "is-shipped"];
  }

  function renderManager(host, opts) {
    opts = opts || {};
    var sugya = opts.sugyaId;
    var focusId = opts.focusId;
    var focused = focusId != null;
    host.innerHTML = "";
    if (!sugya) return;
    var items = compose(sugya);
    var rerender = function () { renderManager(host, opts); };

    if (focused) {
      host.appendChild(el("p", "hint q-help", focusId
        ? "עריכת השאלה שמוצגת עכשיו."
        : "במסך הזה אין שאלה פתוחה. חזרו לשאלה, או פתחו את «הוספת שאלות»."));
      if (!focusId) return;
      var one = null;
      items.forEach(function (q) { if (q.id === focusId) one = q; });
      if (!one) {
        host.appendChild(el("p", "editor-empty", "השאלה שמוצגת כבר לא ברשימה."));
        return;
      }
      host.appendChild(card(sugya, one, 0, items.length, true, true, rerender));
      return;
    }

    host.appendChild(el("p", "hint q-help", "כל שאלות הסוגיה, לפי הסדר שהתלמידים רואים. לחצו על שאלה כדי לערוך. שאלה חדשה נוספת לרשימה ומופיעה מיד."));
    var bar = el("div", "edit-add-row");
    var typeSel = document.createElement("select");
    typeSel.setAttribute("aria-label", "סוג השאלה החדשה");
    KINDS.forEach(function (row) {
      var opt = document.createElement("option");
      opt.value = row[0];
      opt.textContent = row[1];
      typeSel.appendChild(opt);
    });
    var addBtn = el("button", "edit-btn primary", "שאלה חדשה");
    addBtn.type = "button";
    addBtn.addEventListener("click", function () {
      var id = add(sugya, typeSel.value);
      uiOpen = id;
      rerender();
      var opened = host.querySelector(".q-row.is-open");
      if (opened && opened.scrollIntoView) opened.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    bar.appendChild(typeSel);
    bar.appendChild(addBtn);
    var e = editOf(sugya);
    if (e && ((e.hidden && e.hidden.length) || (e.overrides && Object.keys(e.overrides).length))) {
      var back = el("button", "edit-btn", "החזרת שאלות המקור");
      back.type = "button";
      back.addEventListener("click", function () {
        if (!confirm("להחזיר את שאלות המקור של הסוגיה? שאלות שהוספתם יישארו.")) return;
        restoreDefaults(sugya);
        rerender();
      });
      bar.appendChild(back);
    }
    host.appendChild(bar);

    if (!items.length) host.appendChild(el("p", "editor-empty", "אין שאלות בסוגיה הזו. בחרו סוג ולחצו שאלה חדשה."));
    var list = el("div", "q-manage");
    items.forEach(function (q, i) {
      list.appendChild(card(sugya, q, i, items.length, uiOpen === q.id, false, rerender));
    });
    host.appendChild(list);

    var hidden = (e && e.hidden) || [];
    if (hidden.length) {
      var removed = el("div", "q-removed");
      removed.appendChild(el("p", "q-help", "שאלות מקור שהוסרו"));
      hidden.forEach(function (id) {
        var base = baseById(sugya)[id];
        var row = el("div", "q-row is-removed");
        row.appendChild(el("span", "q-text", base ? preview(base) : id));
        var restore = el("button", "edit-btn", "שחזור");
        restore.type = "button";
        restore.addEventListener("click", function () {
          restoreOne(sugya, id);
          rerender();
        });
        row.appendChild(restore);
        removed.appendChild(row);
      });
      host.appendChild(removed);
    }
  }

  function card(sugya, q, index, total, open, alone, rerender) {
    var origin = originOf(sugya, q);
    var mark = badge(origin);
    var row = el("div", "q-row" + (open ? " is-open" : "") + (alone ? " is-alone" : ""));
    row.dataset.qid = q.id;
    if (!alone) {
      var handle = el("button", "q-handle", "⋮⋮");
      handle.type = "button";
      handle.title = "גרירה לשינוי סדר";
      handle.draggable = true;
      handle.addEventListener("dragstart", function (event) {
        row.classList.add("is-dragging");
        event.dataTransfer.setData("text/plain", q.id);
        event.dataTransfer.effectAllowed = "move";
      });
      handle.addEventListener("dragend", function () { row.classList.remove("is-dragging"); });
      row.appendChild(handle);
      row.addEventListener("dragover", function (event) {
        event.preventDefault();
        row.classList.add("is-drop");
      });
      row.addEventListener("dragleave", function () { row.classList.remove("is-drop"); });
      row.addEventListener("drop", function (event) {
        event.preventDefault();
        row.classList.remove("is-drop");
        var from = event.dataTransfer.getData("text/plain");
        if (!from || from === q.id) return;
        reorder(sugya, from, q.id);
        rerender();
      });
    }
    var main = el("button", "q-main", "");
    main.type = "button";
    main.appendChild(el("span", "q-num", String(index + 1)));
    main.appendChild(el("span", "q-kind", kindLabel(q.k)));
    var b = el("span", "q-badge " + mark[1], mark[0]);
    main.appendChild(b);
    main.appendChild(el("span", "q-text", preview(q)));
    main.setAttribute("aria-expanded", open ? "true" : "false");
    if (!alone) {
      main.addEventListener("click", function () {
        uiOpen = open ? null : q.id;
        rerender();
      });
    }
    row.appendChild(main);
    var actions = el("div", "q-actions");
    if (!alone) {
      var up = el("button", "edit-btn", "למעלה");
      up.type = "button";
      up.disabled = index === 0;
      up.addEventListener("click", function () { move(sugya, q.id, -1); rerender(); });
      var down = el("button", "edit-btn", "למטה");
      down.type = "button";
      down.disabled = index === total - 1;
      down.addEventListener("click", function () { move(sugya, q.id, 1); rerender(); });
      actions.appendChild(up);
      actions.appendChild(down);
    }
    var del = el("button", "edit-btn danger", "מחק");
    del.type = "button";
    del.addEventListener("click", function () {
      var name = preview(q);
      if (!confirm("למחוק את השאלה?\n" + name)) return;
      remove(sugya, q.id);
      rerender();
    });
    actions.appendChild(del);
    row.appendChild(actions);
    if (open) row.appendChild(formFor(sugya, q, rerender));
    return row;
  }

  root.LomdaBank = {
    compose: compose,
    loadForCurrentUser: loadForCurrentUser,
    renderManager: renderManager,
    hasEdits: hasEdits,
    count: function (id) { return compose(id).length; },
    clearSugya: clearSugya,
    isAbsorbed: isAbsorbed,
    answerSig: answerSig,
    add: add,
    change: change,
    move: move,
    reorder: reorder,
    remove: remove,
    normalize: normalize,
    gemaraParts: gemaraParts,
    resolveSource: resolveSource
  };
})(typeof window !== "undefined" ? window : globalThis);
