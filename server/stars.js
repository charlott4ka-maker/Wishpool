// Premium for Telegram Stars (the Mini App; the iPhone app sells through Apple).
//   GET  /api/stars/plans    the plans and their prices in Stars
//   POST /api/stars/invoice  { plan, lang } -> { url } for Telegram.WebApp.openInvoice
//   GET  /api/stars/status   { gift } after paying, while the bot's note arrives
// The bot's webhook answers the pre-checkout query and turns a successful payment
// into Premium through premium_grants (the same table as the admin page's gifts),
// and logs it in sub_events so the admin Premium tab counts it.
//   month: a Stars subscription (Telegram only does 30 days), it renews itself;
//          each payment carries the date it runs to
//   year:  a one-off payment for 365 days on top of what is left
import { FOREVER, premiumGift } from "./premium.js";

const DAY = 86400000;
export const STAR_USD = 0.013; // what a Star brings in (Telegram pays out about $0.013)
export const STAR_PLANS = {
  month: { stars: 250, days: 30, sub: true },
  year: { stars: 1250, days: 365, sub: false },
};

const TEXT = {
  uk: { month: "Premium на місяць", year: "Premium на рік", desc: "Свої папки, фото на папці, кольори застосунку та преміум-стікери.", renew: " Продовжується щомісяця, скасувати можна будь-коли." },
  ru: { month: "Premium на месяц", year: "Premium на год", desc: "Свои папки, фото на папке, цвета приложения и премиум-стикеры.", renew: " Продлевается каждый месяц, отменить можно в любой момент." },
  en: { month: "Premium for a month", year: "Premium for a year", desc: "Custom folders, your own photo on a folder, app colours and premium stickers.", renew: " Renews every month, cancel anytime." },
};
const pick = (l) => TEXT[l] || TEXT.en;

const payloadFor = (plan, userId) => `wp1:${plan}:${userId}`;
export function parsePayload(s) {
  const m = typeof s === "string" && s.match(/^wp1:(month|year):([\w-]{1,64})$/);
  return m ? { plan: m[1], userId: m[2] } : null;
}

/** is this checkout ours, for the right sum? (answered within 10 seconds) */
export function checkoutOk(q) {
  const p = q && parsePayload(q.invoice_payload);
  return !!p && q.currency === "XTR" && q.total_amount === STAR_PLANS[p.plan].stars && String(q.from && q.from.id) === p.userId;
}

/** where Premium ends after this payment */
export function untilAfter(cur, plan, pay, now = Date.now()) {
  if (cur && cur.until >= FOREVER) return FOREVER;
  const left = cur && cur.until > now ? cur.until : now;
  if (plan === "month") {
    const exp = Number(pay.subscription_expiration_date) * 1000;
    // the subscription says when it runs out; a day of slack for a late renewal
    return Math.max(left, exp > now ? exp + DAY : now + 31 * DAY);
  }
  return left + STAR_PLANS.year.days * DAY;
}

/** a successful_payment from the bot's webhook: Premium on, logged once */
export async function onStarsPaid(store, msg) {
  const pay = msg.successful_payment;
  const p = parsePayload(pay.invoice_payload);
  if (!p || pay.currency !== "XTR") return false;
  const userId = String(msg.from.id);
  const now = Date.now();
  const until = untilAfter(await store.premiumGrant(userId), p.plan, pay, now);
  const fresh = await store.addSubEvent({
    id: String(pay.telegram_payment_charge_id || `stars-${userId}-${now}`).slice(0, 80),
    at: now,
    userId,
    type: pay.is_recurring && !pay.is_first_recurring ? "RENEWAL" : "INITIAL_PURCHASE",
    product: `tg_stars_${p.plan}`,
    period: "NORMAL",
    price: Math.round(pay.total_amount * STAR_USD * 100) / 100,
    env: "prod",
    conversion: false,
    expires: until,
  });
  if (fresh === false) return true; // Telegram sent it again: already counted
  await store.grantPremium(userId, until, p.plan === "month" ? "Telegram Stars · месяц" : "Telegram Stars · год");
  return true;
}

export function starsRoutes(api, store, tg, token) {
  api.get("/stars/plans", (_req, res) => {
    res.json({ plans: Object.entries(STAR_PLANS).map(([id, p]) => ({ id, stars: p.stars, days: p.days, sub: p.sub })) });
  });
  api.post("/stars/invoice", async (req, res, next) => {
    try {
      if (req.user.native || req.user.id === "demo") return res.status(400).json({ error: "telegram_only" });
      const plan = req.body && req.body.plan;
      const P = STAR_PLANS[plan];
      if (!P) return res.status(400).json({ error: "bad_plan" });
      const L = pick(req.body.lang || req.user.lang);
      const r = await tg(token, "createInvoiceLink", {
        title: L[plan],
        description: L.desc + (P.sub ? L.renew : ""),
        payload: payloadFor(plan, req.user.id),
        currency: "XTR",
        prices: [{ label: L[plan], amount: P.stars }],
        ...(P.sub ? { subscription_period: 30 * 86400 } : {}),
      });
      if (!r || !r.ok) {
        console.error("createInvoiceLink failed", r && r.description);
        return res.status(502).json({ error: "invoice_failed" });
      }
      res.json({ url: r.result });
    } catch (e) { next(e); }
  });
  api.get("/stars/status", async (req, res, next) => {
    try { res.json({ gift: await premiumGift(store, req.user.id) }); } catch (e) { next(e); }
  });
}
