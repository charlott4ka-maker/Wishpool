// "What to gift?": gift ideas from Cloudflare Workers AI (the star on Wishes).
//   POST /api/ai/ideas { mode: "friend" | "me", friendId?, about?, budget?, lang, history?: [{ role: "user" | "ai", text }], seen?: [title] }
//     -> { reply, question, ideas: [{ title, price, why, query }], set: { title, items: [{ title, price }], total } | null,
//          chips: [string], left, rid }   left: free tries left, null = unlimited
//     A chat: with too little to go on it asks one question (question: true, no ideas,
//     no try spent); with a budget it adds a set that fits it.
//     errors: { error, rid }: premium, day_cap, about_required, not_found,
//     ai_off / ai_config (our keys), ai_quota (Cloudflare's free allowance),
//     ai_timeout, ai_network, ai_provider, ai_invalid
// Two modes: ideas for a friend (their wishes shared into rooms we are both in,
// plus a few words about them) or more ideas for my own wishlist.
// Three tries a month (the last 30 days) free for everyone, then Premium, checked here and never taken
// from the app's word: RevenueCat's webhook events (sub_events), admin gifts and
// Stars (premium_grants), admins. A try is counted only when ideas came back,
// so a Cloudflare hiccup never eats one. A daily cap (day_cap) is ours; an
// exhausted free Cloudflare allowance is a different error (ai_quota).
// Env on Vercel: CF_AI_ACCOUNT_ID, CF_AI_TOKEN (a Workers AI Read/Write token).

import { premiumGift } from "./premium.js";
import { previewLink } from "./preview.js";

export const AI_FREE = 3; // a month (the last 30 days), her call 2026-12-22
const MONTH = 30 * 86400000;
const DAY_CAP = 25;
const ASK_CAP = 40; // clarifying questions a day (they spend no free try)
// Models compared on uk/ru/en asks (2026-12-22): gpt-oss-120b gives the most
// concrete ideas in the most natural Ukrainian, ~8s and ~37 neurons a call (the
// free 10k a day is ~270 calls); Mistral Small is the spare (~4s, ~20 neurons,
// plainer). Llama 3.3 invented words in Ukrainian; Gemma 3 and Qwen3 are gone.
// No response_format: Cloudflare's JSON mode made models answer {"ideas":[]},
// so the prompt asks for JSON and parseIdeas digs it out of whatever comes back.
const MODELS = [
  { id: "@cf/openai/gpt-oss-120b", timeout: 22000 },
  { id: "@cf/mistralai/mistral-small-3.1-24b-instruct", timeout: 12000 },
];
const LANGS = { uk: "Ukrainian", ru: "Russian", en: "English" };
// what the free version answers to a Premium ask (a link, "add this to my list", "what do you think of…")
const LOCKED = {
  uk: "Створювати бажання, читати посилання й оцінювати подарунки вміє Premium. У безкоштовній версії я підбираю ідеї подарунків.",
  ru: "Создавать желания, читать ссылки и оценивать подарки умеет Premium. В бесплатной версии я подбираю идеи подарков.",
  en: "Making wishes, reading links and rating gifts come with Premium. The free version picks gift ideas.",
};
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
    ? { instructions: messages[0].content, input: messages.slice(1).map((m, i) => (i === 0 ? m.content : `${m.role === "assistant" ? "Assistant" : "User"}: ${m.content}`)).join("\n\n"), reasoning: { effort: "low" } }
    : { messages, max_tokens: 1200, temperature: 0.7 };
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

/** an answer from the first model that gives a usable one; the spare on a provider error or a bad answer */
async function runModels(messages, rid) {
  let last = fail("ai_provider");
  for (const m of MODELS) {
    try {
      const a = parseAnswer(await callModel(m, messages, rid));
      if (a.ideas.length || a.set || a.wish || (a.reply && a.question)) return a;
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

/** the model's chat answer: a reply, maybe a question, ideas, a gift set, quick replies */
export function parseAnswer(text) {
  let data = null;
  try { data = JSON.parse(text); } catch {
    const m = String(text).match(/\{[\s\S]*\}/);
    if (m) try { data = JSON.parse(m[0]); } catch {}
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { reply: "", question: false, ideas: parseIdeas(text), set: null, chips: [] };
  const ideas = parseIdeas(JSON.stringify({ ideas: Array.isArray(data.ideas) ? data.ideas : [] }));
  let set = null;
  const st = data.set;
  if (st && Array.isArray(st.items)) {
    const items = st.items.map((x) => ({ title: clean(x && x.title, 60), price: clean(x && x.price, 30) })).filter((x) => x.title).slice(0, 4);
    if (items.length >= 2) set = { title: clean(st.title, 60), items, total: clean(st.total, 30) };
  }
  const chips = (Array.isArray(data.chips) ? data.chips : []).map((c) => clean(c, 32)).filter(Boolean).slice(0, 4);
  const w = data.wish && typeof data.wish === "object" ? { title: clean(data.wish.title, 70), price: clean(data.wish.price, 30), note: clean(data.wish.note, 160) } : null;
  const action = ["wish", "review"].includes(data.action) && w && w.title ? data.action : null;
  // the prompt bans dashes, the model still slips one in now and then
  const nodash = (x) => x.replace(/\s*[—–]\s*/g, ", ");
  ideas.forEach((x) => { x.title = nodash(x.title); x.why = nodash(x.why); });
  if (w) { w.title = nodash(w.title); w.note = nodash(w.note); }
  return { action, wish: action ? w : null, reply: nodash(clean(data.reply, 600)), question: !!data.question && !ideas.length && !set, ideas, set, chips };
}

/** the chat: who it is for, what we know, the talk so far -> one JSON answer */
function chatPrompt({ lang, mode, name, wishes, history, seen, link }) {
  const L = LANGS[lang] || LANGS.en;
  const sys = [
    "You are a warm, sharp gift adviser chatting inside a wishlist app. You talk like a thoughtful friend, briefly.",
    `Write only in ${L}, natural everyday language, no invented words, no literal translations. No dashes (— or –) anywhere, use commas. No markdown, no asterisks.`,
    "NEVER invent facts about the person. Use only their wishlist and what the user said. If you assume something, say so ('якщо вона любить…' / 'если она любит…' / 'if she likes…').",
    "Talk to the user informally (ти / ты / you). Ask at most ONE clarifying question in the whole chat: if you already asked one, or the user already said what the person is into, or there is a wishlist, suggest now. If you know too little to suggest well (no wishlist and only a name or relation, or a vague ask), do NOT suggest yet: ask ONE short, friendly question that helps most (what they are into first, then the occasion or budget), set question true, and give 3 or 4 chips that are ready answers to that question (e.g. for interests: beauty, books, sport, home), never instructions.",
    "Otherwise suggest up to 4 ideas from DIFFERENT kinds (for example one practical, one for a hobby, one experience or event, one small fun or personal thing), never four of the same sort. Concrete buyable things, not categories, never brands or named product lines, never something already on their list, never anything in the 'already suggested' list.",
    "When the user gives a budget, also make a 'set': 2 to 4 things that go well together and fit the budget in total, with a title and the total. Ideas then fit the budget too.",
    "Prices are realistic current shop prices as a short range with the currency sign, e.g. '500-900 ₴'. Use the currency the user named; otherwise hryvnias (₴) for Ukrainian and Russian, dollars ($) for English.",
    "reply: 1 or 2 short sentences in your own words for this moment (react to what they said), and when useful end with a short question that narrows the choice. chips: 2 to 4 short next steps or answers the user might tap (e.g. cheaper, collect a set, something unusual, an experience instead of a thing), in the user's language, each under 25 characters.",
    "Two more things you can do, both about the USER'S OWN wishlist: (1) action 'wish': when they ask you to add or create something for their own list ('add headphones to my wishlist', 'make a wish for a yellow raincoat', or a link they want on their list), give a wish draft (a short clear title, a price if known, a one-line note with what matters: size, colour, model), no ideas, and a reply saying it is ready to add. (2) action 'review': when they ask what you think of a gift, or send a link without saying what to do, give an honest, kind opinion in the reply (3 or 4 short sentences: who it suits, one real plus, one thing to check, whether the price looks fair), plus a wish draft of it so they can save it, no ideas. Otherwise action is 'ideas' (or a question as above).",
    'Reply with JSON only: {"action":"ideas","wish":null or {"title":"...","price":"...","note":"..."},"reply":"...","question":false,"ideas":[{"title":"2 to 5 words","price":"range","why":"one short sentence why it fits, only from known facts","query":"what to type into a shop search"}],"set":{"title":"...","items":[{"title":"...","price":"..."}],"total":"..."} or null,"chips":["..."]}',
  ].join(" ");
  const who = mode === "me"
    ? "The user wants ideas for their OWN wishlist. Talk to them directly and informally (ты / ти / you), and never guess their gender (no gendered verb forms or adjectives about them)."
    : `The user is choosing a gift for ${name || "someone"}.`;
  const facts = [
    who,
    wishes.length ? `${mode === "me" ? "Their" : "This person's"} wishlist: ${wishes.join("; ")}.` : "There is no wishlist to go on.",
    seen.length ? `Already suggested (do not repeat): ${seen.join("; ")}.` : "",
    link ? (link.title ? `The user's last message has a shop link. The page says: "${link.title}"${link.price ? `, price ${link.price}` : ""}.` : "The user's last message has a link, but the page could not be read: say so kindly and ask what it is.") : "",
  ].filter(Boolean).join("\n");
  const msgs = [{ role: "system", content: sys }, { role: "user", content: facts }];
  for (const h of history) msgs.push({ role: h.role === "ai" ? "assistant" : "user", content: h.text });
  return msgs;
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
      // the chat so far (the app sends the last turns) and what was already suggested
      const history = (Array.isArray(b.history) ? b.history : []).slice(-10).map((h) => ({ role: h && h.role === "ai" ? "ai" : "user", text: clean(h && h.text, 400) })).filter((h) => h.text);
      const seenTitles = (Array.isArray(b.seen) ? b.seen : []).map((x) => clean(x, 60)).filter(Boolean).slice(-25);

      const now = Date.now();
      const unlimited = await hasPremium(store, isAdmin, me, now);
      const [used, today, asks] = await Promise.all([store.countEvents(me, "ai_ideas", now - MONTH), store.countEvents(me, "ai_ideas", now - 86400000), store.countEvents(me, "ai_ask", now - 86400000)]);
      if (!unlimited && used >= AI_FREE) return res.status(402).json({ error: "premium", left: 0, rid });
      if (today >= DAY_CAP || asks >= ASK_CAP) return res.status(429).json({ error: "day_cap", rid });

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
      if (mode === "friend" && !b.friendId && !about && !history.length) return res.status(400).json({ error: "about_required", rid });

      // a shop link in the last message: reading it, adding it and an opinion on it are Premium
      const lastUser = [...history].reverse().find((h) => h.role === "user");
      const url = lastUser && (lastUser.text.match(/https?:\/\/\S+/) || [])[0];
      const locked = () => res.json({ reply: LOCKED[lang] || LOCKED.en, locked: true, action: null, wish: null, question: false, ideas: [], set: null, chips: [], left: Math.max(0, AI_FREE - used), rid });
      if (url && !unlimited) return locked();
      let link = null;
      if (url) {
        link = await previewLink(url).catch((e) => (console.error(`ai ${rid} link ${e.message}`), { title: "" }));
      }

      // older apps send about/budget only: turn them into the first user line
      if (!history.length) history.push({ role: "user", text: [about, budget && `Budget: ${budget}`].filter(Boolean).join(". ") || (mode === "me" ? "Ideas for me" : `Gift ideas for ${name || "them"}`) });
      const a = await runModels(chatPrompt({ lang, mode, name, wishes, history, seen: seenTitles, link }), rid);
      // making a wish and an opinion on a gift are Premium; the free version only picks gifts
      if (a.action && !unlimited) return locked();
      if (a.wish && link) Object.assign(a.wish, { image: link.image || null, url: link.url || url, price: a.wish.price || link.price || "" });
      // a try is spent only when ideas came back; a clarifying question is free (capped per day)
      const gave = a.ideas.length > 0 || !!a.set || !!a.action;
      await store.logEvents(me, gave ? ["ai_ideas", a.action ? "ai_" + a.action : mode === "me" ? "ai_ideas_me" : "ai_ideas_friend"] : ["ai_ask"], now);
      res.json({ ...a, left: unlimited ? null : Math.max(0, AI_FREE - used - (gave ? 1 : 0)), rid });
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
      res.json({ left: unlimited ? null : Math.max(0, AI_FREE - (await store.countEvents(me, "ai_ideas", Date.now() - MONTH))) });
    } catch (e) { next(e); }
  });
}
