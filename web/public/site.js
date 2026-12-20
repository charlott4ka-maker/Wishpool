// Site stats for the admin page's «Сайт» tab (server/site.js): a page view, every
// click (where on the page, and what it was) and how far down the page people got.
// No cookies: a random id in localStorage. Pages say what a link is with
// data-ev="appstore_hero" etc.; links to the App Store / Telegram are named anyway.
(function () {
  if (/[?&]noev=1/.test(location.search) || navigator.webdriver || /bot|crawl|spider|headless/i.test(navigator.userAgent)) return;
  var vid;
  try { vid = localStorage.getItem("wp_vid"); if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("wp_vid", vid); } } catch (e) { vid = Math.random().toString(36).slice(2) + "x" + Date.now().toString(36); }
  var q = [], page = location.pathname, lang = function () { return (document.documentElement.lang || "").slice(0, 2); };
  var src = new URLSearchParams(location.search).get("utm_source") || new URLSearchParams(location.search).get("src");
  function send() {
    if (!q.length) return;
    var body = JSON.stringify({ vid: vid, events: q.splice(0, 40) });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/site/ev", body))) {
      try { fetch("/api/site/ev", { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } }); } catch (e) {}
    }
  }
  function push(e) { e.p = page; e.l = lang(); e.w = innerWidth; q.push(e); if (q.length >= 20) send(); }
  var ref = src || (document.referrer && document.referrer.indexOf(location.host) < 0 ? document.referrer : "");
  push({ k: "view", r: ref });
  setTimeout(send, 1500);

  function label(t) {
    var a = t.closest("[data-ev],a,button");
    if (!a) return "";
    if (a.dataset.ev) return a.dataset.ev;
    var h = a.getAttribute("href") || "";
    var where = a.closest("section,header,footer");
    var w = where ? (where.id || where.tagName.toLowerCase()) : "";
    if (/apps\.apple\.com/.test(h)) return "appstore" + (w ? "_" + w : "");
    if (/t\.me\//.test(h)) return "telegram" + (w ? "_" + w : "");
    if (h.charAt(0) === "#") return "nav_" + h.slice(1);
    if (h.charAt(0) === "/") return "link_" + h.slice(1, 50);
    return (a.tagName === "BUTTON" ? "btn_" : "link_") + (a.textContent || "").trim().slice(0, 30);
  }
  document.addEventListener("click", function (ev) {
    var doc = document.documentElement;
    push({ k: "click", x: ev.clientX / doc.clientWidth, y: ev.clientY + scrollY, e: label(ev.target) });
    var a = ev.target.closest("a");
    if (a && !/^#/.test(a.getAttribute("href") || "")) send();
  }, true);

  var deep = 0, sent = 0;
  function depth() {
    var h = document.documentElement.scrollHeight - innerHeight;
    var d = h > 0 ? Math.round(Math.min(1, scrollY / h) * 100) : 100;
    if (d > deep) deep = d;
  }
  addEventListener("scroll", depth, { passive: true });
  function bye() { depth(); if (deep > sent) { sent = deep; push({ k: "scroll", y: deep }); } send(); }
  addEventListener("pagehide", bye);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") bye(); });
})();
