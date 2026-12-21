// «Добірки»: brand collections (server/brands.js). A brand brings a tab of gift
// ideas (categories of products), a banner on Wishes, a free sticker pack and two
// free folder looks. Active brands come with /api/config; admins also get drafts
// (GET /brands) and the admin preview gets whatever the admin page hands over, so a
// brand can be shown as a demo before it goes live. The tab hides while there is
// no brand to show.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { API_URL, api } from "../services/api";
import { ADMIN_PREVIEW } from "./previewFlag";
import { getRemoteConfig, useRemoteConfig } from "./remoteConfig";

type L = { uk?: string; ru?: string; en?: string };
export type BrandCategory = { id: string; kicker: L; title: L; color: string; pics: string[]; tags: ("love" | "friends")[] };
export type BrandProduct = { id: string; cats: string[]; name: L; desc: L; price: number; photo: string; url: string; sticker: string };
export type BrandSkin = { id: string; back: string; front: string; tex: string };
export type Brand = {
  id: string;
  active: boolean;
  name: string;
  logo: string;
  accent: string;
  accentLight: string;
  site: string;
  currency: string;
  icon?: string;
  banner: { on: boolean; text: L; sticker: string };
  categories: BrandCategory[];
  products: BrandProduct[];
  stickers: string[];
  skins: BrandSkin[];
};

/** our own files come as /brands/...; everything else is a full https address */
export const brandAsset = (u: string) => (u && u.startsWith("/") ? API_URL + u : u);
export const lt = (v: L | undefined, lang: string) => (v ? (v as Record<string, string | undefined>)[lang] || v.uk || v.en || v.ru || "" : "");
export const price = (b: Brand, n: number) => `${n.toLocaleString("uk-UA").replace(/\u202f|\u00a0|,/g, " ")} ${b.currency || "₴"}`;

/** a link to the brand's shop that tells them it came from us */
export function buyUrl(b: Brand, p: BrandProduct, medium: "app" | "wishlist") {
  const base = p.url || b.site;
  if (!base) return "";
  try {
    const u = new URL(base);
    u.searchParams.set("utm_source", "wishpool");
    u.searchParams.set("utm_medium", medium);
    u.searchParams.set("utm_campaign", `dobirka_${b.id}`);
    u.searchParams.set("utm_content", p.id);
    return u.toString();
  } catch {
    return base;
  }
}

// admins' copy (drafts included); everyone else just uses /api/config
let fetched: Brand[] | null = null;
let fetchedAt = 0;
const subs = new Set<(b: Brand[] | null) => void>();
export function refreshBrands() {
  if (ADMIN_PREVIEW || !api.configured() || Date.now() - fetchedAt < 60000) return;
  fetchedAt = Date.now();
  api
    .brands()
    .then((r) => {
      fetched = (r.brands || []) as Brand[];
      subs.forEach((cb) => cb(fetched));
    })
    .catch(() => {});
}
let listening = false;

/** The brands to show: drafts for admins and in the admin preview, active ones for everyone else. */
export function useBrands(): Brand[] {
  const cfg = useRemoteConfig();
  const [own, setOwn] = useState(fetched);
  useEffect(() => {
    subs.add(setOwn);
    refreshBrands();
    if (!listening) {
      listening = true;
      AppState.addEventListener("change", (s) => s === "active" && refreshBrands());
    }
    return () => {
      subs.delete(setOwn);
    };
  }, []);
  const list = ADMIN_PREVIEW ? cfg.brands || [] : own && own.length ? own : (cfg.brands || []).filter((b) => b.active);
  return list.filter((b) => b.categories?.length && b.products?.length);
}

/** a brand's folder look by room skin id b_<brand>_<skin> (unknown: the plain folder) */
export function brandSkin(id?: string) {
  const m = id && id.match(/^b_([a-z0-9]+)_([a-z0-9]+)$/);
  if (!m) return undefined;
  const all = [...(fetched || []), ...(getRemoteConfig().brands || [])];
  const s = all.find((b) => b.id === m[1])?.skins?.find((k) => k.id === m[2]);
  return s ? { id, back: { uri: brandAsset(s.back) }, front: { uri: brandAsset(s.front) }, tex: s.tex ? { uri: brandAsset(s.tex) } : null, brand: all.find((b) => b.id === m[1])! } : undefined;
}

// events for the brand's report: a random id per phone (guests too), batched
export type BrandEvent = "banner_view" | "banner_tap" | "banner_close" | "open" | "shuffle" | "category_open" | "product_open" | "add_to_wishlist" | "buy_click" | "sticker_used" | "folder_skin_applied";
let who: string | null = null;
let queue: { n: BrandEvent; b: string; p?: string; s?: string }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
async function deviceId() {
  if (who) return who;
  try {
    who = await AsyncStorage.getItem("wp_dev_id");
    if (!who) {
      who = "d" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      await AsyncStorage.setItem("wp_dev_id", who);
    }
  } catch {
    who = who || "d" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  return who;
}
export function brandEv(n: BrandEvent, b: string, p?: string, s?: string) {
  if (ADMIN_PREVIEW || !api.configured()) return;
  queue.push({ n, b, p, s });
  if (timer) return;
  timer = setTimeout(async () => {
    const events = queue.slice(0, 40);
    queue = [];
    timer = null;
    const id = await deviceId();
    fetch(API_URL + "/api/brand/ev", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ who: id, events }) }).catch(() => {});
  }, 1500);
}

// the price filter of the open category, shared with the price sheet (app/ideas/price.tsx)
export type PriceRange = { min: number | null; max: number | null };
let range: PriceRange = { min: null, max: null };
const rangeSubs = new Set<(r: PriceRange) => void>();
export const getPriceRange = () => range;
export function setPriceRange(r: PriceRange) {
  range = r;
  rangeSubs.forEach((cb) => cb(r));
}
export function usePriceRange(): PriceRange {
  const [r, setR] = useState(range);
  useEffect(() => {
    rangeSubs.add(setR);
    return () => {
      rangeSubs.delete(setR);
    };
  }, []);
  return r;
}
export const inRange = (n: number, r: PriceRange) => (r.min == null || n >= r.min) && (r.max == null || n <= r.max);
/** the quick price chips: under 300, under 500, from 500 */
export const PRICE_CHIPS: { key: string; r: PriceRange }[] = [
  { key: "u300", r: { min: null, max: 300 } },
  { key: "u500", r: { min: null, max: 500 } },
  { key: "f500", r: { min: 500, max: null } },
];
export const findBrand = (list: Brand[], id?: string) => list.find((b) => b.id === id);

/** the stickers a brand pack holds, by name (for counting brand_sticker_used) */
export function brandOfSticker(list: Brand[], emoji?: string) {
  const n = emoji && emoji.startsWith("stk:") ? emoji.slice(4) : "";
  return n ? list.find((b) => b.stickers?.includes(n)) : undefined;
}
