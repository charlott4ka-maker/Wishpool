// A daily report from a separate stats bot (her ask, 2026-12-22): every evening one
// message with today's new people and what happened with subscriptions.
// The bot's token is STATS_BOT_TOKEN on Vercel (never in the code). Whoever first
// writes /start to the bot gets the reports; the chat is kept in app_config
// `statsChat`. Vercel's daily cron calls /api/cron/report (vercel.json) late in the
// evening Kyiv time; the admin page can send one now (POST /api/admin/report).
import { netOf, subStats } from "./premium.js";

const TG = (m) => `https://api.telegram.org/bot${process.env.STATS_BOT_TOKEN}/${m}`;
const DAY = 86400000;

// midnight in Kyiv, as a timestamp
function kyivMidnight(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const sinceMidnight = (g("hour") * 60 + g("minute")) * 60000 + (now % 60000);
  return now - sinceMidnight;
}

// the chat to write to: saved, or the first one that wrote /start to the bot
async function chatId(store) {
  const cfg = await store.getConfig();
  if (cfg.statsChat && cfg.statsChat.id) return cfg.statsChat.id;
  const r = await fetch(TG("getUpdates")).then((x) => x.json()).catch(() => null);
  const m = (r && r.result || []).map((u) => u.message).find((m) => m && m.chat && m.chat.type === "private" && /^\/start/.test(m.text || ""));
  if (!m) return null;
  await store.setConfig("statsChat", { id: m.chat.id, name: [m.chat.first_name, m.chat.last_name].filter(Boolean).join(" "), at: Date.now() });
  return m.chat.id;
}

const usd = (n) => "$" + (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
const isStars = (e) => String(e.product || "").startsWith("tg_stars_");

export async function buildReport(store, now = Date.now()) {
  const since = kyivMidnight(now);
  const [d, events] = await Promise.all([store.dayReport(since), store.subEvents(now - 400 * DAY)]);
  const prod = events.filter((e) => e.env === "prod");
  const today = prod.filter((e) => e.at >= since);
  const n = (f) => today.filter(f).length;
  const trials = n((e) => e.type === "INITIAL_PURCHASE" && e.period === "TRIAL");
  const paidNew = n((e) => (e.type === "INITIAL_PURCHASE" && e.period !== "TRIAL") || e.type === "NON_RENEWING_PURCHASE");
  const converted = n((e) => e.conversion);
  const renewals = n((e) => e.type === "RENEWAL" && !e.conversion);
  const cancels = n((e) => e.type === "CANCELLATION");
  const stars = n((e) => isStars(e) && e.price);
  const paid = today.reduce((s, e) => s + (e.price || 0), 0);
  const net = today.reduce((s, e) => s + netOf(e, now), 0);
  const tot = subStats(events, now);
  const date = new Date(now).toLocaleDateString("ru-RU", { timeZone: "Europe/Kyiv", day: "numeric", month: "long" });
  const lines = [
    `<b>Wishpool · ${date}</b>`,
    "",
    `👋 Новых пользователей: <b>${d.newUsers}</b>`,
    `   iPhone ${d.newIos} · Telegram ${Math.max(0, d.newUsers - d.newIos)}`,
    `🔥 Активных сегодня: ${d.active}`,
    `🎁 Желаний: ${d.wishes} · комнат: ${d.rooms} · взяли подарков: ${d.reserved}`,
    `✨ Открыли ИИ: ${d.ai}`,
    "",
    `💎 <b>Подписки сегодня</b>`,
    `   Пробных начали: <b>${trials}</b>`,
    `   Новых платных: <b>${paidNew}</b>${stars ? ` (из них за звёзды ${stars})` : ""}`,
    `   Пробный → платный: ${converted}`,
    `   Продлений: ${renewals}`,
    `   Отключили продление: ${cancels}`,
    `   Деньги: на счёт <b>${usd(net)}</b> (заплатили ${usd(paid)})`,
    "",
    `Сейчас: платных ${tot.subs} (месяц ${tot.monthly}, год ${tot.annual}), на пробном ${tot.trials}`,
    `За 30 дней на счёт: ${usd(tot.net30)}`,
  ];
  return lines.join("\n");
}

export async function sendReport(store) {
  if (!process.env.STATS_BOT_TOKEN) return { ok: false, error: "no_token" };
  const chat = await chatId(store);
  if (!chat) return { ok: false, error: "no_chat" }; // nobody has written /start yet
  const text = await buildReport(store);
  const r = await fetch(TG("sendMessage"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) }).then((x) => x.json()).catch((e) => ({ ok: false, description: e.message }));
  if (!r.ok) console.error("stats report failed", r.description);
  return { ok: !!r.ok, error: r.ok ? undefined : r.description };
}

export function reportCron(app, store) {
  app.get("/api/cron/report", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    const okAuth = secret ? req.get("authorization") === `Bearer ${secret}` : /vercel-cron/i.test(req.get("user-agent") || "");
    if (!okAuth) return res.status(401).end();
    res.json(await sendReport(store).catch((e) => ({ ok: false, error: e.message })));
  });
}

export function reportRoutes(api, store, isAdmin) {
  // the admin page: who gets the reports, send one now, forget the chat
  api.get("/admin/report", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(403).json({ error: "not_admin" });
    const cfg = await store.getConfig();
    res.json({ token: !!process.env.STATS_BOT_TOKEN, chat: cfg.statsChat || null });
  });
  api.post("/admin/report", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(403).json({ error: "not_admin" });
    res.json(await sendReport(store).catch((e) => ({ ok: false, error: e.message })));
  });
  api.delete("/admin/report", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(403).json({ error: "not_admin" });
    await store.setConfig("statsChat", null);
    res.json({ ok: true });
  });
}
