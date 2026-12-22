// The gift helper's door on Wishes: our Premium glass star hovering in the
// bottom right corner, slowly drifting up and down (no glow: she took it off).
// A tap opens "What to gift?" (app/gift-ai.tsx); a guest gets the sign-in sheet.
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { track } from "../lib/track";

const STAR = 58;
const BOX = 120; // a square around the star, so it sits clear of the corner

export function AiStar() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  const float = useSharedValue(0);
  const press = useSharedValue(1);
  useEffect(() => {
    // a slow drift, not a bounce: up 5pt and back over ~3.6s, forever
    float.value = withRepeat(withSequence(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1);
  }, [float]);
  const starStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -5 * float.value }, { rotate: `${-4 + 8 * float.value}deg` }, { scale: press.value }],
  }));

  const open = () => {
    haptic("light");
    track("ai_star");
    router.push(status === "signedIn" ? "/gift-ai" : "/sign-in-options");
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
        <Animated.View style={[{ width: STAR, height: STAR }, starStyle]}>
          <Image source={require("../../assets/premium-star.png")} style={{ width: STAR, height: STAR * 0.96 }} contentFit="contain" />
        </Animated.View>
      </Pressable>
    </View>
  );
}
