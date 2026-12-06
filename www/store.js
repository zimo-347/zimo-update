/* 数据层：本地 localStorage 作缓存，云端 /api/state 作主库（整库快照 + 版本号） */
(function (global) {
  var KEY = "zimo_db_v1";
  var DB = null;

  /* storage 适配：localStorage 优先，不可用/写满时回退到原生 SharedPreferences */
  var mem = {};
  var LS_OK = false;
  try {
    global.localStorage.setItem("__zimo_t", "1");
    global.localStorage.removeItem("__zimo_t");
    LS_OK = true;
  } catch (e) {
    LS_OK = false;
  }

  function getKV(k) {
    if (LS_OK) {
      try {
        var v = global.localStorage.getItem(k);
        if (v !== null) return v;
      } catch (e) {}
    }
    try {
      if (global.ZimoNative && global.ZimoNative.kvGet) {
        var n = global.ZimoNative.kvGet(k);
        if (n) return n;
      }
    } catch (e2) {}
    return k in mem ? mem[k] : null;
  }

  function setKV(k, v) {
    if (LS_OK) {
      try {
        global.localStorage.setItem(k, v);
        return true;
      } catch (e) {}
    }
    try {
      if (global.ZimoNative && global.ZimoNative.kvSet) {
        global.ZimoNative.kvSet(k, v);
        mem[k] = v;
        return true;
      }
    } catch (e2) {}
    mem[k] = v;
    return true;
  }

  function delKV(k) {
    try { if (LS_OK) global.localStorage.removeItem(k); } catch (e) {}
    try { if (global.ZimoNative && global.ZimoNative.kvDel) global.ZimoNative.kvDel(k); } catch (e2) {}
    delete mem[k];
  }

  function blank() {
    return {
      v: 1,
      seq: { user: 0, param: 0, notice: 0, post: 0, reply: 0, comment: 0, msg: 0 },
      users: [], params: [], favs: [], likes: [], notices: [], posts: [], replies: [], signs: [], comments: [], msgs: [],
      session: null
    };
  }

  function load() {
    if (DB) return DB;
    try {
      var raw = getKV(KEY);
      DB = raw ? JSON.parse(raw) : blank();
    } catch (e) {
      DB = blank();
    }
    var b = blank();
    for (var k in b) if (DB[k] === undefined) DB[k] = b[k];
    for (var s in b.seq) if (!DB.seq[s]) DB.seq[s] = maxId(DB, s);
    return DB;
  }

  function maxId(db, name) {
    var table = { user: "users", param: "params", notice: "notices", post: "posts", reply: "replies" }[name] || (name + "s");
    var arr = db[table] || [];
    var m = 0;
    for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].id > m) m = arr[i].id;
    return m;
  }

  function save() {
    var ok = false;
    try {
      ok = setKV(KEY, JSON.stringify(load()));
    } catch (e) {
      ok = false;
    }
    try { schedulePush(); } catch (e2) {}
    return ok;
  }

  function nid(name) {
    var db = load();
    db.seq[name] = (db.seq[name] || 0) + 1;
    return db.seq[name];
  }

  function now() { return Math.floor(Date.now() / 1000); }

  /* 首次启动：导入随包携带的旧站用户（只迁用户，其它不迁） */
  function seedUsers() {
    var db = load();
    if (db.seeded || !global.ZIMO_USERS || !global.ZIMO_USERS.length) return;
    var names = {};
    db.users.forEach(function (u) { names[u.name] = 1; });
    var added = 0;
    global.ZIMO_USERS.forEach(function (u) {
      if (names[u.name]) return;
      db.users.push({
        id: nid("user"),
        name: u.name,
        pwd: u.pwd || "",
        salt: u.salt || "",
        exp: Math.min(u.exp || 0, 9999),
        points: Math.min(u.points || 0, 9999),
        is_admin: u.name === "子墨" ? 1 : 0,
        title: u.title || "",
        bio: u.bio || "",
        created_at: u.created_at || now()
      });
      added++;
    });
    db.seeded = 1;
    if (!db.notices.length) {
      db.notices.push({
        id: nid("notice"),
        title: "欢迎来到子墨参数",
        content: "数据统一存在服务器，换设备登录同一账号即可恢复。\n等级越高，发布参数可保留的时间越长：Lv1–3 保留 1 天，Lv4 保留 7 天，Lv5 保留 14 天，Lv6 与官方保留 30 天。",
        created_at: now()
      });
    }
    save();
  }

  function ensureNotice() {
    var db = load();
    if (db.notices.length) return;
    db.notices.push({
      id: nid("notice"),
      title: "欢迎来到子墨参数",
      content: "数据统一存在服务器，换设备登录同一账号即可恢复。\n等级越高，发布参数可保留的时间越长：Lv1–3 保留 1 天，Lv4 保留 7 天，Lv5 保留 14 天，Lv6 与官方保留 30 天。",
      created_at: now()
    });
    save();
  }


  /* ---------- 云端同步：整库快照 + 版本号 ---------- */
  var SYNC_V = "zimo_sync_v";
  var API_KV = "zimo_api_base";
  var API_KEY = "zimo-params-2026-k3y";
  var pushing = false, pendingAgain = false, pushTimer = null;

  /* 直连备用地址：隧道传大快照会被截断，拉不动时自动切这里 */
  var API_ALT = "https://designation-corporations-motherboard-regardless.trycloudflare.com/";

  function apiBase() { return getKV(API_KV) || API_ALT; }
  function setApiBase(b) {
    if (!b) return;
    setKV(API_KV, String(b).replace(/\/+$/, "") + "/");
  }
  function syncVer() { return parseInt(getKV(SYNC_V) || "0", 10) || 0; }

  /* ---------- 传输加密：RSA-OAEP(SHA-256) 包 AES-256-GCM ----------
     每次请求随机 32 字节 AES 密钥 + 12 字节 IV：
       X-Key = base64(RSA-OAEP(aes_key))   X-IV = base64(iv)
       body  = base64(AES-GCM 密文+tag)
     响应同样用该 AES 密钥加密，新 IV 在响应头 X-IV，X-Enc: 1 标记。
     环境不支持 WebCrypto 时自动退回明文，老服务端也照常可用。 */
  var PUB_KV = "zimo_pub_spki";
  var SUBTLE = (global.crypto && global.crypto.subtle) ? global.crypto.subtle : null;
  var pubKey = null, pubLoading = null;

  function b64ToU8(b) {
    b = String(b).replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    var s = global.atob(b), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  function u8ToB64(u) {
    var s = "";
    for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return global.btoa(s);
  }

  function pubPromise() {
    if (pubKey) return Promise.resolve(pubKey);
    if (pubLoading) return pubLoading;
    var cached = getKV(PUB_KV);
    var p = (cached ? Promise.resolve(cached) : new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open("GET", apiBase() + "api/pubkey?_=" + Date.now(), true);
      x.timeout = 10000;
      x.onload = function () {
        var j = null;
        try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
        if (j && j.ok && j.pub) res(j.pub); else rej(new Error("nopub"));
      };
      x.onerror = x.ontimeout = function () { rej(new Error("nopub")); };
      x.send();
    })).then(function (spki) {
      setKV(PUB_KV, spki);
      return SUBTLE.importKey("spki", b64ToU8(spki), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
    });
    pubLoading = p.then(function (k) { pubKey = k; return k; }, function (e) {
      pubLoading = null;
      throw e;
    });
    return pubLoading;
  }

  /* 设备登记头：把当前用户 + 设备信息带给服务端（服务端另记 IP） */
  function devHead() {
    try {
      var uid = 0, name = "";
      try {
        var raw = getKV("zimo_session") || "";
        if (raw && raw.charAt(0) === "{") {
          var so = JSON.parse(raw);
          uid = parseInt((so && so.id) || 0, 10) || 0;
        } else {
          uid = parseInt(raw || "0", 10) || 0;
        }
      } catch (e) {}
      var db = load();
      if (uid && db.users) {
        for (var i = 0; i < db.users.length; i++) {
          if (db.users[i] && db.users[i].id === uid) { name = db.users[i].name || ""; break; }
        }
      }
      var ua = global.navigator ? (global.navigator.userAgent || "") : "";
      var plat = /Android/i.test(ua) ? "Android" : (/iPhone|iPad/i.test(ua) ? "iOS" : (/Windows/i.test(ua) ? "Windows" : (/Mac OS/i.test(ua) ? "macOS" : "Web")));
      var o = {
        uid: uid, name: name, plat: plat, ver: (global.ZIMO_VER || global.APP_VER || ""), ua: ua,
        sw: (global.screen ? global.screen.width : 0), sh: (global.screen ? global.screen.height : 0)
      };
      return global.btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    } catch (e) { return ""; }
  }

  /* method/url/obj: 明文对象；返回 {status, json} */
  /* ---- 签名：HMAC-SHA256，密钥由通道密钥派生，防篡改 + 防重放 ---- */
  var sigKey = null;

  function sigKeyPromise() {
    if (sigKey) return Promise.resolve(sigKey);
    return SUBTLE.digest("SHA-256", new TextEncoder().encode("zimo-sig-v2|" + API_KEY)).then(function (d) {
      return SUBTLE.importKey("raw", d, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    }).then(function (k) { sigKey = k; return k; });
  }

  function hexOf(u) {
    var s = "";
    for (var i = 0; i < u.length; i++) {
      var h = u[i].toString(16);
      if (h.length < 2) h = "0" + h;
      s += h;
    }
    return s;
  }

  function randHex(n) {
    return hexOf(global.crypto.getRandomValues(new Uint8Array(n)));
  }

  /* 旧协议：单层 AES-GCM + 一个 RSA 包（服务端没升级时兜底用） */
  function encSendV1(method, url, obj, timeout) {
    return pubPromise().then(function (pk) {
      var raw = global.crypto.getRandomValues(new Uint8Array(32));
      var iv = global.crypto.getRandomValues(new Uint8Array(12));
      return SUBTLE.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]).then(function (ak) {
        var plain = new TextEncoder().encode(JSON.stringify(obj || {}));
        return SUBTLE.encrypt({ name: "AES-GCM", iv: iv }, ak, plain).then(function (ct) {
          return SUBTLE.encrypt({ name: "RSA-OAEP" }, pk, raw).then(function (ek) {
            return new Promise(function (res, rej) {
              var x = new XMLHttpRequest();
              x.open(method, url, true);
              x.setRequestHeader("Content-Type", "application/octet-stream");
              x.setRequestHeader("X-Zimo-Key", API_KEY);
              x.setRequestHeader("X-Key", u8ToB64(new Uint8Array(ek)));
              x.setRequestHeader("X-IV", u8ToB64(iv));
              var dv = devHead();
              if (dv) x.setRequestHeader("X-Dev", dv);
              x.timeout = timeout || 12000;
              x.onload = function () {
                if (x.status === 0) { rej(new Error("net")); return; }
                var riv = x.getResponseHeader("X-IV");
                if (riv && x.getResponseHeader("X-Enc") === "1") {
                  SUBTLE.decrypt({ name: "AES-GCM", iv: b64ToU8(riv) }, ak, b64ToU8(x.responseText))
                    .then(function (pt) {
                      var j = null;
                      try { j = JSON.parse(new TextDecoder().decode(pt)); } catch (e) { j = null; }
                      res({ status: x.status, json: j });
                    }, function (e) { rej(e); });
                  return;
                }
                var j2 = null;
                try { j2 = JSON.parse(x.responseText); } catch (e2) { j2 = null; }
                res({ status: x.status, json: j2 });
              };
              x.onerror = x.ontimeout = function () { rej(new Error("net")); };
              x.send(u8ToB64(new Uint8Array(ct)));
            });
          });
        });
      });
    });
  }

  /* 双信封：内层 AES-GCM(k1) → 外层 AES-GCM(k2) → 两个 RSA 包，外加 HMAC 签名
     X-Key2/X-IV2 = 内层，X-Key/X-IV = 外层，X-Ts/X-Nonce/X-Sig 防篡改防重放 */
  function encSendV2(method, url, obj, timeout) {
    return Promise.all([pubPromise(), sigKeyPromise()]).then(function (arr) {
      var pk = arr[0], sk = arr[1];
      var k1 = global.crypto.getRandomValues(new Uint8Array(32));
      var k2 = global.crypto.getRandomValues(new Uint8Array(32));
      var ivI = global.crypto.getRandomValues(new Uint8Array(12));
      var ivO = global.crypto.getRandomValues(new Uint8Array(12));
      var plain = new TextEncoder().encode(JSON.stringify(obj || {}));
      return Promise.all([
        SUBTLE.importKey("raw", k1, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]),
        SUBTLE.importKey("raw", k2, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]),
        SUBTLE.encrypt({ name: "RSA-OAEP" }, pk, k1),
        SUBTLE.encrypt({ name: "RSA-OAEP" }, pk, k2)
      ]).then(function (r) {
        var ak1 = r[0], ak2 = r[1];
        var ek1 = new Uint8Array(r[2]), ek2 = new Uint8Array(r[3]);
        return SUBTLE.encrypt({ name: "AES-GCM", iv: ivI }, ak1, plain).then(function (c1) {
          var innerB64 = u8ToB64(new Uint8Array(c1));
          return SUBTLE.encrypt({ name: "AES-GCM", iv: ivO }, ak2, new TextEncoder().encode(innerB64)).then(function (c2) {
            var bodyB64 = u8ToB64(new Uint8Array(c2));
            var ts = Math.floor(Date.now() / 1000);
            var nonce = randHex(8);
            return SUBTLE.sign("HMAC", sk, new TextEncoder().encode(ts + "." + nonce + "." + bodyB64)).then(function (sg) {
              return new Promise(function (res, rej) {
                var x = new XMLHttpRequest();
                x.open(method, url, true);
                x.setRequestHeader("Content-Type", "application/octet-stream");
                x.setRequestHeader("X-Zimo-Key", API_KEY);
                x.setRequestHeader("X-Key", u8ToB64(ek2));
                x.setRequestHeader("X-IV", u8ToB64(ivO));
                x.setRequestHeader("X-Key2", u8ToB64(ek1));
                x.setRequestHeader("X-IV2", u8ToB64(ivI));
                x.setRequestHeader("X-Ts", String(ts));
                x.setRequestHeader("X-Nonce", nonce);
                x.setRequestHeader("X-Sig", hexOf(new Uint8Array(sg)));
                var dv = devHead();
                if (dv) x.setRequestHeader("X-Dev", dv);
                x.timeout = timeout || 12000;
                x.onload = function () {
                  if (x.status === 0) { rej(new Error("net")); return; }
                  var enc = x.getResponseHeader("X-Enc");
                  var rivO = x.getResponseHeader("X-IV");
                  var rivI = x.getResponseHeader("X-IV2");
                  if (enc === "2" && rivO && rivI) {
                    SUBTLE.decrypt({ name: "AES-GCM", iv: b64ToU8(rivO) }, ak2, b64ToU8(x.responseText)).then(function (outer) {
                      return SUBTLE.decrypt({ name: "AES-GCM", iv: b64ToU8(rivI) }, ak1, b64ToU8(new TextDecoder().decode(outer)));
                    }).then(function (pt) {
                      var j = null;
                      try { j = JSON.parse(new TextDecoder().decode(pt)); } catch (e) { j = null; }
                      res({ status: x.status, json: j });
                    }, function (e) { rej(new Error("dec2")); });
                    return;
                  }
                  if (enc === "1" && rivO) {
                    SUBTLE.decrypt({ name: "AES-GCM", iv: b64ToU8(rivO) }, ak2, b64ToU8(x.responseText))
                      .then(function (pt) {
                        var j = null;
                        try { j = JSON.parse(new TextDecoder().decode(pt)); } catch (e) { j = null; }
                        res({ status: x.status, json: j });
                      }, function (e) { rej(new Error("dec1")); });
                    return;
                  }
                  rej(new Error("plainresp"));
                };
                x.onerror = x.ontimeout = function () { rej(new Error("net")); };
                x.send(bodyB64);
              });
            });
          });
        });
      });
    });
  }

  /* method/url/obj: 明文对象；返回 {status, json}；双层失败自动回退单层 */
  function encSend(method, url, obj, timeout) {
    return encSendV2(method, url, obj, timeout).catch(function (e) {
      var m = String(e && e.message || "");
      if (m === "net") throw e;
      return encSendV1(method, url, obj, timeout);
    });
  }


  /* 拉服务端最新快照；服务端更新则覆盖本地并回调 "reload" */
  function applyPull(j, cb) {
    if (!j || !j.ok) { if (cb) cb("fail"); return; }
    if (j.version > syncVer() && j.payload) {
      try { setKV(KEY, j.payload); } catch (e) {}
      setKV(SYNC_V, String(j.version));
      DB = null;
      if (cb) cb("reload");
      return;
    }
    setKV(SYNC_V, String(j.version));
    if (cb) cb("same");
  }

  /* 拉取失败：先换地址，再退回明文 GET。
     加密后的 base64 比原文大 33%，快照涨到 350KB+ 时隧道容易截断，
     明文 + gzip 反而更稳，所以作为最后一层兜底。 */
  function pullRetry(base, cb, firstTry) {
    if (firstTry) {
      var clean = String(base || "").replace(/\/+$/, "");
      if (clean !== API_ALT.replace(/\/+$/, "")) {
        try { setApiBase(API_ALT); } catch (e) {}
        pull(function (st) { if (st === "fail" && cb) cb("fail"); else if (cb) cb(st); });
        return;
      }
      pullPlain(apiBase(), cb);
      return;
    }
    if (cb) cb("fail");
  }

  function pullPlain(base, cb) {
    var x = new XMLHttpRequest();
    x.open("GET", base + "api/state?_=" + Date.now(), true);
    x.setRequestHeader("X-Zimo-Key", API_KEY);
    var dv1 = devHead();
    if (dv1) x.setRequestHeader("X-Dev", dv1);
    x.timeout = 30000;
    x.onload = function () {
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
      if (!j || !j.ok) { if (cb) cb("fail"); return; }
      applyPull(j, cb);
    };
    x.onerror = x.ontimeout = function () { if (cb) cb("fail"); };
    x.send();
  }

  function pull(cb) {
    var base = apiBase();
    if (!base) { if (cb) cb("noapi"); return; }
    if (SUBTLE) {
      encSend("POST", base + "api/pull?_=" + Date.now(), {}, 30000).then(function (r) {
        if (!r || !r.json || !r.json.ok) { pullRetry(base, cb, true); return; }
        applyPull(r.json, cb);
      }, function () { pullPlain(base, cb); });
      return;
    }
    pullPlain(base, cb);
  }

  /* 推本地快照；版本冲突（别的设备先改）时采信服务端并重载 */
  function afterPush(status, j) {
    pushing = false;
    if (status === 200 && j && j.ok) {
      setKV(SYNC_V, String(j.version));
    } else if (status === 409 && j && j.payload) {
      /* 整库冲突：聊天消息不能丢，先把服务端没有的本地消息捡回来再推一次 */
      var keepMsgs = [];
      try {
        var ldb = load();
        var seen = {};
        try {
          (JSON.parse(j.payload).msgs || []).forEach(function (m) {
            seen[(m.uid || 0) + "|" + (m.ts || 0) + "|" + (m.content || "")] = 1;
          });
        } catch (e0) {}
        (ldb.msgs || []).forEach(function (m) {
          if (!seen[(m.uid || 0) + "|" + (m.ts || 0) + "|" + (m.content || "")]) keepMsgs.push(m);
        });
      } catch (e1) {}
      try { setKV(KEY, j.payload); } catch (e) {}
      setKV(SYNC_V, String(j.version));
      DB = null;
      if (keepMsgs.length) {
        var db2 = load();
        db2.msgs = (db2.msgs || []).concat(keepMsgs).slice(-500);
        try { setKV(KEY, JSON.stringify(db2)); } catch (e3) {}
        DB = null;
        setTimeout(function () {
          if (global.ZimoNative && global.ZimoNative.toast) {
            try { global.ZimoNative.toast("已合并其它设备的新数据"); } catch (e) {}
          }
          push();
        }, 4000);
        return;
      }
      setTimeout(function () {
        if (global.ZimoNative && global.ZimoNative.toast) {
          try { global.ZimoNative.toast("数据已在其它设备更新，已同步最新"); } catch (e) {}
        }
        global.location.reload();
      }, 400);
      return;
    }
    if (pendingAgain) { pendingAgain = false; push(); }
  }

  function push() {
    var base = apiBase();
    if (!base) return;
    if (pushing) { pendingAgain = true; return; }
    pushing = true;
    var obj = { base: syncVer(), payload: JSON.stringify(load()) };
    if (SUBTLE) {
      /* 加密通道：网络失败不重发明文，避免同一次修改写两次库 */
      encSend("POST", base + "api/state", obj, 20000).then(function (r) {
        afterPush(r.status, r.json);
      }, function () { pushing = false; });
      return;
    }
    var x = new XMLHttpRequest();
    x.open("POST", base + "api/state", true);
    x.setRequestHeader("Content-Type", "application/json");
    x.setRequestHeader("X-Zimo-Key", API_KEY);
    var dv2 = devHead();
    if (dv2) x.setRequestHeader("X-Dev", dv2);
    x.timeout = 20000;
    x.onload = function () {
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
      afterPush(x.status, j);
    };
    x.onerror = x.ontimeout = function () { pushing = false; };
    x.send(JSON.stringify(obj));
  }

  function schedulePush() {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { pushTimer = null; push(); }, 800);
  }

  /* 官方号登录前的 IP 白名单校验；失败/离线一律放行，避免把自己锁在外面 */
  function ipGate(u) {
    var base = apiBase();
    if (!base) return Promise.resolve({ ok: true, allow: true });
    return encSend("POST", base + "api/ipgate", { id: u.id, name: u.name }, 9000).then(
      function (r) { return (r && r.json) ? r.json : { ok: true, allow: true }; },
      function () { return { ok: true, allow: true, offline: true }; }
    );
  }

  /* 取服务端上该账号当前的密码哈希，本地快照过期时用它兜底登录 */
  function fetchPwd(u) {
    var base = apiBase();
    if (!base) return Promise.resolve(null);
    return encSend("POST", base + "api/userpwd", { id: u.id, name: u.name }, 9000).then(
      function (r) { return (r && r.json && r.json.ok) ? r.json : null; },
      function () { return null; }
    );
  }

  /* 自助改密：直接写服务端权威值，避免整库推送把密码盖回去 */
  function setPwd(u, oldHash, newHash) {
    var base = apiBase();
    if (!base) return Promise.resolve({ ok: false, error: "离线状态，无法改密" });
    return encSend("POST", base + "api/setpwd", { id: u.id, name: u.name, old: oldHash, pwd: newHash }, 12000).then(
      function (r) { return (r && r.json) ? r.json : { ok: false, error: "响应异常" }; },
      function () { return { ok: false, error: "网络不可达" }; }
    );
  }

  global.Store = {
    db: load,
    save: save,
    nid: nid,
    now: now,
    ipGate: ipGate,
    fetchPwd: fetchPwd,
    setPwd: setPwd,
    getKV: getKV,
    setKV: setKV,
    delKV: delKV,
    seedUsers: seedUsers,
    sync: { pull: pull, push: push, apiBase: apiBase, setApiBase: setApiBase, version: syncVer },
    ensureNotice: ensureNotice,
    reset: function () { delKV(KEY); DB = null; load(); },
    loadJSON: function (json) {
      var data = JSON.parse(json);
      if (!data || !data.users) throw new Error("不是有效的备份文件");
      DB = data;
      save();
    }
  };
})(window);
