// Wishpool backend client for the native app. Same endpoints as the Telegram
// Mini App (web/src/App.jsx), but authenticated with a session token
// (Authorization: Bearer) instead of Telegram initData.
//
// Native sign-in (server/native-auth.js):
//   POST /api/auth/apple           { identityToken, fullName?, nonce } -> { token, user }
//   POST /api/auth/email/start     { email, lang }                     -> { ok }
//   POST /api/auth/email/verify    { email, code }                     -> { token, user }

import type { AppState, Member, NewWish, Room, Wish } from "../types";
import { tgInitData } from "../lib/telegram";

export const SITE_URL = "https://wishpool.clickbrickk.com";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || SITE_URL).replace(/\/+$/, "");

let token: string | null = null;
export function setAuthToken(t: string | null) {
  token = t;
}

export type SupportMsg = { id: string; author: "user" | "admin"; text: string; at: number };

export class ApiError extends Error {
  constructor(message: string, public status = 0, public net = false) {
    super(message);
  }
}

// The server hands out its own photos as site-relative paths ("/p/…" from the
// bucket, "/api/img/…" still in the database): fine for the Mini App on the
// same site, but here they need the site in front. They lose it again on the
// way back, so the server still recognises its own photos when a wish is edited.
const OWN_PHOTO = /^\/(p|api\/img)\/\S+$/;
function mapStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === "string") return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, fn)]));
  return v;
}
export const absolutePhotos = <T,>(v: T): T => mapStrings(v, (s) => (OWN_PHOTO.test(s) ? API_URL + s : s)) as T;
export const relativePhotos = (v: unknown) => mapStrings(v, (s) => (s.startsWith(API_URL + "/") && OWN_PHOTO.test(s.slice(API_URL.length)) ? s.slice(API_URL.length) : s));

async function req<T>(method: string, path: string, body?: unknown, opts: { timeout?: number; auth?: boolean } = {}): Promise<T> {
  if (!API_URL) throw new ApiError("no_api_url", 0, true);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tgInitData) headers["X-Init-Data"] = tgInitData; // the Telegram Mini App: Telegram signs us in
  else if (token && opts.auth !== false) headers.Authorization = "Bearer " + token;
  // Without a timeout a request made in airplane mode can hang forever.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeout || (method === "GET" ? 10000 : 30000));
  let res: Response;
  try {
    res = await fetch(API_URL + "/api" + path, { method, headers, body: body ? JSON.stringify(relativePhotos(body)) : undefined, signal: ctl.signal });
  } catch {
    throw new ApiError("network", 0, true);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let e: { error?: string } = {};
    try {
      e = await res.json();
    } catch {}
    throw new ApiError(e.error || "http_" + res.status, res.status);
  }
  return absolutePhotos(await res.json()) as T;
}

// The server names you "You" in member lists (the Mini App's wording); here
// your own avatar shows your real name, photo and colour, the same as on the
// profile. /state brings them; room lists use the last copy.
type Self = { name?: string; photo?: string | null; color?: string };
let self: Self | null = null;
type MemberLike = { you?: boolean; name: string; photo?: string | null; color: string };
export function withSelf<T extends MemberLike>(list: T[] | undefined): T[] | undefined {
  if (!list || !self) return list;
  const me = self;
  return list.map((m) => (m.you ? { ...m, name: me.name || m.name, photo: me.photo ?? m.photo, color: me.color || m.color } : m));
}

export type AuthUser = { id: string; name: string; photo?: string | null; color?: string; email?: string | null };
export type AuthResponse = { token: string; user: AuthUser };

export type FriendsData = {
  friends: Member[];
  requests: { user: Member; at: number }[];
  outgoing: string[];
  roomInvites: { room: { id: string; name: string; emoji: string; tint: string; type: string; memberCount: number }; inviter: Member | null; at: number }[];
  roomAdd: "invite" | "instant";
};
// waiting / exclusions come only to the room's owner
export type AiIdea = { title: string; price: string; why: string; query: string };
export type AiSet = { title: string; items: { title: string; price: string }[]; total: string };
export type AiWish = { title: string; price: string; note: string; image?: string | null; url?: string };
export type AiAnswer = { reply: string; question: boolean; ideas: AiIdea[]; set: AiSet | null; chips: string[]; left: number | null; action?: "wish" | "review" | null; wish?: AiWish | null; locked?: boolean };

export type DrawData = { drawn: boolean; budget?: string | null; target: Member | null; wishes?: Wish[]; waiting?: number; exclusions?: [string, string][] };

export const api = {
  configured: () => !!API_URL,
  state: async () => {
    const s = await req<AppState & { me?: unknown }>("GET", "/state");
    if (s.me && typeof s.me === "object") self = s.me as Self;
    return { ...s, rooms: (s.rooms || []).map((r) => ({ ...r, members: withSelf(r.members) || r.members })) };
  },
  // Premium for Telegram Stars (the Mini App only, server/stars.js)
  aiIdeas: (b: { mode: "friend" | "me"; friendId?: string; about?: string; budget?: string; lang: string; history?: { role: "user" | "ai"; text: string }[]; seen?: string[] }) =>
    req<AiAnswer>("POST", "/ai/ideas", b, { timeout: 50000 }),
  aiLeft: () => req<{ left: number | null }>("GET", "/ai/left"),
  starsPlans: () => req<{ plans: { id: "month" | "year"; stars: number; days: number; sub: boolean }[] }>("GET", "/stars/plans"),
  starsInvoice: (plan: string, lang: string) => req<{ url: string }>("POST", "/stars/invoice", { plan, lang }),
  starsStatus: () => req<{ gift: { until: number; forever: boolean; stars?: boolean } | null }>("GET", "/stars/status"),
  createWish: (w: NewWish) => req<{ wish?: Wish }>("POST", "/wishes", w),
  updateWish: (id: string, w: Partial<NewWish>) => req("PATCH", "/wishes/" + id, w),
  deleteWish: (id: string) => req("DELETE", "/wishes/" + id),
  setGifted: (id: string, gifted: boolean) => req("POST", "/wishes/" + id + "/gifted", { gifted }),
  toggleWishRoom: (id: string, roomId: string) => req("POST", "/wishes/" + id + "/room", { roomId }),
  createRoom: (r: Partial<Room>) => req<{ room: { id: string } }>("POST", "/rooms", r),
  updateRoom: (id: string, r: Partial<Room>) => req("PATCH", "/rooms/" + id, r),
  // the room's own photo on the folder: a data URL, or null to take it off
  setRoomCover: (id: string, photo: string | null) => req<{ cover: string }>("POST", "/rooms/" + id + "/cover", { photo }, { timeout: 60000 }),
  leaveRoom: (id: string) => req("POST", "/rooms/" + id + "/leave"),
  deleteRoom: (id: string) => req("DELETE", "/rooms/" + id),
  joinRoom: (id: string, b: { inviterId?: string; asCelebrant?: boolean } = {}) => req<{ room: { id: string } }>("POST", "/rooms/" + id + "/join", b),
  /** What an invite shows before joining: name, sticker, colour, members, is it a surprise. */
  peekRoom: (id: string) =>
    req<{ room: Room & { member: boolean; memberCount: number; hasCelebrant: boolean } }>("GET", "/rooms/" + id + "/peek"),
  room: async (id: string) => {
    const d = await req<any>("GET", "/rooms/" + id);
    return { ...d, members: withSelf(d.members) };
  },
  reserve: (id: string) => req("POST", "/wishes/" + id + "/reserve"),
  unreserve: (id: string) => req("DELETE", "/wishes/" + id + "/reserve"),
  chip: (id: string) => req("POST", "/wishes/" + id + "/chip"),
  unchip: (id: string) => req("DELETE", "/wishes/" + id + "/chip"),
  // slow shops + fallback services on the server: give it longer
  preview: (url: string) =>
    req<{ title: string; price: string; image: string | null; url: string; guess: boolean }>("GET", "/preview?url=" + encodeURIComponent(url), undefined, { timeout: 25000 }),
  // Account deletion (App Store guideline 5.1.1(v)): everything goes at once.
  deleteAccount: () => req("DELETE", "/me"),
  // friends (server/friends.js)
  friends: () => req<FriendsData>("GET", "/friends"),
  friendRequest: (userId: string) => req<{ status: "requested" | "friends" }>("POST", "/friends/request", { userId }),
  acceptFriend: (id: string) => req("POST", "/friends/" + encodeURIComponent(id) + "/accept"),
  declineFriend: (id: string) => req("POST", "/friends/" + encodeURIComponent(id) + "/decline"),
  removeFriend: (id: string) => req("DELETE", "/friends/" + encodeURIComponent(id)),
  friendLink: () => req<{ code: string; url: string }>("GET", "/friends/link"),
  friendByCode: (code: string) => req<{ user: Member; self: boolean; friend: boolean }>("GET", "/friends/code/" + encodeURIComponent(code)),
  addFriendByCode: (code: string) => req<{ user: Member }>("POST", "/friends/code/" + encodeURIComponent(code)),
  setRoomAdd: (value: "invite" | "instant") => req("PUT", "/me/room-add", { value }),
  addToRoom: (roomId: string, userIds: string[]) => req<{ added: string[]; invited: string[] }>("POST", "/rooms/" + roomId + "/add", { userIds }),
  acceptRoomInvite: (roomId: string) => req<{ room: { id: string } }>("POST", "/room-invites/" + roomId + "/accept"),
  declineRoomInvite: (roomId: string) => req("POST", "/room-invites/" + roomId + "/decline"),
  draw: (roomId: string) => req<DrawData>("GET", "/rooms/" + roomId + "/draw"),
  // redraw false on the first run: a double tap can't reshuffle it (409)
  runDraw: (roomId: string, budget: string, redraw: boolean, exclusions: [string, string][]) => req("POST", "/rooms/" + roomId + "/draw", { budget, redraw, exclusions }),
  drawAddLate: (roomId: string) => req<{ ok: boolean; left: number }>("POST", "/rooms/" + roomId + "/draw/add"),
  // App Review account only: refill it with the demo content in this language
  reviewDemo: (lang: string) => req("POST", "/review-demo", { lang }),
  report: (b: { wishId?: string; userId?: string; roomId?: string; reason: string }) => req("POST", "/reports", b),
  block: (userId: string) => req("POST", "/blocks", { userId }),
  // support chat (server/support.js)
  support: () => req<{ messages: SupportMsg[] }>("GET", "/support"),
  sendSupport: (text: string, meta: string) => req<{ message: SupportMsg }>("POST", "/support", { text, meta }),
  // a few picks for the admin page's «Популярное» (app colour, icon, paywall)
  ev: (names: string[]) => req("POST", "/ev", { names }),
  /** «Добірки»: active brands, plus drafts for admins (lib/brands.ts) */
  brands: () => req<{ brands: unknown[] }>("GET", "/brands"),
  /** this phone's push address (server/push.js): set while notifications are on */
  pushToken: (token: string, lang: string) => req("POST", "/push-token", { token, lang }),
  dropPushToken: (token: string) => req("DELETE", "/push-token", { token }),
  unblock: (userId: string) => req("DELETE", "/blocks/" + encodeURIComponent(userId)),
  /** Name / photo from the profile editor (photo: a JPEG data URL, an unchanged https URL, or null). */
  updateMe: (b: { name?: string; photo?: string | null }) => req<{ user: AuthUser }>("PATCH", "/me", b),
  setBirthday: (birthday: string | null) => req("PUT", "/me/birthday", { birthday }),
  signOut: () => req("POST", "/sign-out", {}, { timeout: 5000 }),
  premiumStatus: () => req<{ isPremium: boolean }>("GET", "/me/premium"),

  auth: {
    apple: (b: { identityToken: string; nonce: string; fullName?: string | null; email?: string | null }) =>
      req<AuthResponse>("POST", "/auth/apple", b, { auth: false }),
    emailStart: (email: string, lang: string) => req<{ ok: boolean }>("POST", "/auth/email/start", { email, lang }, { auth: false }),
    emailVerify: (email: string, code: string) => req<AuthResponse>("POST", "/auth/email/verify", { email, code }, { auth: false }),
  },
};
