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
import { X } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { Txt } from "./ui";

// two looks for the bubble's corner (2026-12-22, she disliked the diamond tail): 1 a sharp
// bottom-right corner, 2 an iMessage-style curved tail; the web build reads ?tipv=
const TIP_V: number = Platform.OS === "web" && typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("tipv") || 1) : 1;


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
          {/* the star again, in the same spot, lit above the dim */}
          <View pointerEvents="box-none" style={at ? { position: "absolute", left: at.x, top: at.y, width: STAR, height: STAR } : { position: "absolute", right: 16, bottom, width: STAR, height: STAR }}>
            <Pressable onPress={tryIt} hitSlop={8}>
              <Image source={require("../../assets/premium-star.png")} style={{ width: STAR, height: STAR * 0.96 }} contentFit="contain" />
            </Pressable>
          </View>
          {/* the blue bubble coming out of the star (her pick of four, 2026-12-22) */}
          <Animated.View
            entering={FadeIn.duration(260).delay(120).easing(Easing.out(Easing.cubic))}
            style={{ position: "absolute", right: (at ? win.width - at.x - STAR : 16) + STAR / 2 - (TIP_V === 1 ? 4 : 2), bottom: (at ? win.height - at.y : bottom + STAR) + (TIP_V === 1 ? 6 : 10), maxWidth: 290, marginLeft: 16 }}
          >
            <Pressable onPress={() => {}} style={{ borderRadius: 22, borderBottomRightRadius: TIP_V === 1 ? 4 : 22, overflow: "hidden" }}>
              <LinearGradient colors={["#0A82F9", "#3B9BFF"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
              <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 }}>
                <Pressable onPress={closeTip} hitSlop={10} accessibilityLabel={t("aiTipLater")} style={{ position: "absolute", right: 10, top: 10, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" }}>
                  <X size={14} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
                </Pressable>
                <Txt className="font-m700 text-[16px] leading-[21px] text-white" style={{ paddingRight: 24 }}>{t("aiTipTitle")}</Txt>
                <View className="mt-3 flex-row">
                  <Pressable onPress={tryIt} className="h-sm justify-center rounded-full bg-white px-4">
                    <Txt className="font-m700 text-[14.5px]" style={{ color: "#0A82F9" }}>{t("aiTipTry")}</Txt>
                  </Pressable>
                </View>
              </View>
            </Pressable>
            {/* look 2: a curved tail off the bottom right corner, toward the star */}
            {TIP_V === 2 ? (
              <Svg width={20} height={20} style={{ position: "absolute", right: -7, bottom: -4 }} viewBox="0 0 20 20">
                <Path d="M0 0 H13 C13 9 15 15 20 20 C11 20 5 17 0 12 Z" fill="#3B9BFF" />
              </Svg>
            ) : null}
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}
