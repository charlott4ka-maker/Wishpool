// "What to gift?": gift ideas from Cloudflare Workers AI (the star on Wishes).
//   POST /api/ai/ideas { mode: "friend" | "me", friendId?, about?, budget?, lang }
//     -> { ideas: [{ title, price, why, query }], left, rid }   left: free tries left, null = unlimited
//     errors: { error, rid }: premium, day_cap, about_required, not_found,
//     ai_off / ai_config (our keys), ai_quota (Cloudflare's free allowance),
//     ai_timeout, ai_network, ai_provider, ai_invalid
// Two modes: ideas for a friend (their wishes shared into rooms we are both in,
// plus a few words about them) or more ideas for my own wishlist.
// Three tries free for everyone, then Premium, checked here and never taken
// from the app's word: RevenueCat's webhook events (sub_events), admin gifts and
// Stars (premium_grants), admins. A try is counted only when ideas came back,
// so a Cloudflare hiccup never eats one. A daily cap (day_cap) is ours; an
// exhausted free Cloudflare allowance is a different error (ai_quota).
// Env on Vercel: CF_AI_ACCOUNT_ID, CF_AI_TOKEN (a Workers AI Read/Write token).

import { premiumGift } from "./premium.js";

export const AI_FREE = 3;
const DAY_CAP = 25;
// Models compared on uk/ru/en asks (2026-12-22): gpt-oss-120b gives the most
// concrete ideas in the most natural Ukrainian, ~8s and ~37 neurons a call (the
// free 10k a day is ~270 calls); Mistral Small is the spare (~4s, ~20 neurons,
// plainer). Llama 3.3 invented words in Ukrainian; Gemma 3 and Qwen3 are gone.
// No response_format: Cloudflare's JSON mode made models answer {"ideas":[]},
// so the prompt asks for JSON and parseIdeas digs it out of whatever comes back.
const MODELS = [
  { id: "@cf/openai/gpt-oss-120b", timeout: 18000 },
  { id: "@cf/mistralai/mistral-small-3.1-24b-instruct", timeout: 12000 },
];
const LANGS = { uk: "Ukrainian", ru: "Russian", en: "English" };
const clean = (x, n) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
const fail = (code, info = {}) => Object.assign(new Error(code), { code, ...info });

// One model call. Every failure gets its own code and a log line with the
// request id, stage, HTTP status and time (never the prompt or the key), so a
// bad day can be traced instead of guessed at.
async function callModel({ id: model, timeout }, messages, rid) {
  const acc = process.env.CF_AI_ACCOUNT_ID, token = process.env.CF_AI_TOKEN;
  if (!acc || !token) throw fail("ai_off");
  const t0 = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  // gpt-oss takes OpenAI's Responses shape (instructions + input), the rest chat messages
  const oss = model.includes("gpt-oss");
  const body = oss
    ? { instructions: messages[0].content, input: messages[1].content, reasoning: { effort: "low" } }
    : { messages, max_tokens: 900, temperature: 0.7 };
  let r;
  try {
    r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/${model}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch (e) {
    console.error(`ai ${rid} fetch ${model} ${Date.now() - t0}ms ${e.name === "AbortError" ? "timeout" : "network"}`);
    throw fail(e.name === "AbortError" ? "ai_timeout" : "ai_network");
  } finally {
    clearTimeout(timer);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) {
    const msg = JSON.stringify(j.errors || {}).slice(0, 200);
    // 401/403: the token; 429 or "neurons": the free daily allowance ran out
    const code = r.status === 401 || r.status === 403 ? "ai_config" : r.status === 429 || /neuron|quota|limit|capacity/i.test(msg) ? "ai_quota" : "ai_provider";
    console.error(`ai ${rid} provider ${model} http ${r.status} ${code} ${Date.now() - t0}ms ${msg}`);
    throw fail(code);
  }
  const res = j.result || {};
  let text;
  if (oss) {
    // output: [reasoning, message{ content: [{ type: "output_text", text }] }]
    const msg = (Array.isArray(res.output) ? res.output : []).filter((o) => o && o.type === "message").pop();
    text = ((msg && msg.content) || []).filter((c) => c && c.type === "output_text").map((c) => c.text).join("");
  } else {
    const out = res.response;
    text = typeof out === "string" ? out : JSON.stringify(out || {});
  }
  console.log(`ai ${rid} ok ${model} ${Date.now() - t0}ms neurons ${Math.round((res.usage && res.usage.neurons) || 0)}`);
  return text;
}

/** ideas from the first model that gives usable ones; the spare on a provider error or a bad answer */
async function runModels(messages, rid) {
  let last = fail("ai_provider");
  for (const m of MODELS) {
    try {
      const ideas = parseIdeas(await callModel(m, messages, rid));
      if (ideas.length) return ideas;
      console.error(`ai ${rid} parse ${m.id} no ideas`);
      last = fail("ai_invalid");
    } catch (e) {
      last = e;
      if (e.code === "ai_off" || e.code === "ai_config" || e.code === "ai_quota") break; // the spare won't fare better
    }
  }
  throw last;
}

/** the model's answer -> up to 5 clean ideas (it sometimes wraps JSON in prose) */
export function parseIdeas(text) {
  let data = null;
  try { data = JSON.parse(text); } catch {
    const m = String(text).match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (m) try { data = JSON.parse(m[0]); } catch {}
  }
  const list = Array.isArray(data) ? data : data && (data.ideas || data.gifts || Object.values(data).find(Array.isArray));
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => ({ title: clean(x && x.title, 70), price: clean(x && x.price, 30), why: clean(x && (x.why || x.reason), 160), query: clean(x && (x.query || x.title), 80) }))
    .filter((x) => x.title)
    .slice(0, 5);
}

function prompt({ lang, mode, name, wishes, about, budget }) {
  const L = LANGS[lang] || LANGS.en;
  const sys = [
    "You are a warm, practical gift adviser inside a wishlist app.",
    `Answer only in ${L}. No dashes (— or –) anywhere, use commas instead.`,
    "Suggest exactly 5 specific, buyable gift ideas. Each idea is a concrete thing, not a category, never a brand or a named product line, never something already on their list.",
    "Write natural, correct, everyday language, the way a friend would say it; no invented words, no literal translations.",
    "Mix price levels within the budget, with realistic current shop prices. Price is a short range with the currency sign, e.g. '500-900 ₴'. Use the currency of the budget if it names one; otherwise hryvnias (₴) for Ukrainian and Russian, dollars ($) for English.",
    "Each why says something about this person (their list or what you were told), not a generic phrase.",
    'Reply with JSON only, no other text: {"ideas":[{"title":"2 to 5 words","price":"range","why":"one short sentence, why it fits them","query":"what to type into a shop search"}]}',
  ].join(" ");
  const who = mode === "me" ? "The user wants more ideas for their OWN wishlist, things they would enjoy, in the spirit of what they already want. Talk to them directly and informally (ты / ти / you), never about them in the third person, and never guess their gender (no gendered verb forms or adjectives about them)." : `The user is choosing a gift for ${name || "a friend"}.`;
  const lines = [
    who,
    wishes.length ? `${mode === "me" ? "Their" : "This person's"} wishlist: ${wishes.join("; ")}.` : "There is no wishlist to go on.",
    about ? `About them: ${about}.` : "",
    budget ? `Budget: ${budget}.` : "",
  ].filter(Boolean).join("\n");
  return [{ role: "system", content: sys }, { role: "user", content: lines }];
}

const hasPremium = async (store, isAdmin, me, now = Date.now()) =>
  !!(await premiumGift(store, me, now)) || (await store.subUntil(me)) > now || (await isAdmin(me));

export function aiRoutes(api, store, isAdmin) {
  api.post("/ai/ideas", async (req, res, next) => {
    const rid = Math.random().toString(36).slice(2, 10);
    try {
      const me = req.user.id;
      if (me === "demo") return res.status(401).json({ error: "sign_in", rid });
      const b = req.body || {};
      const mode = b.mode === "me" ? "me" : "friend";
      const lang = LANGS[b.lang] ? b.lang : "en";
      const about = clean(b.about, 200), budget = clean(b.budget, 40);

      const now = Date.now();
      const unlimited = await hasPremium(store, isAdmin, me, now);
      const [used, today] = await Promise.all([store.countEvents(me, "ai_ideas"), store.countEvents(me, "ai_ideas", now - 86400000)]);
      if (!unlimited && used >= AI_FREE) return res.status(402).json({ error: "premium", left: 0, rid });
      if (today >= DAY_CAP) return res.status(429).json({ error: "day_cap", rid });

      let name = "", wishes = [];
      if (mode === "me") {
        wishes = (await store.userWishes(me)).filter((w) => !w.giftedAt).slice(0, 30).map((w) => clean(w.title, 60)).filter(Boolean);
      } else if (b.friendId) {
        const fid = String(b.friendId);
        // only what this person shares into rooms we are both in
        const [mine, theirs] = await Promise.all([store.userRoomIds(me), store.userRoomIds(fid)]);
        const common = mine.filter((r) => theirs.includes(r));
        if (!common.length && !(await store.isFriend(me, fid))) return res.status(404).json({ error: "not_found", rid });
        const u = await store.getUser(fid);
        name = clean(u && u.name, 40);
        const seen = new Set();
        for (const r of common.slice(0, 10)) for (const w of await store.wishesSharedTo(fid, r)) if (!seen.has(w.id)) { seen.add(w.id); wishes.push(clean(w.title, 60)); }
        wishes = wishes.filter(Boolean).slice(0, 30);
      }
      if (mode === "friend" && !b.friendId && !about) return res.status(400).json({ error: "about_required", rid });

      const ideas = await runModels(prompt({ lang, mode, name, wishes, about, budget }), rid);
      await store.logEvents(me, ["ai_ideas", mode === "me" ? "ai_ideas_me" : "ai_ideas_friend"], now);
      res.json({ ideas, left: unlimited ? null : Math.max(0, AI_FREE - used - 1), rid });
    } catch (e) {
      if (e.code) return res.status(e.code === "ai_off" || e.code === "ai_config" || e.code === "ai_quota" ? 503 : 502).json({ error: e.code, rid });
      console.error(`ai ${rid} server ${e.message}`);
      next(e);
    }
  });

  // how many free tries are left (the sheet shows it before the first ask)
  api.get("/ai/left", async (req, res, next) => {
    try {
      const me = req.user.id;
      if (me === "demo") return res.json({ left: AI_FREE });
      const unlimited = await hasPremium(store, isAdmin, me);
      res.json({ left: unlimited ? null : Math.max(0, AI_FREE - (await store.countEvents(me, "ai_ideas"))) });
    } catch (e) { next(e); }
  });
}
