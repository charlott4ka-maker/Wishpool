// Pieces of «Добірки» (lib/brands.ts): the brand's wordmark, a category card
// for the tab's two-column feed, and a product card (the wish card's look with a
// round "+" on the photo that turns into a check once it's in your wishlist).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { Check, Plus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Brand, brandAsset, BrandCategory, BrandProduct, lt, price } from "../../lib/brands";
import { haptic } from "../../lib/haptics";
import { C } from "../../theme/tokens";
import { Press } from "../Press";
import { Txt } from "../ui";
import { BlurView } from "expo-blur";

/** The brand's wordmark (a white SVG or picture, tinted), or its name in bold. */
export function BrandLogo({ b, height, color = "#fff" }: { b: Brand; height: number; color?: string }) {
  if (!b.logo) return <Txt className="font-m800" style={{ fontSize: height * 0.95, lineHeight: height * 1.15, color, letterSpacing: 0.5 }}>{b.name}</Txt>;
  return <Image source={{ uri: brandAsset(b.logo) }} style={{ height, width: height * 4.45 }} contentFit="contain" contentPosition="left" tintColor={color} />;
}

// the card heights vary a little (like the design), but stay the same for a category
const HEIGHTS = [268, 244, 256, 248, 252, 268, 272, 256, 260, 240];
const heightOf = (id: string) => HEIGHTS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HEIGHTS.length];

/** A bright card colour (NOSKAR's red) toned down to the dark plates the rest use
 *  (ORNER's #2D2649, #193A2D...): mixed into the block colour until its brightest
 *  channel is about theirs. Dark colours pass as they are. */
export function plateColor(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const bg = [0x15, 0x18, 0x1d];
  const top = Math.max(...c);
  if (top <= 80) return hex;
  const a = (72 - 29) / (top - 29);
  return "#" + c.map((v, i) => Math.round(v * a + bg[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
}

export function CategoryCard({ c, lang, onPress }: { c: BrandCategory; lang: string; onPress: () => void }) {
  const pics = c.pics.map(brandAsset);
  return (
    <Press scaleTo={0.97} onPress={() => { haptic("light"); onPress(); }} style={{ height: heightOf(c.id), backgroundColor: plateColor(c.color), borderRadius: 28, paddingTop: 12, paddingBottom: 20, paddingHorizontal: 16, justifyContent: "flex-end", overflow: "hidden" }}>
      <View style={{ flex: 1 }}>
        {pics.length >= 2 ? (
          <>
            <Image source={{ uri: pics[0] }} contentFit="contain" style={{ position: "absolute", left: -16, top: 0, width: 126, height: 104, transform: [{ rotate: "7deg" }] }} />
            <Image source={{ uri: pics[1] }} contentFit="contain" style={{ position: "absolute", right: -12, bottom: 0, width: 126, height: 104, transform: [{ rotate: "-7deg" }] }} />
          </>
        ) : pics.length === 1 ? (
          <Image source={{ uri: pics[0] }} contentFit="contain" style={{ position: "absolute", left: -8, right: -8, top: -8, bottom: 4 }} />
        ) : null}
      </View>
      {/* see-through white, so it reads the same on every card colour (grey sank into red) */}
      <Txt numberOfLines={1} className="mt-1 font-m500 text-[12.5px] leading-[18px] text-white" style={{ opacity: 0.6 }}>{lt(c.kicker, lang)}</Txt>
      <Txt numberOfLines={2} className="mt-1 font-m700 text-[18px] leading-6">{lt(c.title, lang)}</Txt>
    </Press>
  );
}

// what you've added from a brand, kept on the phone so the check stays
const ADDED_KEY = "wp_brand_added";
let added: Set<string> | null = null;
const addedSubs = new Set<() => void>();
export function markAdded(key: string) {
  added = new Set([...(added || []), key]);
  addedSubs.forEach((cb) => cb());
  AsyncStorage.setItem(ADDED_KEY, JSON.stringify([...added])).catch(() => {});
}
export function useAdded() {
  const [, force] = useState(0);
  useEffect(() => {
    const cb = () => force((n) => n + 1);
    addedSubs.add(cb);
    if (!added)
      AsyncStorage.getItem(ADDED_KEY)
        .then((raw) => {
          added = new Set(raw ? JSON.parse(raw) : []);
          addedSubs.forEach((f) => f());
        })
        .catch(() => (added = new Set()));
    return () => {
      addedSubs.delete(cb);
    };
  }, []);
  return (key: string) => !!added?.has(key);
}

/** the round button on the photo: "+" (blurred dark glass) or a check once added */
export function AddCircle({ done, onPress }: { done: boolean; onPress: () => void }) {
  return (
    <Pressable hitSlop={6} onPress={() => { haptic("light"); onPress(); }} style={{ position: "absolute", right: 8, bottom: 8, width: 40, height: 40, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
      <BlurView intensity={30} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: done ? C.blue : "rgba(0,0,0,0.38)" }} />
      {/* in a View: on web a bare svg paints under the absolute layers above */}
      <View>{done ? <Check size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth /> : <Plus size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />}</View>
    </Pressable>
  );
}

export function ProductTile({ b, p, lang, done, onPress, onAdd }: { b: Brand; p: BrandProduct; lang: string; done: boolean; onPress: () => void; onAdd: () => void }) {
  return (
    <Press scaleTo={0.97} onPress={() => { haptic("light"); onPress(); }} className="flex-1 overflow-hidden p-2" style={{ backgroundColor: C.raised, borderRadius: 24 }}>
      <View className="w-full items-center justify-center overflow-hidden" style={{ aspectRatio: 1, borderRadius: 16, backgroundColor: "#252B36" }}>
        {p.photo ? <Image source={{ uri: brandAsset(p.photo) }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={150} /> : null}
        <AddCircle done={done} onPress={onAdd} />
      </View>
      <View className="px-1 pb-2 pt-3">
        <Txt numberOfLines={2} className="min-h-[38px] font-m600 text-[14.5px] leading-[19px]">{lt(p.name, lang)}</Txt>
        <Txt className="mt-1 font-m700 text-sm text-blueText">{p.price ? price(b, p.price) : " "}</Txt>
      </View>
    </Press>
  );
}

export const ideasWord = (lang: string, n: number) => {
  if (lang === "en") return `${n} ${n === 1 ? "idea" : "ideas"}`;
  const m10 = n % 10, m100 = n % 100;
  const f = lang === "ru" ? ["идея", "идеи", "идей"] : ["ідея", "ідеї", "ідей"];
  return `${n} ${m10 === 1 && m100 !== 11 ? f[0] : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? f[1] : f[2]}`;
};
