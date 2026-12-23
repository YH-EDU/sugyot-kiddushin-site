(function (global) {
  var GH = { owner: "YH-EDU", repo: "sugyot-kiddushin-site", branch: "main" };
  var SUGYA_LETTERS = {
    a: "א", b: "ב", c: "ג", d: "ד", e: "ה", f: "ו", g: "ז",
    h: "ח", i: "ט", j: "י", k: "יא", l: "יב", m: "יג"
  };
  var TOKEN_KEY = "kiddushin-gh-token";

  function token() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; }
  }
  function setToken(value) {
    try {
      if (value) localStorage.setItem(TOKEN_KEY, value.trim());
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }
  function canSave() { return !!token(); }
  function sugyaName(sugyaId) {
    return "סוגיא " + (SUGYA_LETTERS[sugyaId] || String(sugyaId || ""));
  }
  function apiUrl(path) {
    return "https://api.github.com/repos/" + GH.owner + "/" + GH.repo + "/contents/" +
      String(path).split("/").map(encodeURIComponent).join("/");
  }
  function headers() {
    return {
      Authorization: "Bearer " + token(),
      Accept: "application/vnd.github+json"
    };
  }
  function bytesToBase64(buffer) {
    var bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer;
    var out = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(out);
  }
  function textToBase64(text) {
    return bytesToBase64(new TextEncoder().encode(text));
  }
  function getJson(path) {
    return fetch(apiUrl(path) + "?ref=" + GH.branch, { headers: headers() }).then(function (res) {
      if (res.status === 404) return { exists: false, sha: "", json: null, raw: null };
      if (!res.ok) throw new Error("github-get");
      return res.json().then(function (data) {
        var raw = "";
        if (data.encoding === "base64") {
          var bin = atob(data.content.replace(/\n/g, ""));
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          raw = new TextDecoder("utf-8").decode(bytes);
        }
        var json = null;
        try { json = raw ? JSON.parse(raw) : null; } catch (e) { json = null; }
        return { exists: true, sha: data.sha, json: json, raw: raw };
      });
    });
  }
  function putFile(path, contentBase64, message, sha) {
    var body = { message: message, content: contentBase64, branch: GH.branch };
    if (sha) body.sha = sha;
    return fetch(apiUrl(path), {
      method: "PUT",
      headers: Object.assign({ "Content-Type": "application/json" }, headers()),
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) return res.json().then(function (err) { throw new Error((err && err.message) || "github-put"); });
      return res.json();
    });
  }
  function deleteFile(path, message) {
    return fetch(apiUrl(path) + "?ref=" + GH.branch, { headers: headers() }).then(function (res) {
      if (res.status === 404) return;
      if (!res.ok) throw new Error("github-get");
      return res.json().then(function (data) {
        return fetch(apiUrl(path), {
          method: "DELETE",
          headers: Object.assign({ "Content-Type": "application/json" }, headers()),
          body: JSON.stringify({ message: message, sha: data.sha, branch: GH.branch })
        });
      });
    });
  }
  function loadRegistry() {
    return getJson("חומרים/רישום.json").then(function (info) {
      var items = (info.json && info.json.items) || [];
      return { sha: info.sha, items: items };
    });
  }
  function saveRegistry(items, sha, message) {
    return putFile("חומרים/רישום.json", textToBase64(JSON.stringify({ items: items }, null, 2)), message, sha);
  }
  function safeName(name) {
    return String(name || "קובץ").replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 80) || "קובץ";
  }

  function isZipName(ext, file) {
    return ext === "zip" || String((file && file.type) || "").indexOf("zip") !== -1;
  }
  function isHtmlName(ext, file) {
    return ext === "html" || ext === "htm" || String((file && file.type) || "") === "text/html";
  }
  function safeZipPath(rel) {
    rel = String(rel || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!rel || rel.indexOf("..") !== -1 || /(^|\/)(__MACOSX|\.)/.test(rel)) return "";
    return rel;
  }
  function pickIndexHtml(names) {
    var lower = names.map(function (n) { return n.toLowerCase(); });
    var exact = ["index.html", "index.htm"];
    for (var i = 0; i < exact.length; i++) {
      var at = lower.indexOf(exact[i]);
      if (at >= 0) return names[at];
    }
    var nested = names.filter(function (n) { return /\/index\.html?$/i.test(n); }).sort(function (a, b) { return a.length - b.length; });
    if (nested.length) return nested[0];
    var htmls = names.filter(function (n) { return /\.html?$/i.test(n); });
    return htmls[0] || "";
  }
  function unpackZipToRepo(folder, file) {
    if (!global.JSZip) return Promise.reject(new Error("jszip"));
    return global.JSZip.loadAsync(file).then(function (zip) {
      var names = [];
      var pending = [];
      zip.forEach(function (rel, entry) {
        if (entry.dir) return;
        var clean = safeZipPath(rel);
        if (!clean) return;
        names.push(clean);
        pending.push(entry.async("arraybuffer").then(function (buf) {
          return putFile(folder + "/" + clean, bytesToBase64(buf), "לומדה: " + clean);
        }));
      });
      if (!names.length) return Promise.reject(new Error("empty-zip"));
      return Promise.all(pending).then(function () { return pickIndexHtml(names) || names[0]; });
    });
  }
  function deleteTree(rel, message) {
    return fetch(apiUrl(rel) + "?ref=" + GH.branch, { headers: headers() }).then(function (res) {
      if (res.status === 404) return;
      if (!res.ok) throw new Error("github-get");
      return res.json().then(function (data) {
        if (Array.isArray(data)) {
          return data.reduce(function (chain, item) {
            return chain.then(function () {
              if (item.type === "dir") return deleteTree(rel + "/" + item.name, message);
              return deleteFile(rel + "/" + item.name, message || "מחיקה");
            });
          }, Promise.resolve());
        }
        return deleteFile(rel, message || "מחיקה");
      });
    });
  }

  function pdfPages(file) {
    if (!global.pdfjsLib) return Promise.resolve([]);
    return file.arrayBuffer().then(function (buf) {
      return global.pdfjsLib.getDocument({ data: buf }).promise.then(function (doc) {
        var jobs = [];
        var count = Math.min(doc.numPages, 20);
        for (var i = 1; i <= count; i++) jobs.push(renderPdfPage(doc, i));
        return Promise.all(jobs);
      });
    }).catch(function () { return []; });
  }
  function renderPdfPage(doc, num) {
    return doc.getPage(num).then(function (page) {
      var viewport = page.getViewport({ scale: 1.6 });
      var canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      return page.render({ canvasContext: canvas.getContext("2d"), viewport: viewport }).promise.then(function () {
        return canvasToJpeg(canvas);
      });
    });
  }
  function canvasToJpeg(canvas) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        if (!blob) return resolve(null);
        blob.arrayBuffer().then(resolve);
      }, "image/jpeg", 0.86);
    });
  }

  function uploadFile(sugyaId, role, file, opts) {
    if (!canSave()) return Promise.reject(new Error("no-token"));
    if (file.size > 90 * 1024 * 1024) return Promise.reject(new Error("too-big"));
    var name = safeName(file.name);
    var ext = name.toLowerCase().replace(/^.*\./, "");
    var isVideo = /^(mp4|webm|mov|m4v)$/.test(ext) || (file.type || "").indexOf("video/") === 0;
    var isPdf = ext === "pdf" || (file.type || "").indexOf("pdf") !== -1;
    var isImage = /^(png|jpg|jpeg|webp|gif)$/.test(ext) || (file.type || "").indexOf("image/") === 0;
    opts = opts || {};
    var asLomda = opts.kind === "לומדה" || opts.type === "lomda";
    var folderRole = asLomda ? "לומדות" : (isVideo ? "סרטונים" : (role === "מבחנים" ? "מבחנים" : "עזרים"));
    var stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
    var place = sugyaName(sugyaId);
    var folder = "חומרים/" + place + "/" + folderRole + "/" + stamp + "-" + name.replace(/\.[^.]+$/, "");
    var kind = asLomda ? "lomda" : (isVideo ? "video" : (isPdf || isImage ? "pages" : "file"));
    showProgress("שומר באתר: " + name);
    var libs = Promise.resolve();
    if (asLomda && isZipName(ext, file) && !global.JSZip && global.YHLibs && YHLibs.zip) {
      libs = YHLibs.zip().catch(function () {});
    } else if (!asLomda && isPdf && !global.pdfjsLib && global.YHLibs && YHLibs.pdf) {
      libs = YHLibs.pdf().catch(function () {});
    }
    return libs.then(function () {
    var pack = (asLomda && isZipName(ext, file) && global.JSZip)
      ? unpackZipToRepo(folder, file).then(function (entry) { return { pages: [], file: entry || name }; })
      : file.arrayBuffer().then(function (buf) {
        return putFile(folder + "/" + name, bytesToBase64(buf), "הוספת " + name + " ל" + place).then(function () {
          var pages = [];
          var next = Promise.resolve();
          if (!asLomda && isImage) pages = [name];
          if (!asLomda && isPdf) {
            next = pdfPages(file).then(function (images) {
              var jobs = images.filter(Boolean).map(function (bytes, i) {
                var pageName = "p" + String(i + 1).padStart(2, "0") + ".jpg";
                pages.push(pageName);
                return putFile(folder + "/" + pageName, bytesToBase64(bytes), "דף " + (i + 1) + " מתוך " + name);
              });
              return Promise.all(jobs);
            });
          }
          return next.then(function () { return { pages: pages, file: name }; });
        });
      });
    return pack.then(function (out) {
          var meta = {
            id: stamp + "-" + name.replace(/\.[^.]+$/, ""),
            name: name,
            role: folderRole,
            type: kind,
            pages: out.pages,
            file: out.file,
            path: folder,
            sugya: sugyaId
          };
          return putFile(folder + "/meta.json", textToBase64(JSON.stringify(meta, null, 2)), "רישום " + name).then(function () {
            return loadRegistry().then(function (reg) {
              var items = reg.items.filter(function (row) { return row.id !== meta.id; });
              items.push(publicItem(meta));
              return saveRegistry(items, reg.sha, "עדכון רישום חומרים").then(function () { return publicItem(meta); });
            });
          });
    });
    });
  }

  function publicItem(meta) {
    var rel = meta.path;
    return {
      id: meta.id,
      name: meta.name,
      role: meta.role,
      type: meta.type,
      pages: (meta.pages || []).map(function (p) { return "/" + rel + "/" + p; }),
      file: meta.file ? "/" + rel + "/" + meta.file : "",
      path: rel,
      sugya: meta.sugya || "",
      youtubeId: meta.youtubeId || "",
      url: meta.url || "",
      vertical: !!meta.vertical,
      poster: meta.poster ? "/" + rel + "/" + meta.poster : ""
    };
  }

  function addYoutube(sugyaId, vid, title) {
    if (!canSave()) return Promise.reject(new Error("no-token"));
    var item = {
      id: "yt-" + vid + "-" + sugyaId,
      name: title || "סרטון יוטיוב",
      role: "youtube",
      type: "youtube",
      youtubeId: vid,
      url: "https://www.youtube.com/watch?v=" + vid,
      sugya: sugyaId
    };
    var place = sugyaName(sugyaId);
    var linksPath = "חומרים/" + place + "/קישורים.json";
    return getJson(linksPath).then(function (info) {
      var links = (info.json || []).filter(function (row) { return row.youtubeId !== vid; });
      links.push(item);
      return putFile(linksPath, textToBase64(JSON.stringify(links, null, 2)), "קישור יוטיוב ל" + place, info.sha);
    }).then(function () {
      return loadRegistry().then(function (reg) {
        var items = reg.items.filter(function (row) {
          return row.youtubeId !== vid || row.sugya !== sugyaId;
        });
        items.push(item);
        return saveRegistry(items, reg.sha, "רישום קישור יוטיוב").then(function () { return item; });
      });
    });
  }

  function addUrlItem(sugyaId, url, title, type) {
    if (!canSave()) return Promise.reject(new Error("no-token"));
    type = type === "lomda" ? "lomda" : "link";
    var item = {
      id: type + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      name: title || (type === "lomda" ? "לומדה" : "קישור"),
      role: type === "lomda" ? "לומדות" : "עזרים",
      type: type,
      url: url,
      sugya: sugyaId
    };
    var place = sugyaName(sugyaId);
    var linksPath = "חומרים/" + place + "/קישורים.json";
    return getJson(linksPath).then(function (info) {
      var links = (info.json || []).filter(function (row) { return !(row.url === url && row.type === type); });
      links.push(item);
      return putFile(linksPath, textToBase64(JSON.stringify(links, null, 2)), (type === "lomda" ? "לומדה" : "קישור לאתר") + " ל" + place, info.sha);
    }).then(function () {
      return loadRegistry().then(function (reg) {
        var items = reg.items.filter(function (row) { return row.id !== item.id; });
        items.push(item);
        return saveRegistry(items, reg.sha, "רישום " + (type === "lomda" ? "לומדה" : "קישור")).then(function () { return item; });
      });
    });
  }


  function removeItem(row) {
    if (!canSave()) return Promise.reject(new Error("no-token"));
    var jobs = [];
    if (row.youtubeId || ((row.type === "link" || row.type === "lomda") && row.url && !row.path)) {
      var place = sugyaName(row.sugya || "a");
      var linksPath = "חומרים/" + place + "/קישורים.json";
      jobs.push(getJson(linksPath).then(function (info) {
        var links = (info.json || []).filter(function (x) { return x.id !== row.id && !(row.youtubeId && x.youtubeId === row.youtubeId); });
        return putFile(linksPath, textToBase64(JSON.stringify(links, null, 2)), "מחיקת קישור", info.sha);
      }));
    } else if (row.path) {
      jobs.push(deleteTree(row.path.replace(/^\//, ""), "מחיקת חומר"));
    }
    return Promise.all(jobs).then(function () {
      return loadRegistry().then(function (reg) {
        var items = reg.items.filter(function (x) { return x.id !== row.id; });
        return saveRegistry(items, reg.sha, "עדכון רישום אחרי מחיקה");
      });
    });
  }

  function showProgress(text) {
    if (typeof global.showToast === "function") global.showToast(text);
  }

  function fetchSiteJson() {
    return fetch("חומרים/רישום.json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("registry");
      return res.json();
    }).then(function (data) { return data.items || []; }).catch(function () { return []; });
  }


  // תרגומי מילון משותפים: מפתח = אותיות המילה/הביטוי בלי ניקוד, ערך = תרגום.
  var GLOSS_PATH = "data/gloss-overrides.json";
  function glossKey(surface) { return String(surface || "").replace(/[^\u05D0-\u05EA ]/g, "").replace(/\s+/g, " ").trim(); }
  function loadGlossOverrides() {
    var site = fetch(GLOSS_PATH + "?t=" + Date.now(), { cache: "no-store" }).then(function (res) {
      return res.ok ? res.json() : {};
    }).catch(function () { return {}; });
    if (!canSave()) return site.then(function (d) { return (d && d.items) || {}; });
    // לעורך: קוראים ישר מגיטהאב כדי לראות שינוי מיד, גם לפני שהאתר מתעדכן.
    return getJson(GLOSS_PATH).then(function (info) {
      return (info.json && info.json.items) || {};
    }).catch(function () { return site.then(function (d) { return (d && d.items) || {}; }); });
  }
  function saveGlossOverride(surface, text) {
    if (!canSave()) return Promise.reject(new Error("no-token"));
    var key = glossKey(surface);
    if (!key) return Promise.reject(new Error("no-key"));
    return getJson(GLOSS_PATH).then(function (info) {
      var data = info.json && info.json.items ? info.json : { _note: "תרגומים שנערכו באתר. גוברים על המילון בכל הסוגיות.", items: {} };
      text = String(text || "").trim();
      if (text) data.items[key] = text; else delete data.items[key];
      return putFile(GLOSS_PATH, textToBase64(JSON.stringify(data, null, 2) + "\n"), "עדכון תרגום: " + key, info.sha)
        .then(function () { return data.items; });
    });
  }

  global.TefillinStore = {
    glossKey: glossKey,
    loadGlossOverrides: loadGlossOverrides,
    saveGlossOverride: saveGlossOverride,
    canSave: canSave,
    token: token,
    setToken: setToken,
    uploadFile: uploadFile,
    addYoutube: addYoutube,
    addUrlItem: addUrlItem,
    removeItem: removeItem,
    fetchSiteJson: fetchSiteJson,
    SUGYA_LETTERS: SUGYA_LETTERS
  };
})(window);
