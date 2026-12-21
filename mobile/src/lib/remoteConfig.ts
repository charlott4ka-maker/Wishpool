// What the admin page (wishpool.clickbrickk.com/admin) sets without a new
// build: text overrides, banners on the Wishes tab, hidden and new stickers.
// Read from GET /api/config on start and whenever the app comes back to the
// front (at most every few minutes); the last copy is kept on the phone so it
// shows at once next time, and a failed request just keeps what we have.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { API_URL } from "../services/api";
import { ADMIN_PREVIEW } from "./previewFlag";

type L = { uk?: string; ru?: string; en?: string };
export type BannerScreens = "wishes" | "rooms" | "both";
export type RemoteBanner = {
  /** which tab: Wishes, Rooms or both (missing: Wishes) */
  screens?: BannerScreens;
  id: string;
  audience: "all" | "signedIn" | "guest";
  text: L;
  color1: string;
  color2: string;
  textColor: string;
  sticker: string;
  action: "none" | "link" | "signin" | "santa" | "brand";
  url: string;
  dismissible: boolean;
  /** schedule: first and last day it shows (YYYY-MM-DD, inclusive); empty = no limit */
  from?: string;
  until?: string;
};
export type NewsItem = {
  id: string;
  audience: "all" | "signedIn" | "guest";
  /** the day it goes out (it waits till then) */
  date: string;
  /** the last day it stays in the list; empty = always */
  until?: string;
  icon: string;
  color: string;
  title: L;
  sub: L;
  image: string;
  blocks: { type: "text" | "list" | "info"; text: L }[];
  button: { label: L; action: "none" | "link" | "santa" | "newRoom" | "newWish" | "signin" | "premium"; url: string };
};
export type RemoteConfig = {
  strings: Record<string, L>;
  banners: RemoteBanner[];
  /** packOrder: the packs' order set on the admin page (others after, as in the app) */
  stickers: { hidden: string[]; extra: { name: string }[]; packOrder?: string[]; /** each pack's sticker order from the admin page */ order?: Record<string, string[]> };
  /** premium folders: order and hidden ones, set on the admin page */
  folders: { order: string[]; hidden: string[] };
  /** seasonal things, switched on the admin page (Banners › Season) */
  season: { newYear: boolean; /** where the built-in Secret Santa banner shows */ santaScreens?: BannerScreens };
  /** feature switches (lib/flags.ts): on/off and the share of people */
  flags?: Record<string, { on: boolean; percent: number }>;
  /** in-app notifications (Profile › bell), made on the admin page */
  news: NewsItem[];
  /** «Добірки»: brand collections (lib/brands.ts); only active ones, drafts reach admins through GET /brands */
  brands?: import("./brands").Brand[];
  /** Admin preview only: show this banner whatever its audience. */
  previewBanner?: string | null;
};

const KEY = "wp_remote_config";
const EVERY = 5 * 60 * 1000;
const EMPTY: RemoteConfig = { strings: {}, banners: [], stickers: { hidden: [], extra: [] }, folders: { order: [], hidden: [] }, season: { newYear: true }, news: [] };

let current: RemoteConfig = EMPTY;
let fetchedAt = 0;
const subs = new Set<(c: RemoteConfig) => void>();
const set = (c: RemoteConfig) => {
  current = c;
  subs.forEach((cb) => cb(c));
};

export const getRemoteConfig = () => current;

/** Is today (the phone's own day) inside a from–until schedule? The admin
 * preview shows everything, so drafts for later can be checked. */
export function onToday(from?: string, until?: string, d = new Date()) {
  if (ADMIN_PREVIEW) return true;
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return !(from && from > today) && !(until && until < today);
}

async function load() {
  fetchedAt = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(API_URL + "/api/config", { signal: ctl.signal });
    if (!r.ok) return;
    const c = { ...EMPTY, ...(await r.json()) } as RemoteConfig;
    set(c);
    AsyncStorage.setItem(KEY, JSON.stringify(c)).catch(() => {});
  } catch {
    // offline: keep the last copy
  } finally {
    clearTimeout(timer);
  }
}

/** The admin page's phone preview hands over its unsaved config. */
export function setPreviewConfig(c: Partial<RemoteConfig>) {
  set({ ...EMPTY, ...c });
}

let started = false;
/** Called once from the root layout. */
export function startRemoteConfig() {
  if (started || ADMIN_PREVIEW) return;
  started = true;
  AsyncStorage.getItem(KEY)
    .then((raw) => raw && fetchedAt === 0 && set({ ...EMPTY, ...JSON.parse(raw) }))
    .catch(() => {})
    .finally(() => load());
  AppState.addEventListener("change", (s) => {
    if (s === "active" && Date.now() - fetchedAt > EVERY) load();
  });
}

export function useRemoteConfig(): RemoteConfig {
  const [c, setC] = useState(current);
  useEffect(() => {
    subs.add(setC);
    setC(current);
    return () => {
      subs.delete(setC);
    };
  }, []);
  return c;
}

/** Where an uploaded sticker lives (the site serves it from the bucket). */
export const remoteStickerUrl = (name: string) => `${API_URL}/stickers/${name}.webp`;
