import zlib from "zlib";
import express from "express";
import cors from "cors";
import { getStore } from "./store.js";
import { authMiddleware } from "./auth.js";
import { uid, cleanImages, pubUser, cleanEvent, cleanNote, cleanStickerPos, cleanSkin, cleanCharms, cleanTag } from "./util.js";
import { pushRoutes } from "./push.js";
import { botRoute, tg, ensureWebhook, ensureBotMenu, remindRoute, telegramBirthdate, notifyWishShared, notifyGiftPicked } from "./bot.js";
import { previewLink, probe } from "./preview.js";
import { storageOn, storeImages, storeImage, dropImages } from "./storage.js";
import { nativeAuthRoutes, hashToken } from "./native-auth.js";
import { publicConfigRoute, adminConfigRoutes } from "./app-config.js";
import { moderationRoutes } from "./moderation.js";
import { friendRoutes } from "./friends.js";
import { drawRoutes } from "./draw.js";
import { reviewDemoRoutes } from "./review-demo.js";
import { adminLoginRoute, ADMIN_PANEL_ID } from "./admin-auth.js";
import { reportCron, reportRoutes } from "./daily-report.js";
import { premiumAdminRoutes, premiumGift, revenueCatWebhook } from "./premium.js";
import { checkoutOk, onStarsPaid, starsRoutes } from "./stars.js";
import { broadcastRoutes } from "./broadcast.js";
import { supportRoutes } from "./support.js";
import { insightsRoutes } from "./insights.js";
import { brandRoutes } from "./brands.js";
import { siteRoutes } from "./site.js";
import { aiRoutes } from "./ai.js";

export async function createApp() {
  const BOT_TOKEN = process.env.BOT_TOKEN || "";
  const store = await getStore();

  const app = express();
  app.set("etag", false);
  app.use(cors());
  app.use(express.json({ limit: "6mb" }));

  // Photos stored inline (data: URLs) are served as separate, long-cached URLs
  // instead of being inlined into every JSON response: lists stay tiny and the
  // phone/CDN download each photo only once. Wish photos never change after
  // creation, so the URL can be cached forever.
  // Photos in the bucket go out as /p/<key> on our own domain (vercel.json
  // proxies and caches them), not as the rate-limited r2.dev address.
  const R2PUB = () => (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "");
  const toPublic = (x) => { const b = R2PUB(); return b && x.startsWith(b + "/") ? "/p/" + x.slice(b.length + 1) : x; };
  const fromPublic = (x) => { const b = R2PUB(); return b && typeof x === "string" && x.startsWith("/p/") ? b + "/" + x.slice(3) : x; };
  const imgUrls = (w, list) => list.map((x, i) => x.startsWith("data:") ? `/api/img/${w.id}/${i}` : toPublic(x));
  const pubWish = (w) => {
    const images = imgUrls(w, w.images && w.images.length ? w.images : (w.image ? [w.image] : []));
    return { id: w.id, emoji: w.emoji, image: images[0] || null, images, link: w.link, title: w.title, price: w.price, note: w.note || "", giftedAt: w.giftedAt || null };
  };
  // What a gifter sees on someone else's wish: solo reservation, or a group
  // chip-in ("chips": who's in, out of `total` possible gifters in the room).
  const withReservations = (ws, me, total) => Promise.all(ws.map(async w => {
    const [g, ch] = await Promise.all([store.getReservation(w.id), store.chips(w.id)]);
    return {
      ...pubWish(w), reservedByMe: g === me, taken: !!g && g !== me,
      chips: ch.length ? { count: ch.length, mine: ch.includes(me), total: Math.max(total || 0, ch.length) } : null,
    };
  }));
  const roomOut = (r, me) => ({
    id: r.id, name: r.name, type: r.type, emoji: r.emoji, tint: r.tint, eventTitle: r.eventTitle || "", eventDate: r.eventDate || "",
    bdayMode: r.bdayMode || "", celebrantName: r.celebrantName || "", stickerPos: r.stickerPos || "", skin: r.skin || "", cover: r.cover ? toPublic(r.cover) : "", charms: Array.isArray(r.charms) ? r.charms : [], tag: r.tag || "",
    // who the birthday person is, as far as this viewer needs to know
    iAmCelebrant: !!me && r.celebrantId === me, hasCelebrant: !!r.celebrantId, celebrantId: r.celebrantId || null,
  });
  const cleanName = (x) => typeof x === "string" ? x.trim().slice(0, 40) : "";

  // Public: <img> tags can't send the initData header. Wish ids are random.
  app.get("/api/img/:wid/:i", async (req, res, next) => {
    try {
      const w = await store.getWish(req.params.wid);
      const list = w ? (w.images && w.images.length ? w.images : (w.image ? [w.image] : [])) : [];
      const src = list[Number(req.params.i)];
      const m = typeof src === "string" && src.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.*)$/s);
      if (!m) return res.status(404).end();
      res.set("Content-Type", m[1]);
      res.set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
      res.send(Buffer.from(m[2], "base64"));
    } catch (e) { next(e); }
  });

  // Bot webhook (Telegram -> us): before the initData auth, it has its own secret.
  // Wishes sent to the bot: a product link (filled in like the add form does),
  // a photo with its caption, or just a name. They land in the private pool.
  app.post("/api/tg-webhook", botRoute(BOT_TOKEN, {
    checkoutOk,
    paid: (msg) => onStarsPaid(store, msg),
    async addWish(from, { text, url, image, fallbackTitle }) {
      const owner = { id: String(from.id), name: from.first_name || "User", lang: from.language_code };
      await store.ensureBotUser(owner);
      let title = text, price = "", images = image ? [image] : [], guess = false;
      if (url) {
        try {
          const p = await previewLink(url);
          if (!title) { title = p.title; guess = !!p.guess; }
          price = p.price || "";
          if (p.image && !images.length) images = [p.image];
        } catch (e) { console.error("bot preview failed", e.message); }
      }
      title = (title || "").slice(0, 120) || fallbackTitle;
      const id = uid("w");
      images = cleanImages(images);
      if (storageOn() && images.length) { try { images = await storeImages(images, `w/${id}`); } catch (e) { console.error("r2 upload failed", e.message); } }
      await store.createWish({ id, ownerId: owner.id, emoji: "stk:bag", image: images[0] || null, images, link: url, title, price, note: "", createdAt: Date.now() });
      return { id, title, price, guess };
    },
    async undoWish(userId, wishId) {
      const w = await store.getWish(wishId);
      if (!w || w.ownerId !== userId) return false;
      await store.deleteWish(w.id);
      await dropImages(w.images && w.images.length ? w.images : [w.image]);
      return true;
    },
  }));
  // One-off move of photos that still live inline in the database into R2.
  // Utya, Telegram's duck (sticker pack UtyaDuck), for empty states and system
  // screens. Fetched once through the bot, un-gzipped to Lottie JSON and served
  // with a long cache, so the CDN answers almost every request.
  const UTYA = {
    think: "CAACAgIAAxUAAWrJ1f9qKIslzCdtbgjqEWVNT7nsAAICAQACVp29Ck7ibIHLQOT_PQQ",
    shrug: "CAACAgIAAxUAAWrJ1f-gV0kn0wxJ9DrPJOIScpeWAAL5AANWnb0KlWVuqyorGzY9BA",
    wave: "CAACAgIAAxUAAWrJ1f-3JrHq57dkEsVliQRReTVoAAIBAQACVp29CiK-nw64wuY0PQQ",
    shh: "CAACAgIAAxUAAWrJ1f-QxnlVFSn1NzUui4HtToggAAJJAgACVp29CiqXDJ0IUyEOPQQ",
    mail: "CAACAgIAAxUAAWrJ1f-3_Zuhp7E2qzjkSc-yhOVrAAJIAgACVp29Chz1cvjcKRTQPQQ",
    scared: "CAACAgIAAxUAAWrJ1f_mgiAyHd1Y3Dt_T_-TPQhrAAL_AANWnb0K2q36feS8QCQ9BA",
    boom: "CAACAgIAAxUAAWrJ1f9j6OaqeIN8c3bvTbXCQDBhAAILAQACVp29Ck6x56YI--1JPQQ",
    flushed: "CAACAgIAAxUAAWrJ1f9d5DNAmRjoaDlAz-Vc8ZL6AAL0AANWnb0KEViw9dn9VUk9BA",
    sleep: "CAACAgIAAxUAAWrJ1f8ROWDK_Xp1_9OEGcpqq1YoAAIOAQACVp29ChGpLWjCceBoPQQ",
    party: "CAACAgIAAxUAAWrJ1f-SgoL1HXfFY4ilbHRNBZNFAAJKAgACVp29CslqxmhgGHrwPQQ",
    sad: "CAACAgIAAxUAAWrJ1f8yGkIr9qfKy_k896tvivz8AAJDGAACtsgpSHVLq0W9LDVYPQQ",
    hug: "CAACAgIAAxUAAWrJ1f9OPDZcpMlb5FzOczjE30jZAAINAQACVp29Ckb9Qx0FRNeXPQQ",
    cool: "CAACAgIAAxUAAWrJ1f_GlNJutvwWzrqFncls3nzEAAL3AANWnb0KC3IkHUj0DTA9BA",
    dance: "CAACAgIAAxUAAWrJ1f-LBdM8xjTsaAUZaWXEAfSyAAJPAgACVp29Cs_KxolndWWVPQQ",
  };
  const utyaCache = new Map();
  app.get("/api/utya/:name", async (req, res, next) => {
    try {
      const id = UTYA[req.params.name];
      if (!id || !BOT_TOKEN) return res.status(404).json({ error: "not_found" });
      let json = utyaCache.get(id);
      if (!json) {
        const f = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(8000) }).then(x => x.json());
        if (!f || !f.ok) return res.status(502).json({ error: "tg_file" });
        const r = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${f.result.file_path}`, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) return res.status(502).json({ error: "tg_download" });
        json = zlib.gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8");
        utyaCache.set(id, json);
      }
      res.set("Content-Type", "application/json").set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable").send(json);
    } catch (e) { next(e); }
  });
  // Sticker packs through the bot (for picking mascot stickers), admin only:
  // /api/admin/stickerset?key=..&name=UtyaDuck -> list; /api/admin/stickerfile?key=..&id=<file_id> -> the file
  app.get("/api/admin/stickerset", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.query.key !== secret) return res.status(401).json({ error: "bad_key" });
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getStickerSet?name=${encodeURIComponent(String(req.query.name || ""))}`).then(x => x.json()).catch(e => ({ error: e.message }));
    if (!r || !r.ok) return res.json(r);
    res.json({ title: r.result.title, type: r.result.sticker_type, stickers: r.result.stickers.map((x, i) => ({ i, emoji: x.emoji, animated: x.is_animated, video: x.is_video, id: x.file_id })) });
  });
  app.get("/api/admin/stickerfile", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.query.key !== secret) return res.status(401).json({ error: "bad_key" });
    const f = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(String(req.query.id || ""))}`).then(x => x.json()).catch(() => null);
    if (!f || !f.ok) return res.status(404).json({ error: "no_file" });
    const r = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${f.result.file_path}`);
    res.set("Content-Type", "application/octet-stream").send(Buffer.from(await r.arrayBuffer()));
  });
  // Link import check for a shop: /api/admin/preview?key=<CRON_SECRET>&url=<product url>
  app.get("/api/admin/preview", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.query.key !== secret) return res.status(401).json({ error: "bad_key" });
    if (req.query.probe) return res.json(await probe(String(req.query.url || "")).catch(e => ({ error: e.message })));
    const t0 = Date.now(), trace = [];
    try {
      const p = await previewLink(String(req.query.url || ""), trace);
      res.json({ ms: Date.now() - t0, title: p.title, price: p.price, image: p.image ? p.image.slice(0, 40) + "… " + p.image.length : null, trace });
    } catch (e) { res.json({ ms: Date.now() - t0, error: e.message, trace }); }
  });
  // Open /api/admin/move-photos?key=<CRON_SECRET> a few times until "left": 0.
  app.get("/api/admin/move-photos", async (req, res, next) => {
    try {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.query.key !== secret) return res.status(401).json({ error: "bad_key" });
      if (!storageOn()) return res.status(400).json({ error: "r2_not_configured" });
      const batch = await store.wishesWithInlineImages(20);
      let moved = 0;
      for (const w of batch) {
        const list = w.images && w.images.length ? w.images : (w.image ? [w.image] : []);
        const next = await storeImages(list, `w/${w.id}`);
        await store.setWishImages(w.id, next);
        moved++;
      }
      res.json({ moved, left: (await store.wishesWithInlineImages(1000)).length });
    } catch (e) { next(e); }
  });
  // Who is who, to fill ADMIN_IDS: /api/admin/users?key=<CRON_SECRET>&q=<name part>
  app.get("/api/admin/users", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.query.key !== secret) return res.status(401).json({ error: "bad_key" });
    res.json(await store.findUsers(String(req.query.q || "")));
  });
  // Daily Vercel cron: event reminders (a week and a day before).
  app.get("/api/cron/remind", remindRoute(BOT_TOKEN, store));
  // Daily Vercel cron: the stats bot's evening report (server/daily-report.js)
  reportCron(app, store);
  await Promise.all([ensureWebhook(BOT_TOKEN), ensureBotMenu(BOT_TOKEN)]);

  // iOS universal links: https://<domain>/join/<roomId> opens the room in the app
  // when it's installed (the web page at that address covers everyone else).
  app.get("/.well-known/apple-app-site-association", (_req, res) => {
    const team = process.env.APPLE_TEAM_ID;
    if (!team) return res.status(404).end();
    const appID = `${team}.${process.env.IOS_BUNDLE_ID || "app.wishpool.ios"}`;
    res.set("Content-Type", "application/json").set("Cache-Control", "public, max-age=3600");
    res.send(JSON.stringify({ applinks: { apps: [], details: [{ appID, appIDs: [appID], paths: ["/join/*", "/friend/*"], components: [{ "/": "/join/*" }, { "/": "/friend/*" }] }] } }));
  });
  // Android app links: the same two paths, verified against the app's signing
  // certificate. Google Play signs the release, so the fingerprint comes from
  // Play Console (App integrity › App signing) into ANDROID_CERT_SHA256; while
  // it is unset there is nothing to verify and the file is not served.
  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const sha = process.env.ANDROID_CERT_SHA256;
    if (!sha) return res.status(404).end();
    res.set("Content-Type", "application/json").set("Cache-Control", "public, max-age=3600");
    res.send(
      JSON.stringify([
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: process.env.ANDROID_PACKAGE || "app.wishpool.android",
            sha256_cert_fingerprints: sha.split(",").map((f) => f.trim()).filter(Boolean),
          },
        },
      ]),
    );
  });
  // Sign-in for the iOS app (Apple, e-mail code), before the auth below.
  app.use("/api/auth", nativeAuthRoutes(store));
  app.use("/api/admin-login", adminLoginRoute(store));
  // The room page behind an invite link (/join/<room>) for people without the app:
  // the room and everyone's wishes shared into it, read only. Never who took what
  // (the page can't tell who is looking, and the birthday person might be),
  // never gift ideas of a birthday room, never e-mails or ids; first names only.
  app.get("/api/public/rooms/:id", async (req, res) => {
    const r = /^[\w-]{1,64}$/.test(req.params.id) ? await store.getRoom(req.params.id) : null;
    if (!r) return res.status(404).json({ error: "not_found" });
    const members = await store.roomMembers(r.id);
    const first = (n) => String(n || "").trim().split(/\s+/)[0].slice(0, 24);
    const person = (u) => ({ name: first(u.name), color: u.color, photo: u.photo || null });
    // a birthday room shows only the birthday person's list; the others' lists
    const owners = r.type === "birthday" ? members.filter(u => u.id === r.celebrantId) : members;
    const lists = (await Promise.all(owners.map(async u => ({
      member: person(u),
      wishes: (await store.wishesSharedTo(u.id, r.id)).filter(w => !w.giftedAt && !w.roomOnly).slice(0, 60).map(w => {
        const x = pubWish(w);
        return { title: x.title, price: x.price, image: x.image, link: x.link || null, emoji: x.emoji, note: x.note };
      }),
    })))).filter(l => l.wishes.length);
    // never cached: a wish just added should show on the next refresh
    res.set("Cache-Control", "no-store");
    res.json({
      room: { name: r.name, type: r.type, emoji: r.emoji, tint: r.tint, skin: r.skin || "", cover: r.cover ? toPublic(r.cover) : "", eventDate: r.eventDate || "", eventTitle: r.eventTitle || "", celebrantName: r.celebrantName || "" },
      members: members.map(person),
      lists,
    });
  });

  // iOS's share sheet and link previews show the page's touch icon: give it the
  // icon the sharer uses (Premium icons), not always the classic star.
  const SHARE_ICONS = { classic: "icon-classic", glow: "icon-glow", newyear: "icon-newyear" };
  const withShareIcon = (html, which) => {
    const name = SHARE_ICONS[String(which || "").toLowerCase()] || SHARE_ICONS.classic;
    const tag = `<link rel="apple-touch-icon" href="/about/${name}.png" />`;
    const cleaned = html.replace(/<link rel="apple-touch-icon"[^>]*>\s*/g, "");
    return cleaned.replace(/(<link rel="icon"[^>]*>)/, `$1\n${tag}`);
  };

  // The invite page with a preview that names the room ("ДР Макса · Wishpool"),
  // for messengers; the page itself is the static /join/index.html.
  app.get("/join/:id", async (req, res) => {
    const host = `https://${req.get("host")}`;
    let html = "";
    try { html = await (await fetch(`${host}/join/index.html`)).text(); } catch (e) { /* below */ }
    if (!html) return res.redirect(302, `/join/index.html?room=${encodeURIComponent(req.params.id)}`);
    try {
      const r = /^[\w-]{1,64}$/.test(req.params.id) ? await store.getRoom(req.params.id) : null;
      if (r) {
        const esc = (x) => String(x).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        const count = (await Promise.all((await store.roomMembers(r.id)).map(u => store.wishesSharedTo(u.id, r.id)))).flat().filter(w => !w.giftedAt && !w.roomOnly).length;
        const title = esc(`${r.name} · Wishpool`);
        const desc = esc(count ? `${count} 🎁 · Wishpool` : "Wishpool");
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
          .replace(/(<meta property="og:title" content=")[^"]*/, `$1${title}`)
          .replace(/(<meta property="og:description" content=")[^"]*/, `$1${desc}`);
      }
    } catch (e) { /* the plain page still works */ }
    res.set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "no-cache").send(withShareIcon(html, req.query.i));
  });

  // A friend link (/friend/<code>): the static page, with the sharer's app icon
  // in the link preview (?i=glow|newyear, the icon they picked in the app).
  app.get("/friend/:code", async (req, res) => {
    const host = `https://${req.get("host")}`;
    let html = "";
    try { html = await (await fetch(`${host}/friend/index.html`)).text(); } catch (e) { /* below */ }
    if (!html) return res.redirect(302, `/friend/index.html?code=${encodeURIComponent(req.params.code)}`);
    res.set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "no-cache").send(withShareIcon(html, req.query.i));
  });

  // Texts, banners and stickers from the admin page (public, cached a minute).
  app.get("/api/config", publicConfigRoute(store));
  // RevenueCat's webhook: purchases, renewals, cancellations (server/premium.js)
  app.post("/api/revenuecat", revenueCatWebhook(store));

  const api = express.Router();
  // API responses must never be conditionally cached (304) — each call needs a fresh body.
  api.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  api.use(authMiddleware(BOT_TOKEN, store, hashToken));
  // Telegram brings a fresh name and photo on every visit; iOS accounts already live in the database.
  api.use(async (req, _res, next) => { try { if (!req.user.native) await store.ensureUser(req.user); next(); } catch (e) { next(e); } });
  // "last seen" for the analytics screen; written at most once a minute per person
  // per instance, and never allowed to fail a real request
  const seen = new Map();
  api.use((req, _res, next) => {
    const now = Date.now(), id = req.user.id;
    if (id !== "demo" && now - (seen.get(id) || 0) > 60000) { seen.set(id, now); store.touchUser(id, now).catch(() => {}); }
    next();
  });
  // server-side events for the things that matter (counted even if the app's own tracking is blocked)
  const track = (req, name) => { if (req.user.id !== "demo") store.logEvents(req.user.id, [name], Date.now()).catch(() => {}); };
  const ADMINS = () => String(process.env.ADMIN_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
  // admins: Telegram / account ids in ADMIN_IDS, or iOS accounts whose e-mail is in ADMIN_EMAILS
  const ADMIN_EMAILS = () => String(process.env.ADMIN_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  const isAdmin = async (id) => {
    if (id === ADMIN_PANEL_ID || ADMINS().includes(String(id))) return true;
    const emails = ADMIN_EMAILS();
    return emails.length > 0 && (await store.userEmails(String(id))).some(e => emails.includes(e));
  };
  adminConfigRoutes(api, store, (req) => isAdmin(req.user.id));
  premiumAdminRoutes(api, store, (req) => isAdmin(req.user.id));
  reportRoutes(api, store, (req) => isAdmin(req.user.id));
  starsRoutes(api, store, tg, BOT_TOKEN);
  broadcastRoutes(api, store, (req) => isAdmin(req.user.id), BOT_TOKEN);
  supportRoutes(api, store, (req) => isAdmin(req.user.id));
  insightsRoutes(api, store, (req) => isAdmin(req.user.id));
  siteRoutes(app, api, store, (req) => isAdmin(req.user.id));
  brandRoutes(app, api, store, (req) => isAdmin(req.user.id));
  aiRoutes(api, store, (id) => isAdmin(id));
  friendRoutes(api, store);
  // push addresses of the iPhone app (server/push.js)
  pushRoutes(api, store);
  reviewDemoRoutes(api, store);
  moderationRoutes(api, store, {
    isAdmin: (req) => isAdmin(req.user.id),
    pubWish,
    dropPhotos: (w) => dropImages(w.images && w.images.length ? w.images : [w.image]).catch(() => {}),
  });

  // clicks and screens from the app, batched: { names: ["open", "tab_rooms", ...] }
  api.post("/ev", async (req, res) => {
    const names = (Array.isArray(req.body && req.body.names) ? req.body.names : []).filter(x => typeof x === "string" && /^[a-z0-9_]{2,40}$/.test(x)).slice(0, 30);
    if (names.length && req.user.id !== "demo") await store.logEvents(req.user.id, names, Date.now()).catch(() => {});
    res.json({ ok: true });
  });
  api.get("/admin/stats", async (req, res) => {
    if (!(await isAdmin(req.user.id))) return res.status(403).json({ error: "not_admin" });
    res.json(await store.analytics(Date.now()));
  });

  api.get("/me", async (req, res) => res.json({ user: await store.getUser(req.user.id) }));
  // Own birthday in the profile (YYYY-MM-DD, or null to clear).
  api.put("/me/birthday", async (req, res) => {
    const b = req.body && req.body.birthday;
    if (b != null && !(typeof b === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b))) return res.status(400).json({ error: "bad_date" });
    await store.setBirthday(req.user.id, b || null);
    res.json({ birthday: b || null });
  });
  // iOS app profile: name and photo (a data URL goes to the bucket; null removes it).
  api.patch("/me", async (req, res, next) => {
    try {
      const b = req.body || {};
      const name = typeof b.name === "string" ? cleanName(b.name) : undefined;
      if (name !== undefined && !name) return res.status(400).json({ error: "name_required" });
      let photo;
      if (b.photo === null) photo = null;
      else if (typeof b.photo === "string" && /^https:\/\//.test(b.photo)) photo = undefined; // unchanged
      else if (typeof b.photo === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(b.photo)) {
        if (!storageOn() || b.photo.length > 1.5e6) return res.status(400).json({ error: "photo_not_saved" });
        // kept as our own /p/ path (like wish photos), not the bucket's address
        photo = toPublic(await storeImage(b.photo, `u/${req.user.id}`));
      }
      const old = await store.getUser(req.user.id);
      await store.updateProfile(req.user.id, { name, photo });
      if (photo !== undefined && old && old.photo && old.photo !== photo) await dropImages([fromPublic(old.photo)]);
      res.json({ user: await store.getUser(req.user.id) });
    } catch (e) { next(e); }
  });
  // Delete the account and everything in it (App Store guideline 5.1.1(v)).
  api.delete("/me", async (req, res, next) => {
    try {
      if (req.user.id === "demo") return res.status(400).json({ error: "demo" });
      const photos = await store.deleteUser(req.user.id);
      await dropImages(photos.map(fromPublic));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  api.post("/sign-out", async (req, res) => {
    const bearer = (req.get("Authorization") || "").match(/^Bearer\s+(\S+)$/);
    if (bearer) await store.dropSession(hashToken(bearer[1]));
    res.json({ ok: true });
  });
  api.get("/me/birthday", async (req, res) => res.json({ birthday: await telegramBirthdate(BOT_TOKEN, req.user.id) }));

  api.get("/state", async (req, res) => {
    const me = req.user.id;
    // Independent lookups run in parallel instead of one round trip after another.
    const [raw, roomIds, meUser, blockedIds] = await Promise.all([store.userWishes(me), store.userRoomIds(me), store.getUser(me), store.blockedIds(me)]);
    const blocked = new Set(blockedIds);
    const [wishes, rooms] = await Promise.all([
      Promise.all(raw.map(async w => ({ ...pubWish(w), rooms: await store.wishRoomIds(w.id) }))),
      Promise.all(roomIds.map(async id => {
        const [r, members, shared, pics] = await Promise.all([store.getRoom(id), store.roomMembers(id), store.wishesSharedTo(me, id), store.roomPhotoWishes(id)]);
        return r && {
          ...roomOut(r, me),
          members: members.map(u => pubUser(u, me)),
          sharedCount: shared.length,
          // the folder's photos: everyone's newest wishes with a picture, not just yours
          photos: pics.filter(w => !blocked.has(w.ownerId)).map(w => pubWish(w).image).filter(Boolean).slice(0, 3),
        };
      })),
    ]);
    // friend requests and room invitations waiting for you (a dot on the profile)
    const [reqs, invs, gift, supportUnread] = await Promise.all([store.incomingRequests(me), store.roomInvitesFor(me), premiumGift(store, me), store.supportUnread(me)]);
    res.json({ me: meUser, admin: await isAdmin(me), wishes, rooms: rooms.filter(Boolean), inbox: reqs.length + invs.length, premiumGift: gift, supportUnread });
  });

  api.post("/wishes", async (req, res) => {
    const { emoji, image, images: rawImages, link, title, price, note, rooms = [] } = req.body || {};
    let images = cleanImages(rawImages && rawImages.length ? rawImages : (image ? [image] : []));
    if (!title) return res.status(400).json({ error: "title_required" });
    const id = uid("w");
    // Photos go to R2 when it's configured; if the upload fails they stay inline, so nothing is lost.
    if (storageOn() && images.length) {
      try { images = await storeImages(images, `w/${id}`); } catch (e) { console.error("r2 upload failed", e.message); }
    }
    const w = { id, ownerId: req.user.id, emoji: emoji || "🎁", image: images[0] || null, images, link: link || null, title, price: price || "", note: cleanNote(note), createdAt: Date.now() };
    await store.createWish(w);
    for (const rid of rooms) if (await store.isMember(rid, req.user.id)) await store.addWishRoom(w.id, rid);
    const shared = await store.wishRoomIds(w.id);
    await Promise.all(shared.map(rid => notifyWishShared(BOT_TOKEN, store, req.user, w, rid)));
    track(req, w.link ? "s_wish_link" : "s_wish");
    res.json({ wish: { ...pubWish(w), rooms: shared } });
  });

  // Edit a wish. Photos it already had come back as their public URLs (or as
  // /api/img/<id>/<i> for ones still stored inline) and are kept as they are.
  api.patch("/wishes/:id", async (req, res) => {
    const old = await store.getWish(req.params.id);
    if (!old || old.ownerId !== req.user.id) return res.status(404).json({ error: "not_found" });
    const { emoji, images: rawImages, link, title, price, note } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ error: "title_required" });
    const oldImgs = old.images && old.images.length ? old.images : (old.image ? [old.image] : []);
    const back = (x) => { const m = typeof x === "string" && x.match(new RegExp(`^/api/img/${old.id}/(\\d+)$`)); return m ? oldImgs[Number(m[1])] : x; };
    let images = (Array.isArray(rawImages) ? rawImages.map(back).map(fromPublic) : []).filter(x => typeof x === "string" && (x.startsWith("data:image/") || /^https:\/\//.test(x)));
    images = cleanImages(images);
    if (storageOn() && images.length) {
      try { images = await storeImages(images, `w/${old.id}`); } catch (e) { console.error("r2 upload failed", e.message); }
    }
    const w = { emoji: emoji || old.emoji, image: images[0] || null, images, link: link || null, title: String(title).trim(), price: price || "", note: cleanNote(note) };
    await store.updateWish(old.id, w);
    await dropImages(oldImgs.filter(x => !images.includes(x)));
    const fresh = await store.getWish(old.id);
    res.json({ wish: { ...pubWish(fresh), rooms: await store.wishRoomIds(old.id) } });
  });
  // "Got it": the wish leaves every room and moves to the "Gifted" archive (and back).
  api.post("/wishes/:id/gifted", async (req, res) => {
    const w = await store.getWish(req.params.id);
    if (!w || w.ownerId !== req.user.id) return res.status(404).json({ error: "not_found" });
    const at = req.body && req.body.gifted ? Date.now() : null;
    await store.setGifted(w.id, at);
    if (at) track(req, "s_gifted");
    res.json({ giftedAt: at });
  });

  api.delete("/wishes/:id", async (req, res) => {
    const w = await store.getWish(req.params.id);
    if (!w || w.ownerId !== req.user.id) return res.status(404).json({ error: "not_found" });
    await store.deleteWish(w.id);
    await dropImages(w.images && w.images.length ? w.images : [w.image]);
    res.json({ ok: true });
  });

  api.post("/wishes/:id/room", async (req, res) => {
    const w = await store.getWish(req.params.id);
    const { roomId } = req.body || {};
    if (!w || w.ownerId !== req.user.id) return res.status(404).json({ error: "not_found" });
    if (!(await store.isMember(roomId, req.user.id))) return res.status(403).json({ error: "not_member" });
    const roomsNow = await store.toggleWishRoom(w.id, roomId);
    if (roomsNow.includes(roomId) && !w.giftedAt) await notifyWishShared(BOT_TOKEN, store, req.user, w, roomId);
    res.json({ rooms: roomsNow });
  });

  // room names: the app caps them at 30; older apps and Telegram had no cap, so the server keeps 40
  const roomName = (n) => (typeof n === "string" ? n.trim().slice(0, 40) : "");
  api.post("/rooms", async (req, res) => {
    const { name, type, emoji, tint, eventTitle, eventDate, bdayMode, celebrantName, stickerPos, skin } = req.body || {};
    const t = ["friends", "couple", "birthday"].includes(type) ? type : "friends";
    const mode = t === "birthday" ? (bdayMode === "other" ? "other" : "self") : "";
    const r = {
      id: uid("r"), name: roomName(name) || "Room", type: t, emoji: emoji || "🎁", tint: tint || "#2E7DF6", ownerId: req.user.id, createdAt: Date.now(),
      // birthday rooms carry a date; friends rooms may too (a Secret Santa swap date)
      ...(t === "birthday" || t === "friends" ? cleanEvent(eventTitle, eventDate) : {}),
      bdayMode: mode, celebrantName: mode === "other" ? cleanName(celebrantName) : (mode === "self" ? cleanName(req.user.name) : ""),
      celebrantId: mode === "self" ? req.user.id : null,
      stickerPos: cleanStickerPos(stickerPos),
      skin: cleanSkin(skin),
    };
    await store.createRoom(r);
    const body0 = req.body || {};
    if (body0.charms || body0.tag) await store.setRoomDecor(r.id, cleanCharms(body0.charms), cleanTag(body0.tag));
    await store.addMember(r.id, req.user.id);
    track(req, "s_room_" + t);
    res.json({ room: { id: r.id } });
  });

  // the owner's own photo on the folder (premium): a data URL goes to the bucket, null takes it off
  api.post("/rooms/:id/cover", async (req, res, next) => {
    try {
      const r = await store.getRoom(req.params.id);
      if (!r) return res.status(404).json({ error: "not_found" });
      if (r.ownerId !== req.user.id) return res.status(403).json({ error: "not_owner" });
      const p = req.body && req.body.photo;
      let cover = null;
      if (typeof p === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(p)) {
        if (!storageOn() || p.length > 1.5e6) return res.status(400).json({ error: "photo_not_saved" });
        cover = await storeImage(p, `c/${r.id}`);
      } else if (p !== null) return res.status(400).json({ error: "bad_photo" });
      if (r.cover && r.cover !== cover) await dropImages([r.cover]);
      await store.setRoomCover(r.id, cover);
      if (cover) await store.updateRoom(r.id, { skin: "photo" });
      else if (r.skin === "photo") await store.updateRoom(r.id, { skin: "" });
      res.json({ cover: cover ? toPublic(cover) : "" });
    } catch (e) { next(e); }
  });

  api.patch("/rooms/:id", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r) return res.status(404).json({ error: "not_found" });
    if (r.ownerId !== req.user.id) return res.status(403).json({ error: "not_owner" });
    const body = req.body || {};
    const { name, emoji, tint } = body;
    if (!name || !name.trim()) return res.status(400).json({ error: "name_required" });
    const okTint = typeof tint === "string" && /^#[0-9a-fA-F]{6}$/.test(tint) ? tint : r.tint;
    // event fields are optional; sending them (even empty) sets/clears the event
    const ev = (r.type === "birthday" || r.type === "friends") && ("eventTitle" in body || "eventDate" in body) ? cleanEvent(body.eventTitle, body.eventDate) : {};
    await store.updateRoom(r.id, { name: roomName(name), emoji: emoji || r.emoji, tint: okTint, ...ev, ...("stickerPos" in body ? { stickerPos: cleanStickerPos(body.stickerPos) } : {}), ...("skin" in body ? { skin: cleanSkin(body.skin) } : {}) });
    if (r.type === "birthday" && r.bdayMode === "other" && "celebrantName" in body) await store.setCelebrantName(r.id, cleanName(body.celebrantName));
    if ("charms" in body || "tag" in body) await store.setRoomDecor(r.id, "charms" in body ? cleanCharms(body.charms) : r.charms, "tag" in body ? cleanTag(body.tag) : r.tag);
    res.json({ ok: true });
  });

  api.post("/rooms/:id/join", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r) return res.status(404).json({ error: "room_not_found" });
    const already = await store.isMember(r.id, req.user.id);
    if (!already && r.type === "couple" && (await store.roomMembers(r.id)).length >= 2) {
      return res.status(403).json({ error: "room_full" });
    }
    await store.addMember(r.id, req.user.id);
    // Surprise birthday room: the person it's for can say so on the way in.
    // They then only see their own wishes, never the ideas or who gifts what.
    if (r.type === "birthday" && r.bdayMode === "other" && req.body && req.body.asCelebrant && !r.celebrantId) {
      await store.setCelebrant(r.id, req.user.id);
    }
    const inviterId = req.body && req.body.inviterId;
    if (inviterId && inviterId !== req.user.id && await store.isMember(r.id, inviterId)) {
      await store.recordInvite(r.id, inviterId, req.user.id);
    }
    if (!already) track(req, "s_join");
    res.json({ room: { id: r.id } });
  });

  api.post("/rooms/:id/leave", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r || !(await store.isMember(r.id, req.user.id))) return res.status(404).json({ error: "not_found" });
    if (r.ownerId === req.user.id) return res.status(403).json({ error: "owner_cannot_leave" });
    await store.removeMember(r.id, req.user.id);
    await store.removeUserSharesInRoom(r.id, req.user.id);
    res.json({ ok: true });
  });

  api.delete("/rooms/:id", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r) return res.status(404).json({ error: "not_found" });
    if (r.ownerId !== req.user.id) return res.status(403).json({ error: "not_owner" });
    await store.deleteRoom(r.id);
    res.json({ ok: true });
  });

  api.get("/invites", async (req, res) => {
    const rows = await store.listInvites(req.user.id);
    res.json({ invites: rows.map(x => ({
      room: { id: x.room_id, name: x.rname, emoji: x.emoji, tint: x.tint },
      invitee: { id: x.invitee_id, name: x.uname, color: x.ucolor, photo: x.uphoto || null },
    })) });
  });

  // What someone opening an invite link sees before joining (no wishes).
  api.get("/rooms/:id/peek", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r) return res.status(404).json({ error: "room_not_found" });
    res.json({ room: { ...roomOut(r, req.user.id), member: await store.isMember(r.id, req.user.id), memberCount: (await store.roomMembers(r.id)).length } });
  });

  // Room owner: "this isn't the birthday person" (or set someone as them).
  api.post("/rooms/:id/celebrant", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    if (!r || r.ownerId !== req.user.id) return res.status(404).json({ error: "not_found" });
    if (r.type !== "birthday" || r.bdayMode !== "other") return res.status(400).json({ error: "not_surprise" });
    const uidNew = req.body && req.body.userId;
    if (uidNew && !(await store.isMember(r.id, uidNew))) return res.status(400).json({ error: "not_member" });
    await store.setCelebrant(r.id, uidNew || null);
    res.json({ ok: true });
  });

  // Gift ideas added inside a birthday room: they live only in the room,
  // never in anyone's pool, and the birthday person never sees them.
  api.post("/rooms/:id/ideas", async (req, res) => {
    const me = req.user.id;
    const r = await store.getRoom(req.params.id);
    if (!r || !(await store.isMember(r.id, me))) return res.status(404).json({ error: "not_found" });
    if (r.type !== "birthday") return res.status(400).json({ error: "not_birthday" });
    if (r.celebrantId === me) return res.status(403).json({ error: "celebrant" });
    const { emoji, images: rawImages, link, title, price, note } = req.body || {};
    if (!title) return res.status(400).json({ error: "title_required" });
    const id = uid("w");
    let images = cleanImages(rawImages || []);
    if (storageOn() && images.length) { try { images = await storeImages(images, `w/${id}`); } catch (e) { console.error("r2 upload failed", e.message); } }
    const w = { id, ownerId: me, emoji: emoji || "🎁", image: images[0] || null, images, link: link || null, title, price: price || "", note: cleanNote(note), createdAt: Date.now(), roomOnly: r.id };
    await store.createWish(w);
    await store.addWishRoom(w.id, r.id);
    res.json({ ok: true, id });
  });
  api.delete("/rooms/:id/ideas/:wid", async (req, res) => {
    const r = await store.getRoom(req.params.id);
    const w = await store.getWish(req.params.wid);
    if (!r || !w || w.roomOnly !== r.id || (w.ownerId !== req.user.id && r.ownerId !== req.user.id)) return res.status(404).json({ error: "not_found" });
    await store.deleteWish(w.id);
    await dropImages(w.images && w.images.length ? w.images : [w.image]);
    res.json({ ok: true });
  });

  api.get("/rooms/:id", async (req, res) => {
    const me = req.user.id;
    const r = await store.getRoom(req.params.id);
    if (!r || !(await store.isMember(r.id, me))) return res.status(404).json({ error: "not_found" });
    const [members, blockedIds] = await Promise.all([store.roomMembers(r.id), store.blockedIds(me)]);
    // people this viewer blocked: still in the room, but none of their wishes or ideas
    const blocked = new Set(blockedIds);
    const memberOut = (u, viewer) => ({ ...pubUser(u, viewer), ...(blocked.has(u.id) ? { blocked: true } : {}) });
    if (r.type === "birthday") {
      const head = { room: { ...roomOut(r, me), owner: r.ownerId === me }, members: members.map(u => memberOut(u, me)) };
      // The birthday person: just their own shared wishes, nothing about gifts.
      if (r.celebrantId === me) return res.json({ ...head, lists: [], ideas: [], mine: (await store.wishesSharedTo(me, r.id)).map(pubWish) });
      // Guests: the birthday person's wishes (if they're in) + everyone's ideas.
      const gifters = Math.max(1, members.length - (r.celebrantId ? 1 : 0));
      const cel = r.celebrantId && members.find(u => u.id === r.celebrantId);
      const [celWishes, ideasRaw] = await Promise.all([
        cel && !blocked.has(cel.id) ? withReservations(await store.wishesSharedTo(cel.id, r.id), me, gifters) : [],
        store.roomIdeas(r.id).then(ws => ws.filter(w => !blocked.has(w.ownerId))),
      ]);
      const byId = Object.fromEntries(members.map(u => [u.id, u]));
      const ideas = (await withReservations(ideasRaw, me, gifters)).map((w, i) => ({ ...w, by: byId[ideasRaw[i].ownerId] ? pubUser(byId[ideasRaw[i].ownerId], me) : null, mineIdea: ideasRaw[i].ownerId === me }));
      return res.json({ ...head, lists: cel ? [{ member: memberOut(cel), wishes: celWishes }] : [], ideas, mine: [] });
    }
    const gifters = members.length - 1; // everyone but the wish owner
    const [lists, mineRaw] = await Promise.all([
      Promise.all(members.filter(x => x.id !== me).map(async u => ({ member: memberOut(u), wishes: blocked.has(u.id) ? [] : await withReservations(await store.wishesSharedTo(u.id, r.id), me, gifters) }))),
      store.wishesSharedTo(me, r.id),
    ]);
    const mine = mineRaw.map(pubWish); // owner sees no reservations (surprise-safe)
    res.json({
      room: { ...roomOut(r, me), owner: r.ownerId === me },
      members: members.map(u => memberOut(u, me)),
      lists, mine,
    });
  });

  api.post("/wishes/:id/reserve", async (req, res) => {
    const w = await store.getWish(req.params.id);
    if (!w) return res.status(404).json({ error: "not_found" });
    if (w.ownerId === req.user.id && !w.roomOnly) return res.status(403).json({ error: "own_wish" });
    const cur = await store.getReservation(w.id);
    if (cur && cur !== req.user.id) return res.status(409).json({ error: "taken" });
    if ((await store.chips(w.id)).length) return res.status(409).json({ error: "chipping" });
    await store.setReservation(w.id, req.user.id);
    await notifyGiftPicked(BOT_TOKEN, store, w, req.user.id);
    track(req, "s_take");
    res.json({ ok: true });
  });

  // Chip in together on a wish (instead of one person taking it). Only people
  // who share a room with the wish can join; the owner never sees any of this.
  api.post("/wishes/:id/chip", async (req, res) => {
    const me = req.user.id;
    const w = await store.getWish(req.params.id);
    if (!w) return res.status(404).json({ error: "not_found" });
    if (w.ownerId === me && !w.roomOnly) return res.status(403).json({ error: "own_wish" });
    const roomIds = await store.wishRoomIds(w.id);
    const ok = (await Promise.all(roomIds.map(rid => store.isMember(rid, me)))).some(Boolean);
    if (!ok) return res.status(403).json({ error: "not_member" });
    const cur = await store.getReservation(w.id);
    if (cur && cur !== me) return res.status(409).json({ error: "taken" });
    if (cur === me) await store.clearReservation(w.id, me); // turning my solo gift into a group one
    await store.addChip(w.id, me);
    await notifyGiftPicked(BOT_TOKEN, store, w, me);
    track(req, "s_chip");
    res.json({ ok: true });
  });
  api.delete("/wishes/:id/chip", async (req, res) => {
    await store.removeChip(req.params.id, req.user.id);
    res.json({ ok: true });
  });

  // Product link -> { title, price, image } for the add-wish form.
  api.get("/preview", async (req, res) => {
    try { res.json(await previewLink(String(req.query.url || ""))); }
    catch (e) { res.status(422).json({ error: e.message || "preview_failed" }); }
  });

  api.delete("/wishes/:id/reserve", async (req, res) => {
    await store.clearReservation(req.params.id, req.user.id);
    res.json({ ok: true });
  });

  // the gift draw: server/draw.js
  drawRoutes(api, store, { pubUser, withReservations });

  api.get("/gifts", async (req, res) => {
    const rows = await store.giftsByMe(req.user.id);
    res.json({ gifts: rows.map(({ wish, owner }) => ({ ...pubWish(wish), owner: owner ? pubUser(owner) : null })) });
  });


  app.use("/api", api);

  return app;
}
