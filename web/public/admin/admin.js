// Wishpool admin page: banners, text overrides and stickers for the iOS app.
// Sign-in is the app's own e-mail code; the server only lets ADMIN_EMAILS /
// ADMIN_IDS through. Nothing here is secret: every change goes through the
// server's checks (server/app-config.js).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var LANGS = ["uk", "ru", "en"];
  var LNAME = { uk: "UA", ru: "RU", en: "EN" };
  var token = localStorage.getItem("wp_admin_token") || "";
  var data = null;            // app-data.json: built-in texts and stickers
  var saved = null;           // config as on the server
  var draft = null;           // config being edited
  var tab = "stats";
  var focusBanner = null;     // the banner shown in the phone preview

  function toast(t) { var el = $("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = "none"; }, 2200); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function api(method, path, body) {
    return fetch("/api" + path, { method: method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "http_" + r.status); e.status = r.status; throw e; } return j; }); });
  }
  function show(id, on) { $(id).classList.toggle("hidden", !on); }

  // ---------- sign-in: one login and password (server/admin-auth.js) ----------
  $("login").onsubmit = function (e) {
    e.preventDefault();
    $("loginErr").textContent = "";
    api("POST", "/admin-login", { login: $("lgn").value.trim(), password: $("pwd").value }).then(function (r) {
      token = r.token; localStorage.setItem("wp_admin_token", token); $("pwd").value = ""; start();
    }).catch(function (er) {
      $("loginErr").textContent = er.message === "too_soon" ? "Подожди пару секунд и попробуй ещё раз" : er.message === "not_configured" ? "Пароль админки не задан на сервере" : "Неверный логин или пароль";
    });
  };
  $("logout").onclick = function () { localStorage.removeItem("wp_admin_token"); token = ""; location.reload(); };

  function start() {
    show("login", false);
    if (!token) { show("login", true); return; }
    bcCount();
    Promise.all([api("GET", "/admin/config"), fetch("/admin/app-data.json").then(function (r) { return r.json(); })]).then(function (res) {
      saved = { strings: res[0].strings || {}, banners: res[0].banners || [], stickers: res[0].stickers || { hidden: [], extra: [], packOrder: [] }, folders: res[0].folders || { order: [], hidden: [] }, season: res[0].season || { newYear: true }, flags: res[0].flags || {}, news: res[0].news || [], brands: res[0].brands || [] };
      draft = clone(saved);
      data = res[1];
      show("noStorage", !res[0].storage);
      show("app", true); show("logout", true);
      renderAll(); phoneFor(tab); loadStats(); startPreview(); supportCount();
    }).catch(function () {
      localStorage.removeItem("wp_admin_token"); token = ""; show("login", true);
    });
  }

  // ---------- tabs and the save bar ----------
  document.querySelectorAll(".tabs button").forEach(function (b) {
    b.onclick = function () {
      tab = b.dataset.tab;
      document.querySelectorAll(".tabs button").forEach(function (x) { x.classList.toggle("on", x === b); });
      document.querySelectorAll("[data-pane]").forEach(function (p) { p.classList.toggle("hidden", p.dataset.pane !== tab); });
      updateBar(); phoneFor(tab);
      pv.clearMark(); pv.note("");
      if (tab === "reports") loadReports();
      if (tab === "stats") loadStats();
      if (tab === "premium") loadPremium();
      if (tab === "insights") loadInsights();
      if (tab === "site") loadSite();
      if (tab === "support") loadSupport();
      if (tab === "banners") { pv.go("/"); pv.push(); }
      if (tab === "stickers") pv.go("/wish/new");
      if (tab === "folders") pv.go("/room/new");
      if (tab === "brands") { pv.go("/ideas"); pv.push(); }
      if (tab === "news") { pv.go(focusNews ? "/news/" + focusNews : "/news"); pv.push(); }
    };
  });
  // the phone preview is only useful where the tab changes what people see;
  // the rest (numbers, chats) get the whole width instead
  function phoneFor(t) { document.querySelector(".layout").classList.toggle("nophone", ["stats", "insights", "site", "premium", "support", "reports"].indexOf(t) >= 0); }
  function dirty(key) { return JSON.stringify(saved[key]) !== JSON.stringify(draft[key]); }
  function updateBar() { $("bar").classList.toggle("show", ["banners", "strings", "stickers", "folders", "season", "news", "flags", "brands"].some(dirty)); pv.push(); }
  $("discard").onclick = function () { draft = clone(saved); renderAll(); };
  function saveAll(done, only) {
    // a picture still on its way must land first, or it is saved without it
    return imgWait.then(function () {
      var keys = (only || ["banners", "strings", "stickers", "folders", "season", "news", "flags", "brands"]).filter(dirty);
      return Promise.all(keys.map(function (k) { return api("PUT", "/admin/config/" + k, { value: draft[k] }).then(function (r) { saved[k] = r.value; }); }))
        .then(function () { draft = clone(saved); renderAll(); toast(done || "Сохранено"); })
        .catch(function (e) { toast("Ошибка: " + e.message); });
    });
  }
  $("save").onclick = function () { saveAll(); };
  window.addEventListener("beforeunload", function (e) { if (draft && ["banners", "strings", "stickers", "folders", "season", "news", "flags", "brands"].some(dirty)) { e.preventDefault(); e.returnValue = ""; } });

  function renderAll() { renderFlags(); renderBanners(); renderNews(); renderSeason(); renderStrings(); renderStickers(); renderFolders(); renderBrands(); updateBar(); }

  var SCREENS = [["wishes", "На «Желаниях»"], ["rooms", "На «Комнатах»"], ["both", "На обеих вкладках"]];
  // ---------- the season (New Year) ----------
  function renderSeason() {
    var on = draft.season.newYear !== false;
    $("seasonNY").checked = on;
    $("seasonSantaScreens").innerHTML = SCREENS.map(function (o) { return '<option value="' + o[0] + '"' + ((draft.season.santaScreens || "both") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("");
  }
  $("seasonNY").onchange = function () { draft.season = Object.assign({}, draft.season, { newYear: $("seasonNY").checked }); updateBar(); };
  $("seasonSantaScreens").onchange = function () { draft.season = Object.assign({}, draft.season, { santaScreens: $("seasonSantaScreens").value }); updateBar(); };

  // ---------- schedules (banners, notifications) ----------
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function ddmm(iso) { var p = String(iso).split("-"); return p[2] + "." + p[1]; }
  // a chip next to "on": waits for its first day, runs, or is over
  function schedChip(active, from, until) {
    if (!active) return "";
    var t = today();
    if (from && from > t) return '<span class="sch wait">Запланировано с ' + ddmm(from) + "</span>";
    if (until && until < t) return '<span class="sch over">Закончилось ' + ddmm(until) + "</span>";
    return '<span class="sch live">Показывается' + (until ? " до " + ddmm(until) : "") + "</span>";
  }

  // ---------- banners ----------
  function stickerUrl(name) { return "/stickers/" + name + ".webp"; }
  function allStickerNames() { return data.stickers.inPicker.concat(draft.stickers.extra.map(function (s) { return s.name; })); }
  function bannerHtml(b, i) {
    var stickers = allStickerNames().map(function (n) { return '<option value="stk:' + n + '"' + (b.sticker === "stk:" + n ? " selected" : "") + ">" + n + "</option>"; }).join("");
    var texts = LANGS.map(function (l) { return '<div><label class="f">Текст ' + LNAME[l] + '</label><textarea data-b="' + i + '" data-k="text.' + l + '" maxlength="200">' + esc(b.text[l]) + "</textarea></div>"; }).join("");
    return '<div class="item' + (b.id === focusBanner ? " focus" : "") + '" data-bid="' + esc(b.id) + '">' +
      '<div class="row"><label class="row" style="gap:6px;font-weight:700"><input type="checkbox" class="sw" data-b="' + i + '" data-k="active"' + (b.active ? " checked" : "") + "> Включён</label>" + schedChip(b.active, b.from, b.until) +
      '<button class="btn2 danger sm" data-del="' + i + '" style="margin-left:auto">Удалить</button></div>' +
      '<div class="row" style="gap:16px;margin-top:10px">' +
      '<label class="hint">Показывать с <input type="date" data-b="' + i + '" data-k="from" value="' + esc(b.from || "") + '"></label>' +
      '<label class="hint">по <input type="date" data-b="' + i + '" data-k="until" value="' + esc(b.until || "") + '"></label>' +
      '<span class="hint">пусто = без ограничения, включается и выключается сам</span></div>' +
      '<label class="f">Где показывать <span class="soon" title="Старые версии приложения показывают баннер только на «Желаниях»">Выйдет в 1.0.2</span></label><select data-b="' + i + '" data-k="screens">' +
      SCREENS.map(function (o) { return '<option value="' + o[0] + '"' + ((b.screens || "wishes") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
      '<label class="f">Кому показывать</label><select data-b="' + i + '" data-k="audience">' +
      [["signedIn", "Только вошедшим в аккаунт"], ["guest", "Только гостям (вместо плашки «Войти»)"], ["all", "Всем"]].map(function (o) { return '<option value="' + o[0] + '"' + (b.audience === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
      '<div class="grid3">' + texts + "</div>" +
      '<div class="row" style="margin-top:12px;gap:16px">' +
      '<label class="row hint" style="gap:6px"><input type="color" data-b="' + i + '" data-k="color1" value="' + b.color1 + '"> Цвет слева</label>' +
      '<label class="row hint" style="gap:6px"><input type="color" data-b="' + i + '" data-k="color2" value="' + b.color2 + '"> Цвет справа</label>' +
      '<label class="row hint" style="gap:6px"><input type="color" data-b="' + i + '" data-k="textColor" value="' + b.textColor + '"> Текст</label></div>' +
      '<label class="f">Стикер</label><select data-b="' + i + '" data-k="sticker"><option value="">без стикера</option>' + stickers + "</select>" +
      '<label class="f">По нажатию</label><select data-b="' + i + '" data-k="action">' +
      [["none", "Ничего"], ["signin", "Открыть вход в аккаунт"], ["link", "Открыть ссылку"], ["santa", "Создать комнату Тайного Санты (с 1.0.2)"]].map(function (o) { return '<option value="' + o[0] + '"' + (b.action === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
      (b.action === "link" ? '<label class="f">Ссылка (https://…)</label><input type="url" data-b="' + i + '" data-k="url" value="' + esc(b.url) + '" placeholder="https://">' : "") +
      '<label class="row hint" style="gap:6px;margin-top:12px"><input type="checkbox" data-b="' + i + '" data-k="dismissible"' + (b.dismissible ? " checked" : "") + "> Можно закрыть крестиком</label>" +
      "</div>";
  }
  function renderBanners() {
    $("bannerList").innerHTML = draft.banners.length ? draft.banners.map(bannerHtml).join("") : '<p class="hint" style="margin-top:12px">Баннеров пока нет.</p>';
  }
  $("addBanner").onclick = function () {
    var id = "b" + Date.now().toString(36);
    focusBanner = id;
    draft.banners.push({ id: id, active: false, screens: "wishes", audience: "signedIn", text: { uk: "", ru: "", en: "" }, color1: "#047DFB", color2: "#2290F6", textColor: "#FFFFFF", sticker: "", action: "none", url: "", dismissible: true, from: "", until: "" });
    renderBanners(); updateBar();
  };
  $("bannerList").addEventListener("input", onBannerEdit);
  $("bannerList").addEventListener("change", onBannerEdit);
  function onBannerEdit(e) {
    var el = e.target, i = el.dataset.b, k = el.dataset.k;
    if (i == null || !k) return;
    var b = draft.banners[+i];
    var v = el.type === "checkbox" ? el.checked : el.value;
    if (k.indexOf("text.") === 0) b.text[k.slice(5)] = v; else b[k] = v;
    // redraw the preview (and the link field) without losing the caret in a text field
    // only selects, checkboxes and colours redraw the card: a text field's "change"
    // fires when it loses focus, and a redraw then would swallow the next click
    if (el.tagName === "SELECT" || el.type === "checkbox" || el.type === "color" || el.type === "date") { if (e.type === "change" || el.type === "color") renderBanners(); }
    updateBar();
  }
  $("bannerList").addEventListener("click", function (e) {
    var item = e.target.closest(".item");
    if (item && item.dataset.bid !== focusBanner) {
      focusBanner = item.dataset.bid;
      document.querySelectorAll("#bannerList .item").forEach(function (x) { x.classList.toggle("focus", x === item); });
      pv.go("/"); pv.push();
    }
    var d = e.target.dataset && e.target.dataset.del;
    if (d == null) return;
    if (!confirm("Удалить этот баннер?")) return;
    draft.banners.splice(+d, 1); renderBanners(); updateBar();
  });

  // ---------- texts ----------
  function renderStrings() {
    var q = $("q").value.trim().toLowerCase(), only = $("onlyChanged").checked;
    var keys = Object.keys(data.strings).filter(function (k) {
      if (only && !draft.strings[k]) return false;
      if (!q) return true;
      var row = data.strings[k], own = draft.strings[k] || {};
      return k.toLowerCase().indexOf(q) >= 0 || LANGS.some(function (l) { return String(row[l] || "").toLowerCase().indexOf(q) >= 0 || String(own[l] || "").toLowerCase().indexOf(q) >= 0; });
    });
    var shown = keys.slice(0, 40);
    $("stringList").innerHTML = shown.map(function (k) {
      var row = data.strings[k], own = draft.strings[k] || {};
      var scr = data.screens && data.screens[k];
      return '<div class="item' + (draft.strings[k] ? " changed" : "") + (k === focusKey ? " focus" : "") + '" data-key="' + esc(k) + '"><div class="row"><span class="key">' + esc(k) + "</span>" +
        '<span class="where">' + (scr ? "Экран: " + esc(SCREEN_NAME[scr.split("?")[0]] || scr) : "Только в Telegram Mini App") + "</span>" +
        (draft.strings[k] ? '<button class="btn2 ghost sm" data-reset="' + esc(k) + '">Вернуть стандартный</button>' : "") + "</div>" +
        '<div class="grid3" style="margin-top:8px">' + LANGS.map(function (l) {
          return '<div><label class="f" style="margin-top:0">' + LNAME[l] + '</label><textarea data-s="' + esc(k) + '" data-lang="' + l + '" placeholder="' + esc(row[l] || "") + '">' + esc(own[l] || "") + "</textarea>" +
            '<div class="def">' + esc(row[l] || "") + "</div></div>";
        }).join("") + "</div></div>";
    }).join("") + (keys.length > shown.length ? '<p class="hint" style="margin-top:12px">Показаны первые 40 из ' + keys.length + ", уточни поиск.</p>" : "") +
      (!keys.length ? '<p class="hint" style="margin-top:12px">Ничего не найдено.</p>' : "");
  }
  $("q").addEventListener("input", renderStrings);
  $("onlyChanged").addEventListener("change", renderStrings);
  $("stringList").addEventListener("input", function (e) {
    var el = e.target, k = el.dataset.s, l = el.dataset.lang;
    if (!k) return;
    var own = Object.assign({}, draft.strings[k] || {});
    if (el.value.trim()) own[l] = el.value; else delete own[l];
    if (Object.keys(own).length) draft.strings[k] = own; else delete draft.strings[k];
    el.closest(".item").classList.toggle("changed", !!draft.strings[k]);
    updateBar();
    clearTimeout(focusString.t); focusString.t = setTimeout(function () { focusString(k, false); }, 350);
  });
  $("stringList").addEventListener("click", function (e) {
    var k = e.target.dataset && e.target.dataset.reset;
    if (k) { delete draft.strings[k]; renderStrings(); updateBar(); focusString(k, false); return; }
    var item = e.target.closest(".item");
    if (item && item.dataset.key) focusString(item.dataset.key, true);
  });
  $("stringList").addEventListener("focusin", function (e) {
    var item = e.target.closest(".item");
    if (item && item.dataset.key && item.dataset.key !== focusKey) focusString(item.dataset.key, true);
  });
  var focusKey = null;
  function pvPath() { return pv.path(); }
  // open the text's screen in the phone and light the text up
  function focusString(k, go) {
    focusKey = k;
    document.querySelectorAll("#stringList .item").forEach(function (x) { x.classList.toggle("focus", x.dataset.key === k); });
    var scr = data.screens && data.screens[k];
    if (!scr) { pv.note("Этого текста нет в iPhone-приложении: он только в Telegram Mini App."); pv.clearMark(); return; }
    if (go && scr !== pvPath()) pv.go(scr);
    var l = pv.lang(), own = draft.strings[k] || {}, def = data.strings[k] || {};
    pv.mark(own[l] || def[l] || def.en || "");
  }

  // ---------- premium folders: drag to reorder, tap to hide ----------
  function folderOrder() {
    var all = data.folders || [], o = draft.folders.order.filter(function (id) { return all.indexOf(id) >= 0; });
    return o.concat(all.filter(function (id) { return o.indexOf(id) < 0; }));
  }
  function renderFolders() {
    var hidden = draft.folders.hidden;
    $("folderGrid").innerHTML = folderOrder().map(function (id, i) {
      var off = hidden.indexOf(id) >= 0;
      return '<div class="f' + (off ? " off" : "") + '" draggable="true" data-id="' + id + '"><span class="n">' + (i + 1) + '</span><div class="pic"><img src="/admin/folders/' + id + '_back.webp" alt=""><img src="/admin/folders/' + id + '_front.webp" alt=""></div>' + esc(id) + (off ? "<br>скрыта" : "") + "</div>";
    }).join("");
  }
  var dragId = null;
  $("folderGrid").addEventListener("dragstart", function (e) { var t = e.target.closest(".f"); if (!t) return; dragId = t.dataset.id; t.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; });
  $("folderGrid").addEventListener("dragend", function () { dragId = null; renderFolders(); });
  $("folderGrid").addEventListener("dragover", function (e) { var t = e.target.closest(".f"); if (!t || !dragId) return; e.preventDefault(); document.querySelectorAll(".fld .f.over").forEach(function (x) { x.classList.remove("over"); }); t.classList.add("over"); });
  $("folderGrid").addEventListener("drop", function (e) {
    var t = e.target.closest(".f"); if (!t || !dragId) return; e.preventDefault();
    var o = folderOrder().filter(function (id) { return id !== dragId; });
    o.splice(o.indexOf(t.dataset.id) + (folderOrder().indexOf(dragId) < folderOrder().indexOf(t.dataset.id) ? 1 : 0), 0, dragId);
    draft.folders.order = o; dragId = null; renderFolders(); updateBar();
  });
  $("folderGrid").addEventListener("click", function (e) {
    var t = e.target.closest(".f"); if (!t) return;
    var id = t.dataset.id, h = draft.folders.hidden;
    draft.folders.hidden = h.indexOf(id) >= 0 ? h.filter(function (x) { return x !== id; }) : h.concat([id]);
    renderFolders(); updateBar();
  });

  // ---------- stickers ----------
  // the packs in the order the app shows them (the admin's order first)
  function packOrder() {
    var all = (data.stickers.packs || []).map(function (p) { return p.id; });
    var o = (draft.stickers.packOrder || []).filter(function (id) { return all.indexOf(id) >= 0; });
    return o.concat(all.filter(function (id) { return o.indexOf(id) < 0; }));
  }
  function isExtra(n) { return draft.stickers.extra.some(function (s) { return s.name === n; }); }
  // a pack's stickers in the admin's order (uploaded ones join the classic pack)
  function packNames(id) {
    var p = (data.stickers.packs || []).filter(function (x) { return x.id === id; })[0];
    var all = p.stickers.concat(id === "classic" ? draft.stickers.extra.map(function (s) { return s.name; }) : []);
    var o = ((draft.stickers.order || {})[id] || []).filter(function (n) { return all.indexOf(n) >= 0; });
    return o.concat(all.filter(function (n) { return o.indexOf(n) < 0; }));
  }
  function renderStickers() {
    var hidden = draft.stickers.hidden;
    var packs = {}; (data.stickers.packs || []).forEach(function (p) { packs[p.id] = p; });
    $("stickerGrid").innerHTML = packOrder().map(function (id, i) {
      var p = packs[id];
      var tiles = packNames(id).map(function (n) { return { n: n, isNew: isExtra(n) }; });
      return '<div class="pk" data-pack="' + id + '"><div class="pkh" draggable="true"><span class="grip">⠿</span><b>' + (i + 1) + ". " + esc(p.title) + "</b>" + (["party", "cute", "letters"].includes(id) ? ' <span class="soon">Premium · выйдет в 1.0.2</span>' : "") + "</div>" +
        '<div class="stk">' + tiles.map(function (t) {
          var off = hidden.indexOf(t.n) >= 0;
          return '<div class="s' + (off ? " off" : "") + (t.isNew ? " new" : "") + '" draggable="true" data-n="' + t.n + '"><img src="' + stickerUrl(t.n) + '" alt="" draggable="false">' + esc(t.n) +
            (off ? "<br>скрыт" : "") + (t.isNew ? '<br><button class="btn2 danger sm" data-rm="' + t.n + '" style="margin-top:6px">Удалить</button>' : "") + "</div>";
        }).join("") + "</div></div>";
    }).join("");
  }
  // drag a pack (by its header or anywhere on it) to change the order
  var dragPack = null, dragStk = null, dragStkPack = null;
  $("stickerGrid").addEventListener("dragstart", function (e) {
    var st = e.target.closest && e.target.closest(".s");
    if (st) { dragStk = st.dataset.n; dragStkPack = st.closest(".pk").dataset.pack; st.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; return; }
    var h = e.target.closest && e.target.closest(".pkh"); if (!h) return;
    dragPack = h.closest(".pk").dataset.pack; h.closest(".pk").classList.add("drag"); e.dataTransfer.effectAllowed = "move";
  });
  $("stickerGrid").addEventListener("dragend", function () { dragPack = null; dragStk = null; renderStickers(); });
  $("stickerGrid").addEventListener("dragover", function (e) {
    document.querySelectorAll("#stickerGrid .over").forEach(function (x) { x.classList.remove("over"); });
    if (dragStk) { var s2 = e.target.closest(".s"); if (!s2 || s2.closest(".pk").dataset.pack !== dragStkPack) return; e.preventDefault(); s2.classList.add("over"); return; }
    var t = e.target.closest(".pk"); if (!t || !dragPack) return; e.preventDefault(); t.classList.add("over");
  });
  $("stickerGrid").addEventListener("drop", function (e) {
    if (dragStk) {
      var s2 = e.target.closest(".s"); if (!s2 || s2.closest(".pk").dataset.pack !== dragStkPack) return; e.preventDefault();
      var cur2 = packNames(dragStkPack), o2 = cur2.filter(function (n) { return n !== dragStk; });
      o2.splice(o2.indexOf(s2.dataset.n) + (cur2.indexOf(dragStk) < cur2.indexOf(s2.dataset.n) ? 1 : 0), 0, dragStk);
      draft.stickers.order = Object.assign({}, draft.stickers.order || {}); draft.stickers.order[dragStkPack] = o2;
      dragStk = null; renderStickers(); updateBar(); return;
    }
    var t = e.target.closest(".pk"); if (!t || !dragPack) return; e.preventDefault();
    var cur = packOrder(), o = cur.filter(function (id) { return id !== dragPack; });
    o.splice(o.indexOf(t.dataset.pack) + (cur.indexOf(dragPack) < cur.indexOf(t.dataset.pack) ? 1 : 0), 0, dragPack);
    draft.stickers.packOrder = o; dragPack = null; renderStickers(); updateBar();
  });
  $("stickerGrid").addEventListener("click", function (e) {
    var rm = e.target.dataset && e.target.dataset.rm;
    if (rm) {
      e.stopPropagation();
      if (!confirm("Удалить стикер «" + rm + "» из приложения? Желания, где он уже стоит, его не потеряют.")) return;
      draft.stickers.extra = draft.stickers.extra.filter(function (s) { return s.name !== rm; });
      draft.stickers.hidden = draft.stickers.hidden.filter(function (n) { return n !== rm; });
      renderStickers(); updateBar(); return;
    }
    var tile = e.target.closest(".s");
    if (!tile) return;
    var n = tile.dataset.n, h = draft.stickers.hidden;
    draft.stickers.hidden = h.indexOf(n) >= 0 ? h.filter(function (x) { return x !== n; }) : h.concat([n]);
    renderStickers(); updateBar();
  });
  $("stkFile").addEventListener("change", function () {
    var f = $("stkFile").files[0];
    $("stkFileName").textContent = f ? f.name : "PNG или WebP";
    $("stkFileBox").classList.toggle("has", !!f);
  });
  // the file becomes a square WebP of at most 512px in the browser, then goes up
  $("stkUpload").onclick = function () {
    var name = $("stkName").value.trim().toLowerCase(), file = $("stkFile").files[0];
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name)) return toast("Имя: латиница, цифры, - и _");
    if (data.stickers.bundled.indexOf(name) >= 0 || draft.stickers.extra.some(function (s) { return s.name === name; })) return toast("Такое имя уже есть");
    if (!file) return toast("Выбери файл");
    var img = new Image();
    img.onload = function () {
      var side = Math.min(512, Math.max(img.width, img.height));
      var c = document.createElement("canvas"); c.width = side; c.height = side;
      var s = side / Math.max(img.width, img.height), w = img.width * s, h = img.height * s;
      c.getContext("2d").drawImage(img, (side - w) / 2, (side - h) / 2, w, h);
      var url = c.toDataURL("image/webp", 0.9);
      if (url.indexOf("data:image/webp") !== 0) return toast("Этот браузер не умеет WebP, загрузи из Chrome");
      api("POST", "/admin/sticker", { name: name, image: url }).then(function (r) {
        saved.stickers = r.value; draft.stickers.extra = clone(r.value.extra);
        $("stkName").value = ""; $("stkFile").value = ""; $("stkFileName").textContent = "PNG или WebP"; $("stkFileBox").classList.remove("has");
        renderStickers(); updateBar(); renderBanners(); toast("Стикер добавлен");
      }).catch(function (e) { toast(e.message === "name_taken" ? "Такое имя уже есть" : e.message === "too_big" ? "Файл слишком большой" : "Ошибка: " + e.message); });
    };
    img.onerror = function () { toast("Не получилось открыть картинку"); };
    img.src = URL.createObjectURL(file);
  };

  // ---------- notifications: a constructor ----------
  var focusNews = null;
  var NEWS_ICONS = [["bell", "Колокольчик"], ["gift", "Подарок"], ["sparkles", "Искры"], ["snowflake", "Снежинка"], ["star", "Звезда"], ["heart", "Сердце"], ["info", "Инфо"], ["megaphone", "Рупор"], ["crown", "Корона"], ["calendar", "Календарь"], ["palette", "Палитра"], ["users", "Друзья"]];
  var NEWS_ACTIONS = [["none", "Без кнопки"], ["link", "Открыть ссылку"], ["santa", "Создать комнату Тайного Санты"], ["newRoom", "Создать комнату"], ["newWish", "Добавить желание"], ["signin", "Вход в аккаунт"], ["premium", "Открыть Premium"]];
  var BLOCK_NAME = { text: "Текст", list: "Список", info: "Инфо-плашка" };
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (cur === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join(""); }
  function l3(i, key, val, label, area, max) {
    return '<div class="grid3">' + LANGS.map(function (l) {
      var v = esc((val || {})[l]);
      return "<div><label class=\"f\">" + label + " " + LNAME[l] + "</label>" + (area ? '<textarea data-n="' + i + '" data-k="' + key + "." + l + '" maxlength="' + max + '">' + v + "</textarea>" : '<input data-n="' + i + '" data-k="' + key + "." + l + '" maxlength="' + max + '" value="' + v + '">') + "</div>";
    }).join("") + "</div>";
  }
  function newsHtml(n, i) {
    var blocks = n.blocks.map(function (b, k) {
      return '<div class="item" style="margin-top:10px;background:rgba(255,255,255,.03)"><div class="row"><b>' + BLOCK_NAME[b.type] + '</b>' +
        '<span style="margin-left:auto" class="row"><button class="btn2 ghost sm" data-bup="' + i + ":" + k + '">↑</button><button class="btn2 ghost sm" data-bdown="' + i + ":" + k + '">↓</button><button class="btn2 danger sm" data-bdel="' + i + ":" + k + '">Убрать</button></span></div>' +
        l3(i, "blocks." + k + ".text", b.text, b.type === "list" ? "Пункты" : "Текст", true, 1500) + "</div>";
    }).join("");
    return '<div class="item">' +
      '<div class="row" style="gap:16px;flex-wrap:wrap">' +
      '<label class="hint">Кому <select data-n="' + i + '" data-k="audience">' + opts([["all", "Всем"], ["signedIn", "Только вошедшим"], ["guest", "Только гостям"]], n.audience) + "</select></label>" +
      '<label class="hint" title="В этот день уведомление появится у людей; до него ждёт">Дата выхода <input type="date" data-n="' + i + '" data-k="date" value="' + esc(n.date) + '"></label>' +
      '<label class="hint" title="Пусто = остаётся в списке всегда">Убрать после <input type="date" data-n="' + i + '" data-k="until" value="' + esc(n.until || "") + '"></label>' +
      '<label class="hint">Иконка <select data-n="' + i + '" data-k="icon">' + opts(NEWS_ICONS, n.icon) + "</select></label>" +
      '<label class="row hint" style="gap:6px"><input type="color" data-n="' + i + '" data-k="color" value="' + n.color + '"> Цвет кружка</label></div>' +
      l3(i, "title", n.title, "Заголовок", false, 80) +
      l3(i, "sub", n.sub, "Строка в списке", false, 140) +
      '<label class="f">Картинка-баннер сверху (необязательно)</label>' +
      (n.image ? '<div class="row" style="gap:10px"><img src="' + esc(n.image) + '" style="width:160px;border-radius:10px"><button class="btn2 danger sm" data-nimgdel="' + i + '">Убрать картинку</button></div>' :
        imgBusy[n.id] ? '<div class="row" style="gap:10px"><img src="' + esc(imgBusy[n.id]) + '" style="width:160px;border-radius:10px;opacity:.5"><span class="hint">Загружаю картинку, подожди секунду…</span></div>' :
        '<div class="row" style="gap:8px"><input type="file" accept="image/*" data-nimg="' + i + '"><span class="hint">широкая, примерно 3:2</span></div>') +
      (imgErr[n.id] ? '<p class="hint" style="color:#ff6b6b;margin-top:6px">' + esc(imgErr[n.id]) + '</p>' : "") +
      '<label class="f" style="margin-top:14px">Содержимое</label>' + blocks +
      '<div class="row" style="gap:8px;margin-top:10px"><button class="btn2 ghost sm" data-badd="' + i + ':text">+ Текст</button><button class="btn2 ghost sm" data-badd="' + i + ':list">+ Список</button><button class="btn2 ghost sm" data-badd="' + i + ':info">+ Инфо-плашка</button></div>' +
      '<label class="f" style="margin-top:14px">Кнопка снизу</label><select data-n="' + i + '" data-k="button.action">' + opts(NEWS_ACTIONS, n.button.action) + "</select>" +
      (n.button.action === "link" ? '<label class="f">Ссылка (https://…)</label><input type="url" data-n="' + i + '" data-k="button.url" value="' + esc(n.button.url) + '" placeholder="https://">' : "") +
      (n.button.action !== "none" ? l3(i, "button.label", n.button.label, "Текст кнопки", false, 40) : "") +
      "</div>";
  }
  // ---------- broadcast from the bot (server/broadcast.js) ----------
  var BC = {
    ru: "Ура, Premium теперь есть и в Telegram! ✨\n\nКастомные папки для комнат, своё фото на папке, цвета приложения и премиум-стикеры. Оплата звёздами: 250 ⭐ в месяц или 1250 ⭐ за год.\n\nОткрывай Wishpool › Профиль › «Получить Premium» 👇",
    uk: "Ура, Premium тепер є і в Telegram! ✨\n\nКастомні папки для кімнат, своє фото на папці, кольори застосунку та преміум-стікери. Оплата зірками: 250 ⭐ на місяць або 1250 ⭐ за рік.\n\nВідкривай Wishpool › Профіль › «Отримати Premium» 👇",
    en: "Yay, Premium is now in Telegram too! ✨\n\nCustom folders for rooms, your own photo on a folder, app colours and premium stickers. Pay with Stars: 250 ⭐ a month or 1250 ⭐ a year.\n\nOpen Wishpool › Profile › “Get Premium” 👇",
  };
  $("bcRu").value = BC.ru; $("bcUk").value = BC.uk; $("bcEn").value = BC.en;
  $("bcPhoto").onchange = function () { $("bcImg").style.opacity = this.checked ? 1 : 0.25; };
  function bcCount() { api("GET", "/admin/broadcast/count").then(function (r) { $("bcCount").textContent = r.users; }).catch(function () {}); }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  $("bcSend").onclick = function () {
    var text = { ru: $("bcRu").value.trim(), uk: $("bcUk").value.trim(), en: $("bcEn").value.trim() };
    if (!text.ru) { toast("Заполни русский текст"); return; }
    if (!confirm("Разослать это сообщение всем в Telegram-боте? Отменить потом нельзя.")) return;
    var body = { campaign: "c" + hash(text.ru + text.uk + text.en), text: text, button: { ru: "Открыть Wishpool", uk: "Відкрити Wishpool", en: "Open Wishpool" }, photo: $("bcPhoto").checked ? location.origin + "/promo/premium-stars.jpg" : "", after: "" };
    var sent = 0, skipped = 0, btn = $("bcSend");
    btn.disabled = true;
    (function step() {
      api("POST", "/admin/broadcast", body).then(function (r) {
        sent += r.sent; skipped += r.skipped; body.after = r.next;
        $("bcProg").textContent = "Отправлено: " + sent + ", пропущено: " + skipped + (r.done ? ". Готово" : "…");
        if (r.done) { btn.disabled = false; toast("Рассылка готова"); } else step();
      }).catch(function (e) { btn.disabled = false; $("bcProg").textContent += " Ошибка: " + e.message + ". Нажми ещё раз, продолжит с того же места."; });
    })();
  };

  // The tab is a list of short rows; one of them opens on its own, with every field
  // and the button that publishes it. A new notification starts as a draft.
  var newsOpen = null;
  function firstL(v) { v = v || {}; return v.ru || v.uk || v.en || ""; }
  function newsChip(n) { return n.active ? schedChip(true, n.date, n.until) : '<span class="sch draft">Черновик</span>'; }
  function newsRowHtml(n) {
    return '<button class="nrow" data-nopen="' + esc(n.id) + '">' +
      '<span class="circ" style="background:' + esc(n.color) + '"></span>' +
      '<span class="tx"><span class="tt">' + esc(firstL(n.title) || "Без заголовка") + "</span>" +
      '<span class="ss">' + esc(firstL(n.sub) || "Строка в списке не заполнена") + "</span></span>" +
      newsChip(n) + "</button>";
  }
  function newsDetailHtml(n, i) {
    return '<div class="nhead"><button class="btn2 ghost sm" id="newsBack">← Все уведомления</button>' +
      '<b style="font-size:16px">' + esc(firstL(n.title) || "Без заголовка") + "</b>" + newsChip(n) +
      '<button class="btn2 danger sm" data-ndel="' + i + '" style="margin-left:auto">Удалить</button></div>' +
      newsHtml(n, i) +
      '<div class="item">' + (n.active
        ? '<button class="btn2 ghost full" data-npub="0">Снять с публикации</button>' +
          '<p class="hint" style="margin-top:8px">Уведомление пропадёт из колокольчика у всех.</p>'
        : '<button class="btn2 full" data-npub="1">Опубликовать</button>' +
          '<p class="hint" style="margin-top:8px">Появится в колокольчике у тех, кому оно адресовано, начиная с даты выхода. Пуш при этом не уходит.</p>') +
      "</div>";
  }
  function newsIndex() {
    for (var k = 0; k < draft.news.length; k++) if (draft.news[k].id === newsOpen) return k;
    return -1;
  }
  function renderNews() {
    var i = newsOpen ? newsIndex() : -1;
    if (i < 0) {
      newsOpen = null;
      $("newsList").innerHTML = draft.news.length ? draft.news.map(newsRowHtml).join("") : '<p class="hint" style="margin-top:12px">Уведомлений пока нет.</p>';
    } else {
      $("newsList").innerHTML = newsDetailHtml(draft.news[i], i);
    }
    $("addNews").parentNode.style.display = i < 0 ? "" : "none";
  }
  function openNews(id) {
    newsOpen = focusNews = id;
    renderNews();
    pv.go("/news/" + id); pv.push();
  }
  function emptyL() { return { uk: "", ru: "", en: "" }; }
  $("addNews").onclick = function () {
    var id = "n" + Date.now().toString(36);
    draft.news.unshift({ id: id, active: false, audience: "all", date: new Date().toISOString().slice(0, 10), icon: "bell", color: "#0A82F9", until: "", title: emptyL(), sub: emptyL(), image: "", blocks: [{ type: "text", text: emptyL() }], button: { label: emptyL(), action: "none", url: "" } });
    openNews(id); updateBar();
  };
  function setPath(o, path, v) { var ks = path.split("."); for (var j = 0; j < ks.length - 1; j++) o = o[ks[j]]; o[ks[ks.length - 1]] = v; }
  function onNewsEdit(e) {
    var el = e.target, i = el.dataset.n, k = el.dataset.k;
    if (i == null || !k) return;
    setPath(draft.news[+i], k, el.type === "checkbox" ? el.checked : el.value);
    if ((el.tagName === "SELECT" || el.type === "date" || el.type === "checkbox") && e.type === "change") renderNews();
    updateBar();
  }
  $("newsList").addEventListener("input", onNewsEdit);
  $("newsList").addEventListener("change", function (e) {
    var f = e.target.dataset && e.target.dataset.nimg;
    if (f != null) return uploadNewsImage(+f, e.target.files[0]);
    onNewsEdit(e);
  });
  $("newsList").addEventListener("click", function (e) {
    var row = e.target.closest("[data-nopen]");
    if (row) return openNews(row.dataset.nopen);
    if (e.target.closest("#newsBack")) { newsOpen = null; renderNews(); pv.go("/news"); pv.push(); return; }
    var d = e.target.dataset || {};
    if (d.npub != null) {
      var j = newsIndex();
      if (j < 0) return;
      draft.news[j].active = d.npub === "1";
      renderNews(); updateBar();
      saveAll(d.npub === "1" ? "Опубликовано" : "Снято с публикации", ["news"]);
      return;
    }
    if (d.ndel != null) { if (confirm("Удалить это уведомление?")) { draft.news.splice(+d.ndel, 1); renderNews(); updateBar(); } return; }
    if (d.nimgdel != null) { draft.news[+d.nimgdel].image = ""; renderNews(); updateBar(); return; }
    if (d.badd) { var p = d.badd.split(":"); draft.news[+p[0]].blocks.push({ type: p[1], text: emptyL() }); renderNews(); updateBar(); return; }
    var mv = d.bup || d.bdown || d.bdel;
    if (mv) {
      var q = mv.split(":"), bl = draft.news[+q[0]].blocks, k2 = +q[1];
      if (d.bdel) bl.splice(k2, 1);
      else { var to = d.bup ? k2 - 1 : k2 + 1; if (to < 0 || to >= bl.length) return; var t = bl[k2]; bl[k2] = bl[to]; bl[to] = t; }
      renderNews(); updateBar();
    }
  });
  // The picture becomes a WebP of at most 1200px wide in the browser, then goes
  // up to R2. While it flies the field shows it dimmed, and «Сохранить» and
  // «Опубликовать» wait for it: pressing them straight away used to save the
  // notification without the picture. An error stays under the field.
  var imgBusy = {}, imgErr = {}, imgWait = Promise.resolve();
  function newsById(id) { for (var k = 0; k < draft.news.length; k++) if (draft.news[k].id === id) return k; return -1; }
  function uploadNewsImage(i, file) {
    if (!file) return;
    var id = draft.news[i].id, img = new Image();
    img.onload = function () {
      var w = Math.min(1200, img.width), h = Math.round(img.height * (w / img.width));
      var c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      var url = c.toDataURL("image/webp", 0.85);
      if (url.indexOf("data:image/webp") !== 0) { imgErr[id] = "Этот браузер не умеет WebP, открой админку в Chrome"; renderNews(); return; }
      imgBusy[id] = img.src; imgErr[id] = ""; renderNews();
      var p = api("POST", "/admin/news-image", { image: url }).then(function (r) {
        var j = newsById(id);
        if (j >= 0) draft.news[j].image = r.url;
        imgBusy[id] = ""; renderNews(); updateBar(); toast("Картинка загружена");
      }).catch(function (e2) {
        imgBusy[id] = "";
        imgErr[id] = e2.message === "too_big" ? "Картинка слишком тяжёлая, возьми поменьше" :
          e2.message === "storage_off" ? "Хранилище картинок (R2) не настроено на сервере" :
          "Картинка не загрузилась: " + e2.message + ". Попробуй ещё раз";
        renderNews(); toast(imgErr[id]);
      });
      imgWait = imgWait.then(function () { return p.catch(function () {}); });
    };
    img.onerror = function () { imgErr[id] = "Не получилось открыть эту картинку"; renderNews(); };
    img.src = URL.createObjectURL(file);
  }

  // ---------- reports ----------
  var REASON = { spam: "Спам", offensive: "Оскорбления", inappropriate: "Недопустимый контент", other: "Другое" };
  function loadReports() {
    $("reportList").innerHTML = '<p class="hint">Загружаю…</p>';
    api("GET", "/admin/reports").then(function (r) {
      var list = r.reports || [];
      $("reportList").innerHTML = list.length ? list.map(function (x) {
        var w = x.wish;
        return '<div class="item"><div class="row" style="justify-content:space-between"><b>' + esc(REASON[x.reason] || x.reason) + '</b><span class="key">' + new Date(x.createdAt).toLocaleString("ru") + "</span></div>" +
          '<p class="hint" style="margin-top:8px">На: <b>' + esc(x.user ? x.user.name : x.userId) + '</b> <span class="key">' + esc(x.userId) + "</span><br>От: " + esc(x.reporter ? x.reporter.name : x.reporterId) + "</p>" +
          (w ? '<div class="row" style="margin-top:8px">' + (w.image ? '<img src="' + esc(w.image) + '" style="width:56px;height:56px;border-radius:12px;object-fit:cover" />' : "") +
            "<div><b>" + esc(w.title) + "</b>" + (w.note ? '<div class="hint">' + esc(w.note) + "</div>" : "") + (w.link ? '<div class="hint">' + esc(w.link) + "</div>" : "") + "</div></div>" :
            (x.wishId ? '<p class="hint">Желание уже удалено</p>' : "")) +
          '<div class="row" style="margin-top:12px">' + (w ? '<button class="btn2 danger sm" data-delwish="' + esc(w.id) + '" data-rep="' + esc(x.id) + '">Удалить желание</button>' : "") +
          '<button class="btn2 ghost sm" data-close="' + esc(x.id) + '">Закрыть жалобу</button></div></div>';
      }).join("") : '<p class="hint" style="margin-top:12px">Жалоб нет.</p>';
    }).catch(function (e) { $("reportList").innerHTML = '<p class="hint">Ошибка: ' + esc(e.message) + "</p>"; });
  }
  $("reportList").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.delwish) {
      if (!confirm("Удалить это желание у пользователя навсегда?")) return;
      api("DELETE", "/admin/wishes/" + b.dataset.delwish).then(function () { return api("DELETE", "/admin/reports/" + b.dataset.rep); })
        .then(function () { toast("Желание удалено"); loadReports(); }).catch(function (er) { toast("Ошибка: " + er.message); });
    } else if (b.dataset.close) {
      api("DELETE", "/admin/reports/" + b.dataset.close).then(function () { toast("Жалоба закрыта"); loadReports(); }).catch(function (er) { toast("Ошибка: " + er.message); });
    }
  });

  // ---------- stats ----------
  function kpi(n, label, sub) { return '<div class="kpi"><div class="n">' + n + '</div><div class="l">' + label + "</div>" + (sub ? '<div class="s">' + sub + "</div>" : "") + "</div>"; }
  // event names as in the Mini App's own stats screen (web/src/App.jsx)
  var EVENT = { open: "Открыли приложение", tab_pool: "Вкладка «Желания»", tab_rooms: "Вкладка «Комнаты»", tab_profile: "Вкладка «Профиль»", ov_add: "Открыли «Новое желание»", ov_room: "Открыли комнату", ov_pool: "Добавить из моих желаний", ov_idea: "Идея подарка", ov_history: "История подарков", ov_invites: "Мои приглашения", ov_gate: "Экран приглашения", ov_analytics: "Аналитика", share_room: "Поделились комнатой", share_app: "Поделились приложением", onboard_done: "Прошли онбординг", s_wish: "Добавили желание", s_wish_link: "Добавили желание по ссылке", s_room_friends: "Создали комнату «Друзья»", s_room_couple: "Создали комнату «Пара»", s_room_birthday: "Создали комнату «День рождения»", s_join: "Вступили в комнату", s_take: "Взяли подарок", s_chip: "Скинулись", s_gifted: "Отметили «Мне подарили»", s_room_santa: "Создали комнату «Тайный Санта»", s_room_family: "Создали комнату «Семья»" };
  function loadStats() {
    if (!$("stats").innerHTML) $("stats").innerHTML = '<p class="hint" style="margin-top:12px">Загружаю…</p>';
    api("GET", "/admin/stats").then(function (s) {
      var max = Math.max(1, Math.max.apply(null, s.days.map(function (d) { return Math.max(d.active, d.new); })));
      var bars = s.days.map(function (d) {
        var dt = new Date(d.day + "T00:00:00Z");
        return '<div class="c" title="' + d.day + ": активных " + d.active + ", новых " + d.new + '"><div class="bars">' +
          '<div class="b" style="height:' + (d.active / max * 100) + '%;background:var(--blue)"></div>' +
          '<div class="b" style="height:' + (d.new / max * 100) + '%;background:#34C759"></div></div>' +
          '<div class="d">' + dt.getUTCDate() + "</div></div>";
      }).join("");
      $("stats").innerHTML =
        '<div class="kpis">' +
        kpi(s.online, "Сейчас в приложении", "за последние 5 минут") +
        kpi(s.active1, "Активных сегодня") + kpi(s.active7, "За 7 дней") + kpi(s.active30, "За 30 дней") +
        kpi(s.total, "Всего пользователей", "iPhone " + (s.ios || 0) + " · Telegram " + Math.max(0, s.total - (s.ios || 0))) +
        kpi(s.new1, "Новых сегодня", "за 7 дней: " + s.new7) +
        kpi(s.wishes, "Желаний", "за 7 дней: +" + s.wishes7) + kpi(s.rooms, "Комнат", "за 7 дней: +" + s.rooms7) +
        kpi(s.reserved, "Подарков взяли", "вскладчину: " + s.chips) + kpi(s.gifted, "Подарено") +
        kpi(s.invites, "Пришли по приглашению") + kpi(s.reports || 0, "Открытых жалоб") +
        "</div>" +
        '<h3 style="margin:24px 0 0">Последние 14 дней</h3><div class="chart">' + bars + "</div>" +
        '<div class="legend"><span><i style="background:var(--blue)"></i>Активные</span><span><i style="background:#34C759"></i>Новые</span></div>' +
        '<div class="item" id="rep" style="margin-top:20px"></div>' +
        '<p class="hint" style="margin-top:16px">Здесь цифры на сейчас и за всё время. Что люди делают за неделю или месяц, воронка, возвраты, ИИ и оплата во вкладке «Аналитика».</p>';
      loadReport();
    }).catch(function (e) { $("stats").innerHTML = '<p class="hint" style="margin-top:12px">Ошибка: ' + esc(e.message) + "</p>"; });
  }
  $("statsReload").onclick = loadStats;
  // the stats bot's evening report (server/daily-report.js)
  function loadReport() {
    if (!$("rep")) return;
    api("GET", "/admin/report").then(function (r) {
      $("rep").innerHTML = '<div class="row" style="justify-content:space-between"><div><b>Отчёт в Telegram каждый вечер</b><div class="hint" style="margin-top:4px">' +
        (!r.token ? "Бот не подключён: нужен STATS_BOT_TOKEN в Vercel." : r.chat ? "Приходит в чат: " + esc(r.chat.name || String(r.chat.id)) + ". Около 23:00 по Киеву: новые люди за день, пробные, подписки и деньги." : "Напиши своему боту /start, потом нажми «Отправить сейчас», и отчёты будут приходить тебе.") +
        '</div></div><div class="row">' + (r.token ? '<button class="btn2 sm" id="repSend">Отправить сейчас</button>' : "") + (r.chat ? '<button class="btn2 ghost sm" id="repForget">Отвязать</button>' : "") + "</div></div>";
      if ($("repSend")) $("repSend").onclick = function () {
        api("POST", "/admin/report").then(function (x) { toast(x.ok ? "Отчёт отправлен" : x.error === "no_chat" ? "Сначала напиши боту /start" : "Ошибка: " + (x.error || "")); loadReport(); }).catch(function (e) { toast("Ошибка: " + e.message); });
      };
      if ($("repForget")) $("repForget").onclick = function () {
        if (!confirm("Отвязать чат? Отчёты перестанут приходить, пока кто-то снова не напишет боту /start.")) return;
        api("DELETE", "/admin/report").then(function () { toast("Отвязал"); loadReport(); });
      };
    }).catch(function () {});
  }

  // ---------- Premium: subscriptions (RevenueCat) and gifts ----------
  var EV_NAME = { INITIAL_PURCHASE: "Покупка", RENEWAL: "Продление", CANCELLATION: "Отключил автопродление", UNCANCELLATION: "Включил автопродление обратно", EXPIRATION: "Закончилась", BILLING_ISSUE: "Проблема с оплатой", PRODUCT_CHANGE: "Сменил план", NON_RENEWING_PURCHASE: "Разовая покупка", REFUND: "Возврат" };
  function usd(n) { return "$" + (Math.round(n * 100) / 100).toLocaleString("ru", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function dmy(ms) { return new Date(ms).toLocaleDateString("ru"); }
  function plan(p) { return /annual|year/i.test(p || "") ? "год" : /month/i.test(p || "") ? "месяц" : (p || ""); }
  // Apple keeps 30% until the Small Business Program, 15% from the month it starts
  function cutLine(s) {
    var from = new Date(s.smallBusinessFrom).toLocaleDateString("ru", { day: "numeric", month: "long", year: "numeric" });
    return (s.rateFromApple ? "Для покупок, по которым Apple прислала свою ставку, беру её. Для остальных: " : "Для App Store: ")
      + "30% до программы для малого бизнеса и 15% с " + from + ", сейчас " + s.appleRateNow + "%.";
  }
  // the date Apple's lower rate starts, as the server computed it
  var premSB = Date.UTC(2027, 0, 1);
  // what one purchase really brings in: the same maths as server/premium.js
  function netOf(e) {
    if (!e.price || /^tg_stars_/.test(e.product || "")) return e.price || 0;
    var tax = typeof e.tax === "number" ? e.tax : 0;
    var cut = typeof e.commission === "number" ? e.commission : (e.at >= premSB ? 0.15 : 0.3);
    return e.price * (1 - tax) * (1 - cut);
  }
  function loadPremium() {
    if (!$("premStats").innerHTML) $("premStats").innerHTML = '<p class="hint" style="margin-top:12px">Загружаю…</p>';
    api("GET", "/admin/premium").then(function (r) {
      var s = r.stats, conv = s.trialsEnded30 ? Math.round(s.converted30 / s.trialsEnded30 * 100) + "%" : "–";
      if (s.smallBusinessFrom) premSB = s.smallBusinessFrom;
      var rc = r.revenuecat;
      $("premStats").innerHTML =
        (r.webhook ? "" : '<p class="hint" style="margin-top:12px;color:#FFC94D">Данные о покупках ещё не подключены. В RevenueCat › Integrations › Webhooks добавь адрес <b>https://wishpool.clickbrickk.com/api/revenuecat</b> и заголовок Authorization с любым длинным паролем, и этот же пароль положи в Vercel как <b>REVENUECAT_WEBHOOK_AUTH</b>.</p>') +
        '<div class="kpis">' +
        kpi(s.subs, "Платных подписчиков", "месяц " + s.monthly + ", год " + s.annual) +
        kpi(s.trials, "На пробном периоде", "начали за 30 дней: " + s.trialsStarted30) +
        kpi(conv, "Пробный → платный", "за 30 дней: " + s.converted30 + " из " + s.trialsEnded30) +
        kpi(s.cancelling, "Отключили продление", "ещё с Premium до конца срока") +
        kpi(r.grants.filter(function (g) { return g.active; }).length, "Подарено сейчас", "Premium без покупки") +
        "</div>" +
        '<h3 style="margin:24px 0 0">Деньги</h3>' +
        '<p class="hint" style="margin-top:4px">«На счёт» это то, что реально придёт: без комиссии магазина и без НДС, который он берёт с покупателя. ' + cutLine(s) + " Telegram Stars сразу считаются по выплате, 0,013 $ за звезду.</p>" +
        '<div class="kpis">' +
        kpi(usd(s.net30), "На счёт за 30 дней", "заплатили " + usd(s.revenue30) + ", за 7 дней " + usd(s.net7)) +
        kpi(usd(s.netAll), "На счёт всего", "заплатили " + usd(s.revenueAll)) +
        kpi(usd(s.appleNetAll), "Из App Store", "заплатили " + usd(s.appleAll)) +
        kpi(usd(s.starsAll), "Из Telegram Stars", "уже за вычетом комиссии") +
        "</div>" +
        (s.sandbox ? '<p class="hint" style="margin-top:8px">Тестовых покупок (песочница, не считаются): ' + s.sandbox + "</p>" : "") +
        (rc && rc.metrics ? '<h3 style="margin:24px 0 0">RevenueCat</h3><div class="kpis">' + rc.metrics.map(function (m) {
          var v = m.unit === "$" || /revenue|mrr/i.test(m.id) ? usd(m.value) : (m.value == null ? "–" : m.value);
          return kpi(v, esc(m.name), esc(m.period || ""));
        }).join("") + "</div>" : rc && rc.error ? '<p class="hint" style="margin-top:12px">RevenueCat: ' + esc(rc.error) + "</p>" :
          '<p class="hint" style="margin-top:12px">Цифры прямо из RevenueCat (MRR, активные подписки) появятся, если положить в Vercel <b>REVENUECAT_API_KEY</b> (секретный ключ v2, только чтение) и <b>REVENUECAT_PROJECT_ID</b>.</p>') +
        (r.recent.length ? '<h3 style="margin:24px 0 0">Последние события</h3><table class="ev">' + r.recent.map(function (e) {
          return "<tr><td>" + esc(EV_NAME[e.type] || e.type) + (e.period === "TRIAL" ? " (пробный)" : "") + ', <b>' + esc(e.name || e.userId) + "</b>" + (e.product ? ' <span class="key">' + esc(plan(e.product)) + "</span>" : "") +
            '</td><td class="n">' + (e.price ? '<b title="заплатили ' + usd(e.price) + '">' + usd(netOf(e)) + "</b>, " : "") + new Date(e.at).toLocaleString("ru", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + "</td></tr>";
        }).join("") + "</table>" : "");
      $("premGrants").innerHTML = r.grants.length ? r.grants.map(function (g) {
        return '<div class="urow"><div class="who"><b>' + esc(g.name || "без имени") + '</b><span class="hint">' + (g.forever ? "навсегда" : (g.active ? "до " : "закончился ") + dmy(g.until)) + (g.note ? " · " + esc(g.note) : "") + ' · <span class="key">' + esc(g.userId) + "</span></span></div>" +
          '<button class="btn2 danger sm" data-revoke="' + esc(g.userId) + '">Забрать</button></div>';
      }).join("") : '<p class="hint" style="margin-top:8px">Пока никому.</p>';
    }).catch(function (e) { $("premStats").innerHTML = '<p class="hint" style="margin-top:12px">Ошибка: ' + esc(e.message) + "</p>"; });
  }
  $("premReload").onclick = loadPremium;
  var premT;
  $("premQ").oninput = function () {
    clearTimeout(premT);
    var q = $("premQ").value.trim();
    if (q.length < 2) { $("premFound").innerHTML = ""; return; }
    premT = setTimeout(function () {
      api("GET", "/admin/premium/users?q=" + encodeURIComponent(q)).then(function (r) {
        $("premFound").innerHTML = r.users.length ? r.users.map(function (u) {
          return '<div class="urow"><div class="who"><b>' + esc(u.name || "без имени") + '</b><span class="hint">' + esc(u.email || "Telegram") + (u.lastSeen ? ", был " + dmy(u.lastSeen) : "") + ' · <span class="key">' + esc(u.id) + "</span></span></div>" +
            [[30, "Месяц"], [90, "3 месяца"], [365, "Год"], [0, "Навсегда"]].map(function (d) { return '<button class="btn2 sm" data-grant="' + esc(u.id) + '" data-days="' + d[0] + '" data-name="' + esc(u.name || "") + '">' + d[1] + "</button>"; }).join("") + "</div>";
        }).join("") : '<p class="hint" style="margin-top:8px">Никого не нашёл.</p>';
      }).catch(function (e) { toast("Ошибка: " + e.message); });
    }, 250);
  };
  $("premFound").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-grant]"); if (!b) return;
    var days = +b.dataset.days;
    if (!confirm("Подарить Premium " + (b.dataset.name || "этому человеку") + " " + (days ? "на " + b.textContent.toLowerCase() : "навсегда") + "?")) return;
    api("POST", "/admin/premium/grant", { userId: b.dataset.grant, days: days, note: $("premNote").value.trim() })
      .then(function () { toast("Premium подарен"); $("premQ").value = ""; $("premNote").value = ""; $("premFound").innerHTML = ""; loadPremium(); })
      .catch(function (er) { toast("Ошибка: " + er.message); });
  });
  $("premGrants").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-revoke]"); if (!b) return;
    if (!confirm("Забрать подаренный Premium?")) return;
    api("DELETE", "/admin/premium/grant/" + encodeURIComponent(b.dataset.revoke)).then(function () { toast("Забрал"); loadPremium(); }).catch(function (er) { toast("Ошибка: " + er.message); });
  });

  // ---------- analytics: the funnel and what people pick ----------
  var insDays = 30;
  document.querySelectorAll("#insDays button").forEach(function (b) {
    b.onclick = function () { insDays = +b.dataset.d; document.querySelectorAll("#insDays button").forEach(function (x) { x.classList.toggle("on", x === b); }); loadInsights(); };
  });
  var PICK = { paywall_open: "Открыли экран оплаты", paywall_onboarding: "Экран оплаты после знакомства (сам)", open_push: "Открыли из напоминания", open_widget: "Открыли из виджета", open_folder_tag: "Тапнули «Папка Premium» в комнате", paywall_ai: "Экран оплаты из ИИ" };
  function pickName(id) {
    if (PICK[id]) return PICK[id];
    if (id.indexOf("accent_") === 0) return "Цвет приложения: " + id.slice(7);
    if (id.indexOf("icon_") === 0) return "Иконка: " + (id === "icon_glow" ? "Сияние" : id === "icon_classic" || id === "icon_default" ? "Классика" : id.slice(5));
    if (id.indexOf("paywall_buy_") === 0) return "Нажали «Купить»: " + ({ annual: "год", monthly: "месяц" }[id.slice(12)] || id.slice(12));
    return id;
  }
  function stkTiles(list) {
    return list.length ? '<div class="pop">' + list.map(function (x) { var n = x.id.replace(/^stk:/, ""); return '<div class="p"><img src="/stickers/' + esc(n) + '.webp" alt=""><b>' + x.n + "</b>" + esc(n) + "</div>"; }).join("") + "</div>" : '<p class="hint">Пока пусто.</p>';
  }
  // who comes back, where they come from, how far they get towards paying
  function growthHtml(g) {
    if (!g) return "";
    var pct = function (a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; };
    var bar = function (val, of, label, showOf) {
      return '<div class="st"><div class="top"><span>' + label + '</span><span><b>' + val + "</b>" + (showOf ? " из " + of : "") + ", " + pct(val, of) + '</span></div>' +
        '<div class="tr"><div class="fl" style="width:' + (of ? Math.max(2, val / of * 100) : 0) + '%"></div></div></div>';
    };
    var R = { 1: "Вернулись на следующий день", 7: "Вернулись через неделю", 30: "Вернулись через месяц" };
    var rows = g.retention.filter(function (x) { return x.of; });
    var pw = g.paywall, plat = g.platform, people = plat.ios + plat.tg;
    return '<h3 style="margin:28px 0 0">Кто возвращается</h3>' +
      '<p class="hint" style="margin-top:4px">Из тех, кто пришёл за этот период и уже успел дожить до этого дня: открывали приложение спустя столько дней после первого захода.</p>' +
      (rows.length ? '<div class="funnel">' + rows.map(function (x) { return bar(x.back, x.of, R[x.day], true); }).join("") + "</div>"
        : '<p class="hint">Пока не из кого считать: нужны люди, пришедшие хотя бы день назад.</p>') +
      '<h3 style="margin:28px 0 0">Откуда приходят</h3>' +
      '<p class="hint" style="margin-top:4px">iPhone это те, кто вошёл в приложении (Apple ID или почта). Остальные пришли через Telegram.</p>' +
      '<div class="funnel">' + bar(plat.ios, people, "iPhone", true) + bar(plat.tg, people, "Telegram", true) + "</div>" +
      '<h3 style="margin:28px 0 0">Путь к оплате</h3>' +
      '<p class="hint" style="margin-top:4px">Разные люди за период. Экран оплаты считается с версии 1.0.2, покупки идут из RevenueCat и Telegram Stars.</p>' +
      '<div class="funnel">' +
      bar(pw.open, pw.open, "Видели экран оплаты") +
      bar(pw.tap, pw.open, "Нажали кнопку покупки") +
      bar(pw.bought, pw.open, "Оплатили") +
      "</div>";
  }
  // Wishpool AI: how many people reach each step in the period
  function aiHtml(acts, picks) {
    var u = function (n) { var x = acts.filter(function (a) { return a.name === n; })[0]; return x ? x.users : 0; };
    var c = function (n) { var x = acts.filter(function (a) { return a.name === n; })[0]; return x ? x.n : 0; };
    var pw = (picks.filter(function (p) { return p.id === "paywall_ai"; })[0] || {}).n || 0;
    var base = Math.max(u("ai_tip"), u("ai_star"), 1);
    var pct = function (a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; };
    var bar = function (val, label, sub) {
      return '<div class="st"><div class="top"><span>' + label + (sub ? ' <span class="hint">' + sub + "</span>" : "") + '</span><span><b>' + val + "</b> чел., " + pct(val, base) + '</span></div><div class="tr"><div class="fl" style="width:' + Math.max(2, val / base * 100) + '%"></div></div></div>';
    };
    if (!u("ai_tip") && !u("ai_star") && !c("ai_ideas")) return '<h3 style="margin:28px 0 0">Wishpool AI</h3><p class="hint">Пока никто не пользовался.</p>';
    return '<h3 style="margin:28px 0 0">Wishpool AI</h3>' +
      '<p class="hint" style="margin-top:4px">Разные люди за период. Ответов всего: ' + c("ai_ideas") + ", уточняющих вопросов: " + c("ai_ask") + ".</p>" +
      '<div class="funnel">' +
      bar(u("ai_tip"), "Увидели подсказку звезды", "нажали «Спробувати»: " + u("ai_tip_try")) +
      bar(u("ai_star"), "Открыли ИИ") +
      bar(u("ai_ideas"), "Получили идеи", "для друга " + u("ai_ideas_friend") + ", для себя " + u("ai_ideas_me")) +
      bar(u("ai_add") + u("ai_wish_add"), "Добавили идею в вишлист") +
      bar(u("ai_find"), "Искали в магазинах") +
      bar(u("ai_wish") + u("ai_review"), "Premium: желание по ссылке и мнение", "желаний " + c("ai_wish") + ", мнений " + c("ai_review")) +
      bar(u("ai_locked"), "Упёрлись в Premium-функцию", "экран оплаты из ИИ: " + pw) +
      "</div>";
  }
  // everything else people did in the period, in plain words (AI is above, picks and payment below)
  function actionsHtml(acts) {
    var rest = acts.filter(function (a) { return a.name.indexOf("ai_") !== 0; });
    if (!rest.length) return "";
    return '<h3 style="margin:28px 0 0">Что делают</h3><p class="hint" style="margin-top:4px">Все действия за период: сколько раз и сколько разных людей.</p><table class="ev">' + rest.slice(0, 25).map(function (c) {
      return "<tr><td>" + esc(EVENT[c.name] || c.name) + ' <span class="key">' + esc(c.name) + '</span></td><td class="n">' + c.n + " раз, " + c.users + " чел.</td></tr>";
    }).join("") + "</table>";
  }
  function loadInsights() {
    if (!$("insights").innerHTML) $("insights").innerHTML = '<p class="hint" style="margin-top:12px">Загружаю…</p>';
    api("GET", "/admin/insights?days=" + insDays).then(function (r) {
      var f = r.funnel, steps = [[f.n, "Новые пользователи"], [f.wish, "Добавили желание"], [f.room, "Состоят в комнате"], [f.friends, "В комнате с друзьями"], [f.gift, "Взяли подарок другу"]];
      var pct = function (a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; };
      var P = r.popular;
      $("insights").innerHTML =
        '<h3 style="margin:20px 0 0">Активность новых пользователей</h3><p class="hint" style="margin-top:4px">' + (r.days ? "Пользователи, впервые пришедшие за последние " + r.days + " дней" : "Все пользователи") + ". Для каждого действия показана доля этой группы. Действия могут перекрываться и учитываются за всё время, это не последовательная воронка.</p>" +
        '<div class="funnel">' + steps.map(function (s, i) {
          return '<div class="st"><div class="top"><span>' + s[1] + '</span><span><b>' + s[0] + "</b>, " + pct(s[0], f.n) + '</span></div><div class="tr"><div class="fl" style="width:' + (f.n ? Math.max(2, s[0] / f.n * 100) : 0) + '%"></div></div></div>';
        }).join("") + "</div>" +
        growthHtml(r.growth) +
        aiHtml(P.actions || [], P.picks || []) +
        actionsHtml(P.actions || []) +
        '<h3 style="margin:28px 0 0">Стикеры на желаниях</h3>' + stkTiles(P.wishStickers) +
        '<h3 style="margin:24px 0 0">Стикеры на комнатах</h3>' + stkTiles(P.roomStickers) +
        '<h3 style="margin:24px 0 0">Кастомные папки</h3>' + (P.folders.length ? '<div class="pop">' + P.folders.map(function (x) {
          return '<div class="p">' + (x.id === "photo" ? '<div class="sw" style="background:#353C49"></div>' : '<div class="fd"><img src="/admin/folders/' + esc(x.id) + '_back.webp" alt=""><img src="/admin/folders/' + esc(x.id) + '_front.webp" alt=""></div>') + "<b>" + x.n + "</b>" + esc(x.id === "photo" ? "своё фото" : x.id) + "</div>";
        }).join("") + "</div>" : '<p class="hint">Пока пусто.</p>') +
        '<h3 style="margin:24px 0 0">Цвета комнат</h3>' + (P.colors.length ? '<div class="pop">' + P.colors.map(function (x) { return '<div class="p"><div class="sw" style="background:' + esc(x.id) + '"></div><b>' + x.n + "</b>" + esc(x.id) + "</div>"; }).join("") + "</div>" : '<p class="hint">Пока пусто.</p>') +
        '<h3 style="margin:24px 0 0">Выборы в приложении</h3><p class="hint" style="margin-top:4px">Цвет приложения, иконка, экран оплаты: сколько разных людей. Считается с версии 1.0.2.</p>' +
        (P.picks.length ? '<table class="ev">' + P.picks.map(function (x) { return "<tr><td>" + esc(pickName(x.id)) + '</td><td class="n">' + x.n + " чел.</td></tr>"; }).join("") + "</table>" : '<p class="hint">Пока пусто.</p>');
    }).catch(function (e) { $("insights").innerHTML = '<p class="hint" style="margin-top:12px">Ошибка: ' + esc(e.message) + "</p>"; });
  }

  // ---------- the website: visits, sources, clicks (server/site.js, web/public/site.js) ----------
  var siteDays = 30, heatDev = 1, heatPage = "/about", siteData = null;
  document.querySelectorAll("#siteDays button").forEach(function (b) {
    b.onclick = function () { siteDays = +b.dataset.d; document.querySelectorAll("#siteDays button").forEach(function (x) { x.classList.toggle("on", x === b); }); loadSite(); };
  });
  document.querySelectorAll("#heatDev button").forEach(function (b) {
    b.onclick = function () { heatDev = +b.dataset.v; document.querySelectorAll("#heatDev button").forEach(function (x) { x.classList.toggle("on", x === b); }); heatFrame(); };
  });
  $("heatPage").onchange = function () { heatPage = this.value; loadSite(); };
  var EL = { nav_how: "Меню: Как работает", nav_look: "Меню: Экраны", nav_rooms: "Меню: Комнаты", nav_feats: "Меню: Возможности", nav_premium: "Меню: Premium", nav_top: "Логотип" };
  function elName(k) {
    if (EL[k]) return EL[k];
    var m = /^(appstore|telegram)_?(.*)$/.exec(k);
    if (m) return (m[1] === "appstore" ? "App Store" : "Telegram") + (m[2] ? " · " + ({ header: "шапка", get: "внизу", premium: "Premium", "": "" }[m[2]] || m[2]) : "");
    if (k.indexOf("link_") === 0) return "Ссылка /" + k.slice(5);
    if (k.indexOf("btn_") === 0) return "Кнопка «" + k.slice(4) + "»";
    return k;
  }
  function sbars(list, name) {
    var max = list.reduce(function (m, x) { return Math.max(m, x.v); }, 0) || 1;
    return list.length ? list.map(function (x) { return '<div class="sbar"><span title="' + esc(x.k) + '">' + esc(name ? name(x.k) : x.k) + '</span><div class="tr"><i style="width:' + Math.max(2, x.v / max * 100) + '%"></i></div><b>' + x.v + "</b></div>"; }).join("") : '<p class="hint">Пока пусто.</p>';
  }
  function loadSite() {
    if (!$("site").innerHTML) $("site").innerHTML = '<p class="hint" style="margin-top:12px">Загружаю…</p>';
    api("GET", "/admin/site?days=" + siteDays + "&page=" + encodeURIComponent(heatPage)).then(function (r) {
      siteData = r;
      var pct = function (a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; };
      var max = r.perDay.reduce(function (m, d) { return Math.max(m, d.views); }, 0) || 1;
      var days = r.perDay.slice(-31);
      var bars = days.map(function (d) {
        return '<div class="c" title="' + d.d + ": просмотров " + d.views + ", посетителей " + d.visitors + '"><div class="bars"><div class="b" style="height:' + (d.views / max * 100) + '%;background:#0A82F9"></div><div class="b" style="height:' + (d.visitors / max * 100) + '%;background:#34C759"></div></div>' + (days.length <= 14 ? '<div class="d">' + d.d.slice(8) + "</div>" : "") + "</div>";
      }).join("");
      var LANG = { uk: "Українська", ru: "Русский", en: "English", "?": "не знаем" };
      var DEV = { desktop: "Компьютер", mobile: "Телефон" };
      $("site").innerHTML =
        '<div class="kpis">' +
        '<div class="kpi"><div class="n">' + r.visitors + '</div><div class="l">Посетителей</div><div class="s">разных браузеров</div></div>' +
        '<div class="kpi"><div class="n">' + r.views + '</div><div class="l">Просмотров страниц</div></div>' +
        '<div class="kpi"><div class="n">' + r.storeVisitors + '</div><div class="l">Нажали App Store или Telegram</div><div class="s">' + pct(r.storeVisitors, r.visitors) + " посетителей, нажатий " + r.storeClicks + "</div></div>" +
        '<div class="kpi"><div class="n">' + pct((r.scroll.quarters[3] || {}).n || 0, r.scroll.visits) + '</div><div class="l">Долистали лендинг до конца</div><div class="s">из ' + r.scroll.visits + " заходов</div></div>" +
        "</div>" +
        '<div class="chart">' + bars + '</div><div class="legend"><span><i style="background:#0A82F9"></i>Просмотры</span><span><i style="background:#34C759"></i>Посетители</span></div>' +
        '<div class="scols">' +
        '<div><h3 style="margin:28px 0 0">Откуда пришли</h3><p class="hint" style="margin-top:4px">Сайт, с которого перешли, или метка ?utm_source. «direct» это набрали адрес сами или открыли из приложения.</p>' + sbars(r.refs) + "</div>" +
        '<div><h3 style="margin:28px 0 0">Страницы</h3><p class="hint" style="margin-top:4px">Просмотры по страницам.</p>' + sbars(r.pages) + "</div>" +
        '<div><h3 style="margin:28px 0 0">Что нажимают</h3><p class="hint" style="margin-top:4px">Кнопки и ссылки, все страницы вместе.</p>' + sbars(r.els, elName) + "</div>" +
        '<div><h3 style="margin:28px 0 0">До куда долистали лендинг</h3><p class="hint" style="margin-top:4px">Доля заходов, дошедших хотя бы до этой части страницы.</p>' +
        sbars(r.scroll.quarters.map(function (x) { return { k: x.q === 100 ? "до конца" : "до " + x.q + "%", v: x.n }; })) + "</div>" +
        '<div><h3 style="margin:28px 0 0">Язык</h3>' + sbars(r.langs, function (k) { return LANG[k] || k; }) + "</div>" +
        '<div><h3 style="margin:28px 0 0">Устройство</h3>' + sbars(r.devs, function (k) { return DEV[k] || k; }) + "</div>" +
        "</div>";
      var pages = r.heatPages.indexOf(heatPage) < 0 ? [heatPage].concat(r.heatPages) : r.heatPages;
      $("heatPage").innerHTML = pages.map(function (p) { return '<option value="' + esc(p) + '"' + (p === heatPage ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("");
      heatFrame();
    }).catch(function (e) { $("site").innerHTML = '<p class="hint" style="margin-top:12px">Ошибка: ' + esc(e.message) + "</p>"; });
  }
  // the page itself in an iframe at a phone or computer width, the clicks painted over it
  var heatSrc = "";
  function heatFrame() {
    var W = heatDev ? 1280 : 390, f = $("heatFrame"), src = heatPage + (heatPage.indexOf("?") < 0 ? "?" : "&") + "noev=1&heat=1";
    f.style.width = W + "px";
    if (src + W !== heatSrc) {
      heatSrc = src + W;
      f.style.height = "900px";
      f.onload = function () {
        var fit = function () {
          try { var d = f.contentDocument; d.querySelectorAll(".rv").forEach(function (e) { e.classList.add("in"); }); f.style.height = d.documentElement.scrollHeight + "px"; } catch (e) {}
          heatPaint();
        };
        setTimeout(fit, 600); setTimeout(fit, 1800);
      };
      f.src = src;
    } else heatPaint();
  }
  function heatPaint() {
    var f = $("heatFrame"), c = $("heatCanvas"), W = parseInt(f.style.width, 10), H = parseInt(f.style.height, 10);
    var wrapW = $("heatWrap").clientWidth, k = Math.min(1, wrapW / W);
    $("heatIn").style.transform = "scale(" + k + ")";
    $("heatWrap").style.height = Math.round(H * k) + "px";
    c.width = W; c.height = H;
    var pts = ((siteData && siteData.heat) || []).filter(function (p) { return p[0] === heatDev; });
    $("heatN").textContent = pts.length ? "кликов: " + pts.length : "кликов пока нет";
    var g = c.getContext("2d"), R = heatDev ? 28 : 18;
    g.clearRect(0, 0, W, H);
    pts.forEach(function (p) {
      var x = p[1] * W, y = p[2], grd = g.createRadialGradient(x, y, 0, x, y, R);
      grd.addColorStop(0, "rgba(0,0,0,0.35)"); grd.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grd; g.fillRect(x - R, y - R, R * 2, R * 2);
    });
    if (!pts.length) return;
    var img = g.getImageData(0, 0, W, H), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var a = d[i + 3] / 255; if (!a) continue;
      // blue -> cyan -> green -> yellow -> red as the clicks pile up
      var t = Math.min(1, a * 1.4), r, gg, b;
      if (t < 0.25) { r = 0; gg = t * 4 * 200; b = 255; } else if (t < 0.5) { r = 0; gg = 200 + (t - .25) * 220; b = 255 - (t - .25) * 4 * 255; }
      else if (t < 0.75) { r = (t - .5) * 4 * 255; gg = 255; b = 0; } else { r = 255; gg = 255 - (t - .75) * 4 * 255; b = 0; }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = Math.min(220, 60 + a * 255);
    }
    g.putImageData(img, 0, 0);
  }
  addEventListener("resize", function () { if (siteData) heatPaint(); });

  // ---------- feature switches (mobile/src/lib/flags.ts) ----------
  function renderFlags() {
    var list = (data && data.flags) || [];
    $("flagList").innerHTML = list.map(function (f) {
      var v = draft.flags[f.id], on = v ? v.on : f.on, pc = v ? v.percent : 100;
      return '<div class="item"><div class="row"><label class="row" style="gap:6px;font-weight:700"><input type="checkbox" class="sw" data-flag="' + f.id + '"' + (on ? " checked" : "") + "> " + esc(f.title) + "</label>" +
        (v ? "" : '<span class="key" style="margin-left:8px">как в приложении</span>') +
        (on ? '<label class="row hint" style="gap:8px;margin-left:auto">Кому: <input type="range" min="0" max="100" step="5" data-pct="' + f.id + '" value="' + pc + '"><b style="min-width:84px">' + (pc >= 100 ? "всем" : pc + "% людей") + "</b></label>" : "") +
        '</div><p class="hint" style="margin-top:6px">' + esc(f.about) + ' <span class="key">' + f.id + "</span></p></div>";
    }).join("") || '<p class="hint">Список флагов не загрузился.</p>';
  }
  $("flagList").addEventListener("input", function (e) {
    var el = e.target, id = el.dataset.flag || el.dataset.pct; if (!id) return;
    var def = (data.flags || []).filter(function (f) { return f.id === id; })[0] || { on: true };
    var cur = draft.flags[id] || { on: def.on, percent: 100 };
    if (el.dataset.flag) cur.on = el.checked; else cur.percent = +el.value;
    draft.flags[id] = { on: cur.on, percent: cur.percent };
    if (el.dataset.flag) renderFlags(); else el.nextElementSibling.textContent = cur.percent >= 100 ? "всем" : cur.percent + "% людей";
    updateBar();
  });

  // ---------- support chat ----------
  var supOpen = null;
  function ago(ms) { return new Date(ms).toLocaleString("ru", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
  function supportCount() {
    api("GET", "/admin/support").then(function (r) {
      var n = r.threads.filter(function (x) { return x.unread || x.status === "open"; }).length;
      $("supCnt").textContent = n; $("supCnt").classList.toggle("hidden", !n);
    }).catch(function () {});
  }
  function loadSupport() {
    if (supOpen) return openThread(supOpen);
    $("supList").innerHTML = '<p class="hint" style="margin-top:12px">Загружаю…</p>';
    api("GET", "/admin/support").then(function (r) {
      var n = r.threads.filter(function (x) { return x.unread || x.status === "open"; }).length;
      $("supCnt").textContent = n; $("supCnt").classList.toggle("hidden", !n);
      $("supList").innerHTML = r.threads.length ? r.threads.map(function (x) {
        return '<div class="urow thr" data-thread="' + esc(x.userId) + '"><div class="who"><b>' + esc(x.name || x.userId) +
          (x.status === "open" ? ' <span class="sch wait">ждёт ответа</span>' : ' <span class="sch over">отвечено</span>') + (x.unread ? ' <span class="cnt" style="display:inline-flex;min-width:18px;height:18px;border-radius:9px;background:#FF3B30;color:#fff;font-size:11px;align-items:center;justify-content:center;padding:0 5px">' + x.unread + "</span>" : "") +
          '</b><span class="hint">' + esc(x.lastText.slice(0, 140)) + '</span></div><span class="key">' + ago(x.lastAt) + "</span></div>";
      }).join("") : '<p class="hint" style="margin-top:12px">Пока никто не писал.</p>';
    }).catch(function (e) { $("supList").innerHTML = '<p class="hint">Ошибка: ' + esc(e.message) + "</p>"; });
  }
  function openThread(id) {
    supOpen = id;
    api("GET", "/admin/support/" + encodeURIComponent(id)).then(function (r) {
      $("supList").innerHTML =
        '<div class="row" style="margin-top:12px"><button class="btn2 ghost sm" id="supBack">‹ Все обращения</button>' +
        '<button class="btn2 ghost sm" id="supStatus" style="margin-left:auto">' + (r.thread.status === "open" ? "Отметить отвеченным" : "Вернуть в «ждёт ответа»") + "</button></div>" +
        '<div class="urow"><div class="who"><b>' + esc(r.user ? r.user.name : id) + '</b><span class="hint">' + esc(r.email || "без почты: ответ увидит только в приложении") + ' · <span class="key">' + esc(id) + "</span>" + (r.thread.meta ? "<br>" + esc(r.thread.meta) : "") + "</span></div></div>" +
        '<div class="chat">' + r.messages.map(function (m) { return '<div class="bub ' + (m.author === "admin" ? "a" : "u") + '">' + esc(m.text) + '<div class="t">' + ago(m.at) + "</div></div>"; }).join("") + "</div>" +
        '<textarea id="supText" placeholder="Ответ" style="margin-top:16px;min-height:90px"></textarea>' +
        '<div class="row" style="margin-top:8px"><button class="btn2" id="supSend" style="margin-left:auto">Ответить</button></div>';
      $("supBack").onclick = function () { supOpen = null; loadSupport(); };
      $("supStatus").onclick = function () {
        api("POST", "/admin/support/" + encodeURIComponent(id) + "/status", { status: r.thread.status === "open" ? "done" : "open" }).then(function () { openThread(id); supportCount(); });
      };
      $("supSend").onclick = function () {
        var t = $("supText").value.trim(); if (!t) return;
        $("supSend").disabled = true;
        api("POST", "/admin/support/" + encodeURIComponent(id), { text: t }).then(function (x) { toast(x.mailed ? "Ответ отправлен и письмом" : "Ответ отправлен в приложение"); openThread(id); supportCount(); })
          .catch(function (e) { $("supSend").disabled = false; toast("Ошибка: " + e.message); });
      };
      supportCount();
    }).catch(function (e) { supOpen = null; toast("Ошибка: " + e.message); loadSupport(); });
  }
  $("supList").addEventListener("click", function (e) { var t = e.target.closest("[data-thread]"); if (t) openThread(t.dataset.thread); });
  $("supReload").onclick = loadSupport;

  // ---------- phone preview ----------
  // The iPhone app's web build in an iframe (same site), as a guest with the demo
  // content. It exposes window.__wpPreview (mobile/src/lib/adminPreview.ts).
  var SCREENS = [["/", "Желания"], ["/rooms", "Комнаты"], ["/room/r-friends", "Комната"], ["/wish/w1", "Желание"], ["/profile", "Профиль"],
    ["/settings", "Настройки"], ["/faq", "Вопросы и ответы"], ["/wish/new", "Новое желание"], ["/room/new", "Новая комната"], ["/room/pick", "Выбор желаний"],
    ["/birthday", "День рождения"], ["/profile-edit", "Редактирование профиля"], ["/sign-in-options", "Вход"], ["/onboarding", "Онбординг"]];
  var SCREEN_NAME = {}; SCREENS.forEach(function (x) { SCREEN_NAME[x[0]] = x[1]; });
  SCREEN_NAME["/news"] = "Уведомления";
  // screens the picker has no entry for (one notification) get a temporary one,
  // so the field never looks empty
  function pickScreen(p) {
    var sel = $("pvScreen"), tmp = sel.querySelector("option[data-tmp]");
    if (tmp) tmp.remove();
    var has = Array.prototype.some.call(sel.options, function (o) { return o.value === p; });
    if (!has) {
      var o = document.createElement("option");
      o.value = p; o.textContent = SCREEN_NAME[p] || (p.indexOf("/news/") === 0 ? "Уведомление" : p);
      o.setAttribute("data-tmp", "1"); sel.appendChild(o);
    }
    sel.value = p;
  }
  // ---------- «Добірки»: brand collections (server/brands.js) ----------
  // A brand is a draft until "Показывать всем" is on: then its tab, banner, stickers and
  // folders reach everyone. Drafts show only to admins and in the preview on the right.
  var brandOpen = null, brandRep = {};
  var BRAND_ICONS = [["star", "Звезда"], ["sock", "Носок"], ["droplet", "Капля"], ["leaf", "Лист"], ["moustache", "Усы"], ["heart", "Сердце"], ["gift", "Подарок"], ["coffee", "Кофе"]];
  function bIndex() { for (var k = 0; k < draft.brands.length; k++) if (draft.brands[k].id === brandOpen) return k; return -1; }
  function bPic(src) { return src ? (/^https?:/.test(src) ? src : src) : ""; }
  function bl3(key, val, label, area, max) {
    return '<div class="grid3">' + LANGS.map(function (l) {
      var v = esc((val || {})[l]);
      return "<div><label class=\"f\">" + label + " " + LNAME[l] + "</label>" + (area ? '<textarea data-bk="' + key + "." + l + '" maxlength="' + max + '">' + v + "</textarea>" : '<input type="text" data-bk="' + key + "." + l + '" maxlength="' + max + '" value="' + v + '">') + "</div>";
    }).join("") + "</div>";
  }
  function bInput(key, val, label, type, ph) { return '<div><label class="f">' + label + '</label><input type="' + (type || "text") + '" data-bk="' + key + '" value="' + esc(val) + '" placeholder="' + esc(ph || "") + '"></div>'; }
  // a picture field: the picture, a file to upload, or a path/https link typed in
  function bImg(key, val, label, w) {
    return '<div><label class="f">' + label + '</label><div class="row" style="gap:8px">' +
      (val ? '<img src="' + esc(bPic(val)) + '" style="width:' + (w || 56) + 'px;height:56px;object-fit:contain;border-radius:10px;background:#0f1216">' : "") +
      '<input type="file" accept="image/*" data-bimg="' + key + '" style="max-width:200px">' +
      '<input type="text" data-bk="' + key + '" value="' + esc(val) + '" placeholder="/brands/… или https://" style="flex:1;min-width:160px"></div></div>';
  }
  function brandRowHtml(b) {
    return '<button class="nrow" data-bopen="' + esc(b.id) + '"><span class="circ" style="background:' + esc(b.accent) + '"></span>' +
      '<span class="tx"><span class="tt">' + esc(b.name) + '</span><span class="ss">' + b.categories.length + " подборок, " + b.products.length + " товаров, " + b.stickers.length + " стикеров, " + b.skins.length + " папок</span></span>" +
      (b.active ? '<span class="sch live">Показывается</span>' : '<span class="sch draft">Черновик</span>') + "</button>";
  }
  function brandHtml(b, i) {
    var stk = b.stickers.map(function (n) { return [n, n]; });
    var cats = b.categories.map(function (c, k) {
      return '<div class="item"><div class="row"><b>' + (k + 1) + ". " + esc(c.title.uk || c.title.ru || c.id) + '</b><span style="margin-left:auto"></span>' +
        '<button class="btn2 ghost sm" data-bmv="categories:' + k + ':-1">↑</button><button class="btn2 ghost sm" data-bmv="categories:' + k + ':1">↓</button><button class="btn2 danger sm" data-bdel="categories:' + k + '">Удалить</button></div>' +
        bl3("categories." + k + ".kicker", c.kicker, "Надзаголовок", false, 40) + bl3("categories." + k + ".title", c.title, "Название", false, 60) +
        '<div class="row" style="gap:16px;margin-top:10px"><label class="row" style="gap:6px">Цвет <input type="color" data-bk="categories.' + k + '.color" value="' + esc(c.color) + '"></label>' +
        ["love", "friends"].map(function (t) { return '<label class="row" style="gap:6px"><input type="checkbox" data-btag="' + k + ":" + t + '"' + (c.tags.indexOf(t) >= 0 ? " checked" : "") + "> " + (t === "love" ? "Коханим" : "Друзям") + "</label>"; }).join("") + "</div>" +
        bImg("categories." + k + ".pics.0", c.pics[0] || "", "Картинка 1") + bImg("categories." + k + ".pics.1", c.pics[1] || "", "Картинка 2 (необязательно)") + "</div>";
    }).join("");
    var prods = b.products.map(function (p, k) {
      return '<div class="item"><div class="row"><b>' + esc(p.name.uk || p.name.ru || p.id) + '</b><span class="hint">' + p.price + " " + esc(b.currency) + '</span><span style="margin-left:auto"></span><button class="btn2 danger sm" data-bdel="products:' + k + '">Удалить</button></div>' +
        bl3("products." + k + ".name", p.name, "Название", false, 120) + bl3("products." + k + ".desc", p.desc, "Описание", true, 600) +
        '<div class="grid3">' + bInput("products." + k + ".price", p.price, "Цена (" + esc(b.currency) + ")", "number") + bInput("products." + k + ".url", p.url, "Ссылка в магазин", "url", "https://") +
        '<div><label class="f">Стикер желания</label><select data-bk="products.' + k + '.sticker"><option value="">Без стикера</option>' + opts(stk, p.sticker) + "</select></div></div>" +
        bImg("products." + k + ".photo", p.photo, "Фото товара") +
        '<label class="f">В подборках</label><div class="row" style="gap:12px">' + b.categories.map(function (c) { return '<label class="row" style="gap:6px"><input type="checkbox" data-bcat="' + k + ":" + c.id + '"' + (p.cats.indexOf(c.id) >= 0 ? " checked" : "") + "> " + esc(c.title.uk || c.title.ru || c.id) + "</label>"; }).join("") + "</div></div>";
    }).join("");
    var skins = b.skins.map(function (s, k) {
      return '<div class="item"><div class="row"><b>Папка «' + esc(s.id) + '»</b><span class="hint">id в приложении: b_' + esc(b.id) + "_" + esc(s.id) + '</span><span style="margin-left:auto"></span><button class="btn2 danger sm" data-bdel="skins:' + k + '">Удалить</button></div>' +
        bInput("skins." + k + ".id", s.id, "Короткое имя (латиница)") + bImg("skins." + k + ".back", s.back, "Задняя часть (560×500)", 63) + bImg("skins." + k + ".front", s.front, "Передняя часть (560×500)", 63) + bImg("skins." + k + ".tex", s.tex, "Материал для фона комнаты (398×174)", 128) + "</div>";
    }).join("");
    var origin = "https://wishpool.clickbrickk.com";
    var repLink = b.reportKey ? origin + "/api/brand/report?brand=" + b.id + "&key=" + b.reportKey : "";
    return '<div class="nhead"><button class="btn2 ghost sm" id="brandBack">← Все бренды</button><b style="font-size:16px">' + esc(b.name) + "</b>" +
      '<button class="btn2 danger sm" data-bremove="' + i + '" style="margin-left:auto">Удалить бренд</button></div>' +
      '<div class="item"><label class="row" style="gap:8px"><input type="checkbox" class="sw" data-bk="active"' + (b.active ? " checked" : "") + '> <b>Показывать всем</b></label>' +
      '<p class="hint" style="margin-top:6px">Выключено: бренд видят только админы и телефон справа (для демо брендам). Включено: вкладка «Добірки», плашка, стикеры и папки бренда у всех, после «Сохранить».</p>' +
      '<div class="grid3">' + bInput("name", b.name, "Название") + bInput("site", b.site, "Сайт", "url", "https://") + bInput("currency", b.currency, "Валюта") + "</div>" +
      '<div class="row" style="gap:16px;margin-top:10px"><label class="row" style="gap:6px">Цвет бренда <input type="color" data-bk="accent" value="' + esc(b.accent) + '"></label><label class="row" style="gap:6px">Светлый <input type="color" data-bk="accentLight" value="' + esc(b.accentLight) + '"></label>' +
      '<label class="row" style="gap:6px">Значок на чипе стикеров <select data-bk="icon" style="width:auto">' + opts(BRAND_ICONS, b.icon) + "</select></label></div>" +
      bImg("logo", b.logo, "Логотип (белый, SVG или PNG; пусто = название текстом)", 120) + "</div>" +
      '<h3 style="margin:20px 0 0">Плашка на «Желаниях»</h3><div class="item"><label class="row" style="gap:8px"><input type="checkbox" class="sw" data-bk="banner.on"' + (b.banner.on ? " checked" : "") + "> Показывать плашку</label>" +
      bl3("banner.text", b.banner.text, "Текст", false, 140) + '<label class="f">Стикер</label><select data-bk="banner.sticker"><option value="">Без стикера</option>' + opts(stk, b.banner.sticker) + "</select></div>" +
      '<h3 style="margin:20px 0 0">Подборки (' + b.categories.length + ")</h3>" + cats + '<button class="btn2 ghost sm" data-badd="categories" style="margin-top:8px">+ Подборка</button>' +
      '<h3 style="margin:20px 0 0">Товары (' + b.products.length + ")</h3>" + prods + '<button class="btn2 ghost sm" data-badd="products" style="margin-top:8px">+ Товар</button>' +
      '<h3 style="margin:20px 0 0">Стикеры бренда</h3><div class="item"><p class="hint">Бесплатный пак бренда в выборе стикеров. Нажми на стикер, чтобы убрать его из пака.</p><div class="row" style="gap:8px;margin-top:8px">' +
      b.stickers.map(function (n, k) { return '<button class="btn2 ghost" data-bstkdel="' + k + '" title="' + esc(n) + '" style="height:72px;padding:4px"><img src="/stickers/' + esc(n) + '.webp" style="height:64px"></button>'; }).join("") + "</div>" +
      '<div class="row" style="gap:8px;margin-top:10px"><input type="text" id="bStkName" placeholder="имя, например ' + esc(b.id) + '_mug" style="max-width:220px"><input type="file" accept="image/*" id="bStkFile" style="max-width:200px"><button class="btn2 sm" id="bStkUp">Загрузить</button></div></div>' +
      '<h3 style="margin:20px 0 0">Папки бренда (бесплатные)</h3>' + skins + (b.skins.length < 4 ? '<button class="btn2 ghost sm" data-badd="skins" style="margin-top:8px">+ Папка</button>' : "") +
      '<h3 style="margin:20px 0 0">Отчёт</h3><div class="item"><div class="row" style="gap:8px"><select id="bRepDays" style="width:auto">' + opts([["7", "7 дней"], ["30", "30 дней"], ["90", "90 дней"], ["365", "Год"]], String(brandRep.days || 30)) + '</select><button class="btn2 sm" id="bRepLoad">Показать</button><button class="btn2 ghost sm" id="bRepCsv">Скачать CSV</button></div><div id="bRep" style="margin-top:10px"></div>' +
      '<label class="f" style="margin-top:14px">Ссылка для бренда (только чтение)</label>' + (repLink ? '<div class="row" style="gap:8px"><input type="text" readonly value="' + esc(repLink) + '" style="flex:1"><button class="btn2 ghost sm" data-bkey="1">Новая ссылка</button><button class="btn2 danger sm" data-bkey="0">Отключить</button></div><p class="hint">Работает после «Сохранить». Добавь &amp;csv=1, чтобы скачать таблицу.</p>' : '<button class="btn2 ghost sm" data-bkey="1">Сделать ссылку</button>') + "</div>";
  }
  var EV_NAME = { banner_view: "Показы плашки", banner_tap: "Нажатия на плашку", banner_close: "Закрыли плашку", open: "Открыли «Добірки»", shuffle: "Перемешали", category_open: "Открыли подборку", product_open: "Открыли товар", add_to_wishlist: "Добавили в вишлист", buy_click: "Нажали «Купить»", sticker_used: "Использовали стикер", folder_skin_applied: "Выбрали папку" };
  function renderBrandReport(b, r) {
    var rows = Object.keys(EV_NAME).map(function (k) { return "<tr><td>" + EV_NAME[k] + '</td><td style="text-align:right"><b>' + (r.events[k] || 0) + '</b></td><td style="text-align:right" class="hint">' + (r.people[k] || 0) + " чел.</td></tr>"; }).join("");
    var prods = Object.keys(r.products).map(function (id) { var p = b.products.filter(function (x) { return x.id === id; })[0], m = r.products[id]; return "<tr><td>" + esc(p ? p.name.uk || p.name.ru : id) + '</td><td style="text-align:right">' + (m.product_open || 0) + '</td><td style="text-align:right">' + (m.add_to_wishlist || 0) + '</td><td style="text-align:right">' + (m.buy_click || 0) + "</td></tr>"; }).join("");
    $("bRep").innerHTML = '<table style="width:100%;border-collapse:collapse">' + rows + "</table>" +
      (prods ? '<h4 style="margin:14px 0 6px">По товарам</h4><table style="width:100%;border-collapse:collapse"><tr class="hint"><td></td><td style="text-align:right">открыли</td><td style="text-align:right">в вишлист</td><td style="text-align:right">купить</td></tr>' + prods + "</table>" : '<p class="hint">По товарам пока пусто.</p>');
  }
  function renderBrands() {
    var i = brandOpen ? bIndex() : -1;
    if (i < 0) { brandOpen = null; $("brandList").innerHTML = draft.brands.length ? draft.brands.map(brandRowHtml).join("") : '<p class="hint" style="margin-top:12px">Брендов пока нет. Загрузи демо (ORNER из Figma и ещё четыре черновика) или добавь свой.</p>'; }
    else $("brandList").innerHTML = brandHtml(draft.brands[i], i);
    $("brandTools").style.display = i < 0 ? "" : "none";
  }
  function bCur() { return draft.brands[bIndex()]; }
  function openBrand(id) { brandOpen = id; brandRep = {}; renderBrands(); pv.go("/ideas"); pv.push(); }
  function emptyL3() { return { uk: "", ru: "", en: "" }; }
  function rid(p) { return p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4); }
  $("addBrand").onclick = function () {
    var id = "brand" + Math.random().toString(36).slice(2, 6);
    draft.brands.push({ id: id, active: false, name: "Новый бренд", logo: "", accent: "#5A4FCF", accentLight: "#A79FFF", site: "", currency: "₴", icon: "star", banner: { on: true, text: emptyL3(), sticker: "" }, categories: [], products: [], stickers: [], skins: [], reportKey: "" });
    openBrand(id); updateBar();
  };
  $("seedBrands").onclick = function () {
    fetch("/brands/seed.json").then(function (r) { return r.json(); }).then(function (seed) {
      var have = draft.brands.map(function (b) { return b.id; }), add = (seed.brands || seed).filter(function (b) { return have.indexOf(b.id) < 0; });
      if (!add.length) return toast("Демо-бренды уже есть");
      draft.brands = draft.brands.concat(add); renderBrands(); updateBar(); toast("Добавлено: " + add.length + ". Нажми «Сохранить»");
    }).catch(function () { toast("Не получилось загрузить демо"); });
  };
  function bSet(path, v) {
    var o = bCur(), ks = path.split(".");
    for (var j = 0; j < ks.length - 1; j++) o = o[ks[j]];
    var last = ks[ks.length - 1];
    if (Array.isArray(o)) { o[+last] = v; for (var q = o.length - 1; q >= 0; q--) if (!o[q]) o.splice(q, 1); } else o[last] = v;
  }
  function onBrandEdit(e) {
    var el = e.target, k = el.dataset && el.dataset.bk;
    if (!k || !bCur()) return;
    var v = el.type === "checkbox" ? el.checked : el.type === "number" ? Math.max(0, Math.round(+el.value || 0)) : el.value;
    if (k === "skins.0.id" || /^skins\.\d+\.id$/.test(k)) v = String(v).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
    bSet(k, v);
    if (e.type === "change" && (el.tagName === "SELECT" || el.type === "checkbox" || el.type === "color" || /pics|photo|logo|back|front|tex/.test(k))) renderBrands();
    updateBar();
  }
  $("brandList").addEventListener("input", onBrandEdit);
  $("brandList").addEventListener("change", function (e) {
    var d = e.target.dataset || {}, b = bCur();
    if (d.bimg) return uploadBrandImage(d.bimg, e.target.files[0]);
    if (d.btag && b) { var q = d.btag.split(":"), c = b.categories[+q[0]]; c.tags = e.target.checked ? c.tags.concat([q[1]]) : c.tags.filter(function (x) { return x !== q[1]; }); updateBar(); return; }
    if (d.bcat && b) { var w = d.bcat.split(":"), p = b.products[+w[0]]; p.cats = e.target.checked ? p.cats.concat([w[1]]) : p.cats.filter(function (x) { return x !== w[1]; }); updateBar(); return; }
    onBrandEdit(e);
  });
  $("brandList").addEventListener("click", function (e) {
    var row = e.target.closest("[data-bopen]");
    if (row) return openBrand(row.dataset.bopen);
    if (e.target.closest("#brandBack")) { brandOpen = null; renderBrands(); return; }
    var t = e.target.closest("button"), d = (t && t.dataset) || {}, b = bCur();
    if (!b) return;
    if (d.bremove != null) { if (confirm("Удалить бренд «" + b.name + "» целиком?")) { draft.brands.splice(+d.bremove, 1); brandOpen = null; renderBrands(); updateBar(); } return; }
    if (d.badd) {
      if (d.badd === "categories") b.categories.push({ id: rid("c"), kicker: emptyL3(), title: emptyL3(), color: b.accent, pics: [], tags: [] });
      if (d.badd === "products") b.products.push({ id: rid("p"), cats: b.categories.length ? [b.categories[0].id] : [], name: emptyL3(), desc: emptyL3(), price: 0, photo: "", url: "", sticker: b.stickers[0] || "" });
      if (d.badd === "skins") b.skins.push({ id: "s" + b.skins.length, back: "", front: "", tex: "" });
      renderBrands(); updateBar(); return;
    }
    if (d.bdel) { var q = d.bdel.split(":"); if (confirm("Удалить?")) { b[q[0]].splice(+q[1], 1); renderBrands(); updateBar(); } return; }
    if (d.bmv) { var m = d.bmv.split(":"), arr = b[m[0]], k = +m[1], to = k + +m[2]; if (to < 0 || to >= arr.length) return; var x = arr[k]; arr[k] = arr[to]; arr[to] = x; renderBrands(); updateBar(); return; }
    if (d.bstkdel != null) { b.stickers.splice(+d.bstkdel, 1); renderBrands(); updateBar(); return; }
    if (d.bkey != null) { var key = ""; if (d.bkey === "1") { var a = new Uint8Array(16); crypto.getRandomValues(a); key = Array.prototype.map.call(a, function (n) { return ("0" + n.toString(16)).slice(-2); }).join(""); } b.reportKey = key; renderBrands(); updateBar(); return; }
    if (t && t.id === "bStkUp") return uploadBrandSticker(b);
    if (t && (t.id === "bRepLoad" || t.id === "bRepCsv")) {
      var days = $("bRepDays").value; brandRep.days = +days;
      if (t.id === "bRepCsv") {
        fetch("/api/admin/brands/report?brand=" + b.id + "&days=" + days + "&csv=1", { headers: { Authorization: "Bearer " + token } }).then(function (r) { if (!r.ok) throw new Error("http_" + r.status); return r.blob(); }).then(function (bl) {
          var a2 = document.createElement("a"); a2.href = URL.createObjectURL(bl); a2.download = b.id + "-" + days + "d.csv"; a2.click();
        }).catch(function (er) { toast(er.message === "http_404" ? "Сначала сохрани бренд" : "Ошибка: " + er.message); });
        return;
      }
      api("GET", "/admin/brands/report?brand=" + b.id + "&days=" + days).then(function (r) { renderBrandReport(b, r); }).catch(function (er) { $("bRep").innerHTML = '<p class="hint">' + (er.message === "not_found" ? "Сначала сохрани бренд." : "Ошибка: " + esc(er.message)) + "</p>"; });
    }
  });
  // pictures: SVG goes up as it is, the rest becomes a WebP of at most 1200px
  function toWebp(file, max, cb) {
    if (file.type === "image/svg+xml") { var fr = new FileReader(); fr.onload = function () { cb(fr.result); }; fr.readAsDataURL(file); return; }
    var img = new Image();
    img.onload = function () {
      var s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      var url = c.toDataURL("image/webp", 0.88);
      if (url.indexOf("data:image/webp") !== 0) return toast("Этот браузер не умеет WebP, открой админку в Chrome");
      cb(url);
    };
    img.onerror = function () { toast("Не получилось открыть картинку"); };
    img.src = URL.createObjectURL(file);
  }
  function uploadBrandImage(path, file) {
    var b = bCur(); if (!b || !file) return;
    toast("Загружаю…");
    var p = new Promise(function (done) {
      toWebp(file, 1200, function (url) {
        api("POST", "/admin/brand-image", { brand: b.id, image: url }).then(function (r) { bSet(path, r.url); renderBrands(); updateBar(); toast("Картинка загружена"); done(); })
          .catch(function (e) { toast(e.message === "too_big" ? "Файл слишком большой" : e.message === "storage_off" ? "Хранилище не настроено" : "Ошибка: " + e.message); done(); });
      });
    });
    imgWait = imgWait.then(function () { return p; });
  }
  function uploadBrandSticker(b) {
    var name = ($("bStkName").value || "").trim().toLowerCase(), file = $("bStkFile").files[0];
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name)) return toast("Имя: латиница, цифры, - и _");
    if (data.stickers.bundled.indexOf(name) >= 0 || b.stickers.indexOf(name) >= 0) return toast("Такое имя уже есть");
    if (!file) return toast("Выбери файл");
    var img = new Image();
    img.onload = function () {
      // our sticker canvas: 390 square, the picture about 280 in the middle
      var c = document.createElement("canvas"); c.width = c.height = 390;
      var s = 280 / Math.max(img.width, img.height), w = img.width * s, h = img.height * s;
      c.getContext("2d").drawImage(img, (390 - w) / 2, (390 - h) / 2, w, h);
      var url = c.toDataURL("image/webp", 0.9);
      if (url.indexOf("data:image/webp") !== 0) return toast("Этот браузер не умеет WebP, загрузи из Chrome");
      api("POST", "/admin/brand-sticker", { name: name, image: url }).then(function () { b.stickers.push(name); renderBrands(); updateBar(); toast("Стикер добавлен, нажми «Сохранить»"); })
        .catch(function (e) { toast(e.message === "too_big" ? "Файл слишком большой" : "Ошибка: " + e.message); });
    };
    img.onerror = function () { toast("Не получилось открыть картинку"); };
    img.src = URL.createObjectURL(file);
  }

  var pv = (function () {
    var frame = $("pv"), cur = "/", markText = "", pushT;
    function api() { try { return frame.contentWindow && frame.contentWindow.__wpPreview; } catch (e) { return null; } }
    function doc() { try { return frame.contentDocument; } catch (e) { return null; } }
    function lang() { return $("pvLang").value; }
    function load() { frame.src = "/admin/preview" + (cur === "/" ? "/" : cur) + (cur.indexOf("?") >= 0 ? "&" : "?") + "lang=" + lang(); }
    function cfg() {
      var banners = draft ? draft.banners : [];
      var forced = tab === "banners" ? (banners.some(function (b) { return b.id === focusBanner; }) ? focusBanner : banners[0] && banners[0].id) : null;
      // the preview app is a guest, so an "only for signed-in people"
      // notification would vanish there: in the preview everyone sees everything
      var news = (draft ? draft.news : []).map(function (n) { return Object.assign({}, n, { audience: "all" }); });
      return draft ? { strings: draft.strings, banners: banners, stickers: draft.stickers, folders: draft.folders, season: draft.season, news: news, flags: draft.flags, brands: draft.brands, previewBanner: forced || null } : null;
    }
    function push() { clearTimeout(pushT); pushT = setTimeout(function () { var a = api(), c = cfg(); if (a && c) a.setConfig(c); }, 120); }
    function go(path) {
      markText = ""; clearMark();
      cur = path; pickScreen(path.split("?")[0]);
      var a = api();
      if (a && a.ready) a.go(path); else load();
    }
    function note(t) { $("pvNote").textContent = t || ""; }
    function clearMark() { var d = doc(), o = d && d.getElementById("wp-mark"); if (o) o.remove(); }
    // finds the text on the screen (waiting for the screen to open) and outlines it
    function mark(text) {
      markText = text; clearMark(); note("");
      var parts = String(text).split(/\{\w+\}/).map(function (x) { return x.trim(); }).sort(function (a, b) { return b.length - a.length; });
      var needle = (parts[0] || "").replace(/\s+/g, " ").slice(0, 60);
      if (!needle) return;
      var tries = 0;
      (function find() {
        if (markText !== text) return;
        var d = doc(), el = null;
        if (d && d.body) {
          var w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT), n;
          while ((n = w.nextNode())) {
            if (n.nodeValue.replace(/\s+/g, " ").indexOf(needle) >= 0) {
              var p = n.parentElement, r = p && p.getBoundingClientRect();
              if (r && r.width > 0 && r.height > 0) { el = p; break; }
            }
          }
        }
        if (!el) {
          if (++tries < 25) return setTimeout(find, 200);
          return note("На этом экране текст не виден: он во всплывающем окне, уведомлении или в другом состоянии экрана.");
        }
        el.scrollIntoView({ block: "center" });
        setTimeout(function () {
          var r = el.getBoundingClientRect(), o = d.createElement("div");
          o.id = "wp-mark";
          o.style.cssText = "position:fixed;z-index:99999;pointer-events:none;border-radius:10px;border:2px solid #0A82F9;box-shadow:0 0 0 4px rgba(10,130,249,.25),0 0 24px rgba(10,130,249,.6);left:" + (r.left - 6) + "px;top:" + (r.top - 4) + "px;width:" + (r.width + 12) + "px;height:" + (r.height + 8) + "px";
          clearMark(); d.body.appendChild(o);
        }, 250);
      })();
    }
    frame.addEventListener("load", function () {
      var tries = 0;
      (function wait() { var a = api(); if (a) { push(); if (markText) mark(markText); } else if (++tries < 50) setTimeout(wait, 100); })();
    });
    return { path: function () { return cur; }, start: load, go: go, push: push, mark: mark, clearMark: clearMark, note: note, lang: lang };
  })();
  function startPreview() {
    $("pvScreen").innerHTML = SCREENS.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join("");
    pv.start(); fitPhone();
  }
  $("pvScreen").onchange = function () { pv.go(this.value === "/room/pick" ? "/room/pick?id=r-friends" : this.value); };
  $("pvLang").onchange = function () { pv.start(); };
  // the whole phone fits the window height
  function fitPhone() {
    var s = Math.min(1, Math.max(0.45, (window.innerHeight - 250) / 954)), ph = $("phone");
    ph.style.transform = "scale(" + s + ")";
    ph.style.marginBottom = (954 * s - 954) + "px";
    ph.style.marginLeft = ph.style.marginRight = (452 * s - 452) / 2 + "px";
  }
  window.addEventListener("resize", fitPhone);

  start();
})();
