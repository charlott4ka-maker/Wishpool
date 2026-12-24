// Wishpool Premium (her Figma "вариант C", 2026-12-24, Uklon-style): four
// premium folders fanned out on the glow, the name, then cards of perks (a
// section title, a sticker, a title and a grey line). The plans and the button
// sit in a block pinned to the bottom with the list scrolling under it; once
// the name scrolls away a bar with the small star and the name takes the top.
// Round glass X and "i" on top; "i" opens paywall-info (what's in it, the
// terms, questions, and Terms | Privacy | Restore).

import { Redirect, useRouter, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Check, Info, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { toast } from "../components/Toast";
import { GlassCircle, Pill, Txt } from "../components/ui";
import { Sticker } from "../components/Sticker";
import { IN_TG } from "../lib/telegram";
import { useT } from "../i18n";
import { DAY_FORMS, plural } from "../lib/dates";
import { haptic } from "../lib/haptics";
import { FOLDER_SKINS } from "../lib/folderSkins";
import { PLAN_LIMITS, PREMIUM_ENABLED, WIDGETS_ENABLED } from "../subscription/featureFlags";
import type { PremiumPackage } from "../subscription/purchases";
import { useSubscription } from "../subscription/SubscriptionContext";
import { EdgeGlow } from "../components/EdgeGlow";
import { C } from "../theme/tokens";
import { useWishpool } from "../store/WishpoolContext";
import { useAccent } from "../theme/accent";
import { paywallShown } from "../lib/review";
import { track } from "../lib/track";

const BLOCK = "#15181D";
const LINE = "#343C49"; // the edge of the pinned blocks, lighter than them
const LIGHT_BLUE = "#8FC4FF";

const ORDER: Record<string, number> = { annual: 0, monthly: 1 };

// The four folders on top, as placed in her Figma (centre x/y in a 357x168
// box, width, rotation; Figma turns the other way round).
const FOLDERS = [
  { src: require("../../assets/paywall/fawn.webp"), cx: 62.7, cy: 97.5, w: 118, rot: -14 },
  { src: require("../../assets/paywall/wishful.webp"), cx: 296, cy: 97.5, w: 118, rot: 14 },
  { src: require("../../assets/paywall/gummy.webp"), cx: 139.3, cy: 73.1, w: 139, rot: -5 },
  { src: require("../../assets/paywall/sky.webp"), cx: 219.4, cy: 73.1, w: 139, rot: 5 },
];

type Row = { stk: string; t: string; s: string; star?: boolean };
type Section = { title: string; rows: Row[] };
// `noIcon`: no alternate app icons (Telegram, Android). `noWidgets`: no home-screen widgets (anything but iOS).
const SECTIONS = (noIcon: boolean, noWidgets: boolean): Section[] => [
  { title: "pwSecAi", rows: [{ stk: "", star: true, t: "pwAiT", s: "pwAiS" }] },
  {
    title: "pwSecStyle",
    rows: [
      { stk: "stk:bow", t: "pwFoldT", s: "pwFoldS" },
      { stk: "stk:camera", t: "pwPhotoT", s: "pwPhotoS" },
      { stk: "stk:disco", t: "pwStkT", s: "pwStkS" },
      { stk: "stk:glassheart", t: "pwColorT", s: "pwColorS" },
      ...(noIcon ? [] : [{ stk: "stk:bulb", t: "pwIconT", s: "pwIconS" }]),
    ],
  },
  {
    title: "pwSecEase",
    rows: [
      ...(noWidgets ? [] : [{ stk: "stk:cake", t: "pwWidgT", s: "pwWidgS" }]),
      { stk: "stk:picture", t: "pwPhotosT", s: "pwPhotosS" },
    ],
  },
];

export default function PaywallRoute() {
  useAccent(); // re-render in place when the app colour changes
  // Hidden while Premium is off, even if something links here.
  // admins can see it before the launch (from the locked folders in the room form)
  const { admin } = useWishpool();
  return PREMIUM_ENABLED || admin || process.env.EXPO_PUBLIC_SHOW_SKINS === "1" ? <Paywall /> : <Redirect href="/" />;
}

function Paywall() {
  const { src } = useLocalSearchParams<{ src?: string }>();
  useEffect(() => {
    track("paywall_open");
    // nobody rates an app that has just asked them for money: lib/review.ts
    // keeps the rating prompt away for a few minutes
    paywallShown();
    if (src === "widget") track("open_widget");
    if (src === "onboarding") track("paywall_onboarding");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isPremium, packages, purchase, restore, loading } = useSubscription();
  const plans = [...packages].sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9));
  const [selId, setSelId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!selId && plans[0]) setSelId(plans[0].id);
  }, [plans, selId]);
  const sel = plans.find((p) => p.id === selId) || plans[0];

  const annual = plans.find((p) => p.kind === "annual");
  const monthly = plans.find((p) => p.kind === "monthly");
  const save = annual && monthly && monthly.price > 0 ? Math.round((1 - annual.price / (monthly.price * 12)) * 100) : 0;

  const days = (n: number) => (lang === "en" ? `${n}-day` : `${n} ${plural(lang, n, DAY_FORMS[lang])}`);
  const planName = (p: PremiumPackage) => (p.kind === "annual" ? t("planYearly") : p.kind === "monthly" ? t("planMonthly") : p.title);

  // The App Store takes the money at once, but the store SDK can need a few
  // more seconds to hand the purchase back. The button spins meanwhile, and
  // the screen closes on whichever comes first: the purchase, or Premium
  // turning on (the store tells us that on its own).
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    haptic("success");
    toast.success(t("premiumThanks"));
    router.back();
  };
  useEffect(() => {
    if (busy && isPremium) finish();
  }, [busy, isPremium]); // eslint-disable-line react-hooks/exhaustive-deps

  const buy = async () => {
    if (!sel || busy) return;
    setBusy(true);
    try {
      track("paywall_buy_" + (sel.kind || "plan"));
      if (await purchase(sel)) finish();
    } catch {
      toast.error(t("premiumUnavailable"));
    } finally {
      setBusy(false);
    }
  };

  const { height: screenH } = useWindowDimensions();
  const scrollY = useRef(new Animated.Value(0)).current;
  const [panelH, setPanelH] = useState(300);
  // the bar shows once the name has gone under it
  const titleBottom = insets.top + 37 + 168 + 13 + 38;
  const barOpacity = scrollY.interpolate({ inputRange: [titleBottom - insets.top - 70, titleBottom - insets.top - 50], outputRange: [0, 1], extrapolate: "clamp" });
  const n = { n: FOLDER_SKINS.length };
  const photos = PLAN_LIMITS.premium.photosPerWish;

  const ctaSub = !sel
    ? ""
    : sel.trialDays
      ? t("ctaFreeSub", { days: lang === "en" ? `${sel.trialDays} days` : days(sel.trialDays), price: sel.priceString })
      : t(sel.kind === "monthly" ? "ctaMonthSub" : "ctaYearSub", { price: sel.priceString });

  return (
    <View className="flex-1 bg-bg">
      <Animated.ScrollView
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: insets.top + 37, paddingBottom: panelH + 20, paddingHorizontal: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* the Profile card's glow, coming down from the top edge and scrolling with the page */}
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: screenH }}>
          <EdgeGlow side="top" />
        </View>
        {/* pulled down past the top (the bounce), the glow's own top colour goes on up instead of the page */}
        <View pointerEvents="none" style={{ position: "absolute", top: -screenH, left: 0, right: 0, height: screenH, backgroundColor: "#5C86E4" }} />

        <View style={{ width: 357, height: 168, alignSelf: "center" }}>
          {FOLDERS.map((f, i) => {
            const h = f.w * (327 / 420);
            return (
              <Image
                key={i}
                source={f.src}
                contentFit="contain"
                style={{ position: "absolute", width: f.w, height: h, left: f.cx - f.w / 2, top: f.cy - h / 2, transform: [{ rotate: `${f.rot}deg` }] }}
              />
            );
          })}
        </View>

        {/* the product's own name: Wishpool white, Premium in the light blue she picked */}
        <Txt numberOfLines={1} adjustsFontSizeToFit className="mt-[13px] text-center font-m800 text-[32px] leading-[38px] text-white" style={{ letterSpacing: -1 }}>
          Wishpool <Txt className="font-m800 text-[32px] leading-[38px]" style={{ color: LIGHT_BLUE, letterSpacing: -1 }}>Premium</Txt>
        </Txt>

        <View style={{ marginTop: 37, gap: 12 }}>
          {SECTIONS(IN_TG || Platform.OS !== "ios", !WIDGETS_ENABLED).map((sec) => (
            <View key={sec.title} style={{ backgroundColor: BLOCK, borderRadius: 26, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 6 }}>
              <Txt className="font-m700 text-[22px] leading-[28px] text-white">{t(sec.title)}</Txt>
              <View style={{ height: 8 }} />
              {sec.rows.map((r, i) => (
                <View key={r.t}>
                  {i > 0 ? <View style={{ height: 1, marginLeft: 62, backgroundColor: "rgba(255,255,255,0.1)" }} /> : null}
                  <View className="flex-row items-center" style={{ paddingVertical: 14, gap: 14 }}>
                    <View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                      {r.star ? (
                        <Image source={require("../../assets/premium-star.png")} style={{ width: 44, height: 42 }} contentFit="contain" />
                      ) : (
                        <Sticker emoji={r.stk} size={38} />
                      )}
                    </View>
                    <View className="flex-1" style={{ gap: 3 }}>
                      <Txt className="font-m600 text-[16px] leading-[21px] text-white">{t(r.t, { n: photos })}</Txt>
                      <Txt className="font-m500 text-[14px] leading-[19px] text-t2">{t(r.s, n)}</Txt>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      </Animated.ScrollView>

      {/* scrolled: a bar with the small star and the name, edged on three sides */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 60, opacity: barOpacity,
          backgroundColor: BLOCK, borderBottomLeftRadius: 26, borderBottomRightRadius: 26,
          borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: LINE,
          flexDirection: "row", alignItems: "center", justifyContent: "center", paddingTop: insets.top, gap: 6,
        }}
      >
        <Image source={require("../../assets/premium-star.png")} style={{ width: 30, height: 29 }} contentFit="contain" />
        <Txt className="font-m800 text-[19px] text-white">
          Wishpool <Txt className="font-m800 text-[19px]" style={{ color: LIGHT_BLUE }}>Premium</Txt>
        </Txt>
      </Animated.View>

      <View style={{ position: "absolute", top: insets.top + 8, left: 16 }}>
        <GlassCircle size={44} onPress={() => router.back()} label={t("back")}>
          <X size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
      </View>
      <View style={{ position: "absolute", top: insets.top + 8, right: 16 }}>
        <GlassCircle size={44} onPress={() => router.push("/paywall-info")} label={t("pwInfoTitle")}>
          <Info size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
      </View>

      {/* pinned: the plans and the button, edged on three sides, the list scrolls under it */}
      <View
        onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
        style={{
          position: "absolute", left: 0, right: 0, bottom: 0,
          backgroundColor: BLOCK, borderTopLeftRadius: 32, borderTopRightRadius: 32,
          borderTopWidth: 2, borderLeftWidth: 2, borderRightWidth: 2, borderColor: LINE,
          paddingTop: 20, paddingHorizontal: 14, paddingBottom: insets.bottom + 16,
        }}
      >
        {isPremium ? (
          <View className="h-lg flex-row items-center justify-center gap-2 rounded-full bg-greenSoft">
            <Check size={18} color={C.greenText} />
            <Txt className="font-m600 text-base text-greenText">{t("premiumActive")}</Txt>
          </View>
        ) : loading ? (
          <ActivityIndicator color={C.t2} style={{ marginVertical: 24 }} />
        ) : (
          <>
            <View style={{ gap: 10 }}>
              {plans.map((p) => {
                const on = p.id === sel?.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      if (!on) haptic("select");
                      setSelId(p.id);
                    }}
                    className="flex-row items-center"
                    style={{ height: 76, borderRadius: 22, paddingLeft: 16, paddingRight: 18, gap: 14, backgroundColor: on ? "rgba(10,130,249,0.14)" : "#222831", borderWidth: 2, borderColor: on ? C.blue : "transparent" }}
                  >
                    <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? C.blue : "transparent", borderWidth: on ? 0 : 2, borderColor: "rgba(255,255,255,0.35)" }}>
                      {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#fff" }} /> : null}
                    </View>
                    {/* App Review 3.1.2(c): the billed amount is the biggest price on the screen;
                        no price a month, and the free week only as a small line under the plan */}
                    <View className="flex-1">
                      <Txt className="font-m700 text-[17px] leading-[22px] text-white">{planName(p)}</Txt>
                      {p.trialDays ? <Txt className="mt-0.5 font-m500 text-[13px] leading-[18px]" style={{ color: LIGHT_BLUE }}>{t("trialShort", { days: lang === "en" ? `${p.trialDays} days` : days(p.trialDays) })}</Txt> : null}
                    </View>
                    <Txt className="font-m800 text-[22px] text-white">{p.priceString}<Txt className="font-m600 text-[15px] text-t2">{p.kind === "annual" ? t("perYearUnit") : p.kind === "monthly" ? t("perMonthUnit") : ""}</Txt></Txt>
                    {p.kind === "annual" && save > 0 ? (
                      <View className="absolute rounded-full bg-blue" style={{ top: -13, right: 18, paddingHorizontal: 10, height: 24, justifyContent: "center" }}>
                        <Txt className="font-m700 text-[11.5px] text-white" style={{ letterSpacing: 0.6 }}>{t("saveBadge", { n: save })}</Txt>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={{ marginTop: 14 }}>
              {/* no greyed-out button: it spins while the store is working; two lines like Uklon's */}
              <Pill full disabled={!sel} loading={busy} onPress={buy}>
                {!sel ? (
                  t("premiumUnavailable")
                ) : (
                  <View className="items-center">
                    <Txt className="font-m600 text-[17px] leading-[21px] text-white">{sel.trialDays ? t("ctaFree") : t("ctaContinue")}</Txt>
                    <Txt className="font-m500 text-[13px] leading-[17px] text-white" style={{ opacity: 0.8 }}>{ctaSub}</Txt>
                  </View>
                )}
              </Pill>
            </View>
          </>
        )}
      </View>
    </View>
  );
}
