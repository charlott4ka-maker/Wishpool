// Postgres-backed store. Works with any Postgres (Neon / Supabase free tiers).
// `q(sql, params)` is injected: a node-postgres pool.query in prod, pglite in tests.
import { colorFor, mapWish, mapRoom } from "./util.js";

export function createPgStore(q) {
  return {
    async init() {
      await q(`CREATE TABLE IF NOT EXISTS users(id text primary key, name text, color text)`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS photo text`);
      await q(`CREATE TABLE IF NOT EXISTS rooms(id text primary key, name text, type text, emoji text, tint text, owner_id text, created_at bigint)`);
      await q(`CREATE TABLE IF NOT EXISTS members(room_id text, user_id text, primary key(room_id,user_id))`);
      await q(`CREATE TABLE IF NOT EXISTS wishes(id text primary key, owner_id text, emoji text, image text, link text, title text, price text, created_at bigint)`);
      await q(`ALTER TABLE wishes ADD COLUMN IF NOT EXISTS images text`);
      await q(`CREATE TABLE IF NOT EXISTS wish_rooms(wish_id text, room_id text, primary key(wish_id,room_id))`);
      await q(`CREATE TABLE IF NOT EXISTS reservations(wish_id text primary key, gifter_id text)`);
      await q(`CREATE TABLE IF NOT EXISTS draws(room_id text primary key, assignments jsonb, budget text, at bigint)`);
      await q(`ALTER TABLE draws ADD COLUMN IF NOT EXISTS exclusions jsonb`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday text`);
      await q(`CREATE TABLE IF NOT EXISTS notices(key text primary key, at bigint)`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS event_title text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS event_date text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS bday_mode text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS celebrant_name text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS celebrant_id text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS sticker_pos text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS skin text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS cover text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS charms text`);
      await q(`ALTER TABLE rooms ADD COLUMN IF NOT EXISTS tag text`);
      await q(`ALTER TABLE wishes ADD COLUMN IF NOT EXISTS room_only text`);
      await q(`ALTER TABLE wishes ADD COLUMN IF NOT EXISTS note text`);
      await q(`ALTER TABLE wishes ADD COLUMN IF NOT EXISTS gifted_at bigint`);
      await q(`CREATE TABLE IF NOT EXISTS chips(wish_id text, user_id text, at bigint, primary key(wish_id,user_id))`);
      await q(`CREATE TABLE IF NOT EXISTS reminders(room_id text, day text, kind text, primary key(room_id,day,kind))`);
      await q(`CREATE TABLE IF NOT EXISTS invites(room_id text, inviter_id text, invitee_id text, at bigint, primary key(room_id, invitee_id))`);
      // analytics: when people first/last opened the app, and a plain event log
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS first_seen bigint`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen bigint`);
      await q(`CREATE TABLE IF NOT EXISTS events(at bigint, user_id text, name text)`);
      await q(`CREATE INDEX IF NOT EXISTS events_at ON events(at)`);
      await q(`CREATE INDEX IF NOT EXISTS events_user_name ON events(user_id, name)`);
      // iOS app accounts: Apple ID / e-mail -> user, session tokens (hashed), e-mail codes
      await q(`CREATE TABLE IF NOT EXISTS identities(provider text, subject text, user_id text, primary key(provider,subject))`);
      await q(`CREATE TABLE IF NOT EXISTS sessions(token_hash text primary key, user_id text, created_at bigint)`);
      await q(`CREATE TABLE IF NOT EXISTS email_codes(email text primary key, code_hash text, expires bigint, attempts int)`);
      // what the admin page changes without a new app build: texts, banners, stickers
      await q(`CREATE TABLE IF NOT EXISTS app_config(key text primary key, value text, updated_at bigint)`);
      // moderation: who blocked whom (their wishes disappear from your rooms) and reports
      await q(`CREATE TABLE IF NOT EXISTS blocks(user_id text, blocked_id text, created_at bigint, primary key(user_id, blocked_id))`);
      await q(`CREATE TABLE IF NOT EXISTS reports(id text primary key, reporter_id text, user_id text, wish_id text, room_id text, reason text, created_at bigint)`);
      // friends: both directions stored; requests wait for the other side; a personal
      // link adds a friend at once; room invites wait when someone adds you to a room
      await q(`CREATE TABLE IF NOT EXISTS friends(user_id text, friend_id text, created_at bigint, primary key(user_id, friend_id))`);
      await q(`CREATE TABLE IF NOT EXISTS friend_requests(from_id text, to_id text, created_at bigint, primary key(from_id, to_id))`);
      await q(`CREATE TABLE IF NOT EXISTS friend_codes(code text primary key, user_id text unique)`);
      // push addresses of the iPhone app (server/push.js), one per phone
      await q(`CREATE TABLE IF NOT EXISTS push_tokens(token text primary key, user_id text, lang text, at bigint)`);
      await q(`CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens(user_id)`);
      await q(`CREATE TABLE IF NOT EXISTS room_invites(room_id text, user_id text, inviter_id text, created_at bigint, primary key(room_id, user_id))`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS room_add text`);
      // Premium: gifts from the admin page, and RevenueCat's webhook events (server/premium.js)
      await q(`CREATE TABLE IF NOT EXISTS premium_grants(user_id text primary key, until bigint, note text, created_at bigint)`);
      await q(`CREATE TABLE IF NOT EXISTS sub_events(id text primary key, at bigint, user_id text, type text, product text, period text, price double precision, env text, conversion boolean, expires bigint)`);
      await q(`CREATE INDEX IF NOT EXISTS sub_events_at ON sub_events(at)`);
      // what the store kept on that purchase (0..1 each), as RevenueCat sent it
      await q(`ALTER TABLE sub_events ADD COLUMN IF NOT EXISTS commission double precision`);
      await q(`ALTER TABLE sub_events ADD COLUMN IF NOT EXISTS tax double precision`);
      await q(`CREATE TABLE IF NOT EXISTS broadcast_sent(campaign text, user_id text, at bigint, PRIMARY KEY(campaign, user_id))`);
      // website visits (server/site.js)
      await q(`CREATE TABLE IF NOT EXISTS site_events(at bigint, vid text, kind text, page text, ref text, lang text, dev text, x real, y real, el text, w int)`);
      await q(`CREATE INDEX IF NOT EXISTS site_events_at ON site_events(at)`);
      // brand collections («Добірки», server/brands.js): what people do with each brand
      await q(`CREATE TABLE IF NOT EXISTS brand_events(at bigint, who text, brand text, name text, product text, src text)`);
      await q(`CREATE INDEX IF NOT EXISTS brand_events_at ON brand_events(brand, at)`);
      // support: a chat per person (server/support.js)
      await q(`CREATE TABLE IF NOT EXISTS support_msgs(id text primary key, user_id text, author text, text text, at bigint)`);
      await q(`CREATE INDEX IF NOT EXISTS support_msgs_user ON support_msgs(user_id, at)`);
      await q(`CREATE TABLE IF NOT EXISTS support_threads(user_id text primary key, status text, last_at bigint, user_read bigint, admin_read bigint, meta text)`);
    },
    async premiumGrant(id) { const { rows } = await q(`SELECT until,note,created_at FROM premium_grants WHERE user_id=$1`, [id]); return rows[0] ? { until: Number(rows[0].until), note: rows[0].note, at: Number(rows[0].created_at) } : null; },
    async grantPremium(id, until, note) { await q(`INSERT INTO premium_grants(user_id,until,note,created_at) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET until=EXCLUDED.until, note=EXCLUDED.note, created_at=EXCLUDED.created_at`, [id, until, note, Date.now()]); },
    async dropGrant(id) { await q(`DELETE FROM premium_grants WHERE user_id=$1`, [id]); },
    async listGrants() {
      const { rows } = await q(`SELECT g.user_id,g.until,g.note,g.created_at,u.name FROM premium_grants g LEFT JOIN users u ON u.id=g.user_id ORDER BY g.created_at DESC LIMIT 300`);
      return rows.map(r => ({ userId: r.user_id, name: r.name, until: Number(r.until), note: r.note || "", at: Number(r.created_at) }));
    },
    // bot broadcasts (server/broadcast.js): Telegram people only (numeric ids), in id order
    async tgUsersAfter(after, limit) { const { rows } = await q(`SELECT id, lang FROM users WHERE id ~ '^[0-9]+$' AND id > $1 ORDER BY id LIMIT $2`, [after, limit]); return rows; },
    async tgUserCount() { const { rows } = await q(`SELECT count(*)::int AS n FROM users WHERE id ~ '^[0-9]+$'`); return rows[0].n; },
    async siteLog(rows) {
      const cols = ["at", "vid", "kind", "page", "ref", "lang", "dev", "x", "y", "el", "w"], vals = [], ph = [];
      rows.forEach((r, i) => { ph.push("(" + cols.map((_, j) => "$" + (i * cols.length + j + 1)).join(",") + ")"); cols.forEach((c) => vals.push(r[c] ?? null)); });
      await q(`INSERT INTO site_events(${cols.join(",")}) VALUES ${ph.join(",")}`, vals);
      if (Math.random() < 0.01) await q(`DELETE FROM site_events WHERE at < $1`, [Date.now() - 400 * 86400000]);
    },
    async brandLog(rows) {
      const cols = ["at", "who", "brand", "name", "product", "src"], vals = [], ph = [];
      rows.forEach((r, i) => { ph.push("(" + cols.map((_, j) => "$" + (i * cols.length + j + 1)).join(",") + ")"); cols.forEach((c) => vals.push(r[c] ?? null)); });
      await q(`INSERT INTO brand_events(${cols.join(",")}) VALUES ${ph.join(",")}`, vals);
    },
    async brandRows(brand, since, until) { const { rows } = await q(`SELECT at::float8 AS at, who, brand, name, product, src FROM brand_events WHERE brand=$1 AND at >= $2 AND at < $3 ORDER BY at LIMIT 300000`, [brand, since, until]); return rows; },
    async siteRows(since) { const { rows } = await q(`SELECT at::float8 AS at, vid, kind, page, ref, lang, dev, x, y, el, w FROM site_events WHERE at >= $1 ORDER BY at LIMIT 300000`, [since]); return rows; },
    async broadcastMark(campaign, userId) { const { rows } = await q(`INSERT INTO broadcast_sent(campaign,user_id,at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id`, [campaign, userId, Date.now()]); return rows.length > 0; },
    async subUntil(userId) { const { rows } = await q(`SELECT max(expires) m FROM sub_events WHERE user_id=$1 AND type = ANY($2)`, [userId, ["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION", "NON_RENEWING_PURCHASE"]]); return Number(rows[0].m) || 0; },
    async addSubEvent(e) { const { rows } = await q(`INSERT INTO sub_events(id,at,user_id,type,product,period,price,env,conversion,expires,commission,tax) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(id) DO NOTHING RETURNING id`, [e.id, e.at, e.userId, e.type, e.product, e.period, e.price, e.env, e.conversion, e.expires, e.commission == null ? null : e.commission, e.tax == null ? null : e.tax]); return rows.length > 0; },
    async subEvents(since) {
      const { rows } = await q(`SELECT * FROM sub_events WHERE at>=$1 ORDER BY at`, [since]);
      return rows.map(r => ({ id: r.id, at: Number(r.at), userId: r.user_id, type: r.type, product: r.product, period: r.period, price: Number(r.price) || 0, env: r.env, conversion: !!r.conversion, expires: r.expires == null ? null : Number(r.expires), commission: r.commission == null ? null : Number(r.commission), tax: r.tax == null ? null : Number(r.tax) }));
    },
    // the admin page's funnel: of the people who came since `since`, how many got how far
    async funnel(since) {
      const { rows } = await q(`SELECT count(*) n,
        count(*) FILTER (WHERE EXISTS(SELECT 1 FROM wishes w WHERE w.owner_id=u.id)) wish,
        count(*) FILTER (WHERE EXISTS(SELECT 1 FROM members m WHERE m.user_id=u.id)) room,
        count(*) FILTER (WHERE EXISTS(SELECT 1 FROM members m WHERE m.user_id=u.id AND (SELECT count(*) FROM members m2 WHERE m2.room_id=m.room_id) > 1)) friends,
        count(*) FILTER (WHERE EXISTS(SELECT 1 FROM reservations r WHERE r.gifter_id=u.id) OR EXISTS(SELECT 1 FROM chips c WHERE c.user_id=u.id)) gift,
        count(*) FILTER (WHERE u.last_seen - u.first_seen >= 604800000) week
        FROM users u WHERE u.id <> 'admin-panel' AND COALESCE(u.first_seen,0) >= $1`, [since]);
      const r = rows[0];
      return Object.fromEntries(["n", "wish", "room", "friends", "gift", "week"].map(k => [k, Number(r[k]) || 0]));
    },
    // how many of the people who came in the period came back on day 1 / 7 / 30,
    // which platform they came from, and how far they get towards paying
    async growth(since, now) {
      const D = 86400000;
      const one = async (sql, p = []) => Number((await q(sql, p)).rows[0].n) || 0;
      // a cohort can only be measured once it is old enough: someone who arrived
      // yesterday cannot have come back on day 7 yet
      const back = async (d) => {
        const cut = now - d * D;
        const base = await one(`SELECT count(*) n FROM users u WHERE u.id <> 'admin-panel' AND COALESCE(u.first_seen,0) >= $1 AND u.first_seen <= $2`, [since, cut]);
        const came = await one(`SELECT count(*) n FROM users u WHERE u.id <> 'admin-panel' AND COALESCE(u.first_seen,0) >= $1 AND u.first_seen <= $2
          AND EXISTS(SELECT 1 FROM events e WHERE e.user_id = u.id AND e.at >= u.first_seen + ${d * D})`, [since, cut]);
        return { day: d, of: base, back: came };
      };
      const [d1, d7, d30, ios, tg, pwOpen, pwTap, bought] = await Promise.all([
        back(1), back(7), back(30),
        // the iPhone app signs in (Apple ID or e-mail); everyone else is Telegram
        one(`SELECT count(*) n FROM users u WHERE u.id <> 'admin-panel' AND COALESCE(u.first_seen,0) >= $1 AND EXISTS(SELECT 1 FROM identities i WHERE i.user_id = u.id)`, [since]),
        one(`SELECT count(*) n FROM users u WHERE u.id <> 'admin-panel' AND COALESCE(u.first_seen,0) >= $1 AND NOT EXISTS(SELECT 1 FROM identities i WHERE i.user_id = u.id)`, [since]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE (name LIKE 'paywall\\_open%' OR name = 'paywall_onboarding') AND at >= $1`, [since]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE name LIKE 'paywall\\_buy\\_%' AND at >= $1`, [since]),
        one(`SELECT count(DISTINCT user_id) n FROM sub_events WHERE env = 'prod' AND type = 'INITIAL_PURCHASE' AND at >= $1`, [since]),
      ]);
      return { retention: [d1, d7, d30], platform: { ios, tg }, paywall: { open: pwOpen, tap: pwTap, bought } };
    },
    // what people pick: stickers, folders, colours (made since `since`), app colour and icon (events)
    async popular(since) {
      const top = async (sql) => (await q(sql, [since])).rows.map(r => ({ id: r.id, n: Number(r.n) }));
      const [wishStickers, roomStickers, folders, colors, picks, actions] = await Promise.all([
        top(`SELECT emoji id, count(*) n FROM wishes WHERE emoji LIKE 'stk:%' AND created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 40`),
        top(`SELECT emoji id, count(*) n FROM rooms WHERE emoji LIKE 'stk:%' AND created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 40`),
        top(`SELECT skin id, count(*) n FROM rooms WHERE skin IS NOT NULL AND skin <> '' AND created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 40`),
        top(`SELECT lower(tint) id, count(*) n FROM rooms WHERE tint IS NOT NULL AND tint <> '' AND created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 20`),
        q(`SELECT name id, count(DISTINCT user_id) n FROM events WHERE (name LIKE 'accent\\_%' OR name LIKE 'icon\\_%' OR name LIKE 'paywall\\_%' OR name LIKE 'open\\_%') AND at >= $1 GROUP BY 1 ORDER BY 2 DESC`, [since]),
        // everything else people did in the period (AI included), how often and how many people
        q(`SELECT name, count(*) n, count(DISTINCT user_id) u FROM events WHERE NOT (name LIKE 'accent\\_%' OR name LIKE 'icon\\_%' OR name LIKE 'paywall\\_%' OR name LIKE 'open\\_%') AND at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 60`, [since]),
      ]);
      return { wishStickers, roomStickers, folders, colors, picks: picks.rows.map(r => ({ id: r.id, n: Number(r.n) })), actions: actions.rows.map(r => ({ name: r.name, n: Number(r.n), users: Number(r.u) })) };
    },
    async addSupportMsg(m, meta) {
      await q(`INSERT INTO support_msgs(id,user_id,author,text,at) VALUES($1,$2,$3,$4,$5)`, [m.id, m.userId, m.author, m.text, m.at]);
      const mine = m.author === "user";
      await q(`INSERT INTO support_threads(user_id,status,last_at,user_read,admin_read,meta) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(user_id) DO UPDATE SET status=CASE WHEN $7 THEN 'open' ELSE support_threads.status END, last_at=EXCLUDED.last_at,
        user_read=CASE WHEN $7 THEN EXCLUDED.user_read ELSE support_threads.user_read END, admin_read=CASE WHEN $7 THEN support_threads.admin_read ELSE EXCLUDED.admin_read END,
        meta=COALESCE(EXCLUDED.meta, support_threads.meta)`, [m.userId, "open", m.at, mine ? m.at : 0, mine ? 0 : m.at, meta || null, mine]);
    },
    async userLang(id) { const { rows } = await q(`SELECT lang FROM users WHERE id=$1`, [id]); return rows[0]?.lang || null; },
    async supportMsgs(userId) { const { rows } = await q(`SELECT id,author,text,at FROM support_msgs WHERE user_id=$1 ORDER BY at`, [userId]); return rows.map(r => ({ ...r, at: Number(r.at) })); },
    async supportThread(userId) { const { rows } = await q(`SELECT * FROM support_threads WHERE user_id=$1`, [userId]); const r = rows[0]; return r ? { userId: r.user_id, status: r.status, lastAt: Number(r.last_at), userRead: Number(r.user_read) || 0, adminRead: Number(r.admin_read) || 0, meta: r.meta || "" } : null; },
    async markSupport(userId, who, at) { await q(who === "user" ? `UPDATE support_threads SET user_read=$2 WHERE user_id=$1` : `UPDATE support_threads SET admin_read=$2 WHERE user_id=$1`, [userId, at]); },
    async setSupportStatus(userId, status) { await q(`UPDATE support_threads SET status=$2 WHERE user_id=$1`, [userId, status]); },
    async supportUnread(userId) { const { rows } = await q(`SELECT count(*) n FROM support_msgs m JOIN support_threads t ON t.user_id=m.user_id WHERE m.user_id=$1 AND m.author='admin' AND m.at > COALESCE(t.user_read,0)`, [userId]); return Number(rows[0].n) || 0; },
    async supportThreads() {
      const { rows } = await q(`SELECT t.*, u.name, (SELECT text FROM support_msgs m WHERE m.user_id=t.user_id ORDER BY at DESC LIMIT 1) last_text,
        (SELECT count(*) FROM support_msgs m WHERE m.user_id=t.user_id AND m.author='user' AND m.at > COALESCE(t.admin_read,0)) unread
        FROM support_threads t LEFT JOIN users u ON u.id=t.user_id ORDER BY t.last_at DESC LIMIT 300`);
      return rows.map(r => ({ userId: r.user_id, name: r.name, status: r.status, lastAt: Number(r.last_at), lastText: r.last_text || "", unread: Number(r.unread) || 0 }));
    },
    async usersByIds(ids) { if (!ids.length) return []; const { rows } = await q(`SELECT id,name FROM users WHERE id = ANY($1)`, [ids]); return rows; },
    // the admin page's search: a name part, an e-mail part or an exact id
    async searchUsers(part) {
      const { rows } = await q(`SELECT u.id,u.name,u.last_seen,(SELECT string_agg(subject, ', ') FROM identities i WHERE i.user_id=u.id AND i.provider='email') AS email
        FROM users u WHERE u.id=$2 OR u.name ILIKE $1 OR EXISTS(SELECT 1 FROM identities i WHERE i.user_id=u.id AND i.provider='email' AND i.subject ILIKE $1)
        ORDER BY u.last_seen DESC NULLS LAST LIMIT 20`, ["%" + part + "%", part]);
      return rows.map(r => ({ id: r.id, name: r.name, email: r.email || "", lastSeen: r.last_seen == null ? null : Number(r.last_seen) }));
    },
    // the day in numbers for the daily bot report (server/daily-report.js)
    async dayReport(since) {
      const one = async (sql, p = []) => Number((await q(sql, p)).rows[0].n) || 0;
      const [newUsers, newIos, active, wishes, rooms, reserved, ai] = await Promise.all([
        one(`SELECT count(*) n FROM users WHERE first_seen >= $1 AND id <> 'admin-panel'`, [since]),
        one(`SELECT count(DISTINCT u.id) n FROM users u JOIN identities i ON i.user_id = u.id WHERE u.first_seen >= $1`, [since]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE at >= $1`, [since]),
        one(`SELECT count(*) n FROM wishes WHERE room_only IS NULL AND created_at >= $1`, [since]),
        one(`SELECT count(*) n FROM rooms WHERE created_at >= $1`, [since]),
        one(`SELECT count(*) n FROM events WHERE name = 's_take' AND at >= $1`, [since]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE name = 'ai_star' AND at >= $1`, [since]),
      ]);
      return { newUsers, newIos, active, wishes, rooms, reserved, ai };
    },
    async getConfig() { const { rows } = await q(`SELECT key,value FROM app_config`); return Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.value)])); },
    async setConfig(key, value) { await q(`INSERT INTO app_config(key,value,updated_at) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at`, [key, JSON.stringify(value), Date.now()]); },
    async friendIds(me) { const { rows } = await q(`SELECT friend_id FROM friends WHERE user_id=$1 ORDER BY created_at DESC`, [me]); return rows.map(r => r.friend_id); },
    async isFriend(a, b) { const { rows } = await q(`SELECT 1 FROM friends WHERE user_id=$1 AND friend_id=$2`, [a, b]); return rows.length > 0; },
    async addFriends(a, b) {
      const now = Date.now();
      await q(`INSERT INTO friends(user_id,friend_id,created_at) VALUES($1,$2,$3),($2,$1,$3) ON CONFLICT DO NOTHING`, [a, b, now]);
      await q(`DELETE FROM friend_requests WHERE (from_id=$1 AND to_id=$2) OR (from_id=$2 AND to_id=$1)`, [a, b]);
    },
    async removeFriends(a, b) { await q(`DELETE FROM friends WHERE (user_id=$1 AND friend_id=$2) OR (user_id=$2 AND friend_id=$1)`, [a, b]); },
    async addFriendRequest(from, to) { await q(`INSERT INTO friend_requests(from_id,to_id,created_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [from, to, Date.now()]); },
    async hasFriendRequest(from, to) { const { rows } = await q(`SELECT 1 FROM friend_requests WHERE from_id=$1 AND to_id=$2`, [from, to]); return rows.length > 0; },
    async dropFriendRequest(from, to) { await q(`DELETE FROM friend_requests WHERE from_id=$1 AND to_id=$2`, [from, to]); },
    async incomingRequests(me) { const { rows } = await q(`SELECT from_id, created_at FROM friend_requests WHERE to_id=$1 ORDER BY created_at DESC`, [me]); return rows.map(r => ({ from: r.from_id, at: Number(r.created_at) })); },
    async outgoingRequests(me) { const { rows } = await q(`SELECT to_id FROM friend_requests WHERE from_id=$1`, [me]); return rows.map(r => r.to_id); },
    async friendCode(me) { const { rows } = await q(`SELECT code FROM friend_codes WHERE user_id=$1`, [me]); return rows[0] ? rows[0].code : null; },
    async setFriendCode(me, code) { await q(`INSERT INTO friend_codes(code,user_id) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING`, [code, me]); },
    async friendCodeUser(code) { const { rows } = await q(`SELECT user_id FROM friend_codes WHERE code=$1`, [code]); return rows[0] ? rows[0].user_id : null; },
    async roomAddPolicy(id) { const { rows } = await q(`SELECT room_add FROM users WHERE id=$1`, [id]); return (rows[0] && rows[0].room_add) || "invite"; },
    async setRoomAddPolicy(id, v) { await q(`UPDATE users SET room_add=$2 WHERE id=$1`, [id, v]); },
    async addRoomInvite(roomId, userId, inviterId) { await q(`INSERT INTO room_invites(room_id,user_id,inviter_id,created_at) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [roomId, userId, inviterId, Date.now()]); },
    async roomInvitesFor(me) { const { rows } = await q(`SELECT room_id, inviter_id, created_at FROM room_invites WHERE user_id=$1 ORDER BY created_at DESC`, [me]); return rows.map(r => ({ roomId: r.room_id, inviterId: r.inviter_id, at: Number(r.created_at) })); },
    async hasRoomInvite(roomId, me) { const { rows } = await q(`SELECT 1 FROM room_invites WHERE room_id=$1 AND user_id=$2`, [roomId, me]); return rows.length > 0; },
    async dropRoomInvite(roomId, me) { await q(`DELETE FROM room_invites WHERE room_id=$1 AND user_id=$2`, [roomId, me]); },
    async blockedIds(me) { const { rows } = await q(`SELECT blocked_id FROM blocks WHERE user_id=$1`, [me]); return rows.map(r => r.blocked_id); },
    async block(me, id) { await q(`INSERT INTO blocks(user_id,blocked_id,created_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [me, id, Date.now()]); },
    async unblock(me, id) { await q(`DELETE FROM blocks WHERE user_id=$1 AND blocked_id=$2`, [me, id]); },
    async addReport(r) { await q(`INSERT INTO reports(id,reporter_id,user_id,wish_id,room_id,reason,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, [r.id, r.reporterId, r.userId, r.wishId, r.roomId, r.reason, r.createdAt]); },
    async listReports() { const { rows } = await q(`SELECT * FROM reports ORDER BY created_at DESC LIMIT 200`); return rows.map(r => ({ id: r.id, reporterId: r.reporter_id, userId: r.user_id, wishId: r.wish_id, roomId: r.room_id, reason: r.reason, createdAt: Number(r.created_at) })); },
    async dropReport(id) { await q(`DELETE FROM reports WHERE id=$1`, [id]); },
    async userEmails(id) { const { rows } = await q(`SELECT subject FROM identities WHERE user_id=$1 AND provider='email'`, [id]); return rows.map(r => r.subject); },
    async identityUser(provider, subject) { const { rows } = await q(`SELECT user_id FROM identities WHERE provider=$1 AND subject=$2`, [provider, subject]); return rows[0] ? rows[0].user_id : null; },
    async addIdentity(provider, subject, userId) { await q(`INSERT INTO identities(provider,subject,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [provider, subject, userId]); },
    async createSession(hash, userId) { await q(`INSERT INTO sessions(token_hash,user_id,created_at) VALUES($1,$2,$3)`, [hash, userId, Date.now()]); },
    async sessionUser(hash) { const { rows } = await q(`SELECT u.id,u.name,u.color,u.photo,u.lang FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1`, [hash]); return rows[0] || null; },
    async dropSession(hash) { await q(`DELETE FROM sessions WHERE token_hash=$1`, [hash]); },
    async saveEmailCode(email, codeHash, expires) { await q(`INSERT INTO email_codes(email,code_hash,expires,attempts) VALUES($1,$2,$3,0) ON CONFLICT(email) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires=EXCLUDED.expires, attempts=0`, [email, codeHash, expires]); },
    async getEmailCode(email) { const { rows } = await q(`SELECT code_hash,expires,attempts FROM email_codes WHERE email=$1`, [email]); return rows[0] ? { codeHash: rows[0].code_hash, expires: Number(rows[0].expires), attempts: Number(rows[0].attempts) } : null; },
    async bumpEmailCode(email) { await q(`UPDATE email_codes SET attempts=attempts+1 WHERE email=$1`, [email]); },
    async dropEmailCode(email) { await q(`DELETE FROM email_codes WHERE email=$1`, [email]); },
    async updateProfile(id, { name, photo }) { await q(`UPDATE users SET name=COALESCE($2,name), photo=CASE WHEN $3 THEN $4 ELSE photo END WHERE id=$1`, [id, name ?? null, photo !== undefined, photo ?? null]); },
    // Account deletion: rooms they own go to another member (or away, when they
    // were alone), everything else of theirs is removed. Returns photo URLs to drop.
    async deleteUser(id) {
      const { rows: owned } = await q(`SELECT id FROM rooms WHERE owner_id=$1`, [id]);
      for (const { id: rid } of owned) {
        const { rows: next } = await q(`SELECT user_id FROM members WHERE room_id=$1 AND user_id<>$2 LIMIT 1`, [rid, id]);
        if (next[0]) await q(`UPDATE rooms SET owner_id=$2 WHERE id=$1`, [rid, next[0].user_id]);
        else await this.deleteRoom(rid);
      }
      await q(`UPDATE rooms SET celebrant_id=NULL WHERE celebrant_id=$1`, [id]);
      await q(`DELETE FROM blocks WHERE user_id=$1 OR blocked_id=$1`, [id]);
      await q(`DELETE FROM friends WHERE user_id=$1 OR friend_id=$1`, [id]);
      await q(`DELETE FROM friend_requests WHERE from_id=$1 OR to_id=$1`, [id]);
      await q(`DELETE FROM friend_codes WHERE user_id=$1`, [id]);
      await q(`DELETE FROM premium_grants WHERE user_id=$1`, [id]);
      await q(`DELETE FROM support_msgs WHERE user_id=$1`, [id]);
      await q(`DELETE FROM support_threads WHERE user_id=$1`, [id]);
      await q(`DELETE FROM room_invites WHERE user_id=$1 OR inviter_id=$1`, [id]);
      const { rows: ws } = await q(`SELECT * FROM wishes WHERE owner_id=$1`, [id]);
      const photos = ws.map(mapWish).flatMap(w => w.images && w.images.length ? w.images : [w.image]).filter(Boolean);
      await q(`DELETE FROM wish_rooms WHERE wish_id IN (SELECT id FROM wishes WHERE owner_id=$1)`, [id]);
      await q(`DELETE FROM reservations WHERE wish_id IN (SELECT id FROM wishes WHERE owner_id=$1) OR gifter_id=$1`, [id]);
      await q(`DELETE FROM chips WHERE wish_id IN (SELECT id FROM wishes WHERE owner_id=$1) OR user_id=$1`, [id]);
      await q(`DELETE FROM wishes WHERE owner_id=$1`, [id]);
      await q(`DELETE FROM members WHERE user_id=$1`, [id]);
      await q(`DELETE FROM invites WHERE inviter_id=$1 OR invitee_id=$1`, [id]);
      await q(`DELETE FROM events WHERE user_id=$1`, [id]);
      await q(`DELETE FROM push_tokens WHERE user_id=$1`, [id]);
      await q(`DELETE FROM sessions WHERE user_id=$1`, [id]);
      await q(`DELETE FROM identities WHERE user_id=$1`, [id]);
      const { rows: u } = await q(`SELECT photo FROM users WHERE id=$1`, [id]);
      if (u[0] && u[0].photo) photos.push(u[0].photo);
      await q(`DELETE FROM users WHERE id=$1`, [id]);
      return photos;
    },
    async findUsers(part) { const { rows } = await q(`SELECT id,name,first_seen,last_seen FROM users WHERE name ILIKE $1 ORDER BY last_seen DESC NULLS LAST LIMIT 20`, ["%" + part + "%"]); return rows; },
    async touchUser(id, at) { await q(`UPDATE users SET last_seen=$2, first_seen=COALESCE(first_seen,$2) WHERE id=$1`, [id, at]); },
    async countEvents(userId, name, since = 0) { const { rows } = await q(`SELECT count(*)::int n FROM events WHERE user_id=$1 AND name=$2 AND at>=$3`, [userId, name, since]); return rows[0].n; },
    async logEvents(userId, names, at) {
      if (!names.length) return;
      const vals = names.map((_, i) => `($1,$2,$${i + 3})`).join(",");
      await q(`INSERT INTO events(at,user_id,name) VALUES ${vals}`, [at, userId, ...names]);
    },
    // everything the admin screen shows, in one go
    async analytics(now) {
      // the admin page's own account (server/admin-auth.js) isn't a user
      const D = 86400000, M5 = 5 * 60000;
      const day0 = now - (now % D);
      const one = async (sql, p = []) => Number((await q(sql, p)).rows[0].n) || 0;
      const [online, total, active1, active7, active30, new1, new7, wishes, wishes7, rooms, rooms7, reserved, chips, gifted, invites, ios, reports] = await Promise.all([
        one(`SELECT count(*) n FROM users WHERE last_seen >= $1 AND id <> 'admin-panel'`, [now - M5]),
        one(`SELECT count(*) n FROM users WHERE id <> 'admin-panel'`),
        one(`SELECT count(*) n FROM users WHERE last_seen >= $1 AND id <> 'admin-panel'`, [day0]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE at >= $1`, [now - 7 * D]),
        one(`SELECT count(DISTINCT user_id) n FROM events WHERE at >= $1`, [now - 30 * D]),
        one(`SELECT count(*) n FROM users WHERE first_seen >= $1 AND id <> 'admin-panel'`, [day0]),
        one(`SELECT count(*) n FROM users WHERE first_seen >= $1 AND id <> 'admin-panel'`, [now - 7 * D]),
        one(`SELECT count(*) n FROM wishes WHERE room_only IS NULL`),
        one(`SELECT count(*) n FROM wishes WHERE room_only IS NULL AND created_at >= $1`, [now - 7 * D]),
        one(`SELECT count(*) n FROM rooms`),
        one(`SELECT count(*) n FROM rooms WHERE created_at >= $1`, [now - 7 * D]),
        one(`SELECT count(*) n FROM reservations`),
        one(`SELECT count(DISTINCT wish_id) n FROM chips`),
        one(`SELECT count(*) n FROM wishes WHERE gifted_at IS NOT NULL`),
        one(`SELECT count(*) n FROM invites`),
        // iPhone app accounts (Apple ID / e-mail sign-in); everyone else came through Telegram
        one(`SELECT count(DISTINCT user_id) n FROM identities`),
        one(`SELECT count(*) n FROM reports`),
      ]);
      const since = day0 - 13 * D;
      const [act, fresh, clicks] = await Promise.all([
        q(`SELECT (at - at % ${D}) d, count(DISTINCT user_id) n FROM events WHERE at >= $1 GROUP BY 1`, [since]),
        q(`SELECT (first_seen - first_seen % ${D}) d, count(*) n FROM users WHERE first_seen >= $1 AND id <> 'admin-panel' GROUP BY 1`, [since]),
        q(`SELECT name, count(*) n, count(DISTINCT user_id) u FROM events WHERE at >= $1 GROUP BY name ORDER BY n DESC LIMIT 40`, [now - 7 * D]),
      ]);
      const byDay = (rows) => Object.fromEntries(rows.map(r => [Number(r.d), Number(r.n)]));
      const a = byDay(act.rows), f = byDay(fresh.rows);
      const days = Array.from({ length: 14 }, (_, i) => { const d = since + i * D; return { day: new Date(d).toISOString().slice(0, 10), active: a[d] || 0, new: f[d] || 0 }; });
      return {
        online, total, active1, active7, active30, new1, new7,
        wishes, wishes7, rooms, rooms7, reserved, chips, gifted, invites, ios, reports,
        days, clicks: clicks.rows.map(r => ({ name: r.name, n: Number(r.n), users: Number(r.u) })),
      };
    },
    async ensureUser(u) {
      // name and photo are refreshed on every visit (photo goes null if the user hides it)
      const { rows } = await q(`INSERT INTO users(id,name,color,photo,lang) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name, photo=EXCLUDED.photo, lang=COALESCE(EXCLUDED.lang, users.lang) RETURNING id,name,color,photo`, [u.id, u.name, colorFor(u.id), u.photo || null, u.lang || null]);
      return rows[0];
    },
    async getUser(id) { const { rows } = await q(`SELECT id,name,color,photo,birthday FROM users WHERE id=$1`, [id]); return rows[0] || null; },
    // someone who writes to the bot before ever opening the app; never overwrites a known profile
    async ensureBotUser(u) { await q(`INSERT INTO users(id,name,color,photo,lang) VALUES($1,$2,$3,NULL,$4) ON CONFLICT(id) DO NOTHING`, [u.id, u.name, colorFor(u.id), u.lang || null]); },
    async setBirthday(id, b) { await q(`UPDATE users SET birthday=$2 WHERE id=$1`, [id, b || null]); },
    // birthdays falling on MM-DD (stored as YYYY-MM-DD)
    async usersWithBirthday(mmdd) { const { rows } = await q(`SELECT id,name FROM users WHERE substr(birthday,6,5)=$1`, [mmdd]); return rows; },
    // true at most once per `gapMs` for the same key (bot notifications must not spam)
    async setPushToken(userId, token, lang) { await q(`INSERT INTO push_tokens(token,user_id,lang,at) VALUES($1,$2,$3,$4) ON CONFLICT(token) DO UPDATE SET user_id=EXCLUDED.user_id, lang=COALESCE(EXCLUDED.lang, push_tokens.lang), at=EXCLUDED.at`, [token, userId, lang, Date.now()]); },
    async dropPushToken(token, userId) { await q(userId ? `DELETE FROM push_tokens WHERE token=$1 AND user_id=$2` : `DELETE FROM push_tokens WHERE token=$1`, userId ? [token, userId] : [token]); },
    async pushTokens(userId) { const { rows } = await q(`SELECT t.token, COALESCE(t.lang, u.lang) lang FROM push_tokens t LEFT JOIN users u ON u.id=t.user_id WHERE t.user_id=$1`, [userId]); return rows; },
    async noticeOnce(key, gapMs) {
      const now = Date.now();
      const { rows } = await q(`INSERT INTO notices(key,at) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET at=EXCLUDED.at WHERE notices.at < $3 RETURNING key`, [key, now, now - gapMs]);
      return rows.length > 0;
    },
    async isMember(roomId, userId) { const { rows } = await q(`SELECT 1 FROM members WHERE room_id=$1 AND user_id=$2`, [roomId, userId]); return rows.length > 0; },
    async roomMembers(roomId) { const { rows } = await q(`SELECT u.id,u.name,u.color,u.photo FROM members m JOIN users u ON u.id=m.user_id WHERE m.room_id=$1`, [roomId]); return rows; },
    async userRoomIds(userId) { const { rows } = await q(`SELECT room_id FROM members WHERE user_id=$1`, [userId]); return rows.map(r => r.room_id); },
    async getRoom(id) { const { rows } = await q(`SELECT * FROM rooms WHERE id=$1`, [id]); return mapRoom(rows[0]); },
    async createRoom(r) { await q(`INSERT INTO rooms(id,name,type,emoji,tint,owner_id,created_at,event_title,event_date,bday_mode,celebrant_name,celebrant_id,sticker_pos,skin) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, [r.id, r.name, r.type, r.emoji, r.tint, r.ownerId, r.createdAt, r.eventTitle || "", r.eventDate || "", r.bdayMode || "", r.celebrantName || "", r.celebrantId || null, r.stickerPos || "", r.skin || ""]); },
    async setRoomDecor(id, charms, tag) { await q(`UPDATE rooms SET charms=$2, tag=$3 WHERE id=$1`, [id, JSON.stringify(charms || []), tag || ""]); },
    async setRoomCover(id, cover) { await q(`UPDATE rooms SET cover=$2 WHERE id=$1`, [id, cover || null]); },
    async setCelebrant(roomId, userId) { await q(`UPDATE rooms SET celebrant_id=$2 WHERE id=$1`, [roomId, userId || null]); },
    async setCelebrantName(roomId, name) { await q(`UPDATE rooms SET celebrant_name=$2 WHERE id=$1`, [roomId, name || ""]); },
    async roomIdeas(roomId) { const { rows } = await q(`SELECT * FROM wishes WHERE room_only=$1 ORDER BY created_at DESC`, [roomId]); return rows.map(mapWish); },
    async updateRoom(id, { name, emoji, tint, eventTitle, eventDate, stickerPos, skin }) { await q(`UPDATE rooms SET name=COALESCE($2,name), emoji=COALESCE($3,emoji), tint=COALESCE($4,tint), event_title=COALESCE($5,event_title), event_date=COALESCE($6,event_date), sticker_pos=COALESCE($7,sticker_pos), skin=COALESCE($8,skin) WHERE id=$1`, [id, name ?? null, emoji ?? null, tint ?? null, eventTitle ?? null, eventDate ?? null, stickerPos ?? null, skin ?? null]); },
    async roomsWithEventOn(day) { const { rows } = await q(`SELECT * FROM rooms WHERE event_date=$1`, [day]); return rows.map(mapRoom); },
    async markReminder(roomId, day, kind) { const { rows } = await q(`INSERT INTO reminders(room_id,day,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING room_id`, [roomId, day, kind]); return rows.length > 0; },
    async userLang(id) { const { rows } = await q(`SELECT lang FROM users WHERE id=$1`, [id]); return rows[0] ? rows[0].lang : null; },
    async chips(wishId) { const { rows } = await q(`SELECT user_id FROM chips WHERE wish_id=$1 ORDER BY at`, [wishId]); return rows.map(r => r.user_id); },
    async addChip(wishId, userId) { await q(`INSERT INTO chips(wish_id,user_id,at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [wishId, userId, Date.now()]); },
    async removeChip(wishId, userId) { await q(`DELETE FROM chips WHERE wish_id=$1 AND user_id=$2`, [wishId, userId]); },
    async addMember(roomId, userId) { await q(`INSERT INTO members(room_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [roomId, userId]); },
    async getWish(id) { const { rows } = await q(`SELECT * FROM wishes WHERE id=$1`, [id]); return mapWish(rows[0]); },
    async createWish(w) { await q(`INSERT INTO wishes(id,owner_id,emoji,image,images,link,title,price,created_at,room_only,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [w.id, w.ownerId, w.emoji, w.image, JSON.stringify(w.images || []), w.link, w.title, w.price, w.createdAt, w.roomOnly || null, w.note || ""]); },
    async updateWish(id, w) { await q(`UPDATE wishes SET emoji=$2, image=$3, images=$4, link=$5, title=$6, price=$7, note=$8 WHERE id=$1`, [id, w.emoji, w.image, JSON.stringify(w.images || []), w.link, w.title, w.price, w.note || ""]); },
    async setGifted(id, at) { await q(`UPDATE wishes SET gifted_at=$2 WHERE id=$1`, [id, at]); },
    async wishesWithInlineImages(limit) { const { rows } = await q(`SELECT * FROM wishes WHERE images LIKE '%data:image/%' OR image LIKE 'data:image/%' LIMIT $1`, [limit]); return rows.map(mapWish); },
    async setWishImages(id, images) { await q(`UPDATE wishes SET images=$2, image=$3 WHERE id=$1`, [id, JSON.stringify(images), images[0] || null]); },
    async deleteWish(id) { await q(`DELETE FROM wishes WHERE id=$1`, [id]); await q(`DELETE FROM wish_rooms WHERE wish_id=$1`, [id]); await q(`DELETE FROM reservations WHERE wish_id=$1`, [id]); await q(`DELETE FROM chips WHERE wish_id=$1`, [id]); },
    // the newest wishes with a photo shared in a room by its members (the folder's photos)
    async roomPhotoWishes(roomId, limit = 8) {
      const { rows } = await q(`SELECT w.* FROM wish_rooms wr JOIN wishes w ON w.id=wr.wish_id JOIN members m ON m.room_id=wr.room_id AND m.user_id=w.owner_id
        WHERE wr.room_id=$1 AND w.gifted_at IS NULL AND (w.image IS NOT NULL OR (w.images IS NOT NULL AND w.images <> '[]')) ORDER BY w.created_at DESC LIMIT $2`, [roomId, limit]);
      return rows.map(mapWish);
    },
    async wishRoomIds(wishId) { const { rows } = await q(`SELECT room_id FROM wish_rooms WHERE wish_id=$1`, [wishId]); return rows.map(r => r.room_id); },
    async toggleWishRoom(wishId, roomId) {
      const { rows } = await q(`SELECT 1 FROM wish_rooms WHERE wish_id=$1 AND room_id=$2`, [wishId, roomId]);
      if (rows.length) await q(`DELETE FROM wish_rooms WHERE wish_id=$1 AND room_id=$2`, [wishId, roomId]);
      else await q(`INSERT INTO wish_rooms(wish_id,room_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [wishId, roomId]);
      return this.wishRoomIds(wishId);
    },
    async addWishRoom(wishId, roomId) { await q(`INSERT INTO wish_rooms(wish_id,room_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [wishId, roomId]); },
    // room-only gift ideas (birthday rooms) never show up in anyone's pool
    async userWishes(userId) { const { rows } = await q(`SELECT * FROM wishes WHERE owner_id=$1 AND room_only IS NULL ORDER BY created_at DESC`, [userId]); return rows.map(mapWish); },
    async wishesSharedTo(userId, roomId) { const { rows } = await q(`SELECT w.* FROM wishes w JOIN wish_rooms wr ON wr.wish_id=w.id WHERE w.owner_id=$1 AND wr.room_id=$2 AND w.room_only IS NULL AND w.gifted_at IS NULL`, [userId, roomId]); return rows.map(mapWish); },
    async giftsByMe(userId) {
      const { rows } = await q(`SELECT w.*, u.name AS owner_name, u.color AS owner_color, u.photo AS owner_photo FROM wishes w
        JOIN users u ON u.id = w.owner_id
        WHERE w.id IN (SELECT wish_id FROM reservations WHERE gifter_id=$1 UNION SELECT wish_id FROM chips WHERE user_id=$1)
        ORDER BY w.created_at DESC`, [userId]);
      return rows.map(r => ({ wish: mapWish(r), owner: { id: r.owner_id, name: r.owner_name, color: r.owner_color, photo: r.owner_photo } }));
    },
    async getReservation(wishId) { const { rows } = await q(`SELECT gifter_id FROM reservations WHERE wish_id=$1`, [wishId]); return rows[0] ? rows[0].gifter_id : null; },
    async setReservation(wishId, gifterId) { await q(`INSERT INTO reservations(wish_id,gifter_id) VALUES($1,$2) ON CONFLICT(wish_id) DO UPDATE SET gifter_id=EXCLUDED.gifter_id`, [wishId, gifterId]); },
    async clearReservation(wishId, gifterId) { await q(`DELETE FROM reservations WHERE wish_id=$1 AND gifter_id=$2`, [wishId, gifterId]); },
    async setDraw(roomId, assignments, budget, exclusions = [], at = Date.now()) { await q(`INSERT INTO draws(room_id,assignments,budget,at,exclusions) VALUES($1,$2::jsonb,$3,$4,$5::jsonb) ON CONFLICT(room_id) DO UPDATE SET assignments=EXCLUDED.assignments, budget=EXCLUDED.budget, at=EXCLUDED.at, exclusions=EXCLUDED.exclusions`, [roomId, JSON.stringify(assignments), budget, at, JSON.stringify(exclusions || [])]); },
    async getDraw(roomId) { const { rows } = await q(`SELECT assignments,budget,at,exclusions FROM draws WHERE room_id=$1`, [roomId]); if (!rows[0]) return null; const j = (v) => (typeof v === "string" ? JSON.parse(v) : v); return { assignments: j(rows[0].assignments), budget: rows[0].budget, at: Number(rows[0].at) || 0, exclusions: j(rows[0].exclusions) || [] }; },
    async removeMember(roomId, userId) { await q(`DELETE FROM members WHERE room_id=$1 AND user_id=$2`, [roomId, userId]); },
    async removeUserSharesInRoom(roomId, userId) { await q(`DELETE FROM wish_rooms WHERE room_id=$1 AND wish_id IN (SELECT id FROM wishes WHERE owner_id=$2)`, [roomId, userId]); },
    async deleteRoom(roomId) {
      await q(`DELETE FROM members WHERE room_id=$1`, [roomId]);
      await q(`DELETE FROM wish_rooms WHERE room_id=$1`, [roomId]);
      await q(`DELETE FROM draws WHERE room_id=$1`, [roomId]);
      await q(`DELETE FROM invites WHERE room_id=$1`, [roomId]);
      await q(`DELETE FROM wishes WHERE room_only=$1`, [roomId]);
      await q(`DELETE FROM rooms WHERE id=$1`, [roomId]);
    },
    async recordInvite(roomId, inviterId, inviteeId) { await q(`INSERT INTO invites(room_id,inviter_id,invitee_id,at) VALUES($1,$2,$3,$4) ON CONFLICT(room_id,invitee_id) DO NOTHING`, [roomId, inviterId, inviteeId, Date.now()]); },
    async listInvites(inviterId) {
      const { rows } = await q(`SELECT i.room_id, i.invitee_id, u.name AS uname, u.color AS ucolor, u.photo AS uphoto, r.name AS rname, r.emoji, r.tint
        FROM invites i JOIN users u ON u.id=i.invitee_id JOIN rooms r ON r.id=i.room_id
        WHERE i.inviter_id=$1 ORDER BY i.at DESC`, [inviterId]);
      return rows;
    },
  };
}
