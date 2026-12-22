// «Добірки»: brand collections (lib/brands.ts). One brand under another, each
// with its wordmark and a two-column feed of category cards; "Shuffle" mixes the
// cards while the star mascot juggles a few of them, and «Коханим» / «Друзям»
// keep only the categories for that person.

import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { RefreshCw } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandLogo, CategoryCard, ideasWord } from "../../../components/brands/BrandBits";
import { Press } from "../../../components/Press";
import { TabBarFade } from "../../../components/TabBarFade";
import { BLOCK_GAP, BLOCK_R, TabHeader } from "../../../components/TabHeader";
import { Empty, Pill, Txt } from "../../../components/ui";
import { useT } from "../../../i18n";
import { Brand, brandAsset, BrandCategory, brandEv, useBrands } from "../../../lib/brands";
import { haptic } from "../../../lib/haptics";
import { ADMIN_PREVIEW } from "../../../lib/previewFlag";
import { C } from "../../../theme/tokens";
import { useAccent } from "../../../theme/accent";

type Tag = "love" | "friends" | null;
const STAR = "/brands/star.webp"; // our star mascot

const shuffled = <T,>(a: T[]) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

/** the categories that have something in them (the admin preview shows empty ones too) */
const shownCats = (b: Brand) => b.categories.filter((c) => ADMIN_PREVIEW || b.products.some((p) => p.cats.includes(c.id)));

export default function IdeasScreen() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const brands = useBrands();
  const [tag, setTag] = useState<Tag>(null);
  const [order, setOrder] = useState<Record<string, string[]>>({});
  const [mixing, setMixing] = useState<BrandCategory[] | null>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !brands.length) return;
    opened.current = true;
    brands.forEach((b) => brandEv("open", b.id, undefined, "tab"));
  }, [brands]);

  const shuffle = () => {
    if (mixing) return;
    haptic("light");
    const all = brands.flatMap((b) => shownCats(b));
    setMixing(shuffled(all).slice(0, 4));
    brands.forEach((b) => brandEv("shuffle", b.id));
    [250, 550, 850, 1150].forEach((ms) => setTimeout(() => haptic("select"), ms));
    setTimeout(() => {
      setOrder(Object.fromEntries(brands.map((b) => [b.id, shuffled(shownCats(b).map((c) => c.id))])));
      setMixing(null);
    }, 1500);
  };

  const open = (b: Brand, c: BrandCategory) => {
    brandEv("category_open", b.id, c.id);
    router.push({ pathname: "/ideas/category", params: { b: b.id, c: c.id } });
  };

  const web = Platform.OS === "web";
  // a brand with nothing under the picked chip leaves the feed, its title too
  const feed = brands
    .map((b) => {
      let cats = shownCats(b);
      const ord = order[b.id];
      if (ord) cats = [...cats].sort((x, y) => ord.indexOf(x.id) - ord.indexOf(y.id));
      if (tag) cats = cats.filter((c) => c.tags.includes(tag));
      return { b, cats };
    })
    .filter((x) => x.cats.length);
  // the empty state sits in the middle of the free space above the chips
  const emptyH = Math.max(320, height - insets.top - 200 - (web ? 120 : insets.bottom + 120));
  return (
    <View className="flex-1 bg-bg">
      <TabHeader title={t("tabIdeas")} />
      <View style={{ flex: 1, marginTop: BLOCK_GAP, backgroundColor: C.card, borderTopLeftRadius: BLOCK_R, borderTopRightRadius: BLOCK_R, overflow: "hidden" }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: web ? 96 : insets.bottom + 160 }}>
          {feed.length === 0 ? (
            <View style={{ minHeight: emptyH }}>
              <Empty fill emoji="stk:eyes" tilt={0} title={t("ideasNoneTitle")} sub={t("ideasNoneSub")} action={<Pill onPress={() => setTag(null)}>{t("ideasShowAll")}</Pill>} />
            </View>
          ) : null}
          {feed.map(({ b, cats }, k) => {
            const left = cats.filter((_, i) => i % 2 === 0);
            const right = cats.filter((_, i) => i % 2 === 1);
            return (
              <View key={b.id} style={{ marginTop: k ? 32 : 0 }}>
                <View className="h-6 flex-row items-center justify-between">
                  <BrandLogo b={b} height={18} />
                  <Txt className="font-m500 text-[12.5px] text-t2">{ideasWord(lang, b.products.length)}</Txt>
                </View>
                <View className="mt-5 flex-row gap-3">
                  <View className="flex-1 gap-3">
                    {left.map((c) => <CategoryCard key={c.id} c={c} lang={lang} onPress={() => open(b, c)} />)}
                  </View>
                  <View className="flex-1 gap-3" style={{ paddingTop: right.length ? 40 : 0 }}>
                    {right.map((c) => <CategoryCard key={c.id} c={c} lang={lang} onPress={() => open(b, c)} />)}
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
        {mixing ? <Mixing cards={mixing} t={t} /> : null}
      </View>
      {web ? null : <TabBarFade />}
      {/* the floating controls above the tab bar */}
      {mixing ? null : (
        <Animated.View entering={FadeIn.duration(160)} style={{ position: "absolute", left: 0, right: 0, bottom: web ? 16 : insets.bottom + 12 /* native tabs count the bar in insets.bottom */, flexDirection: "row", justifyContent: "center", gap: 8 }}>
          <Press onPress={shuffle} className="h-sm flex-row items-center gap-2 rounded-full px-4" style={{ backgroundColor: C.blue }}>
            <RefreshCw size={16} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
            <Txt className="font-m600 text-sm text-white">{t("ideasShuffle")}</Txt>
          </Press>
          {(["love", "friends"] as const).map((k) => {
            const on = tag === k;
            return (
              <Press
                key={k}
                onPress={() => {
                  haptic("select");
                  setTag(on ? null : k);
                }}
                className="h-sm flex-row items-center rounded-full px-4"
                style={{ backgroundColor: on ? C.blueSoft : C.raised, borderWidth: 1, borderColor: on ? C.blueLine : C.line }}
              >
                <Txt className={`font-m600 text-sm ${on ? "text-blueText" : "text-t2"}`}>{t(k === "love" ? "ideasLove" : "ideasFriends")}</Txt>
              </Press>
            );
          })}
        </Animated.View>
      )}
    </View>
  );
}

// the shuffle: the feed blurs, the star bobs on top while four cards fan out and swap places
function Mixing({ cards, t }: { cards: BrandCategory[]; t: (k: string) => string }) {
  const spread = useSharedValue(0);
  const wob = useSharedValue(0);
  useEffect(() => {
    spread.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
    wob.value = withRepeat(withSequence(withTiming(1, { duration: 300 }), withTiming(0, { duration: 300 })), -1);
  }, []);
  const star = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(wob.value, [0, 1], [0, -10]) }, { rotate: `${interpolate(wob.value, [0, 1], [-6, 6])}deg` }] }));
  const scene = useMemo(() => cards.map((c, i) => ({ c, x: [-120, -42, 42, 120][i] ?? 0, r: [-14, -5, 6, 14][i] ?? 0, big: i === 0 || i === 3 })), [cards]);
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(220)} style={StyleSheet.absoluteFill} pointerEvents="auto">
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(21,24,29,0.55)" }]} />
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 80 }}>
        <Animated.View style={[{ width: 120, height: 116, marginBottom: 24 }, star]}>
          <Image source={{ uri: brandAsset(STAR) }} style={{ width: 120, height: 116 }} contentFit="contain" />
        </Animated.View>
        <View style={{ height: 230, width: "100%", alignItems: "center" }}>
          {scene.map((s, i) => (
            <MixCard key={s.c.id + i} i={i} s={s} spread={spread} wob={wob} />
          ))}
        </View>
        <Txt className="mt-8 text-center font-m700 text-[18px]">{t("ideasShuffling")}</Txt>
        <Txt className="mt-1 text-center font-m500 text-sm text-t2">{t("ideasShufflingSub")}</Txt>
      </View>
    </Animated.View>
  );
}

function MixCard({ i, s, spread, wob }: { i: number; s: { c: BrandCategory; x: number; r: number; big: boolean }; spread: { value: number }; wob: { value: number } }) {
  const w = s.big ? 176 : 150;
  const st = useAnimatedStyle(() => {
    // the inner two trade places with each wobble, the outer ones lean in and out
    const swap = i === 1 || i === 2 ? (i === 1 ? 1 : -1) * 84 * wob.value : 0;
    return {
      transform: [
        { translateX: (s.x + swap) * spread.value },
        { translateY: interpolate(wob.value, [0, 1], [0, i % 2 ? -10 : 8]) },
        { rotate: `${s.r * spread.value + interpolate(wob.value, [0, 1], [0, i % 2 ? 4 : -4])}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", top: s.big ? 16 : 0, width: w, height: w * 1.15, borderRadius: 32, backgroundColor: s.c.color, alignItems: "center", justifyContent: "center", zIndex: s.big ? 2 : 1 }, st]}>
      {s.c.pics[0] ? <Image source={{ uri: brandAsset(s.c.pics[0]) }} style={{ width: w * 0.82, height: w * 0.82 }} contentFit="contain" /> : null}
    </Animated.View>
  );
}
