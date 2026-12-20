// A message from the bot to everyone who uses Wishpool in Telegram (admin page ›
// Уведомления › Рассылка в Telegram-бот). The page sends batches one after another
// (POST /admin/broadcast with the last id it got back), so one request stays well
// inside Vercel's time limit and Telegram's ~30 messages a second.
// Each person gets a campaign once (broadcast_sent), so pressing the button again
// or a lost batch never sends anything twice. People who never started the bot or
// blocked it can't be written to; they're counted as skipped.
import { tg } from "./bot.js";

const BATCH = 20;
const APP_LINK = process.env.APP_LINK || "https://t.me/wishpool_bot/app";
const pickLang = (l) => (l === "uk" || l === "ru" ? l : "en");
const clean = (o, n) => {
  const out = {};
  for (const k of ["uk", "ru", "en"]) out[k] = typeof o?.[k] === "string" ? o[k].trim().slice(0, n) : "";
  return out;
};

export function broadcastRoutes(api, store, isAdmin, token) {
  const guard = async (req, res, next) => {
    try { if (await isAdmin(req)) return next(); res.status(403).json({ error: "not_admin" }); } catch (e) { next(e); }
  };
  api.get("/admin/broadcast/count", guard, async (_req, res, next) => {
    try { res.json({ users: await store.tgUserCount() }); } catch (e) { next(e); }
  });
  // { campaign, text: {uk,ru,en}, button: {uk,ru,en}, photo, after } -> { sent, skipped, next, done }
  api.post("/admin/broadcast", guard, async (req, res, next) => {
    try {
      const b = req.body || {};
      const campaign = typeof b.campaign === "string" ? b.campaign.slice(0, 60) : "";
      const text = clean(b.text, 1000), button = clean(b.button, 40);
      const photo = typeof b.photo === "string" && /^https:\/\//.test(b.photo) ? b.photo.slice(0, 500) : "";
      if (!campaign || !text.ru) return res.status(400).json({ error: "empty" });
      if (!token) return res.status(400).json({ error: "no_bot" });
      const send = async (chatId, lang) => {
        const L = pickLang(lang);
        const body = text[L] || text.ru;
        const markup = { inline_keyboard: [[{ text: button[L] || button.ru || "Wishpool", url: APP_LINK }]] };
        const r = photo
          ? await tg(token, "sendPhoto", { chat_id: chatId, photo, caption: body, reply_markup: markup })
          : await tg(token, "sendMessage", { chat_id: chatId, text: body, reply_markup: markup });
        return !!(r && r.ok);
      };
      const after = typeof b.after === "string" ? b.after.slice(0, 40) : "";
      const users = await store.tgUsersAfter(after, BATCH);
      let sent = 0, skipped = 0;
      for (const u of users) {
        if (!(await store.broadcastMark(campaign, u.id))) continue; // already had it
        try {
          if (await send(u.id, u.lang)) sent++; else skipped++;
        } catch { skipped++; }
        await new Promise((r) => setTimeout(r, 40));
      }
      res.json({ sent, skipped, next: users.length ? users[users.length - 1].id : after, done: users.length < BATCH });
    } catch (e) { next(e); }
  });
}
