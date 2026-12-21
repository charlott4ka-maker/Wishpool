// A banner set on the admin page: a strip in the same place and shape as the
// guest sign-in strip (peeking out from behind the block below), in the admin's
// colours, with an optional sticker. A tap opens a link or the sign-in sheet;
// the round button on the right closes it for good (remembered on the phone).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ChevronRight, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { useAuth } from "../auth/AuthContext";
import { useT } from "../i18n";
import { brandEv, useBrands } from "../lib/brands";
import { haptic } from "../lib/haptics";
import { onToday, RemoteBanner as Banner, useRemoteConfig } from "../lib/remoteConfig";
import { usePrefs } from "../settings/prefs";
import { GUEST_OVERLAP } from "./GuestBanner";
import { Sticker } from "./Sticker";
import { BLOCK_GAP, BLOCK_R } from "./TabHeader";
import { Txt } from "./ui";

const KEY = "wp_banners_closed";
let closedNow: string[] | null = null;
const closedSubs = new Set<(v: string[]) => void>();
const setAllClosed = (v: string[]) => {
  closedNow = v;
  closedSubs.forEach((cb) => cb(v));
};

// the built-in Secret Santa banner (signed-in people: the draw needs friends in
// a room); opens New room as a Santa room. Closed for good with its ×.
const SANTA_UNTIL = new Date(2026, 11, 26).getTime();
export const SANTA_BANNER: Banner = {
  id: "santa-2026",
  audience: "signedIn",
  text: {
    uk: "Таємний Санта вже тут! Створи кімнату й проведи жеребкування",
    ru: "Тайный Санта уже здесь! Создай комнату и проведи жеребьёвку",
    en: "Secret Santa is here! Make a room and run the draw",
  },
  // a deep burgundy (she picked it over a brighter red)
  color1: "#5E1B2A",
  color2: "#8F2F3F",
  textColor: "#FFFFFF",
  sticker: "stk:santa",
  action: "santa",
  url: "",
  dismissible: true,
};

/** The banner to show now, if any: active, for this kind of user, with text in this language, not closed. */
export function useRemoteBanner(screen: "wishes" | "rooms" = "wishes"): { banner: Banner | null; close: (id: string) => void } {
  const { banners, previewBanner, season } = useRemoteConfig();
  const { status } = useAuth();
  const { lang } = useT();
  const demo = usePrefs().demo;
  const brands = useBrands();
  // shared by both tabs: a banner closed on Wishes is gone on Rooms at once
  const [closed, setClosed] = useState<string[] | null>(closedNow);
  useEffect(() => {
    closedSubs.add(setClosed);
    if (!closedNow)
      AsyncStorage.getItem(KEY)
        .then((raw) => setAllClosed(raw ? JSON.parse(raw) : []))
        .catch(() => setAllClosed([]));
    return () => {
      closedSubs.delete(setClosed);
    };
  }, []);
  const close = (id: string) => {
    const next = [...(closedNow || []), id];
    setAllClosed(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  };
  // the admin preview shows the banner being edited, whoever it's meant for
  const forced = previewBanner ? banners.find((b) => b.id === previewBanner) || null : null;
  if (forced) return { banner: forced, close: () => {} };
  if (!closed || demo) return { banner: null, close };
  const who = status === "signedIn" ? "signedIn" : "guest";
  const here = (sc?: string) => (sc || "wishes") === "both" || (sc || "wishes") === screen;
  const banner =
    banners.find((b) => here(b.screens) && (b.audience === "all" || b.audience === who) && onToday(b.from, b.until) && !closed.includes(b.id) && (b.text[lang] || b.text.en || b.text.uk || b.text.ru)) ||
    // a brand's «Добірка» (lib/brands.ts): on Wishes, in the brand's colour; a tap opens the tab
    (screen === "wishes" ? brandBanner(brands, closed, lang) : null) ||
    // our own seasonal one when the admin page has none: Secret Santa till Christmas
    (season.newYear && here(season.santaScreens || "both") && who === "signedIn" && Date.now() < SANTA_UNTIL && !closed.includes(SANTA_BANNER.id) ? SANTA_BANNER : null);
  return { banner, close };
}

function brandBanner(brands: ReturnType<typeof useBrands>, closed: string[], lang: string): Banner | null {
  const b = brands.find((x) => x.banner?.on && !closed.includes("brand-" + x.id) && ((x.banner.text as Record<string, string>)[lang] || x.banner.text.uk));
  if (!b) return null;
  return { id: "brand-" + b.id, audience: "all", text: b.banner.text, color1: b.accent, color2: b.accent, textColor: "#FFFFFF", sticker: b.banner.sticker ? "stk:" + b.banner.sticker : "", action: "brand", url: "", dismissible: true };
}

export function RemoteBanner({ banner, onClose }: { banner: Banner; onClose: () => void }) {
  const router = useRouter();
  const { lang } = useT();
  const text = banner.text[lang] || banner.text.en || banner.text.uk || banner.text.ru || "";
  const brandId = banner.action === "brand" ? banner.id.slice(6) : "";
  const seen = useRef("");
  useEffect(() => {
    if (brandId && seen.current !== brandId) {
      seen.current = brandId;
      brandEv("banner_view", brandId);
    }
  }, [brandId]);
  const tap = () => {
    if (banner.action === "none") return;
    haptic("light");
    if (banner.action === "signin") router.push("/sign-in-options");
    else if (banner.action === "brand") {
      brandEv("banner_tap", brandId);
      brandEv("open", brandId, undefined, "banner");
      router.navigate("/ideas");
    } else if (banner.action === "santa") router.push({ pathname: "/room/new", params: { preset: "santa" } });
    else if (banner.url) WebBrowser.openBrowserAsync(banner.url).catch(() => {});
  };
  return (
    <Pressable onPress={tap} style={{ marginTop: BLOCK_GAP }}>
      <LinearGradient
        colors={[banner.color1, banner.color2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ borderTopLeftRadius: BLOCK_R, borderTopRightRadius: BLOCK_R, paddingTop: 10, paddingBottom: 10 + GUEST_OVERLAP, paddingLeft: 16, paddingRight: 12 }}
      >
        <View className="flex-row items-center gap-3">
          {banner.sticker ? <Sticker emoji={banner.sticker} size={22} /> : null}
          <Txt numberOfLines={2} className="flex-1 font-m700 text-[15px]" style={{ color: banner.textColor }}>{text}</Txt>
          {banner.dismissible || banner.action !== "none" ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                if (!banner.dismissible) return tap();
                haptic("light");
                if (brandId) brandEv("banner_close", brandId);
                onClose();
              }}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" }}
            >
              {banner.dismissible ? (
                <X size={16} color={banner.textColor} strokeWidth={1.5} absoluteStrokeWidth />
              ) : (
                <ChevronRight size={16} color={banner.textColor} strokeWidth={1.5} absoluteStrokeWidth />
              )}
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>
    </Pressable>
  );
}
