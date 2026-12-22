// The gift helper's door on Wishes: our Premium glass star hovering in the
// bottom right corner, slowly drifting up and down (no glow: she took it off).
// A tap opens "What to gift?" (app/gift-ai.tsx); a guest gets the sign-in sheet.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { track } from "../lib/track";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowRight, X } from "lucide-react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { Pill, Txt } from "./ui";

// the intro bubble's look: 0 dark (the first try), 1 blue, 2 light, 3 a compact pill beside the star
// (variants for her to pick from, 2026-12-22; the web build reads ?tipv= to show them)
const TIP_V: number = Platform.OS === "web" && typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("tipv") || 0) : 0;

const TIP_KEY = "wp_ai_tip";

const STAR = 58;
const BOX = 120; // a square around the star, so it sits clear of the corner

export function AiStar() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  // it stands still (the endless drift was taken off); only the press spring moves it
  const press = useSharedValue(1);
  const starStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  const open = () => {
    haptic("light");
    track("ai_star");
    router.push(status === "signedIn" ? "/gift-ai" : "/sign-in-options");
  };

  // the first time anyone (new or updated) sits on Wishes: the star introduces itself
  // in a bubble over a dimmed screen, once ever
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [tip, setTip] = useState(false);
  // where the star really is on screen, so the lit copy over the dim lands on it
  const starRef = useRef<View>(null);
  const win = useWindowDimensions();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!focused) return;
    let live = true;
    const id = setTimeout(async () => {
      try {
        if ((await AsyncStorage.getItem(TIP_KEY)) || !live) return;
        await AsyncStorage.setItem(TIP_KEY, "1");
      } catch {
        return;
      }
      if (live) {
        starRef.current?.measureInWindow((x, y) => setAt({ x, y }));
        setTip(true);
        track("ai_tip");
        haptic("light");
      }
    }, 1600);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [focused]);
  const closeTip = () => setTip(false);
  const tryIt = () => {
    setTip(false);
    track("ai_tip_try");
    // close the modal first, then push (a screen pushed under an open Modal gets stuck)
    setTimeout(open, 250);
  };

  // just above the tab bar: native tabs already count the bar in insets.bottom,
  // and on the web the screen ends at the bar (the same spot as Добірки's chips)
  const bottom = Platform.OS === "web" ? 16 : insets.bottom + 12;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", right: 16 - (BOX - STAR) / 2, bottom: bottom - (BOX - STAR) / 2, width: BOX, height: BOX }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("aiStar")}
        onPress={open}
        onPressIn={() => (press.value = withSpring(0.9, { damping: 15, stiffness: 320, mass: 0.6 }))}
        onPressOut={() => (press.value = withSpring(1, { damping: 15, stiffness: 320, mass: 0.6 }))}
        hitSlop={8}
        style={{ position: "absolute", left: (BOX - STAR) / 2, top: (BOX - STAR) / 2, width: STAR, height: STAR }}
      >
        <Animated.View ref={starRef as never} collapsable={false} style={[{ width: STAR, height: STAR }, starStyle]}>
          <Image source={require("../../assets/premium-star.png")} style={{ width: STAR, height: STAR * 0.96 }} contentFit="contain" />
        </Animated.View>
      </Pressable>
      <Modal visible={tip} transparent animationType="fade" statusBarTranslucent onRequestClose={closeTip}>
        <Pressable onPress={closeTip} style={{ flex: 1, backgroundColor: "rgba(5,7,10,0.72)" }}>
          {/* a soft light behind the star (blue and light looks) */}
          {TIP_V === 1 || TIP_V === 2 ? (
            <View pointerEvents="none" style={{ position: "absolute", left: (at ? at.x : win.width - 16 - STAR) + STAR / 2 - 70, top: (at ? at.y : win.height - bottom - STAR) + STAR / 2 - 70, width: 140, height: 140 }}>
              <Svg width={140} height={140}>
                <Defs>
                  <RadialGradient id="tipGlow" cx="50%" cy="50%" r="50%">
                    <Stop offset="0" stopColor={TIP_V === 1 ? "#0A82F9" : "#FFFFFF"} stopOpacity={TIP_V === 1 ? 0.55 : 0.28} />
                    <Stop offset="1" stopColor={TIP_V === 1 ? "#0A82F9" : "#FFFFFF"} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width={140} height={140} fill="url(#tipGlow)" />
              </Svg>
            </View>
          ) : null}
          {/* the star again, in the same spot, lit above the dim */}
          <View pointerEvents="box-none" style={at ? { position: "absolute", left: at.x, top: at.y, width: STAR, height: STAR } : { position: "absolute", right: 16, bottom, width: STAR, height: STAR }}>
            <Pressable onPress={tryIt} hitSlop={8}>
              <Image source={require("../../assets/premium-star.png")} style={{ width: STAR, height: STAR * 0.96 }} contentFit="contain" />
            </Pressable>
          </View>
          {TIP_V === 3 ? (
            /* a compact pill to the left of the star, its tail pointing right at it */
            <Animated.View
              entering={FadeIn.duration(260).delay(120).easing(Easing.out(Easing.cubic))}
              style={{ position: "absolute", right: (at ? win.width - at.x : 16 + STAR) + 12, top: (at ? at.y : win.height - bottom - STAR) + STAR / 2 - 26, maxWidth: win.width - STAR - 60 }}
            >
              <Pressable onPress={tryIt} className="flex-row items-center gap-3 rounded-full bg-raised py-2 pl-4 pr-2" style={{ minHeight: 52 }}>
                <Txt className="shrink font-m700 text-[14.5px] leading-[19px]">{t("aiTipTitle")}</Txt>
                <View className="h-9 w-9 items-center justify-center rounded-full bg-blue">
                  <ArrowRight size={18} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
                </View>
              </Pressable>
              <View style={{ position: "absolute", right: -6, top: 26 - 7, width: 14, height: 14, borderRadius: 2, backgroundColor: "#1E2228", transform: [{ rotate: "45deg" }] }} />
            </Animated.View>
          ) : (
            /* the bubble coming out of the star */
            <Animated.View
              entering={FadeIn.duration(260).delay(120).easing(Easing.out(Easing.cubic))}
              style={{ position: "absolute", right: at ? win.width - at.x - STAR : 16, bottom: (at ? win.height - at.y : bottom + STAR) + 14, maxWidth: 290, marginLeft: 16 }}
            >
              <Pressable onPress={() => {}} style={{ borderRadius: 22, overflow: "hidden", backgroundColor: TIP_V === 2 ? "#FFFFFF" : "#1E2228" }}>
                {TIP_V === 1 ? <LinearGradient colors={["#0A82F9", "#3B9BFF"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} /> : null}
                <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 }}>
                  {TIP_V === 1 ? (
                    <Pressable onPress={closeTip} hitSlop={10} style={{ position: "absolute", right: 10, top: 10, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" }}>
                      <X size={14} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
                    </Pressable>
                  ) : null}
                  <Txt className="font-m700 text-[16px] leading-[21px]" style={{ color: TIP_V === 2 ? "#15181D" : "#FFFFFF", paddingRight: TIP_V === 1 ? 24 : 0 }}>{t("aiTipTitle")}</Txt>
                  <View className="mt-3 flex-row items-center gap-2">
                    {TIP_V === 1 ? (
                      <Pressable onPress={tryIt} className="h-sm flex-row items-center gap-1.5 rounded-full bg-white px-4">
                        <Txt className="font-m700 text-[14.5px]" style={{ color: "#0A82F9" }}>{t("aiTipTry")}</Txt>
                      </Pressable>
                    ) : (
                      <Pill size="sm" onPress={tryIt}>{t("aiTipTry")}</Pill>
                    )}
                    {TIP_V === 1 ? null : TIP_V === 2 ? (
                      <Pressable onPress={closeTip} className="h-sm justify-center px-3">
                        <Txt className="font-m600 text-[14.5px]" style={{ color: "#626B7D" }}>{t("aiTipLater")}</Txt>
                      </Pressable>
                    ) : (
                      <Pill size="sm" kind="ghost" onPress={closeTip}>{t("aiTipLater")}</Pill>
                    )}
                  </View>
                </View>
              </Pressable>
              {/* the tail, pointing down at the star's centre */}
              <View style={{ position: "absolute", right: STAR / 2 - 9, bottom: -8, width: 18, height: 18, borderRadius: 3, backgroundColor: TIP_V === 1 ? "#3B9BFF" : TIP_V === 2 ? "#FFFFFF" : "#1E2228", transform: [{ rotate: "45deg" }] }} />
            </Animated.View>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}
