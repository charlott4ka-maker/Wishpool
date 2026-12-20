// Visits to the website (landing /about, the guides, the gift finder) for the admin
// page's «Сайт» tab. web/public/site.js sends them: page views, clicks (where on the
// page and on what) and how far down people scrolled. No cookies, no IP: a random id
// kept in the browser tells one visitor from another.
const DAY = 86400000;
const KINDS = new Set(["view", "click", "scroll"]);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const num = (v, lo, hi) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

// a page path we keep: /about, /uk/wishlist, /ru/gifts/mom ... (no query strings)
export function cleanPath(p) {
  const s = str(p, 120).split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return /^\/[a-z0-9\-/]*$/.test(s) ? s : "/";
}
// where they came from: the referrer's host, or utm_source, or "direct"
export function cleanRef(r) {
  const s = str(r, 200);
  if (!s) return "direct";
  if (/^[a-z0-9_.\-]{1,40}$/i.test(s) && !s.includes("/")) return s.toLowerCase();
  try { return new URL(s).hostname.replace(/^www\./, "") || "direct"; } catch { return "direct"; }
}

export function siteRoutes(app, api, store, isAdmin) {
  // public: sendBeacon posts text/plain, so read the body ourselves
  app.post("/api/site/ev", (req, res, next) => {
    if (req.body && typeof req.body === "object" && Object.keys(req.body).length) return next();
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
    req.on("end", () => { try { req.body = JSON.parse(raw || "{}"); } catch { req.body = {}; } next(); });
  }, async (req, res) => {
    const b = req.body || {};
    const vid = str(b.vid, 40);
    if (!/^[a-z0-9]{8,40}$/i.test(vid) || /bot|crawl|spider|headless/i.test(String(req.headers["user-agent"] || ""))) return res.json({ ok: true });
    const at = Date.now();
    const rows = (Array.isArray(b.events) ? b.events : []).slice(0, 40).filter((e) => e && KINDS.has(e.k)).map((e) => ({
      at, vid, kind: e.k, page: cleanPath(e.p), ref: e.k === "view" ? cleanRef(e.r) : null,
      lang: /^(uk|ru|en)$/.test(e.l) ? e.l : null, dev: e.w >= 860 ? "desktop" : "mobile",
      x: num(e.x, 0, 1), y: num(e.y, 0, 100000), el: str(e.e, 60) || null, w: num(e.w, 0, 10000),
    }));
    if (rows.length) await store.siteLog(rows).catch(() => {});
    res.json({ ok: true });
  });

  api.get("/admin/site", async (req, res, next) => {
    try {
      if (!(await isAdmin(req))) return res.status(403).json({ error: "not_admin" });
      const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
      const now = Date.now(), since = now - days * DAY;
      const rows = await store.siteRows(since);
      res.json({ days, ...summarize(rows, since, now, days, req.query.page ? cleanPath(String(req.query.page)) : "/about") });
    } catch (e) { next(e); }
  });
}

function top(map, n) { return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, v })); }
function inc(map, k, by = 1) { map.set(k, (map.get(k) || 0) + by); }

export function summarize(rows, since, now, days, heatPage) {
  const views = rows.filter((r) => r.kind === "view");
  const visitors = new Set(views.map((r) => r.vid));
  // per day (in Kyiv time, where she is)
  const dayKey = (t) => new Date(t + 2 * 3600000).toISOString().slice(0, 10);
  const perDay = new Map();
  for (let t = since; t <= now; t += DAY) perDay.set(dayKey(t), { views: 0, vis: new Set() });
  for (const r of views) { const d = perDay.get(dayKey(r.at)); if (d) { d.views++; d.vis.add(r.vid); } }
  const pages = new Map(), refs = new Map(), langs = new Map(), devs = new Map();
  for (const r of views) { inc(pages, r.page); inc(refs, r.ref || "direct"); inc(langs, r.lang || "?"); inc(devs, r.dev); }
  // what they press: App Store / Telegram / anything with a label
  const clicks = rows.filter((r) => r.kind === "click");
  const els = new Map(); for (const r of clicks) if (r.el) inc(els, r.el);
  const store = clicks.filter((r) => r.el && /^(appstore|telegram)/.test(r.el));
  const storeVis = new Set(store.map((r) => r.vid));
  // scroll: the deepest point each visit reached on the landing, in quarters
  const deep = new Map();
  for (const r of rows) if (r.kind === "scroll" && r.page === "/about") deep.set(r.vid, Math.max(deep.get(r.vid) || 0, r.y || 0));
  const quarters = [25, 50, 75, 100].map((q) => ({ q, n: [...deep.values()].filter((v) => v >= q).length }));
  const heat = clicks.filter((r) => r.page === heatPage && r.x != null && r.y != null).slice(-6000).map((r) => [r.dev === "desktop" ? 1 : 0, Math.round(r.x * 1000) / 1000, Math.round(r.y)]);
  return {
    views: views.length, visitors: visitors.size, storeClicks: store.length, storeVisitors: storeVis.size,
    perDay: [...perDay.entries()].map(([d, v]) => ({ d, views: v.views, visitors: v.vis.size })),
    pages: top(pages, 20), refs: top(refs, 15), langs: top(langs, 5), devs: top(devs, 3), els: top(els, 20),
    scroll: { visits: deep.size, quarters }, heatPage, heat,
    heatPages: top(new Map(clicks.reduce((m, r) => (inc(m, r.page), m), new Map())), 20).map((x) => x.k),
  };
}
