/* 子墨参数 · 手机云端版 */
(function () {
  var D = null;
  var S = { uid: 0, name: "", exp: 0, points: 0, isAdmin: 0 };

  var LV_THRESH = [0, 50, 150, 400, 900, 1800];
  var LV_NAME = ["", "新人", "学徒", "常驻", "熟客", "资深", "元老"];
  var CATS = ["en", "czr", "pink", "夜猫子", "ap", "doom", "小熊猫", "run", "fi电", "ace", "ct", "ptr"];

  /* 云端更新：只读版本清单，业务数据一律不上传 */
  var APP_CODE = 31;
  var APP_VER = "1.2.9.0";
  /* 给数据层（store.js）上报设备信息时用 */
  try { window.ZIMO_VER = APP_VER; window.ZIMO_CODE = APP_CODE; } catch (e) {}
  /* 多个备用源：原生并发拉取，取 versionCode 最高的那份，避免单节点缓存过期 */
  var UPDATE_BASES = [
    "https://zimo-347.github.io/zimo-update/",
    "https://cdn.jsdelivr.net/gh/zimo-347/zimo-update@main/",
    "https://fastly.jsdelivr.net/gh/zimo-347/zimo-update@main/",
    "https://raw.githubusercontent.com/zimo-347/zimo-update/main/"
  ];

  /* 更新方式可选：云端（GitHub）或服务器（自建），用户自己在「版本」卡片里切换 */
  var UPDATE_SERVER = [
    "https://zimoapi.serveousercontent.com/dl/",
    "https://designation-corporations-motherboard-regardless.trycloudflare.com/dl/"
  ];
  var UPD_SRC_KEY = "zimo_update_src";

  function updSrc() {
    try { return localStorage.getItem(UPD_SRC_KEY) === "server" ? "server" : "cloud"; } catch (e) { return "cloud"; }
  }
  function updBases() { return updSrc() === "server" ? UPDATE_SERVER : UPDATE_BASES; }

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function up(el, sel) {
    while (el && el.nodeType === 1) {
      if (el.matches ? el.matches(sel) : (el.webkitMatchesSelector && el.webkitMatchesSelector(sel))) return el;
      el = el.parentElement;
    }
    return null;
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function now() { return Store.now(); }
  function fmtTs(t) {
    var d = new Date(t * 1000);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
      ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function levelOf(exp) {
    var lv = 1;
    for (var i = 0; i < LV_THRESH.length; i++) if (exp >= LV_THRESH[i]) lv = i + 1;
    return lv;
  }
  function nextNeed(exp) {
    var lv = levelOf(exp);
    return lv >= 6 ? 0 : LV_THRESH[lv];
  }
  function maxDays(lv, admin) {
    if (admin) return 30;
    if (lv >= 6) return 30;
    if (lv === 5) return 14;
    if (lv === 4) return 7;
    return 1;
  }
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove("on"); }, 1800);
  }
  function copyText(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? "已复制到剪贴板" : "复制失败，长按内容手动选择");
  }

  /* ---------- 弹层 ---------- */
  function openSheet(html) {
    $("sheetBody").innerHTML = html;
    $("mask").classList.add("on");
    $("sheet").classList.add("on");
    document.body.classList.add("sheet-on");
  }
  function closeSheet() {
    forceOpen = false;
    try { if (window.ZimoNative && ZimoNative.setBlockBack) ZimoNative.setBlockBack(false); } catch (e) {}
    $("mask").classList.remove("on");
    $("sheet").classList.remove("on");
    document.body.classList.remove("sheet-on");
  }
  var forceOpen = false;
  $("mask").addEventListener("click", function () { if (!forceOpen) closeSheet(); });

  /* ---------- 数据读取 ---------- */
  function userById(id) {
    var us = D.users;
    for (var i = 0; i < us.length; i++) if (us[i].id === id) return us[i];
    return null;
  }
  function paramById(id) {
    for (var i = 0; i < D.params.length; i++) if (D.params[i].id === id) return D.params[i];
    return null;
  }
  function likeCount(pid) {
    var n = 0;
    for (var i = 0; i < D.likes.length; i++) if (D.likes[i].param_id === pid) n++;
    return n;
  }
  function liked(pid) {
    for (var i = 0; i < D.likes.length; i++) if (D.likes[i].param_id === pid && D.likes[i].user_id === S.uid) return true;
    return false;
  }
  function faved(pid) {
    for (var i = 0; i < D.favs.length; i++) if (D.favs[i].param_id === pid && D.favs[i].user_id === S.uid) return true;
    return false;
  }
  function sweep() {
    var t = now(), changed = false;
    D.params.forEach(function (p) {
      if (p.status === "ok" && p.expire_at > 0 && p.expire_at <= t) { p.status = "expired"; changed = true; }
    });
    if (changed) Store.save();
  }
  function leftDays(p) {
    if (!p.expire_at || p.expire_at <= 0) return "永久";
    var d = Math.ceil((p.expire_at - now()) / 86400);
    return (d > 0 ? d : 0) + "天";
  }
  function signDays() {
    var n = 0;
    D.signs.forEach(function (s) { if (s.uid === S.uid) n++; });
    return n;
  }
  function signedToday() {
    var t = today();
    for (var i = 0; i < D.signs.length; i++) if (D.signs[i].uid === S.uid && D.signs[i].day === t) return true;
    return false;
  }

  /* ---------- 会话 ---------- */
  function applyUser(u) {
    S.uid = u.id; S.name = u.name; S.exp = u.exp || 0; S.points = u.points || 0; S.isAdmin = Number(u.is_admin) === 1 ? 1 : 0;
  }
  function refreshS() {
    var u = userById(S.uid);
    if (!u) return false;
    applyUser(u);
    return true;
  }
  /* 会话不只认 id：把昵称和密码哈希一起绑上，
     云端快照被别的设备覆盖、id 撞号时不会悄悄变成别人的号 */
  function sessionSig(u) {
    return String((u && u.pwd) || "") + "|" + String((u && u.salt) || "");
  }
  function saveSession() {
    var u = userById(S.uid);
    if (!u) { clearSession(); return; }
    try { Store.setKV("zimo_last_name", String(u.name || "")); } catch (e) {}
    Store.setKV("zimo_session", JSON.stringify({ id: S.uid, n: String(u.name || ""), s: sessionSig(u) }));
  }
  function readSession() {
    var raw = Store.getKV("zimo_session") || "";
    if (!raw || raw.charAt(0) !== "{") return null;   /* 老格式只存了 uid，认不准是谁，重新登录 */
    try {
      var o = JSON.parse(raw);
      return (o && o.id) ? o : null;
    } catch (e) {
      return null;
    }
  }
  function sessionValid(o) {
    if (!o) return false;
    var u = userById(o.id);
    if (!u) return false;
    if (String(u.name || "") !== String(o.n || "")) return false;
    if (sessionSig(u) && String(o.s || "") !== sessionSig(u)) return false;
    return true;
  }
  function clearSession() {
    Store.delKV("zimo_session");
  }

  function boot() {
    D = Store.db();
    Store.seedUsers();
    Store.ensureNotice();
    D = Store.db();
    /* 云端为主库：先拉一份最新快照，服务端更新就覆盖本地后重载 */
    try {
      Store.sync.pull(function (st) {
        if (st === "reload") { setTimeout(function () { location.reload(); }, 120); return; }
        if (st === "fail") {
          try { toast("云端数据没拉到，重开一次 App 或点聊天 ⟳ 重试"); } catch (e) {}
        }
      });
    } catch (e) {}
    var sess = readSession();
    if (sessionValid(sess)) {
      applyUser(userById(sess.id));
      enterMain();
    } else {
      var hadSession = !!Store.getKV("zimo_session");
      var lastName = Store.getKV("zimo_last_name") || "";
      clearSession();
      if (lastName && $("loginName")) $("loginName").value = lastName;
      if (hadSession && $("loginMsg")) {
        $("loginMsg").textContent = "登录态已失效，重新输一次密码就行（账号已填好）";
      }
      $("login").classList.add("on");
    }
  }

  function enterMain() {
    $("login").classList.remove("on");
    $("main").classList.add("on");
    saveSession();
    go("home");
    chatPollStart();
    setTimeout(function () { doCheck(false); }, 1200);
  }

  /* ---------- 云端更新 ---------- */
  var cloud = { name: "", code: 0, notes: "", url: "", force: false };
  var checking = false;
  var pendingManual = false;

  function verInfo() {
    var v = { name: APP_VER, code: APP_CODE };
    try {
      if (window.ZimoNative && ZimoNative.appVersion) v.name = ZimoNative.appVersion() || APP_VER;
      if (window.ZimoNative && ZimoNative.appVersionCode) {
        var c = ZimoNative.appVersionCode();
        if (c > 0) v.code = c;
      }
    } catch (e) {}
    return v;
  }

  function doCheck(manual) {
    if (manual) toast("正在检查更新…");
    if (!UPDATE_BASES || !UPDATE_BASES.length) {
      if (manual) toast("更新地址未配置");
      return;
    }
    if (!(window.ZimoNative && ZimoNative.checkUpdate)) {
      if (manual) toast("此版本不支持在线更新");
      return;
    }
    if (checking) return;
    checking = true;
    pendingManual = !!manual;
    try {
      ZimoNative.checkUpdate(updBases().join("|"));
    } catch (e) {
      checking = false;
    }
    setTimeout(function () { checking = false; }, 26000);
  }

  /* 原生取回清单后回调：raw 为清单原文，src 为命中的备用源下标 */
  window.__zimoVersion = function (raw, src) {
    checking = false;
    var info = null;
    try { info = JSON.parse(raw); } catch (e) { info = null; }
    var manual = pendingManual;
    pendingManual = false;
    if (!info || !info.versionCode) {
      if (manual) toast("检查失败，请稍后再试");
      renderVer();
      return;
    }
    var bases = updBases();
    var base = bases[src] || bases[0];
    if (info.api) {
      try {
        /* 只在服务端下发的地址真的变了才拉一次，避免每次检查更新都多刷一遍整库 */
        var curBase = String(Store.sync.apiBase() || "").replace(/\/+$/, "");
        var newBase = String(info.api || "").replace(/\/+$/, "");
        if (newBase && newBase !== curBase) {
          Store.sync.setApiBase(info.api);
          Store.sync.pull(function (st) { if (st === "reload") setTimeout(function () { location.reload(); }, 150); });
        }
      } catch (e) {}
    }
    cloud.name = info.versionName || "";
    cloud.code = parseInt(info.versionCode, 10) || 0;
    cloud.notes = info.notes || "";
    cloud.force = !!info.force;
    cloud.url = base + (info.file || "zimo-params.apk");
    renderVer();
    var cur = verInfo();
    if (cloud.code > cur.code) {
      sheetUpdate(cur);
    } else if (manual) {
      toast("已是最新版本 " + cur.name);
    }
  };

  function hotVerNo() {
    try {
      if (window.ZimoNative && ZimoNative.hotVer) return parseInt(ZimoNative.hotVer(), 10) || 0;
    } catch (e) {}
    return 0;
  }

  function renderVer() {
    var box = $("verBox");
    if (!box) return;
    var cur = verInfo();
    var srv = updSrc() === "server";
    var html = '<div class="kv"><span>当前版本</span><span>' + esc(cur.name) + '（' + cur.code + '）</span></div>' +
      '<div class="kv"><span>云端最新</span><span>' +
      (cloud.code ? '<span class="hl">' + esc(cloud.name) + '（' + cloud.code + '）</span>' : "未获取") +
      '</span></div>' +
      '<div class="kv"><span>更新方式</span><span id="updSrcBtn" style="cursor:pointer">' +
      (srv ? "服务器（热更，不用重装）" : "云端 Git（发新包）") + '　<span class="hl">切换</span></span></div>' +
      '<div class="kv"><span>页面版本</span><span>' + (hotVerNo() > 0 ? '热更 v' + hotVerNo() : '内置') + '</span></div>';
    box.innerHTML = html;
    var b = $("updSrcBtn");
    if (b) b.onclick = function () { switchUpdSrc(); };
  }

  function switchUpdSrc() {
    var next = updSrc() === "server" ? "cloud" : "server";
    try { localStorage.setItem(UPD_SRC_KEY, next); } catch (e) {}
    cloud.code = 0; cloud.name = "";
    renderVer();
    toast(next === "server" ? "更新方式已切到服务器" : "更新方式已切到云端");
    doCheck(false);
  }

  var dlRunning = false;
  var lastApk = "";

  function sheetUpdate(cur) {
    var force = !!cloud.force;
    forceOpen = force;
    if (force) { try { if (ZimoNative.setBlockBack) ZimoNative.setBlockBack(true); } catch (e) {} }

    var notes = "";
    if (cloud.notes) {
      var lines = String(cloud.notes).split("\n");
      for (var i = 0; i < lines.length; i++) {
        var t = lines[i].replace(/^\s*\d+\s*[.、．)]\s*/, "").replace(/^\s*[-·•]\s*/, "").trim();
        if (t) notes += '<div class="upd-li">' + esc(t) + '</div>';
      }
      notes = '<div class="upd-notes">' + notes + '</div>';
    }

    openSheet(
      (force ? '' : '<div class="sheet-title"><span>版本更新</span><span class="sheet-close" data-close="1">×</span></div>') +
      '<div class="upd-hero">' +
        '<div class="upd-hero-t">有新版本啦！</div>' +
        '<div class="upd-hero-s">v' + esc(cloud.name) + '　·　当前 v' + esc(cur.name) + '</div>' +
      '</div>' +
      notes +
      '<div class="upd-prog" id="updProg"><div class="upd-bar"><i id="updBar"></i></div>' +
        '<div class="upd-pct" id="updPct">更新中，请耐心等待 0%</div></div>' +
      '<div class="sheet-actions"><button class="btn" id="updGo">立即更新</button>' +
        (force ? '' : '<button class="btn ghost" data-close="1">以后再说</button>') + '</div>' +
      '<div class="upd-tip" id="updTip">' + (force
        ? '本次为强制更新，需更新完成才能继续使用；下载完会自动调起安装器，覆盖安装即可，数据不丢。'
        : '下载完会自动调起系统安装器，覆盖安装即可，数据不丢。') + '</div>'
    );

    $("updGo").onclick = function () { startDownload(); };
  }

  function startDownload() {
    if (dlRunning) return;
    var btn = $("updGo");
    if (btn) { btn.disabled = true; btn.textContent = "下载中…"; }
    var prog = $("updProg");
    if (prog) prog.classList.add("on");
    var pct = $("updPct");
    if (pct) pct.textContent = "更新中，请耐心等待 0%";
    dlRunning = true;
    if (window.ZimoNative && ZimoNative.downloadApk) {
      try { ZimoNative.downloadApk(cloud.url); return; } catch (e) {}
    }
    /* 没有内置下载能力（旧包）时才退回浏览器 */
    dlRunning = false;
    try {
      if (window.ZimoNative && ZimoNative.openUrl) ZimoNative.openUrl(cloud.url);
      else location.href = cloud.url;
    } catch (e) { toast("打开下载失败"); }
    toast("已交给浏览器下载，装完覆盖即可");
  }

  /* 原生下载进度回调 */
  window.__zimoDl = function (p, got, total) {
    var bar = $("updBar"), t = $("updPct");
    if (bar) bar.style.width = (p >= 0 ? p : 6) + "%";
    if (t) {
      if (p >= 0) t.textContent = "更新中，请耐心等待 " + p + "%";
      else t.textContent = "已下载 " + Math.round((got || 0) / 1024) + " KB";
    }
  };
  window.__zimoDlDone = function (path) {
    dlRunning = false;
    lastApk = path || "";
    var bar = $("updBar"), t = $("updPct"), tip = $("updTip"), btn = $("updGo");
    if (bar) bar.style.width = "100%";
    if (t) t.textContent = "下载完成，正在打开安装器…";
    if (tip) tip.textContent = "在安装界面点「安装」即可覆盖，数据不丢。";
    if (btn) {
      btn.disabled = false;
      btn.textContent = "重新打开安装";
      btn.onclick = function () {
        try { ZimoNative.installApk(lastApk); } catch (e) { toast("调起安装失败"); }
      };
    }
    try { ZimoNative.installApk(path); } catch (e) { toast("调起安装失败"); }
  };
  window.__zimoDlFail = function (msg) {
    dlRunning = false;
    var t = $("updPct"), btn = $("updGo");
    if (t) t.textContent = "下载失败" + (msg ? "：" + msg : "");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "重新下载";
      btn.onclick = function () { startDownload(); };
    }
    if (!$("updBrowser")) {
      var acts = document.querySelector(".sheet-actions");
      if (acts) {
        var b2 = document.createElement("button");
        b2.className = "btn ghost";
        b2.id = "updBrowser";
        b2.textContent = "改用浏览器下载";
        b2.onclick = function () {
          try {
            if (window.ZimoNative && ZimoNative.openUrl) ZimoNative.openUrl(cloud.url);
            else location.href = cloud.url;
          } catch (e) { toast("打开下载失败"); }
        };
        acts.appendChild(b2);
      }
    }
    toast("下载失败，请检查网络后重试");
  };

  /* ---------- 登录/注册 ---------- */
  function login() {
    var name = $("loginName").value.trim();
    var pwd = ($("loginPwd").value||"").replace(/^[\s\u3000]+|[\s\u3000]+$/g,"");
    var msg = $("loginMsg");
    if (!name) { msg.textContent = "请输入账号"; return; }
    var u = null;
    for (var i = 0; i < D.users.length; i++) if (D.users[i].name === name) { u = D.users[i]; break; }
    if (!u) { msg.textContent = "账号不存在"; return; }
    msg.textContent = "正在校验…";
    setTimeout(function () {
      var ok = false;
      try { ok = ZHash.checkPwd(pwd, u.pwd, u.salt); } catch (e) { ok = false; }
      if (!ok) {
        // 本地快照可能过期：直接问服务端要当前密码哈希再判一次
        $("loginMsg").textContent = "同步云端…";
        (Store.fetchPwd ? Store.fetchPwd(u) : Promise.resolve(null)).then(function (p) {
          if (p && p.pwd) {
            u.pwd = p.pwd;
            u.salt = p.salt || "";
            var ok3 = false;
            try { ok3 = ZHash.checkPwd(pwd, u.pwd, u.salt); } catch (e) { ok3 = false; }
            if (ok3) { try { Store.save(); } catch (e) {} done(); return; }
          }
          $("loginMsg").textContent = "密码不对";
        }, function () { $("loginMsg").textContent = "密码不对"; });
        return;
      }
      function done() {
        $("loginMsg").textContent = "";
        applyUser(u);
        try { Store.setKV("zimo_last_name", String(u.name || "")); } catch (e) {}
        enterMain();
        toast("欢迎回来，" + u.name);
      }
      if (Number(u.is_admin) === 1 && Store.ipGate) {
        $("loginMsg").textContent = "校验登录网络…";
        Store.ipGate(u).then(function (g) {
          if (g && g.allow === false) {
            $("loginMsg").textContent = "该账号已绑定 IP，" + (g.ip ? "当前网络 " + g.ip + " " : "当前网络") + "未放行" + (g.pending ? "（已在后台留下申请）" : "");
            return;
          }
          done();
        }, done);
        return;
      }
      done();
    }, 30);
  }

  function register() {
    var name = $("loginName").value.trim();
    var pwd = ($("loginPwd").value||"").replace(/^[\s\u3000]+|[\s\u3000]+$/g,"");
    var msg = $("loginMsg");
    if (name.length < 2 || name.length > 16) { msg.textContent = "账号 2–16 个字符"; return; }
    if (pwd.length < 4) { msg.textContent = "密码至少 4 位"; return; }
    for (var i = 0; i < D.users.length; i++) if (D.users[i].name === name) { msg.textContent = "这个账号已存在"; return; }
    msg.textContent = "正在创建…";
    setTimeout(function () {
      var maxId = 0;
      D.users.forEach(function (x) { var v = Number(x && x.id) || 0; if (v > maxId) maxId = v; });
      var newId = maxId + 1;
      if ((D.seq.user || 0) < newId) D.seq.user = newId;   /* 用现有最大 id+1，别跟别的设备撞号 */
      var u = {
        id: newId, name: name, pwd: ZHash.makePwd(pwd), salt: "", exp: 0, points: 0,
        is_admin: D.users.length === 0 ? 1 : 0, title: "", bio: "", created_at: now()
      };
      D.users.push(u);
      Store.save();
      applyUser(u);
      enterMain();
      toast(Number(u.is_admin) === 1 ? "注册成功，你是第一个账号，已获得官方权限" : "注册成功");
    }, 30);
  }

  /* ---------- 顶栏 / 刷新 ---------- */
  function refreshStat() {
    var lv = levelOf(S.exp), nx = nextNeed(S.exp);
    $("statPill").textContent = S.name + " · Lv" + lv + " · 经验 " + S.exp + (nx ? "/" + nx : "") + " · 积分 " + S.points;
  }

  /* ---------- 首页 ---------- */
  function renderHome() {
    var lv = levelOf(S.exp), nx = nextNeed(S.exp);
    $("helloName").textContent = "你好，" + S.name;
    $("helloMeta").textContent = "Lv" + lv + " · " + LV_NAME[lv] + "　经验 " + S.exp + (nx ? "/" + nx : "（满级）");
    var pct = nx ? Math.min(100, Math.round(S.exp / nx * 100)) : 100;
    var bar = $("expBar");
    bar.style.width = pct + "%";
    bar.style.background = nx ? "var(--acc)" : "var(--ok)";

    var btn = $("btnSign"), done = signedToday();
    btn.textContent = done ? "今日已签" : "今日签到 +12";
    btn.className = "btn sm " + (done ? "muted" : "ok");

    var tip = "可发布参数保留 " + maxDays(lv, S.isAdmin) + " 天";
    var days = signDays();
    if (days) tip += "　累计签到 " + days + " 天";
    $("signTip").textContent = tip;

    var html = "";
    var list = D.notices.slice().sort(function (a, b) { return b.id - a.id; }).slice(0, 8);
    if (!list.length) html = '<div class="empty">还没有公告</div>';
    list.forEach(function (n) {
      html += '<div class="notice"><h4>' + esc(n.title) + '</h4><p>' + esc(n.content) + '</p>' +
        '<span class="tiny">' + fmtTs(n.created_at) + '</span></div>';
    });
    $("noticeList").innerHTML = html;
    refreshStat();
  }

  function doSign() {
    if (signedToday()) { toast("今天已经签过了，明天再来"); return; }
    D.signs.push({ uid: S.uid, day: today() });
    var u = userById(S.uid);
    u.exp = (u.exp || 0) + 12;
    u.points = (u.points || 0) + 12;
    Store.save();
    refreshS();
    renderHome();
    toast("签到成功 +12 经验 +12 积分");
  }

  /* ---------- 参数 ---------- */
  function renderParams() {
    sweep();
    var kw = ($("searchInput").value || "").trim().toLowerCase();
    var cat = $("catSelect").value;
    var rows = D.params.filter(function (p) {
      if (p.status !== "ok") return false;
      if (cat && cat !== "全部" && p.cat !== cat) return false;
      if (kw && (p.title + " " + p.content).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    }).sort(function (a, b) { return b.id - a.id; });

    $("paramsCount").textContent = "共 " + rows.length + " 条";
    if (!rows.length) {
      $("paramsList").innerHTML = '<div class="empty">' + (kw ? "没有匹配的参数" : "还没有参数，点右上角发布") + '</div>';
      return;
    }
    var html = "";
    rows.forEach(function (p) {
      var au = userById(p.author_id);
      html += '<div class="pcard" data-pid="' + p.id + '">' +
        '<div class="pcard-main">' +
        '<div class="pcard-title">' + esc(p.title) + '</div>' +
        '<div class="pcard-sub">更新日期：' + fmtTs(p.created_at) + ' · ' + esc(p.cat) +
        ' · ' + esc(au ? au.name : "已注销") + '</div>' +
        '</div>' +
        '<div class="rate"><span class="star">★</span>' + likeCount(p.id) + '</div>' +
        '<div class="ver-pill">' + leftDays(p) + '</div>' +
        '</div>';
    });
    $("paramsList").innerHTML = html;
  }

  function sheetDetail(pid) {
    var p = paramById(pid);
    if (!p) return;
    p.views = (p.views || 0) + 1;
    Store.save();
    var au = userById(p.author_id);
    var mine = p.author_id === S.uid;
    var html = '<div class="sheet-title"><span>' + esc(p.title) + '</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="detail-meta">' +
      '<span class="pill">' + esc(p.cat) + '</span>' +
      '<span class="pill">作者 ' + esc(au ? au.name : "已注销") + '</span>' +
      '<span class="pill">浏览 ' + (p.views || 0) + '</span>' +
      '<span class="pill gold">★ ' + likeCount(p.id) + '</span>' +
      '<span class="pill">' + leftDays(p) + '</span>' +
      '</div>' +
      '<div class="detail-body" id="detailText">' + esc(p.content) + '</div>' +
      '<div class="sheet-actions">' +
      '<button class="btn ghost" id="btnCopy">复制内容</button>' +
      '<button class="btn ' + (liked(p.id) ? "gold" : "ghost") + '" id="btnLike">' + (liked(p.id) ? "已赞 " : "点赞 ") + likeCount(p.id) + '</button>' +
      '</div>' +
      '<div class="section-title" style="margin-top:16px">评论 <span class="tiny" id="cmtN"></span></div>' +
      '<div id="cmtList"></div>' +
      '<div class="cmt-bar"><input class="input cmt-input" id="cmtInput" maxlength="200" placeholder="说点什么…">' +
      '<button class="btn ok sm" id="cmtSend">发送</button></div>' +
      (mine ? '<div class="sheet-actions"><button class="btn muted" id="btnDelParam">删除这个参数</button></div>' : '');
    openSheet(html);

    function cmtHtml() {
      var rows = D.comments.filter(function (c) { return c.param_id === p.id; })
        .sort(function (a, b) { return a.id - b.id; });
      $("cmtN").textContent = rows.length ? rows.length + " 条" : "";
      if (!rows.length) { $("cmtList").innerHTML = '<div class="empty">还没有评论，来第一个</div>'; return; }
      var h = "";
      rows.forEach(function (c) {
        var u = userById(c.user_id);
        var own = c.user_id === S.uid;
        h += '<div class="cmt" data-cid="' + c.id + '">' +
          '<div class="cmt-head"><span class="cmt-name">' + esc(u ? u.name : "已注销") + '</span>' +
          '<span class="cmt-time">' + fmtTs(c.ts || 0) + '</span>' +
          (own ? '<span class="cmt-del" data-del="' + c.id + '">删除</span>' : '') +
          '</div><div class="cmt-body">' + esc(c.content) + '</div></div>';
      });
      $("cmtList").innerHTML = h;
      qsa(".cmt-del", $("cmtList")).forEach(function (el) {
        el.onclick = function () {
          var cid = Number(el.getAttribute("data-del"));
          D.comments = D.comments.filter(function (c) { return c.id !== cid; });
          Store.save();
          cmtHtml();
          toast("已删除");
        };
      });
    }
    cmtHtml();
    $("cmtSend").onclick = function () {
      var t = ($("cmtInput").value || "").trim();
      if (!t) { toast("先写点内容"); return; }
      if (t.length > 200) { toast("评论最多 200 字"); return; }
      D.comments.push({ id: Store.nid("comment"), param_id: p.id, user_id: S.uid, content: t, ts: now() });
      Store.save();
      $("cmtInput").value = "";
      cmtHtml();
      toast("评论已发送");
    };

    $("btnCopy").onclick = function () { copyText(p.content); };
    $("btnLike").onclick = function () {
      if (liked(p.id)) {
        D.likes = D.likes.filter(function (l) { return !(l.param_id === p.id && l.user_id === S.uid); });
      } else {
        D.likes.push({ param_id: p.id, user_id: S.uid });
      }
      Store.save();
      var on = liked(p.id);
      $("btnLike").className = "btn " + (on ? "gold" : "ghost");
      $("btnLike").textContent = (on ? "已赞 " : "点赞 ") + likeCount(p.id);
      renderParams();
      toast(on ? "已点赞" : "已取消点赞");
    };
    var del = $("btnDelParam");
    if (del) del.onclick = function () {
      D.params = D.params.filter(function (x) { return x.id !== p.id; });
      Store.save();
      closeSheet();
      renderParams();
      toast("已删除");
    };
  }

  function sheetPublish() {
    var lv = levelOf(S.exp), days = maxDays(lv, S.isAdmin);
    var cats = CATS.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join("");
    openSheet('<div class="sheet-title"><span>发布参数</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="form-label">标题</div><input class="input" id="pTitle" maxlength="40" placeholder="例如：夜猫子 17.0 稳定参数">' +
      '<div class="form-label">分类</div><select class="select" id="pCat">' + cats + '</select>' +
      '<div class="form-label">内容</div><textarea class="textarea" id="pContent" placeholder="把参数内容贴在这里…"></textarea>' +
      '<div class="tiny" style="margin-top:10px">按你当前等级，这条参数会保留 ' + days + ' 天，到期自动下架。</div>' +
      '<div class="sheet-actions"><button class="btn ok" id="pOk">发布</button><button class="btn ghost" data-close="1">取消</button></div>');
    $("pOk").onclick = function () {
      var t = $("pTitle").value.trim(), c = $("pContent").value.trim(), cat = $("pCat").value;
      if (!t) { toast("标题不能为空"); return; }
      if (!c) { toast("内容不能为空"); return; }
      D.params.push({
        id: Store.nid("param"), title: t, cat: cat, content: c, author_id: S.uid,
        views: 0, created_at: now(), expire_at: now() + days * 86400, status: "ok"
      });
      Store.save();
      closeSheet();
      go("params");
      renderParams();
      toast("发布成功");
    };
  }

  /* ---------- 社区聊天 ---------- */
  function msgRows() {
    return (D.msgs || []).slice().sort(function (a, b) {
      return (a.ts || 0) - (b.ts || 0) || (a.id - b.id);
    });
  }
  function myMsgCount() {
    return (D.msgs || []).filter(function (m) { return m.uid === S.uid; }).length;
  }
  function renderChat() {
    if (!D) D = Store.db();
    var box = $("chatList");
    if (!box) return;
    var rows = msgRows().slice(-200);
    var cnt = $("chatCount");
    if (cnt) cnt.textContent = rows.length ? "共 " + rows.length + " 条" : "";
    if (!rows.length) {
      box.innerHTML = '<div class="empty">还没有人说话，先来一句</div>';
      return;
    }
    var html = "";
    rows.forEach(function (m) {
      var isBot = (m.bot === 1 || m.uid === 0);
      var mine = !isBot && m.uid === S.uid;
      var u = userById(m.uid);
      var nm = isBot ? (m.name || "子墨机器人") : (m.name || (u ? u.name : "已注销"));
      var body = m.content || "";
      var purl = "";
      var pi = body.indexOf("PLAY:");
      if (pi >= 0) {
        purl = body.slice(pi + 5).replace(/\s+$/, "");
        body = body.slice(0, pi).replace(/\s+$/, "");
      }
      var cls = "chat-row" + (mine ? " me" : "") + (isBot ? " bot" : "");
      html += '<div class="' + cls + '" data-mid="' + m.id + '">' +
        '<div class="chat-av">' + esc(isBot ? "机" : String(nm || "?").slice(0, 1)) + '</div>' +
        '<div class="chat-main"><div class="chat-head"><span class="chat-name">' + esc(nm) + '</span>' +
        '<span class="chat-time">' + fmtTs(m.ts || 0) + '</span></div>' +
        '<div class="chat-bub">' + esc(body) +
        (purl ? '<div class="play-btn" data-url="' + esc(purl) + '">▶ 播放</div>' : '') +
        '</div></div></div>';
    });
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
    qsa(".chat-row.me", box).forEach(function (el) {
      el.onclick = function () {
        var mid = Number(el.getAttribute("data-mid"));
        if (!confirm("删除这条消息？")) return;
        D.msgs = (D.msgs || []).filter(function (m) { return m.id !== mid; });
        Store.save();
        renderChat();
        toast("已删除");
      };
    });
    qsa(".play-btn", box).forEach(function (el) {
      el.onclick = function (ev) {
        if (ev) ev.stopPropagation();
        playUrl(el.getAttribute("data-url"), el);
      };
    });
  }

  var chatAudio = null;
  function playUrl(url, el) {
    try {
      if (chatAudio) {
        chatAudio.pause();
        chatAudio = null;
      }
      qsa(".play-btn.on").forEach(function (b) {
        b.classList.remove("on");
        b.textContent = "▶ 播放";
      });
      if (el.classList.contains("on")) { return; }
      if (!url) { toast("没有播放地址"); return; }
      var a = new Audio(url);
      a.onended = function () { el.classList.remove("on"); el.textContent = "▶ 播放"; };
      a.onerror = function () { el.classList.remove("on"); el.textContent = "▶ 播放"; toast("这个地址播不了，重新点歌换一首"); };
      chatAudio = a;
      var pr = a.play();
      if (pr && pr.catch) {
        pr.catch(function () { el.classList.remove("on"); el.textContent = "▶ 播放"; toast("播放失败，换一首试试"); });
      }
      el.classList.add("on");
      el.textContent = "⏸ 停一下";
    } catch (e) {
      toast("播放失败");
    }
  }
  function sendChat() {
    if (!S.uid) { toast("先登录"); return; }
    var inp = $("chatInput");
    if (!inp) return;
    var v = String(inp.value || "").replace(/^\s+|\s+$/g, "");
    if (!v) { toast("说点什么"); return; }
    if (v.length > 200) { toast("一条最多 200 字"); return; }
    D.msgs = (D.msgs || []).concat([{
      id: Store.nid("msg"), uid: S.uid, name: S.name, content: v, ts: now()
    }]);
    if (D.msgs.length > 500) D.msgs = D.msgs.slice(-500);
    Store.save();
    inp.value = "";
    renderChat();
  }
  var chatTimer = null;
  var chatBusy = false;
  function chatPullOnce() {
    if (chatBusy) return;
    chatBusy = true;
    try {
      Store.sync.pull(function (st) {
        chatBusy = false;
        if (st === "reload") { D = Store.db(); refreshS(); renderChat(); }
      });
    } catch (e) { chatBusy = false; }
  }
  function renderChatNow() { renderChat(); chatPullOnce(); }
  function chatPollStart() {
    if (chatTimer) return;
    /* 只在聊天页前台时每 60 秒补一次；切走或退到后台完全不拉 */
    chatTimer = setInterval(function () {
      try {
        if (document.hidden) return;
        var pg = document.querySelector(".page.on");
        if (!pg || pg.getAttribute("data-page") !== "chat") return;
        chatPullOnce();
      } catch (e) {}
    }, 60000);
  }

  /* ---------- 排行 ---------- */
  function renderRank() {
    var all = D.users.slice().sort(function (a, b) {
      if ((b.exp || 0) !== (a.exp || 0)) return (b.exp || 0) - (a.exp || 0);
      return (b.points || 0) - (a.points || 0);
    });
    var myIdx = 0;
    all.forEach(function (u, i) { if (u.id === S.uid) myIdx = i + 1; });
    $("myRank").textContent = "我的排名：第 " + (myIdx || "-") + " 名 / 共 " + all.length + " 人";
    var marks = ["①", "②", "③"];
    var html = "";
    all.slice(0, 100).forEach(function (u, i) {
      var lv = levelOf(u.exp || 0);
      var top = i < 3;
      html += '<div class="rank-row' + (u.id === S.uid ? " me" : "") + '">' +
        '<div class="rank-no' + (top ? " top" : "") + '">' + (top ? marks[i] : i + 1) + '</div>' +
        '<div class="rank-name">' + esc(u.name) + (u.id === S.uid ? "（我）" : "") +
        (Number(u.is_admin) === 1 ? ' <span class="pin-mark">官方</span>' : "") + '</div>' +
        '<div class="rank-exp">Lv' + lv + ' · ' + (u.exp || 0) + ' 经验</div></div>';
    });
    $("rankList").innerHTML = html;
  }

  /* ---------- 我的 ---------- */
  function renderMe() {
    var u = userById(S.uid);
    var lv = levelOf(u.exp || 0);
    $("meAvatar").textContent = (u.name || "?").slice(0, 1);
    $("meName").innerHTML = esc(u.name) + (Number(u.is_admin) === 1 ? ' <span class="pin-mark">官方</span>' : '');
    $("meMeta").textContent = "Lv" + lv + " · " + LV_NAME[lv] + "　经验 " + (u.exp || 0) +
      "　积分 " + (u.points || 0) + "　保留 " + maxDays(lv, Number(u.is_admin) === 1) + " 天";

    var mine = D.params.filter(function (p) { return p.author_id === S.uid; });
    var chatN = myMsgCount();
    var cmtN = D.comments.filter(function (c) { return c.user_id === S.uid; }).length;
    var likeN = D.likes.filter(function (l) {
      var p0 = paramById(l.param_id);
      return p0 && p0.author_id === S.uid;
    }).length;
    var viewsN = 0;
    mine.forEach(function (p) { viewsN += (p.views || 0); });
    $("meStats").innerHTML =
      '<div class="kv"><span>发布的参数</span><span>' + mine.length + ' 条</span></div>' +
      '<div class="kv"><span>聊天消息</span><span>' + chatN + ' 条</span></div>' +
      '<div class="kv"><span>我发起的评论</span><span>' + cmtN + ' 条</span></div>' +
      '<div class="kv"><span>收到点赞</span><span>' + likeN + ' 个</span></div>' +
      '<div class="kv"><span>参数总浏览</span><span>' + viewsN + ' 次</span></div>' +
      '<div class="kv"><span>累计签到</span><span>' + signDays() + ' 天</span></div>' +
      '<div class="kv"><span>注册时间</span><span>' + fmtTs(u.created_at || now()) + '</span></div>' +
      '<div class="kv"><span>数据位置</span><span>' + (Store.sync.apiBase() ? "云端（已同步）" : "本机（离线）") + '</span></div>';

    var rows = mine.sort(function (a, b) { return b.id - a.id; });
    var bprof = $("btnProfile");
    if (bprof) bprof.onclick = sheetProfile;
    renderVer();
    if (!rows.length) { $("myParams").innerHTML = '<div class="empty">还没发布过参数</div>'; return; }
    var html = "";
    rows.forEach(function (p) {
      html += '<div class="pcard" data-pid="' + p.id + '">' +
        '<div class="pcard-main"><div class="pcard-title">' + esc(p.title) + '</div>' +
        '<div class="pcard-sub">' + esc(p.cat) + ' · 浏览 ' + (p.views || 0) + ' · ' +
        (p.status === "ok" ? leftDays(p) : "已过期") + '</div></div>' +
        '<div class="rate"><span class="star">★</span>' + likeCount(p.id) + '</div></div>';
    });
    $("myParams").innerHTML = html;
  }

  /* ---------- 个人信息 ---------- */
  function sheetProfile() {
    var u = userById(S.uid);
    if (!u) { toast("登录状态失效，重新登录"); return; }
    var lv = levelOf(u.exp || 0);
    var admin = Number(u.is_admin) === 1;
    var mine = D.params.filter(function (p) { return p.author_id === S.uid; });
    var chatN = myMsgCount();
    var myCmts = D.comments.filter(function (c) { return c.user_id === S.uid; })
      .sort(function (a, b) { return b.id - a.id; });
    var likeN = 0, viewsN = 0;
    mine.forEach(function (p) { viewsN += (p.views || 0); likeN += likeCount(p.id); });
    var need = nextNeed(u.exp || 0);
    var cmtRows = myCmts.slice(0, 8).map(function (c) {
      var p = paramById(c.param_id);
      return '<div class="cmt"><div class="cmt-head"><span class="cmt-name">' +
        esc(p ? p.title : "参数已删除") + '</span><span class="cmt-time">' + fmtTs(c.ts || 0) + '</span></div>' +
        '<div class="cmt-body">' + esc(c.content) + '</div></div>';
    }).join("");
    openSheet('<div class="sheet-title"><span>个人信息</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="prof-top"><div class="avatar">' + esc((u.name || "?").slice(0, 1)) + '</div>' +
      '<div style="flex:1;min-width:0"><div class="prof-name">' + esc(u.name) +
      (admin ? ' <span class="pin-mark">官方</span>' : '') + '</div>' +
      '<div class="prof-sub">Lv' + lv + ' · ' + LV_NAME[lv] + '　经验 ' + (u.exp || 0) + (need ? ' / ' + need : '') + '</div>' +
      '<div class="bar-wrap" style="margin-top:8px"><div class="bar-fill" style="width:' +
      (need ? Math.min(100, Math.round((u.exp || 0) / need * 100)) : 100) + '%"></div></div></div></div>' +
      '<div class="prof-grid">' +
      '<div class="prof-cell"><b>' + (u.points || 0) + '</b><span>积分</span></div>' +
      '<div class="prof-cell"><b>' + mine.length + '</b><span>发布</span></div>' +
      '<div class="prof-cell"><b>' + chatN + '</b><span>聊天</span></div>' +
      '<div class="prof-cell"><b>' + myCmts.length + '</b><span>评论</span></div>' +
      '</div>' +
      '<div class="kv"><span>账号</span><span>' + esc(u.name) + '</span></div>' +
      '<div class="kv"><span>用户 ID</span><span>#' + u.id + '</span></div>' +
      '<div class="kv"><span>参数保留</span><span>' + maxDays(lv, admin) + ' 天</span></div>' +
      '<div class="kv"><span>收到点赞</span><span>' + likeN + ' 个</span></div>' +
      '<div class="kv"><span>参数总浏览</span><span>' + viewsN + ' 次</span></div>' +
      '<div class="kv"><span>累计签到</span><span>' + signDays() + ' 天</span></div>' +
      '<div class="kv"><span>注册时间</span><span>' + fmtTs(u.created_at || now()) + '</span></div>' +
      '<div class="section-title" style="margin-top:16px">我的评论</div>' +
      (cmtRows || '<div class="empty">还没发过评论</div>') +
      '<div class="sheet-actions" style="margin-top:14px"><button class="btn ghost" data-close="1">关闭</button></div>');
  }

  function sheetPwd() {
    openSheet('<div class="sheet-title"><span>修改密码</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="form-label">原密码</div><input class="input" type="password" id="oldPwd">' +
      '<div class="form-label">新密码</div><input class="input" type="password" id="newPwd">' +
      '<div class="sheet-actions"><button class="btn" id="pwdOk">保存</button><button class="btn ghost" data-close="1">取消</button></div>');
    $("pwdOk").onclick = function () {
      var u = userById(S.uid);
      var oldp = ($("oldPwd").value || "").trim(), np = ($("newPwd").value || "").trim();
      if (np.length < 4) { toast("新密码至少 4 位"); return; }
      function run() {
        var ok = false;
        try { ok = ZHash.checkPwd(oldp, u.pwd, u.salt); } catch (e) { ok = false; }
        if (!ok) { toast("原密码不对"); return; }
        var ph = ZHash.makePwd(np);
        function settle() {
          u.pwd = ph;
          u.salt = "";
          Store.save();
          closeSheet();
          toast("密码已修改");
        }
        if (Store.setPwd && Store.sync.apiBase && Store.sync.apiBase()) {
          toast("正在写入…");
          Store.setPwd(u, u.pwd, ph).then(function (j) {
            if (j && j.ok) { settle(); return; }
            toast(j && j.error ? j.error : "改密失败，检查网络");
          }, function () { toast("改密失败，检查网络"); });
          return;
        }
        settle();
      }
      if (Store.fetchPwd) {
        toast("正在核对原密码…");
        Store.fetchPwd(u).then(function (p) {
          if (p && p.pwd) { u.pwd = p.pwd; u.salt = p.salt || ""; }
          run();
        }, run);
        return;
      }
      run();
    };
  }

  function sheetNotice() {
    if (!S.isAdmin) { toast("只有官方账号能发公告"); return; }
    openSheet('<div class="sheet-title"><span>发布公告</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="form-label">标题</div><input class="input" id="nTitle" maxlength="30">' +
      '<div class="form-label">内容</div><textarea class="textarea" id="nContent"></textarea>' +
      '<div class="sheet-actions"><button class="btn ok" id="nOk">发布</button><button class="btn ghost" data-close="1">取消</button></div>');
    $("nOk").onclick = function () {
      var t = $("nTitle").value.trim(), c = $("nContent").value.trim();
      if (!t || !c) { toast("标题和内容都要填"); return; }
      D.notices.push({ id: Store.nid("notice"), title: t, content: c, created_at: now() });
      Store.save();
      closeSheet();
      renderHome();
      toast("公告已发布");
    };
  }

  function sheetBackup() {
    var json = JSON.stringify(D);
    openSheet('<div class="sheet-title"><span>导出备份</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="tiny" style="margin-bottom:10px">复制下面这段内容保存好，换手机时粘贴到「导入备份」即可恢复全部数据。</div>' +
      '<textarea class="textarea" id="bakText" style="min-height:180px;font-size:11px"></textarea>' +
      '<div class="sheet-actions"><button class="btn" id="bakCopy">复制</button><button class="btn ghost" data-close="1">关闭</button></div>');
    $("bakText").value = json;
    $("bakCopy").onclick = function () { copyText($("bakText").value); };
  }

  function sheetRestore() {
    openSheet('<div class="sheet-title"><span>导入备份</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="tiny" style="margin-bottom:10px">把之前导出的备份内容整段粘贴进来，导入会覆盖当前本机数据。</div>' +
      '<textarea class="textarea" id="resText" style="min-height:180px;font-size:11px" placeholder="粘贴备份 JSON…"></textarea>' +
      '<div class="sheet-actions"><button class="btn ok" id="resOk">导入并覆盖</button><button class="btn ghost" data-close="1">取消</button></div>');
    $("resOk").onclick = function () {
      var txt = $("resText").value.trim();
      if (!txt) { toast("请先粘贴备份内容"); return; }
      try {
        Store.loadJSON(txt);
      } catch (e) {
        toast("导入失败：" + e.message);
        return;
      }
      D = Store.db();
      closeSheet();
      location.reload();
    };
  }

  function logout() {
    clearSession();
    S = { uid: 0, name: "", exp: 0, points: 0, isAdmin: 0 };
    $("main").classList.remove("on");
    $("login").classList.add("on");
    $("loginPwd").value = "";
    toast("已退出登录");
  }

  /* ---------- 贴吧 ---------- */
  function renderTieba() {
    var rows = D.posts.slice().sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      return b.id - a.id;
    });
    if (!rows.length) { $("postList").innerHTML = '<div class="empty">还没有帖子，点右上角发帖</div>'; return; }
    var html = "";
    rows.forEach(function (p) {
      var au = userById(p.author_id);
      var rc = D.replies.filter(function (r) { return r.post_id === p.id; }).length;
      var body = p.content.length > 90 ? p.content.slice(0, 90) + "…" : p.content;
      html += '<div class="post" data-post="' + p.id + '">' +
        '<h4>' + (p.pinned ? '<span class="pin-mark">置顶</span>' : '') + esc(p.title) + '</h4>' +
        '<p>' + esc(body) + '</p>' +
        (p.img ? '<img src="' + p.img + '" alt="">' : '') +
        '<div class="meta"><span>' + esc(au ? au.name : "已注销") + ' · ' + fmtTs(p.created_at) + '</span><span>' + rc + ' 回复</span></div>' +
        '</div>';
    });
    $("postList").innerHTML = html;
  }

  var pendingImg = "";

  function sheetNewPost() {
    pendingImg = "";
    openSheet('<div class="sheet-title"><span>发帖</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="form-label">标题</div><input class="input" id="tTitle" maxlength="40">' +
      '<div class="form-label">内容</div><textarea class="textarea" id="tContent"></textarea>' +
      '<div class="form-label">图片（可选，超过 900KB 会自动压缩）</div>' +
      '<div style="display:flex;gap:10px;align-items:center"><button class="btn ghost sm" id="tPic">选择图片</button>' +
      '<span class="tiny" id="tPicInfo">未选择</span></div>' +
      '<div class="sheet-actions"><button class="btn ok" id="tOk">发布</button><button class="btn ghost" data-close="1">取消</button></div>');
    $("tPic").onclick = function () {
      var f = $("filePicker");
      f.value = "";
      f.onchange = function () {
        var file = f.files && f.files[0];
        if (!file) return;
        compressImage(file, function (dataUrl) {
          pendingImg = dataUrl;
          $("tPicInfo").textContent = "已选择（" + Math.round(dataUrl.length * 0.75 / 1024) + " KB）";
        });
      };
      f.click();
    };
    $("tOk").onclick = function () {
      var t = $("tTitle").value.trim(), c = $("tContent").value.trim();
      if (!t) { toast("标题不能为空"); return; }
      if (!c && !pendingImg) { toast("内容和图片至少填一个"); return; }
      D.posts.push({
        id: Store.nid("post"), title: t, content: c, author_id: S.uid,
        created_at: now(), pinned: 0, img: pendingImg
      });
      try {
        Store.save();
      } catch (e) {
        toast("本机存储空间不足，试试换小一点的图片");
        return;
      }
      closeSheet();
      renderTieba();
      toast("发布成功");
    };
  }

  function compressImage(file, cb) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var max = 1080, w = img.width, h = img.height;
      if (w > max) { h = Math.round(h * max / w); w = max; }
      var cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      var q = 0.82, data = cv.toDataURL("image/jpeg", q);
      while (data.length * 0.75 > 500 * 1024 && q > 0.32) {
        q -= 0.1;
        data = cv.toDataURL("image/jpeg", q);
      }
      URL.revokeObjectURL(url);
      cb(data);
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast("图片读取失败"); };
    img.src = url;
  }

  function sheetPost(pid) {
    var p = null;
    D.posts.forEach(function (x) { if (x.id === pid) p = x; });
    if (!p) return;
    var au = userById(p.author_id);
    var rs = D.replies.filter(function (r) { return r.post_id === pid; }).sort(function (a, b) { return a.id - b.id; });
    var html = '<div class="sheet-title"><span>' + esc(p.title) + '</span><span class="sheet-close" data-close="1">×</span></div>' +
      '<div class="tiny" style="margin-bottom:10px">' + esc(au ? au.name : "已注销") + ' · ' + fmtTs(p.created_at) + ' · ' + rs.length + ' 回复</div>' +
      (p.content ? '<div class="detail-body">' + esc(p.content) + '</div>' : '') +
      (p.img ? '<img src="' + p.img + '" style="width:100%;border-radius:16px;margin-top:12px">' : '') +
      '<div class="form-label">回复（' + rs.length + '）</div>' +
      '<div id="replyList">' +
      (rs.length ? rs.map(function (r) {
        var ru = userById(r.author_id);
        return '<div class="reply"><div class="who">' + esc(ru ? ru.name : "已注销") +
          '<span class="when">' + fmtTs(r.created_at) + '</span></div>' + esc(r.content) + '</div>';
      }).join("") : '<div class="tiny">还没有人回复</div>') +
      '</div>' +
      '<div class="searchbar" style="margin-top:12px">' +
      '<div class="search-pill"><input id="replyInput" placeholder="说点什么…"></div>' +
      '<button class="btn sm" id="replySend">发送</button></div>' +
      (p.author_id === S.uid ?
        '<div class="sheet-actions">' +
        '<button class="btn muted" id="delPost">删除帖子</button></div>' : '');
    openSheet(html);

    $("replySend").onclick = function () {
      var v = $("replyInput").value.trim();
      if (!v) { toast("回复不能为空"); return; }
      D.replies.push({ id: Store.nid("reply"), post_id: pid, author_id: S.uid, content: v, created_at: now() });
      Store.save();
      sheetPost(pid);
      renderTieba();
      toast("已回复");
    };
    var pb = $("pinBtn");
    if (pb) pb.onclick = function () {
      p.pinned = p.pinned ? 0 : 1;
      Store.save();
      closeSheet();
      renderTieba();
      toast(p.pinned ? "已置顶" : "已取消置顶");
    };
    var db = $("delPost");
    if (db) db.onclick = function () {
      D.posts = D.posts.filter(function (x) { return x.id !== pid; });
      D.replies = D.replies.filter(function (r) { return r.post_id !== pid; });
      Store.save();
      closeSheet();
      renderTieba();
      toast("已删除");
    };
  }

  /* ---------- 路由 ---------- */
  var RENDER = {
    home: renderHome, params: renderParams, chat: renderChatNow,
    rank: renderRank, me: renderMe, tieba: renderTieba
  };

  function go(tab) {
    qsa(".page").forEach(function (p) {
      p.classList.toggle("on", p.getAttribute("data-page") === tab);
    });
    qsa(".tab").forEach(function (t) {
      t.classList.toggle("on", t.getAttribute("data-tab") === tab);
    });
    refreshS();
    refreshStat();
    if (RENDER[tab]) RENDER[tab]();
  }

  /* 悬浮栏（原生侧边栏）点栏目时调这里切页 */
  window.ZimoGo = function (tab) {
    try { go(tab); } catch (e) {}
  };

  /* ---------- 事件绑定 ---------- */
  $("btnLogin").onclick = login;
  $("btnReg").onclick = register;
  $("loginPwd").addEventListener("keydown", function (e) { if (e.key === "Enter") login(); });
  $("btnSign").onclick = doSign;
  $("btnPublish").onclick = sheetPublish;
  $("btnRefreshParams").onclick = function () { renderParams(); toast("已刷新"); };
  $("searchInput").addEventListener("input", renderParams);
  $("catSelect").innerHTML = ["全部"].concat(CATS).map(function (c) {
    return '<option value="' + c + '">' + c + '</option>';
  }).join("");
  $("catSelect").addEventListener("change", renderParams);
  /* 短视频：悬浮窗「视频」栏的内容，服务端抓好的 B 站短片 */
  var SHORTS = [], shortsAt = 0, shortsBusy = false;
  function fetchShorts(force) {
    if (shortsBusy) return;
    if (!force && SHORTS.length && Date.now() - shortsAt < 300000) return;
    var base = String(Store.sync.apiBase() || "");
    if (!base) return;
    shortsBusy = true;
    var x = new XMLHttpRequest();
    x.open("GET", base.replace(/\/+$/, "") + "/api/shorts?n=24&play=1&_=" + Date.now(), true);
    x.timeout = 20000;
    x.onload = function () {
      shortsBusy = false;
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { j = null; }
      if (!j || !j.ok || !(j.items || []).length) return;
      var old = SHORTS.map(function (v) { return v.id; }).join(",");
      var neu = j.items.map(function (v) { return v.id; }).join(",");
      SHORTS = j.items;
      shortsAt = Date.now();
      if (old !== neu) pushFloat();
    };
    x.onerror = x.ontimeout = function () { shortsBusy = false; };
    x.send();
  }
  function pushFloat() {
    try {
      if (window.ZimoNative && ZimoNative.setFloatData) ZimoNative.setFloatData(floatPayload());
    } catch (e) {}
  }

  /* 悬浮窗：把最新参数推到原生窗口，回到桌面/游戏上方也能看 */
  /* 悬浮栏数据：一次性把各栏目内容打包给原生，栏里直接切换，不离开当前界面 */
  function floatPayload() {
    function clip(str, n) {
      str = str || "";
      return str.length > n ? str.slice(0, n) + "…" : str;
    }
    var ps = (D.params || []).slice().sort(function (a, b) { return b.id - a.id; });
    function imgOf(p) {
      var u = (p && p.img) ? String(p.img) : "";
      return (u && u.length < 300000) ? u : "";
    }
    function P(p) {
      return { t: (p.title || "") + (p.cat ? " · " + p.cat : ""), c: p.content || "", img: imgOf(p) };
    }
    var me = (S.uid ? userById(S.uid) : null);
    var myChatN = (D.msgs || []).filter(function (m) { return m.uid === S.uid; }).length;
    var chatItems = (D.msgs || []).slice(-30).map(function (m) {
      var nm = m.name || "群友";
      return { t: nm + " · " + fmtTs(m.ts || 0), c: clip(m.content, 80) };
    });
    var rankAll = (D.users || []).slice().sort(function (a, b) {
      if ((b.exp || 0) !== (a.exp || 0)) return (b.exp || 0) - (a.exp || 0);
      return (b.points || 0) - (a.points || 0);
    });
    var rankItems = rankAll.slice(0, 20).map(function (u, i) {
      return {
        t: (i + 1) + ". " + (u.name || "") + (u.id === S.uid ? "（我）" : ""),
        c: "Lv" + levelOf(u.exp || 0) + " · 经验 " + (u.exp || 0) + " · 积分 " + (u.points || 0)
      };
    });
    var mine = ps.filter(function (p) { return p.author_id === S.uid; });
    var meItems = [];
    if (me) {
      var lv = levelOf(me.exp || 0);
      meItems = [
        { t: (me.name || "") + " · Lv" + lv + " " + (LV_NAME[lv] || ""), c: "经验 " + (me.exp || 0) + " · 积分 " + (me.points || 0) + " · 保留 " + maxDays(lv, Number(me.is_admin) === 1) + " 天" },
        { t: "我发布的参数 " + mine.length + " 条", c: mine.length ? clip(mine[0].title, 40) : "还没发布过" },
        { t: "我的聊天 " + myChatN + " 条", c: myChatN ? "社区聊天里能看到全部消息" : "还没在社区说过话" },
        { t: "累计签到 " + signDays() + " 天", c: "数据位置：" + (Store.sync.apiBase() ? "云端" : "本机") }
      ];
    } else {
      meItems = [{ t: "未登录", c: "回 App 登录后这里显示账号信息" }];
    }
    var imgBudget = 6;
    var posts = (D.posts || []).slice().sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      return b.id - a.id;
    }).slice(0, 20).map(function (p) {
      var im = "";
      if (imgBudget > 0 && imgOf(p)) { im = imgOf(p); imgBudget--; }
      return { t: (p.pinned ? "[置顶] " : "") + (p.title || ""), c: clip(p.content, 80), img: im };
    });
    var homeItems = [
      { t: "共 " + ps.length + " 条参数 · 聊天 " + myChatN + " 条", c: "第 1 栏看最新，第 2 栏看全部" }
    ].concat(ps.slice(0, 8).map(P));
    var tabs = [
      { n: "首页", items: homeItems },
      { n: "参数", items: ps.slice(0, 40).map(P) },
      { n: "聊天", items: chatItems },
      { n: "排行", items: rankItems },
      { n: "我的", items: meItems },
      { n: "贴吧", items: posts }
    ];
    var meHead = me
      ? { n: me.name || "", lv: levelOf(me.exp || 0), admin: Number(me.is_admin) === 1 ? 1 : 0, cnt: ps.length }
      : { n: "子墨参数", lv: 0, admin: 0, cnt: ps.length };
    var apiBaseNow = String(Store.sync.apiBase() || "");
    if (apiBaseNow && !/\/$/.test(apiBaseNow)) apiBaseNow += "/";
    var okShorts = SHORTS.filter(function (v) { return v && (v.u || "").length > 12; });
    var vids = (okShorts.length ? okShorts : SHORTS).slice(0, 24).map(function (v) {
      return { id: v.id || "", cid: v.cid || 0, t: v.t || "", a: v.a || "", c: v.c || "", d: v.d || 0, u: v.u || "" };
    });
    return JSON.stringify({ me: meHead, tabs: tabs, videos: vids, api: apiBaseNow });
  }

  try { fetchShorts(false); } catch (e) {}
  setInterval(function () { try { fetchShorts(false); } catch (e) {} }, 600000);
  pushFloat();

  $("btnFloat").onclick = function () {
    if (!(window.ZimoNative && ZimoNative.floatOn)) { toast("网页版不支持悬浮窗，请用 App"); return; }
    try { ZimoNative.setFloatData(floatPayload()); } catch (e) {}
    if (ZimoNative.floatState && ZimoNative.floatState()) {
      ZimoNative.floatOff();
      toast("悬浮窗已关闭");
      return;
    }
    ZimoNative.floatOn();
  };

  $("btnChpwd").onclick = sheetPwd;
  $("btnBackup").onclick = sheetBackup;
  $("btnRestore").onclick = sheetRestore;
  $("btnUpdate").onclick = function () { doCheck(true); };
  $("btnLogout").onclick = function () {
    if (confirm("确定退出登录？本机数据不会删除。")) logout();
  };
  $("btnNewPost").onclick = sheetNewPost;
  $("chatSend").onclick = sendChat;
  $("btnChatRefresh").onclick = function () { chatPullOnce(); toast("已拉取最新"); };
  $("chatInput").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); sendChat(); }
  });

  $("tabbar").addEventListener("click", function (e) {
    var t = up(e.target, ".tab");
    if (t) go(t.getAttribute("data-tab"));
  });

  document.addEventListener("click", function (e) {
    var c = up(e.target, "[data-close]");
    if (c) { closeSheet(); return; }
    var card = up(e.target, ".pcard");
    if (card && card.getAttribute("data-pid")) { sheetDetail(parseInt(card.getAttribute("data-pid"), 10)); return; }
    var post = up(e.target, ".post");
    if (post && post.getAttribute("data-post")) { sheetPost(parseInt(post.getAttribute("data-post"), 10)); }
  });

  /* 启动 */
  boot();
  window.ZimoGo = go;
})();
