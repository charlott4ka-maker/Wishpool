// «Добірки»: brand collections in the app (a 4th tab). Each brand is an item in
// app_config `brands`, made on the admin page: its colours and wordmark, a banner on
// Wishes, categories (cards in the tab) with products, a free sticker pack and two
// free folder looks. Only `active` brands go out in GET /api/config; drafts reach
// admins (GET /brands) and the admin page's phone preview, so a brand can be shown
// a demo before it signs. What people do with a brand is logged in brand_events
// (POST /api/brand/ev, guests too, by a random phone id) for the brand's report.
import { putObject, storageOn } from "./storage.js";

const DAY = 86400000;
const LANGS = ["uk", "ru", "en"];
const ID = /^[a-z0-9]{1,24}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const L = (v, n) => Object.fromEntries(LANGS.map((l) => [l, str(v?.[l], n)]));
// pictures: our own files (/brands/...) or https (R2)
const pic = (v) => { const s = str(v, 400); return /^https:\/\/\S+$/.test(s) || /^\/(brands|stickers)\/[\w\-./]+$/.test(s) ? s : ""; };
const STICKER = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const BRAND_EVENTS = ["banner_view", "banner_tap", "banner_close", "open", "shuffle", "category_open", "product_open", "add_to_wishlist", "buy_click", "sticker_used", "folder_skin_applied"];
const SRC = /^[a-z0-9_]{1,24}$/;

export function cleanBrands(v) {
  if (!Array.isArray(v)) throw new Error("bad_brands");
  const seen = new Set();
  return v.slice(0, 20).map((b) => {
    let id = str(b?.id, 24).toLowerCase();
    if (!ID.test(id) || seen.has(id)) id = "b" + Math.random().toString(36).slice(2, 9);
    seen.add(id);
    const cats = (Array.isArray(b?.categories) ? b.categories : []).slice(0, 40).map((c, i) => ({
      id: ID.test(str(c?.id, 24)) ? str(c.id, 24) : "c" + i + Math.random().toString(36).slice(2, 6),
      kicker: L(c?.kicker, 40),
      title: L(c?.title, 60),
      color: HEX.test(c?.color) ? c.color : "#2D2649",
      // one or two pictures on the card (two lean against each other)
      pics: (Array.isArray(c?.pics) ? c.pics : []).map(pic).filter(Boolean).slice(0, 2),
      // who it suits, for the «Коханим» / «Друзям» chips
      tags: (Array.isArray(c?.tags) ? c.tags : []).filter((t) => ["love", "friends"].includes(t)),
    }));
    const catIds = new Set(cats.map((c) => c.id));
    const products = (Array.isArray(b?.products) ? b.products : []).slice(0, 300).map((p, i) => ({
      id: /^[a-z0-9_-]{1,40}$/.test(str(p?.id, 40)) ? str(p.id, 40) : "p" + i + Math.random().toString(36).slice(2, 6),
      // the categories it shows in (one product can be in a few)
      cats: [...new Set((Array.isArray(p?.cats) ? p.cats : [p?.cat]).filter((c) => catIds.has(c)))],
      name: L(p?.name, 120),
      desc: L(p?.desc, 600),
      price: Math.max(0, Math.round(Number(p?.price) || 0)),
      photo: pic(p?.photo),
      url: /^https:\/\/\S{1,500}$/.test(str(p?.url, 500)) ? str(p.url, 500) : "",
      // the sticker a wish from this product gets (one of the brand's pack)
      sticker: STICKER.test(str(p?.sticker, 40)) ? str(p.sticker, 40) : "",
    }));
    return {
      id,
      active: !!b?.active,
      name: str(b?.name, 40) || id.toUpperCase(),
      logo: pic(b?.logo),
      accent: HEX.test(b?.accent) ? b.accent : "#5A4FCF",
      accentLight: HEX.test(b?.accentLight) ? b.accentLight : "#A79FFF",
      site: /^https:\/\/\S{1,200}$/.test(str(b?.site, 200)) ? str(b.site, 200) : "",
      currency: str(b?.currency, 4) || "₴",
      // the 16pt icon on the brand's sticker chip
      icon: ["star", "sock", "droplet", "leaf", "moustache", "heart", "gift", "coffee"].includes(b?.icon) ? b.icon : "star",
      banner: { on: b?.banner?.on !== false, text: L(b?.banner?.text, 140), sticker: STICKER.test(str(b?.banner?.sticker, 40)) ? str(b.banner.sticker, 40) : "" },
      categories: cats,
      products,
      // the free sticker pack: names served at /stickers/<name>.webp
      stickers: [...new Set((Array.isArray(b?.stickers) ? b.stickers : []).filter((n) => typeof n === "string" && STICKER.test(n)))].slice(0, 60),
      // free folder looks: id b_<brand>_<skin>; full-frame back/front like the premium ones, plus the bare material
      skins: (Array.isArray(b?.skins) ? b.skins : []).slice(0, 4).map((s, i) => ({
        id: ID.test(str(s?.id, 24)) ? str(s.id, 24) : "s" + i,
        back: pic(s?.back), front: pic(s?.front), tex: pic(s?.tex),
      })).filter((s) => s.back && s.front),
      // optional read-only report link for the brand (a long random key)
      reportKey: /^[a-z0-9]{24,48}$/.test(str(b?.reportKey, 48)) ? str(b.reportKey, 48) : "",
    };
  });
}

// what the app gets: never the report key
export const pubBrand = ({ reportKey, ...b }) => b;
export const activeBrands = (list) => (Array.isArray(list) ? list : []).filter((b) => b.active).map(pubBrand);

function report(rows, since, until) {
  const by = {}, prod = {}, day = {}, who = {};
  for (const r of rows) {
    by[r.name] = (by[r.name] || 0) + 1;
    (who[r.name] = who[r.name] || new Set()).add(r.who);
    if (r.product) { const p = (prod[r.product] = prod[r.product] || {}); p[r.name] = (p[r.name] || 0) + 1; }
    const d = new Date(r.at + 2 * 3600000).toISOString().slice(0, 10);
    const x = (day[d] = day[d] || {}); x[r.name] = (x[r.name] || 0) + 1;
  }
  const people = Object.fromEntries(Object.entries(who).map(([k, s]) => [k, s.size]));
  return { since, until, events: by, people, products: prod, days: day, total: rows.length };
}

function csv(rep, brand) {
  const names = BRAND_EVENTS;
  const out = [["product", ...names].join(",")];
  const label = (id) => { const p = brand.products.find((x) => x.id === id); return '"' + String(p?.name?.uk || p?.name?.en || id).replace(/"/g, '""') + '"'; };
  for (const [id, m] of Object.entries(rep.products)) out.push([label(id), ...names.map((n) => m[n] || 0)].join(","));
  out.push(["TOTAL", ...names.map((n) => rep.events[n] || 0)].join(","));
  return out.join("\n");
}

const range = (q) => {
  const now = Date.now();
  const days = Number(q.days) || 30;
  const until = /^\d{4}-\d{2}-\d{2}$/.test(q.to || "") ? Date.parse(q.to) + DAY : now;
  const since = /^\d{4}-\d{2}-\d{2}$/.test(q.from || "") ? Date.parse(q.from) : until - Math.min(400, Math.max(1, days)) * DAY;
  return { since, until };
};

export function brandRoutes(app, api, store, isAdmin) {
  // guests too: a random phone id (or the account for signed-in people)
  app.post("/api/brand/ev", async (req, res) => {
    const b = req.body || {};
    const who = str(b.who, 48);
    if (!/^[a-z0-9_:-]{6,48}$/i.test(who)) return res.json({ ok: true });
    const at = Date.now();
    const rows = (Array.isArray(b.events) ? b.events : []).slice(0, 40)
      .filter((e) => e && BRAND_EVENTS.includes(e.n) && ID.test(e.b || ""))
      .map((e) => ({ at, who, brand: e.b, name: e.n, product: /^[a-z0-9_-]{1,40}$/.test(e.p || "") ? e.p : null, src: SRC.test(e.s || "") ? e.s : null }));
    if (rows.length) await store.brandLog(rows).catch(() => {});
    res.json({ ok: true });
  });

  // the brand's own read-only report: /api/brand/report?brand=orner&key=...
  app.get("/api/brand/report", async (req, res, next) => {
    try {
      const brands = (await store.getConfig()).brands || [];
      const brand = brands.find((x) => x.id === req.query.brand);
      if (!brand || !brand.reportKey || req.query.key !== brand.reportKey) return res.status(404).json({ error: "not_found" });
      const { since, until } = range(req.query);
      const rep = report(await store.brandRows(brand.id, since, until), since, until);
      if (req.query.csv) { res.set("Content-Type", "text/csv; charset=utf-8"); return res.send(csv(rep, brand)); }
      res.set("Cache-Control", "no-store");
      res.json({ brand: { id: brand.id, name: brand.name, products: brand.products.map((p) => ({ id: p.id, name: p.name })) }, ...rep });
    } catch (e) { next(e); }
  });

  // signed in: active brands, and drafts for admins (so she sees a brand before it goes live)
  api.get("/brands", async (req, res, next) => {
    try {
      const all = (await store.getConfig()).brands || [];
      res.json({ brands: (await isAdmin(req)) ? all.map(pubBrand) : activeBrands(all) });
    } catch (e) { next(e); }
  });

  const guard = async (req, res, next) => { try { if (await isAdmin(req)) return next(); res.status(403).json({ error: "not_admin" }); } catch (e) { next(e); } };
  api.get("/admin/brands/report", guard, async (req, res, next) => {
    try {
      const brands = (await store.getConfig()).brands || [];
      const brand = brands.find((x) => x.id === req.query.brand);
      if (!brand) return res.status(404).json({ error: "not_found" });
      const { since, until } = range(req.query);
      const rep = report(await store.brandRows(brand.id, since, until), since, until);
      if (req.query.csv) { res.set("Content-Type", "text/csv; charset=utf-8"); return res.send(csv(rep, brand)); }
      res.json(rep);
    } catch (e) { next(e); }
  });
  // a brand sticker: stickers/<name>.webp like the admin's own, but it joins only the brand's
  // pack (the brand's `stickers` list), never the classic one
  api.post("/admin/brand-sticker", guard, async (req, res, next) => {
    try {
      const name = str(req.body?.name, 40);
      if (!STICKER.test(name)) return res.status(400).json({ error: "bad_name" });
      const m = typeof req.body?.image === "string" && req.body.image.match(/^data:image\/webp;base64,(.+)$/s);
      if (!m) return res.status(400).json({ error: "webp_only" });
      const buf = Buffer.from(m[1], "base64");
      if (buf.length > 600 * 1024) return res.status(400).json({ error: "too_big" });
      if (!storageOn()) return res.status(400).json({ error: "storage_off" });
      await putObject(`stickers/${name}.webp`, buf, "image/webp");
      res.json({ name });
    } catch (e) { next(e); }
  });
  // a picture for a brand (logo, card, product, folder, sticker): a WebP made on the admin page
  api.post("/admin/brand-image", guard, async (req, res, next) => {
    try {
      const id = str(req.body?.brand, 24);
      if (!ID.test(id)) return res.status(400).json({ error: "bad_brand" });
      const m = typeof req.body?.image === "string" && req.body.image.match(/^data:image\/(webp|svg\+xml);base64,(.+)$/s);
      if (!m) return res.status(400).json({ error: "webp_only" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 900 * 1024) return res.status(400).json({ error: "too_big" });
      if (!storageOn()) return res.status(400).json({ error: "storage_off" });
      const ext = m[1] === "webp" ? "webp" : "svg";
      const url = await putObject(`brands/${id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`, buf, ext === "webp" ? "image/webp" : "image/svg+xml");
      res.json({ url });
    } catch (e) { next(e); }
  });
}
