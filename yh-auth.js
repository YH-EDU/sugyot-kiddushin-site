/* Shared accounts + aids for the YH-EDU sites (tefillin, kiddushin, berakhot).
   Copied identically into each repo.

   TODO: Later, optionally add a stronger custom password / additional sign-in step
   on top of Google sign-in. Not urgent.

   Writes (users/{own uid}, aids, Storage) succeed only for the owner accounts
   in OWNER_EMAILS, each with a verified email. Either owner may delete any aid;
   the delete uses that aid's real path users/{creatorUid}/aids/{id}. Every other
   signed-in Google account is read-only: listAids uses a collection-group query
   so aids from both owners appear together, and this file never writes a profile
   doc or an aid for anyone else (a denied write would surface as an error).
   Aid reads are filtered by site in the query and by sugya /
   perek / mish on the client, so a composite site+sugya index is not required.
   A collection-group field index on aids.site may still be required; see the
   PR description. Do not read admins/{uid} for other accounts. */
(function (global) {
  var OWNER_EMAILS = ["yosefyotam@gmail.com", "1003870383@jerschools.org.il"];
  var SDK_VERSION = "10.14.1";
  var HTML_MAX = 700 * 1024;
  var TEXT_MAX = 20000;
  var SITES = { tefillin: 1, kiddushin: 1, berakhot: 1 };
  var TYPES = {
    youtube: 1, link: 1, lomda: 1, quote: 1, html: 1,
    pages: 1, video: 1, file: 1, "lomda-zip": 1
  };
  var LOCAL_DB = "yh-browser-aids";
  var LOCAL_STORE = "files";
  var KEY_SPECS = [
    { prefix: "tefillin-yt:", site: "tefillin" },
    { prefix: "tefillin-quotes:", site: "tefillin" },
    { prefix: "kiddushin-yt:", site: "kiddushin" },
    { prefix: "kiddushin-quotes:", site: "kiddushin" },
    { prefix: "berakhot-yt-", site: "berakhot" }
  ];

  var STORAGE_ENABLED = global.YH_STORAGE_ENABLED === true;
  var CONFIG = global.YH_FIREBASE_CONFIG || null;
  var offline = false;
  var readyDone = false;
  var readyResolve = function () {};
  var readyPromise = new Promise(function (resolve) { readyResolve = resolve; });
  var sdk = null;
  var offerLock = false;
  var indexToasted = false;
  var aidPathById = {};

  function finishReady() {
    if (readyDone) return;
    readyDone = true;
    readyResolve();
  }

  function toast(message) {
    if (typeof global.showToast === "function") global.showToast(message);
  }

  function showOfflineBanner() {
    if (!global.document || document.getElementById("yhOfflineBanner")) return;
    var bar = document.createElement("div");
    bar.id = "yhOfflineBanner";
    bar.className = "yh-offline";
    bar.textContent = "מצב לא מקוון";
    (document.body || document.documentElement).appendChild(bar);
  }

  function authUser() {
    return sdk && sdk.auth && sdk.auth.currentUser ? sdk.auth.currentUser : null;
  }

  function isOwnerUser(user) {
    if (!user || user.emailVerified !== true) return false;
    var email = String(user.email || "").toLowerCase();
    return OWNER_EMAILS.indexOf(email) !== -1;
  }

  function rememberAidPath(id, path) {
    if (id && path) aidPathById[String(id)] = path;
  }

  function pathFromSnap(docSnap) {
    var path = docSnap && docSnap.ref && docSnap.ref.path;
    if (!path) return "";
    rememberAidPath(docSnap.id, path);
    return path;
  }

  function creatorFromPath(path) {
    var parts = String(path || "").split("/");
    if (parts[0] === "users" && parts[2] === "aids" && parts[1]) return parts[1];
    return "";
  }

  function isOwner() {
    return isOwnerUser(authUser());
  }


  function photoOf(u) {
    if (!u) return "";
    if (u.photoURL) return u.photoURL;
    var list = u.providerData || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].photoURL) return list[i].photoURL;
    }
    return "";
  }
  function publicUser(user) {
    if (!user) return null;
    return {
      uid: user.uid,
      name: user.displayName || "",
      email: user.email || "",
      emailVerified: user.emailVerified === true,
      photoURL: photoOf(user)
    };
  }

  function clean(obj) {
    var out = {};
    Object.keys(obj || {}).forEach(function (key) {
      var value = obj[key];
      if (value === undefined || value === null || value === "") return;
      out[key] = value;
    });
    return out;
  }

  function defaultsFor(type) {
    if (type === "youtube" || type === "video") return ["סרטונים", "סרטון"];
    if (type === "lomda" || type === "lomda-zip" || type === "html") return ["לומדות", "לומדה"];
    if (type === "link") return ["עזרים", "קישור לאתר"];
    if (type === "quote") return ["עזרים", "ציטוט"];
    return ["עזרים", "דף עבודה"];
  }

  function byteLength(text) {
    try { return new TextEncoder().encode(String(text || "")).length; }
    catch (e) { return String(text || "").length; }
  }

  function safeFileName(name) {
    var base = String(name || "file").replace(/[\\/:*?"<>|#%\r\n]+/g, "").trim() || "file";
    return base.slice(0, 80);
  }

  function matchesFilter(row, filter) {
    if (!filter) return true;
    if (filter.sugya != null && filter.sugya !== "" && String(row.sugya || "") !== String(filter.sugya)) return false;
    if (filter.perek != null && filter.perek !== "" && Number(row.perek) !== Number(filter.perek)) return false;
    if (filter.mish != null && filter.mish !== "" && Number(row.mish) !== Number(filter.mish)) return false;
    return true;
  }

  function sugyaSet() {
    var ids = global.YH_SUGYA_IDS;
    var set = {};
    if (Array.isArray(ids)) ids.forEach(function (id) { set[String(id)] = true; });
    else if (ids && typeof ids === "object") Object.keys(ids).forEach(function (id) { set[String(id)] = true; });
    return set;
  }

  function siteForTeacherRow(row) {
    if (!row) return "";
    if (row.perek != null || row.mish != null) return "berakhot";
    var known = sugyaSet();
    if (row.sugya != null && known[String(row.sugya)]) return global.YH_SITE || "";
    if (row.site && SITES[row.site]) return row.site;
    if (global.YH_SITE === "kiddushin") return "tefillin";
    if (global.YH_SITE === "tefillin") return "kiddushin";
    return "";
  }

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); }
    catch (e) { return null; }
  }

  function claimedUsers() {
    var user = authUser();
    if (!user) return null;
    var raw = readJson("yh-claimed:" + user.uid);
    if (!Array.isArray(raw)) return null;
    var set = {};
    raw.forEach(function (name) { if (name) set[String(name)] = true; });
    return set;
  }

  function rememberClaimed(names) {
    var user = authUser();
    if (!user) return;
    var set = claimedUsers() || {};
    names.forEach(function (name) { if (name) set[String(name)] = true; });
    try {
      localStorage.setItem("yh-claimed:" + user.uid, JSON.stringify(Object.keys(set)));
    } catch (e) {}
  }

  function hiddenKey() {
    var user = authUser();
    return "yh-hide-legacy:" + (user ? user.uid : "");
  }

  function hiddenLegacySet() {
    var raw = readJson(hiddenKey());
    var set = {};
    if (Array.isArray(raw)) raw.forEach(function (id) { if (id) set[String(id)] = true; });
    return set;
  }

  function hideLegacy(id) {
    if (!id || !authUser()) return;
    try {
      var raw = readJson(hiddenKey());
      var list = Array.isArray(raw) ? raw.slice() : [];
      if (list.indexOf(id) < 0) list.push(id);
      localStorage.setItem(hiddenKey(), JSON.stringify(list));
    } catch (e) {}
  }

  function openLocalDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(LOCAL_DB, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(LOCAL_STORE)) db.createObjectStore(LOCAL_STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function withLocalStore(mode, fn) {
    return openLocalDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(LOCAL_STORE, mode);
        var store = tx.objectStore(LOCAL_STORE);
        var result;
        try { result = fn(store); }
        catch (err) { db.close(); reject(err); return; }
        tx.oncomplete = function () { db.close(); resolve(result); };
        tx.onerror = function () { db.close(); reject(tx.error); };
      });
    });
  }

  function putBrowserAid(record) {
    return withLocalStore("readwrite", function (store) { store.put(record); });
  }

  function deleteBrowserAid(id) {
    return withLocalStore("readwrite", function (store) { store.delete(id); }).catch(function () {});
  }

  function browserAidsFor(uid, site, filter) {
    if (!uid) return Promise.resolve([]);
    return withLocalStore("readonly", function (store) {
      return new Promise(function (resolve, reject) {
        var req = store.getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (rows) {
      return (rows || []).filter(function (row) {
        return row && row.uid === uid && row.site === site && row.browserOnly && matchesFilter(row, filter);
      }).map(hydrateBlobRow);
    }).catch(function () { return []; });
  }

  function openExistingDb(name) {
    return new Promise(function (resolve) {
      var created = false;
      var req;
      try { req = indexedDB.open(name); }
      catch (e) { resolve(null); return; }
      req.onupgradeneeded = function () {
        created = true;
        try { req.transaction.abort(); } catch (e) {}
      };
      req.onsuccess = function () {
        var db = req.result;
        if (created) {
          try { db.close(); } catch (e) {}
          try { indexedDB.deleteDatabase(name); } catch (e) {}
          resolve(null);
          return;
        }
        resolve(db);
      };
      req.onerror = function () { resolve(null); };
    });
  }

  function readLegacyFiles(dbName) {
    return openExistingDb(dbName).then(function (db) {
      if (!db) return [];
      if (!db.objectStoreNames.contains("files")) { db.close(); return []; }
      return new Promise(function (resolve) {
        var tx = db.transaction("files", "readonly");
        var req = tx.objectStore("files").getAll();
        req.onsuccess = function () { db.close(); resolve(req.result || []); };
        req.onerror = function () { db.close(); resolve([]); };
      });
    }).catch(function () { return []; });
  }

  function slotUser(map, username, name) {
    username = String(username || "").trim();
    if (!username || username === "_guest") return null;
    if (!map[username]) map[username] = { username: username, name: name || "", cloud: [], files: [] };
    if (name && !map[username].name) map[username].name = name;
    return map[username];
  }

  function pushCloud(bucket, item, site) {
    if (!bucket || !item) return;
    var type = item.type;
    if (!type && item.youtubeId) type = "youtube";
    else if (!type && item.text) type = "quote";
    else if (!type && item.html) type = "html";
    else if (!type && item.url) type = "link";
    if (!TYPES[type]) return;
    if ((type === "pages" || type === "video" || type === "file" || type === "lomda-zip") && !item.url && !item.text && !item.html) return;
    bucket.cloud.push({
      id: item.id || item.legacyId,
      site: site,
      sugya: item.sugya,
      perek: item.perek,
      mish: item.mish,
      type: type,
      role: item.role,
      kind: item.kind,
      name: item.name,
      url: item.url,
      youtubeId: item.youtubeId,
      text: item.text,
      html: item.html
    });
  }

  function collectLegacy() {
    var map = {};
    ["tefillin-users", "berakhot-users"].forEach(function (key) {
      var list = readJson(key);
      if (!Array.isArray(list)) return;
      list.forEach(function (user) {
        if (user && user.username) slotUser(map, user.username, user.name);
      });
    });
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key) continue;
        for (var s = 0; s < KEY_SPECS.length; s++) {
          var spec = KEY_SPECS[s];
          if (key.indexOf(spec.prefix) !== 0) continue;
          var username = key.slice(spec.prefix.length);
          var bucket = slotUser(map, username, "");
          var rows = readJson(key);
          if (bucket && Array.isArray(rows)) {
            rows.forEach(function (item) {
              pushCloud(bucket, Object.assign({}, item, { username: username }), spec.site);
            });
          }
        }
      }
    } catch (e) {}
    return readLegacyFiles("tefillin-teachers").then(function (rows) {
      (rows || []).forEach(function (row) { absorbIdbRow(map, row); });
      return readLegacyFiles("berakhot-teachers");
    }).then(function (rows) {
      (rows || []).forEach(function (row) { absorbIdbRow(map, row); });
      return Object.keys(map).map(function (key) { return map[key]; });
    });
  }

  function absorbIdbRow(map, row) {
    var bucket = slotUser(map, row && row.username, "");
    if (!bucket) return;
    var site = siteForTeacherRow(row);
    if (!site) return;
    var hasBlob = row.fileBlob instanceof Blob || (row.pages && row.pages.length && typeof row.pages[0] !== "string");
    if (hasBlob || row.type === "pages" || row.type === "video" || row.type === "file" || row.type === "lomda-zip") {
      bucket.files.push(Object.assign({}, row, { site: site }));
      return;
    }
    pushCloud(bucket, Object.assign({}, row, { site: site }), site);
  }

  function existingLegacyIds() {
    var user = authUser();
    if (!sdk || !user || !isOwner()) return Promise.resolve({});
    var fs = sdk.fs;
    var sites = ["tefillin", "kiddushin", "berakhot"];
    return Promise.all(sites.map(function (site) {
      var q = fs.query(fs.collectionGroup(sdk.db, "aids"), fs.where("site", "==", site));
      return fs.getDocs(q).then(function (snap) {
        var set = {};
        snap.forEach(function (docSnap) {
          var data = docSnap.data() || {};
          pathFromSnap(docSnap);
          if (data.legacyId) set[String(data.legacyId)] = true;
          set[docSnap.id] = true;
        });
        return set;
      }).catch(function () { return {}; });
    })).then(function (parts) {
      var set = {};
      parts.forEach(function (part) {
        Object.keys(part).forEach(function (key) { set[key] = true; });
      });
      return set;
    });
  }

  function payloadFromRow(row) {
    var type = row.type;
    if (!SITES[row.site] || !TYPES[type]) return null;
    var text = row.text != null ? String(row.text) : "";
    if (type === "quote") {
      if (!text) return null;
      if (text.length > TEXT_MAX) text = text.slice(0, TEXT_MAX);
    }
    var html = row.html != null ? String(row.html) : "";
    if (type === "html") {
      if (!html || byteLength(html) > HTML_MAX) return null;
    }
    var pair = defaultsFor(type);
    return clean({
      site: row.site,
      sugya: row.sugya != null ? String(row.sugya) : undefined,
      perek: row.perek != null ? Number(row.perek) : undefined,
      mish: row.mish != null ? Number(row.mish) : undefined,
      type: type,
      role: row.role || pair[0],
      kind: row.kind || pair[1],
      name: row.name || pair[1],
      url: row.url,
      youtubeId: row.youtubeId,
      text: type === "quote" ? text : undefined,
      html: type === "html" ? html : undefined,
      legacyId: row.legacyId || row.id
    });
  }

  function writeAidDoc(payload) {
    var fs = sdk.fs;
    var user = authUser();
    var ref = fs.doc(fs.collection(sdk.db, "users", user.uid, "aids"));
    var body = Object.assign({}, payload, {
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp()
    });
    return fs.setDoc(ref, body).then(function () {
      var path = "users/" + user.uid + "/aids/" + ref.id;
      rememberAidPath(ref.id, path);
      return Object.assign({}, payload, {
        id: ref.id,
        docPath: path,
        creatorUid: user.uid,
        personal: true,
        firestore: true
      });
    });
  }

  function uploadBlob(path, blob, contentType) {
    var storageRef = sdk.st.ref(sdk.storage, path);
    return sdk.st.uploadBytes(storageRef, blob, {
      contentType: contentType || (blob && blob.type) || "application/octet-stream"
    });
  }

  function htmlContentType(name, type) {
    if (/\.html?$/i.test(String(name || "")) && (!type || type === "application/octet-stream")) return "text/html";
    return type;
  }

  function uploadAidFiles(site, row, parsed, fileLike) {
    var fs = sdk.fs;
    var user = authUser();
    var aidRef = fs.doc(fs.collection(sdk.db, "users", user.uid, "aids"));
    var folder = "users/" + user.uid + "/aids/" + aidRef.id;
    var fileName = safeFileName(fileLike && fileLike.name);
    var pages = (parsed.pages || []).filter(function (blob) { return blob instanceof Blob; });
    var blob = parsed.fileBlob instanceof Blob ? parsed.fileBlob : null;
    var jobs = [];
    var originalPath = folder + "/" + fileName;
    if (blob) jobs.push(uploadBlob(originalPath, blob, htmlContentType(fileName, (fileLike && fileLike.type) || blob.type)));
    pages.forEach(function (pageBlob, index) {
      var pageName = "p" + String(index + 1).padStart(2, "0") + ".jpg";
      jobs.push(uploadBlob(folder + "/" + pageName, pageBlob, "image/jpeg"));
    });
    if (!jobs.length) return Promise.resolve(null);
    var type = row.type || parsed.type || "file";
    if (!TYPES[type]) type = "file";
    var pair = defaultsFor(type);
    var storagePath = blob ? originalPath : (folder + "/p01.jpg");
    return Promise.all(jobs).then(function () {
      var payload = clean({
        site: site,
        sugya: row.sugya != null ? String(row.sugya) : undefined,
        perek: row.perek != null ? Number(row.perek) : undefined,
        mish: row.mish != null ? Number(row.mish) : undefined,
        type: type,
        role: row.role || pair[0],
        kind: row.kind || pair[1],
        name: row.name || fileName,
        storagePath: storagePath,
        contentType: htmlContentType(fileName, (fileLike && fileLike.type) || (blob && blob.type)) || (pages.length ? "image/jpeg" : ""),
        size: (fileLike && fileLike.size) || (blob && blob.size) || 0,
        pageCount: pages.length,
        legacyId: row.legacyId || row.id,
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp()
      });
      return fs.setDoc(aidRef, payload).then(function () {
        var path = "users/" + user.uid + "/aids/" + aidRef.id;
        rememberAidPath(aidRef.id, path);
        var view = hydrateBlobRow(Object.assign({}, row, payload, {
          id: aidRef.id,
          docPath: path,
          creatorUid: user.uid,
          pages: pages,
          fileBlob: blob,
          personal: true,
          firestore: true
        }));
        return view;
      });
    });
  }

  function hydrateBlobRow(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (key) { out[key] = row[key]; });
    if (row.pages && row.pages.length && typeof row.pages[0] !== "string") {
      out.pages = row.pages.map(function (blob) {
        return blob instanceof Blob ? URL.createObjectURL(blob) : blob;
      });
    }
    if (row.fileBlob instanceof Blob) out.file = URL.createObjectURL(row.fileBlob);
    out.personal = true;
    if (row.browserOnly) out.browserOnly = true;
    return out;
  }

  function saveBrowserAid(site, row, parsed, file) {
    var user = authUser();
    var type = row.type || (parsed && parsed.type) || "file";
    if (!TYPES[type]) type = "file";
    var pair = defaultsFor(type);
    var record = {
      id: "local-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      uid: user ? user.uid : "",
      site: site,
      sugya: row.sugya || "",
      perek: row.perek,
      mish: row.mish,
      type: type,
      role: row.role || pair[0],
      kind: row.kind || pair[1],
      name: row.name || (file && file.name) || "קובץ",
      pages: (parsed && parsed.pages) || [],
      fileBlob: parsed && parsed.fileBlob || null,
      browserOnly: true
    };
    return putBrowserAid(record).then(function () { return hydrateBlobRow(record); });
  }

  function addCloudAid(site, row) {
    var payload = payloadFromRow(Object.assign({}, row, { site: site }));
    if (!payload) {
      toast("אי אפשר לשמור את העזר הזה");
      return Promise.resolve(null);
    }
    return writeAidDoc(payload).catch(function () {
      toast("השמירה נכשלה");
      return null;
    });
  }

  function isSmallHtmlFile(file) {
    if (!file) return false;
    var name = String(file.name || "").toLowerCase();
    var type = String(file.type || "").toLowerCase();
    var html = type === "text/html" || /\.html?$/.test(name);
    return html && file.size <= HTML_MAX && !(rowLomdaZip(name, type));
  }

  function rowLomdaZip(name, type) {
    return type.indexOf("zip") !== -1 || /\.zip$/.test(name);
  }

  function isHtmlUpload(file) {
    if (!file) return false;
    var name = String(file.name || "").toLowerCase();
    var type = String(file.type || "").toLowerCase();
    return (type === "text/html" || /\.html?$/.test(name)) && !rowLomdaZip(name, type);
  }
  // Firestore counts UTF-16 code units (max 700000); keep a margin.
  function htmlFitsDoc(html) {
    return byteLength(html) <= HTML_MAX && String(html).length <= 690000;
  }
  function storeHtmlInStorage(site, row, file) {
    var asLomda = row.kind === "לומדה" || row.type === "lomda";
    var next = Object.assign({}, row, { type: asLomda ? "lomda" : "html" });
    if (!STORAGE_ENABLED || !sdk || !sdk.storage) {
      toast("העלאת קבצים תופעל בקרוב");
      return saveBrowserAid(site, next, { type: next.type, pages: [], fileBlob: file }, file);
    }
    return uploadAidFiles(site, next, { type: next.type, pages: [], fileBlob: file }, file).catch(function () {
      toast("השמירה נכשלה");
      return null;
    });
  }
  // HTML files: small ones are kept in the Firestore document, larger ones (images, design)
  // go to Firebase Storage as type "html" so they open from any computer.
  function addHtmlAid(site, row, file) {
    if (file.size > HTML_MAX) return Promise.resolve(storeHtmlInStorage(site, row, file));
    return file.text().then(function (html) {
      if (!htmlFitsDoc(html)) return storeHtmlInStorage(site, row, file);
      var asLomda = row.kind === "לומדה";
      return addCloudAid(site, Object.assign({}, row, {
        type: "html",
        html: html,
        role: row.role || (asLomda ? "לומדות" : "עזרים"),
        kind: row.kind || "לומדה"
      }));
    }).catch(function () {
      toast("השמירה נכשלה");
      return null;
    });
  }

  function addFileAid(site, row, file) {
    if (isHtmlUpload(file)) return addHtmlAid(site, row, file);
    var lomda = row.kind === "לומדה" || row.type === "lomda" || row.lomda;
    return fileToPages(file, lomda ? { lomda: true } : null).then(function (parsed) {
      var type = row.type;
      if (!type) {
        if (lomda) type = parsed.type === "lomda-zip" ? "lomda-zip" : "lomda";
        else if (parsed.type === "video") type = "video";
        else if (parsed.type === "pages") type = "pages";
        else type = "file";
      }
      var next = Object.assign({}, row, { type: type });
      if (STORAGE_ENABLED && sdk && sdk.storage) {
        return uploadAidFiles(site, next, parsed, file).catch(function () {
          toast("השמירה נכשלה");
          return null;
        });
      }
      toast("העלאת קבצים תופעל בקרוב");
      return saveBrowserAid(site, next, parsed, file);
    });
  }


  /* In-memory caches: the cloud list per user+site and Storage download URLs.
     Cleared when this tab saves/deletes an aid, and when the signed-in user changes. */
  var cloudListCache = {};
  var cloudListInflight = {};
  var downloadUrlCache = {};
  var CLOUD_CACHE_MS = 120000;
  function clearAidCaches() { cloudListCache = {}; cloudListInflight = {}; downloadUrlCache = {}; }
  function cachedCloudList(key, loader) {
    var hit = cloudListCache[key];
    if (hit && Date.now() - hit.at < CLOUD_CACHE_MS) return Promise.resolve(hit.rows);
    if (cloudListInflight[key]) return cloudListInflight[key];
    var job = loader().then(function (rows) {
      if (cloudListInflight[key] === job) {
        if (rows) cloudListCache[key] = { at: Date.now(), rows: rows };
        delete cloudListInflight[key];
      }
      return rows;
    }, function (err) {
      if (cloudListInflight[key] === job) delete cloudListInflight[key];
      throw err;
    });
    cloudListInflight[key] = job;
    return job;
  }
  function cachedDownloadUrl(path, loader) {
    if (downloadUrlCache[path]) return downloadUrlCache[path];
    var job = loader().then(function (url) {
      if (!url) delete downloadUrlCache[path];
      return url;
    }, function (err) { delete downloadUrlCache[path]; throw err; });
    downloadUrlCache[path] = job;
    return job;
  }
  function wrapClear(name) {
    var orig = global.YHAccounts[name];
    if (typeof orig !== "function") return;
    global.YHAccounts[name] = function () {
      var out = orig.apply(this, arguments);
      if (out && typeof out.then === "function") return out.then(function (v) { clearAidCaches(); return v; }, function (e) { clearAidCaches(); throw e; });
      clearAidCaches();
      return out;
    };
  }

  function storageUrls(row) {
    if (!STORAGE_ENABLED || !sdk || !sdk.storage || !row || !row.storagePath || row.browserOnly) {
      return Promise.resolve(row);
    }
    var folder = String(row.storagePath).replace(/\/[^/]+$/, "");
    var pages = [];
    var count = Number(row.pageCount) || 0;
    for (var i = 1; i <= count; i++) {
      pages.push(folder + "/p" + String(i).padStart(2, "0") + ".jpg");
    }
    function urlOf(path) {
      return cachedDownloadUrl(path, function () { return sdk.st.getDownloadURL(sdk.st.ref(sdk.storage, path)); }).catch(function () { return ""; });
    }
    return Promise.all([urlOf(row.storagePath)].concat(pages.map(urlOf))).then(function (urls) {
      var out = Object.assign({}, row);
      if (urls[0]) out.file = urls[0];
      var pageUrls = urls.slice(1).filter(Boolean);
      if (pageUrls.length) out.pages = pageUrls;
      return out;
    }).catch(function () { return row; });
  }

  function legacyVisible(site, filter, taken) {
    if (!isOwner()) return Promise.resolve([]);
    var hidden = hiddenLegacySet();
    var claimed = claimedUsers();
    return collectLegacy().then(function (users) {
      var rows = [];
      users.forEach(function (user) {
        if (claimed && !claimed[user.username]) return;
        (user.cloud || []).forEach(function (item) {
          if (item.site !== site || !matchesFilter(item, filter)) return;
          if (!item.id || hidden[String(item.id)] || (taken && taken[String(item.id)])) return;
          rows.push(Object.assign({}, item, {
            personal: true,
            legacyLocal: true,
            legacyId: item.id
          }));
        });
        (user.files || []).forEach(function (item) {
          if (item.site !== site || !matchesFilter(item, filter)) return;
          if (!item.id || hidden[String(item.id)] || (taken && taken[String(item.id)])) return;
          var view = hydrateBlobRow(item);
          view.browserOnly = true;
          view.legacyLocal = true;
          view.legacyId = item.id;
          view.personal = true;
          rows.push(view);
        });
      });
      return rows;
    }).catch(function () { return []; });
  }

  function listAids(site, filter) {
    var user = authUser();
    var localPromise = user ? browserAidsFor(user.uid, site, filter) : Promise.resolve([]);
    if (!sdk || !user) {
      return localPromise.then(function (local) {
        return legacyVisible(site, filter, null).then(function (legacy) {
          return dedupeRows(local.concat(legacy));
        });
      });
    }
    var fs = sdk.fs;
    var q = fs.query(fs.collectionGroup(sdk.db, "aids"), fs.where("site", "==", site));
    return cachedCloudList(user.uid + "|" + site, function () {
      return fs.getDocs(q).then(function (snap) {
        var docs = [];
        snap.forEach(function (docSnap) { docs.push({ id: docSnap.id, data: docSnap.data() || {}, path: pathFromSnap(docSnap) }); });
        return docs;
      });
    }).then(function (docs) {
      var snap = { forEach: function (cb) { (docs || []).forEach(function (d) { cb({ id: d.id, data: function () { return d.data; }, ref: { path: d.path } }); }); } };
      var rows = [];
      var taken = {};
      snap.forEach(function (docSnap) {
        var data = docSnap.data() || {};
        if (!matchesFilter(data, filter)) return;
        var docPath = pathFromSnap(docSnap);
        var row = Object.assign({}, data, {
          id: docSnap.id,
          docPath: docPath,
          creatorUid: creatorFromPath(docPath),
          personal: true,
          firestore: true
        });
        if (row.legacyId) taken[String(row.legacyId)] = true;
        taken[docSnap.id] = true;
        rows.push(row);
      });
      return Promise.all(rows.map(storageUrls)).then(function (cloud) {
        return localPromise.then(function (local) {
          return legacyVisible(site, filter, taken).then(function (legacy) {
            return dedupeRows(cloud.concat(local).concat(legacy));
          });
        });
      });
    }).catch(function (err) {
      if (isOwner() && !indexToasted && err && /index/i.test(String(err.message || err.code || ""))) {
        indexToasted = true;
        toast("טעינת העזרים מהשרת מחכה לאינדקס ב-Firestore");
      }
      return localPromise.then(function (local) {
        return legacyVisible(site, filter, null).then(function (legacy) {
          return dedupeRows(local.concat(legacy));
        });
      });
    });
  }

  function dedupeRows(rows) {
    var seen = {};
    var out = [];
    rows.forEach(function (row) {
      if (!row) return;
      var key = row.id || row.legacyId || "";
      if (key && seen[key]) return;
      if (row.youtubeId && row.sugya && seen["yt:" + row.sugya + ":" + row.youtubeId]) return;
      if (key) seen[key] = true;
      if (row.youtubeId && row.sugya) seen["yt:" + row.sugya + ":" + row.youtubeId] = true;
      out.push(row);
    });
    return out;
  }

  function addAid(site, row, file) {
    if (!isOwner()) return Promise.resolve(null);
    if (!SITES[site]) return Promise.resolve(null);
    if (offline || !sdk) {
      toast("מצב לא מקוון");
      return Promise.resolve(null);
    }
    if (file) return addFileAid(site, row || {}, file);
    return addCloudAid(site, row || {});
  }

  function deleteStorageFiles(data) {
    if (!data || !data.storagePath || !STORAGE_ENABLED || !sdk || !sdk.storage) return Promise.resolve();
    var paths = [data.storagePath];
    var folder = String(data.storagePath).replace(/\/[^/]+$/, "");
    var count = Number(data.pageCount) || 0;
    for (var i = 1; i <= count; i++) {
      paths.push(folder + "/p" + String(i).padStart(2, "0") + ".jpg");
    }
    return Promise.all(paths.map(function (path) {
      return sdk.st.deleteObject(sdk.st.ref(sdk.storage, path)).catch(function () {});
    }));
  }

  function deleteAid(id, docPath) {
    if (!isOwner() || !id) return Promise.resolve();
    var local = deleteBrowserAid(id);
    if (docPath) rememberAidPath(id, docPath);
    var path = aidPathById[String(id)] || "";
    if (!sdk || !path) {
      hideLegacy(id);
      return local;
    }
    var fs = sdk.fs;
    var ref = fs.doc(sdk.db, path);
    return fs.getDoc(ref).then(function (snap) {
      if (!snap.exists()) {
        hideLegacy(id);
        return local;
      }
      var data = snap.data() || {};
      return fs.deleteDoc(ref).then(function () {
        hideLegacy(data.legacyId);
        return deleteStorageFiles(data);
      });
    }).catch(function () { return local; });
  }

  function ensureProfile(user) {
    if (!isOwnerUser(user) || !sdk) return Promise.resolve();
    var fs = sdk.fs;
    return fs.setDoc(fs.doc(sdk.db, "users", user.uid), {
      displayName: user.displayName || "",
      email: user.email || "",
      updatedAt: fs.serverTimestamp()
    }, { merge: true }).catch(function () {});
  }

  function markMigrated(hadFilesLeft) {
    var user = authUser();
    if (!user || !sdk) return Promise.resolve();
    var fs = sdk.fs;
    try {
      localStorage.setItem("yh-migrated:" + user.uid, "1");
      localStorage.setItem("yh-migrated-browser", user.uid);
    } catch (e) {}
    try {
      if (hadFilesLeft) localStorage.setItem("yh-files-pending:" + user.uid, "1");
      else localStorage.removeItem("yh-files-pending:" + user.uid);
    } catch (e) {}
    return fs.setDoc(fs.doc(sdk.db, "users", user.uid), {
      displayName: user.displayName || "",
      email: user.email || "",
      migratedAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp()
    }, { merge: true }).catch(function () {});
  }

  function runMigration(selected) {
    var hidden = hiddenLegacySet();
    return existingLegacyIds().then(function (taken) {
      var chain = Promise.resolve();
      var filesLeft = false;
      var cloudFailed = false;
      selected.forEach(function (user) {
        if (typeof global.YHAdoptLocalUser === "function") {
          try { global.YHAdoptLocalUser(user.username); } catch (e) {}
        }
        (user.cloud || []).forEach(function (item) {
          chain = chain.then(function () {
            var id = item.id ? String(item.id) : "";
            if (!id || hidden[id] || taken[id]) return null;
            var payload = payloadFromRow(item);
            if (!payload) return null;
            return writeAidDoc(payload).then(function () { taken[id] = true; }).catch(function () { cloudFailed = true; });
          });
        });
        (user.files || []).forEach(function (item) {
          chain = chain.then(function () {
            var id = item.id ? String(item.id) : "";
            if (!id || hidden[id] || taken[id]) return null;
            if (!STORAGE_ENABLED || !sdk.storage) {
              filesLeft = true;
              return null;
            }
            var blob = item.fileBlob instanceof Blob ? item.fileBlob : null;
            var fileLike = {
              name: item.name || "file",
              type: blob ? blob.type : "",
              size: blob ? blob.size : 0
            };
            return uploadAidFiles(item.site, {
              name: item.name,
              role: item.role,
              kind: item.kind,
              type: item.type,
              sugya: item.sugya,
              perek: item.perek,
              mish: item.mish,
              legacyId: item.id
            }, { type: item.type, pages: item.pages || [], fileBlob: blob }, fileLike).then(function () {
              taken[id] = true;
            }).catch(function () { filesLeft = true; });
          });
        });
      });
      return chain.then(function () {
        if (cloudFailed) return Promise.reject(new Error("migrate"));
        rememberClaimed(selected.map(function (user) { return user.username; }));
        return markMigrated(filesLeft);
      });
    });
  }

  function closeMigration() {
    var gate = document.getElementById("yhMigrateGate");
    if (gate && gate.parentNode) gate.parentNode.removeChild(gate);
  }

  function showMigrationDialog(users, fileNote) {
    if (!document || document.getElementById("yhMigrateGate")) return;
    var gate = document.createElement("div");
    gate.id = "yhMigrateGate";
    gate.className = "login-gate is-open";
    gate.style.zIndex = "160";
    var card = document.createElement("div");
    card.className = "login-card";
    card.style.textAlign = "right";
    var title = document.createElement("h2");
    title.textContent = "העבר את העזרים שלי לחשבון";
    var sub = document.createElement("p");
    sub.className = "login-sub";
    sub.textContent = "סמנו אילו שמות משתמש מהמחשב הזה הם שלכם. מה שכבר שמור בדפדפן לא נמחק.";
    card.appendChild(title);
    card.appendChild(sub);
    if (fileNote) {
      var note = document.createElement("p");
      note.className = "login-sub";
      note.textContent = STORAGE_ENABLED
        ? "אפשר עכשיו להעלות גם את הקבצים לחשבון."
        : "העלאת קבצים תופעל בקרוב. קישורים, יוטיוב, ציטוטים ו-HTML יעברו לחשבון. קבצים יישארו רק בדפדפן הזה.";
      card.appendChild(note);
    }
    var boxes = [];
    users.forEach(function (user) {
      var count = (user.cloud ? user.cloud.length : 0) + (user.files ? user.files.length : 0);
      var label = document.createElement("label");
      label.style.display = "flex";
      label.style.alignItems = "center";
      label.style.gap = "8px";
      label.style.margin = "0 0 8px";
      label.style.fontWeight = "700";
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = users.length === 1;
      label.appendChild(box);
      var text = document.createElement("span");
      text.textContent = (user.name ? user.name + " · " : "") + user.username + (count ? " (" + count + ")" : "");
      label.appendChild(text);
      card.appendChild(label);
      boxes.push({ box: box, user: user });
    });
    var err = document.createElement("p");
    err.className = "login-err";
    card.appendChild(err);
    var go = document.createElement("button");
    go.type = "button";
    go.className = "primary-btn";
    go.textContent = "העבר את העזרים שלי לחשבון";
    go.onclick = function () {
      var picked = boxes.filter(function (item) { return item.box.checked; }).map(function (item) { return item.user; });
      if (!picked.length) {
        err.textContent = "סמנו את החשבון שלכם";
        return;
      }
      go.disabled = true;
      err.textContent = "";
      runMigration(picked).then(function () {
        closeMigration();
        toast("העזרים הועברו לחשבון");
        if (typeof global.YH_AFTER_MIGRATE === "function") {
          try { global.YH_AFTER_MIGRATE(); } catch (e) {}
        }
      }).catch(function () {
        go.disabled = false;
        err.textContent = "ההעברה לא הושלמה. נסו שוב.";
      });
    };
    var later = document.createElement("button");
    later.type = "button";
    later.className = "primary-btn";
    later.style.marginTop = "8px";
    later.style.background = "#fff";
    later.textContent = "אחר כך";
    later.onclick = function () {
      try {
        var user = authUser();
        if (user) sessionStorage.setItem("yh-migration-skip", user.uid);
      } catch (e) {}
      closeMigration();
    };
    card.appendChild(go);
    card.appendChild(later);
    gate.appendChild(card);
    document.body.appendChild(gate);
  }

  function offerMigration() {
    if (offerLock || !isOwner() || !sdk || offline) return Promise.resolve();
    var user = authUser();
    try {
      if (sessionStorage.getItem("yh-migration-skip") === user.uid) return Promise.resolve();
    } catch (e) {}
    offerLock = true;
    var fs = sdk.fs;
    return fs.getDoc(fs.doc(sdk.db, "users", user.uid)).catch(function () { return null; }).then(function (snap) {
      var migrated = !!(snap && snap.exists && snap.exists() && snap.data() && snap.data().migratedAt);
      var flagged = false;
      var filesPending = false;
      var browserOwner = "";
      try {
        flagged = localStorage.getItem("yh-migrated:" + user.uid) === "1";
        filesPending = localStorage.getItem("yh-files-pending:" + user.uid) === "1";
        browserOwner = localStorage.getItem("yh-migrated-browser") || "";
      } catch (e) {}
      if (browserOwner && browserOwner !== user.uid && !flagged) return;
      return collectLegacy().then(function (users) {
        var useful = users.filter(function (entry) {
          return (entry.cloud && entry.cloud.length) || (entry.files && entry.files.length) || entry.username;
        });
        if (!useful.length) return;
        var hasCloud = useful.some(function (entry) { return entry.cloud && entry.cloud.length; });
        var hasFiles = useful.some(function (entry) { return entry.files && entry.files.length; });
        var firstTime = !migrated && !flagged && (hasCloud || hasFiles || useful.length);
        var filesNow = STORAGE_ENABLED && hasFiles && (filesPending || (!migrated && !flagged));
        if (!firstTime && !filesNow) return;
        showMigrationDialog(useful, hasFiles);
      });
    }).catch(function () { offerLock = false; });
  }

  function signIn() {
    return readyPromise.then(function () {
      if (!sdk || offline) {
        toast("מצב לא מקוון");
        return Promise.reject(new Error("offline"));
      }
      var provider = new sdk.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return sdk.authMod.signInWithPopup(sdk.auth, provider).catch(function (err) {
        var code = err && err.code;
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          return sdk.authMod.signInWithRedirect(sdk.auth, provider);
        }
        throw err;
      });
    });
  }

  function signOut() {
    clearAidCaches();
    offerLock = false;
    if (!sdk) return Promise.resolve();
    return sdk.authMod.signOut(sdk.auth).catch(function () {});
  }

  function boot() {
    if (!CONFIG || !CONFIG.apiKey || !CONFIG.projectId) {
      offline = true;
      showOfflineBanner();
      finishReady();
      return;
    }
    var base = "https://www.gstatic.com/firebasejs/" + SDK_VERSION + "/";
    var imports = Promise.all([
      import(base + "firebase-app.js"),
      import(base + "firebase-auth.js"),
      import(base + "firebase-firestore.js"),
      import(base + "firebase-storage.js")
    ]);
    var timeout = new Promise(function (_resolve, reject) {
      setTimeout(function () { reject(new Error("timeout")); }, 20000);
    });
    Promise.race([imports, timeout]).then(function (mods) {
      return initFirebase(mods[0], mods[1], mods[2], mods[3]);
    }).catch(function () {
      offline = true;
      showOfflineBanner();
      finishReady();
    });
  }

  function initFirebase(appMod, authMod, fsMod, stMod) {
    var app = appMod.initializeApp(CONFIG);
    var auth = authMod.getAuth(app);
    var emu = false;
    try { emu = /(?:^|[?&])emu=1(?:&|$)/.test(location.search); } catch (e) {}
    if (emu) authMod.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    var db;
    try {
      db = fsMod.initializeFirestore(app, {
        localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() })
      });
    } catch (e) {
      try { db = fsMod.initializeFirestore(app, { localCache: fsMod.memoryLocalCache() }); }
      catch (e2) { db = fsMod.getFirestore(app); }
    }
    if (emu) {
      try { fsMod.connectFirestoreEmulator(db, "127.0.0.1", 8080); } catch (e) {}
    }
    var storage = null;
    try {
      storage = stMod.getStorage(app);
      if (emu) stMod.connectStorageEmulator(storage, "127.0.0.1", 9199);
    } catch (e) { storage = null; }
    sdk = { app: app, auth: auth, db: db, storage: storage, authMod: authMod, fs: fsMod, st: stMod };
    authMod.getRedirectResult(auth).catch(function () {});
    authMod.onAuthStateChanged(auth, function (user) {
      clearAidCaches();
      if (!user) offerLock = false;
      var done = function () { finishReady(); };
      if (user && isOwnerUser(user)) ensureProfile(user).then(done, done);
      else done();
    });
    setTimeout(finishReady, 15000);
  }

  function fileToPages(file, opts) {
    var type = (file.type || "").toLowerCase();
    var name = (file.name || "").toLowerCase();
    if (type.indexOf("image/") === 0) {
      return file.arrayBuffer().then(function (buf) {
        return { type: "pages", pages: [new Blob([buf], { type: file.type || "image/jpeg" })], fileBlob: new Blob([buf], { type: file.type }) };
      });
    }
    if (type.indexOf("video/") === 0 || /\.(mp4|webm|mov|m4v)$/.test(name)) {
      return file.arrayBuffer().then(function (buf) {
        return { type: "video", pages: [], fileBlob: new Blob([buf], { type: file.type || "video/mp4" }) };
      });
    }
    if (type.indexOf("pdf") !== -1 || name.slice(-4) === ".pdf") {
      var pdfReady = global.pdfjsLib ? Promise.resolve() : (global.YHLibs && YHLibs.pdf ? YHLibs.pdf().catch(function () {}) : Promise.resolve());
      return pdfReady.then(function () {
      if (!global.pdfjsLib) {
        return file.arrayBuffer().then(function (buf) {
          return { type: "file", pages: [], fileBlob: new Blob([buf], { type: "application/pdf" }) };
        });
      }
      return file.arrayBuffer().then(function (buf) {
        var copy = buf.slice(0);
        return global.pdfjsLib.getDocument({ data: buf }).promise.then(function (doc) {
          var jobs = [];
          for (var i = 1; i <= Math.min(doc.numPages, 20); i++) {
            jobs.push(doc.getPage(i).then(function (page) {
              var viewport = page.getViewport({ scale: 1.6 });
              var canvas = document.createElement("canvas");
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              return page.render({ canvasContext: canvas.getContext("2d"), viewport: viewport }).promise.then(function () {
                return new Promise(function (resolve) {
                  canvas.toBlob(function (blob) { resolve(blob); }, "image/jpeg", 0.86);
                });
              });
            }));
          }
          return Promise.all(jobs).then(function (pages) {
            return { type: "pages", pages: pages.filter(Boolean), fileBlob: new Blob([copy], { type: "application/pdf" }) };
          });
        });
      });
      });
    }
    if (opts && opts.lomda) {
      return file.arrayBuffer().then(function (buf) {
        var typ = file.type || "application/octet-stream";
        var zip = typ.indexOf("zip") !== -1 || /\.zip$/i.test(name);
        return { type: zip ? "lomda-zip" : "lomda", pages: [], fileBlob: new Blob([buf], { type: typ }) };
      });
    }
    return Promise.reject(new Error("type"));
  }

  global.YHAccounts = {
    ready: function () { return readyPromise; },
    signIn: signIn,
    signOut: signOut,
    user: function () { return publicUser(authUser()); },
    isOwner: isOwner,
    isAdmin: function () { return Promise.resolve(isOwner()); },
    listAids: listAids,
    addAid: addAid,
    deleteAid: deleteAid,
    offerMigration: offerMigration,
    offline: function () { return offline; },
    fileToPages: fileToPages
  };
  ["addAid", "deleteAid", "signOut"].forEach(wrapClear);

  boot();
})(window);
