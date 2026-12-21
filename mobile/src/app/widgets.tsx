// How to add our widgets (Premium › Widgets), like Mononote's explainer: a
// phone in a card where the widget sits in the middle and cycles through the
// three that go on the Home Screen, and the steps under it. Every face here is
// a small square, drawn the same way as in targets/widget/Widgets.swift and
// sized so nothing runs past the widget's rounded edge.

import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ChevronLeft, Plus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Sticker } from "../components/Sticker";
import { GlassCircle, Txt } from "../components/ui";
import { useT } from "../i18n";
import { C } from "../theme/tokens";
import { useAccent } from "../theme/accent";

const W = 150; // the widget in the mockup: a small one, a touch bigger than life
const PINK = "#FF4D8D"; // the demo birthday room's colour
const EASE = Easing.bezier(0.3, 0, 0.2, 1);

type Kind = "next" | "wishes" | "paste";
const STEPS: Kind[] = ["next", "wishes", "paste"];

/** the room colour as a soft light out of the top right corner (TintGlow in Widgets.swift) */
function Glow({ tint }: { tint: string }) {
  const side = W * 1.6;
  const id = `wg-${tint.replace("#", "")}`;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.raised }}>
      <Svg width={W} height={W} style={{ position: "absolute", top: 0, left: 0 }}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={tint} stopOpacity={0.85} />
            <Stop offset="0.5" stopColor={tint} stopOpacity={0.28} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={W * 0.92 - side / 2} y={W * 0.02 - side / 2} width={side} height={side} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

function Avatar({ letter, tint, size }: { letter: string; tint: string; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}>
      <Txt className="font-m700 text-white" style={{ fontSize: size * 0.44 }}>{letter}</Txt>
    </View>
  );
}

/** the nearest occasion: who it is, how many days, and what the day is */
function NextFace() {
  const { t } = useT();
  return (
    <View className="flex-1 overflow-hidden">
      <Glow tint={PINK} />
      {/* the room's sticker in the corner, inside the edge so nothing is cut */}
      <View pointerEvents="none" style={{ position: "absolute", top: 2, right: 2 }}>
        <Sticker emoji="stk:cake" size={54} />
      </View>
      <View className="flex-1 p-3">
        <Avatar letter={t("wgDemoBdayName")[0]} tint={PINK} size={26} />
        <Txt numberOfLines={1} className="mt-1 font-m800 text-[13px] text-white" style={{ maxWidth: W * 0.55 }}>{t("wgDemoBdayName")}</Txt>
        <View className="flex-1" />
        <View className="flex-row items-baseline" style={{ gap: 4 }}>
          <Txt className="font-m800 text-[34px] leading-[36px] text-white">5</Txt>
          <Txt className="font-m700 text-[13px]" style={{ color: "rgba(255,255,255,0.9)" }}>{t("wgDemoDays")}</Txt>
        </View>
        <Txt numberOfLines={1} className="text-[10px]" style={{ color: "rgba(255,255,255,0.6)" }}>{t("wgUntilBday")}</Txt>
      </View>
    </View>
  );
}

/** your own list: how many wishes, and the newest few as photos or stickers */
function WishesFace() {
  const { t } = useT();
  const tiles = ["stk:headphones", "stk:lipstick", "stk:book", "stk:camera"];
  const tile = (W - 24 - 6) / 2;
  return (
    <View className="flex-1 overflow-hidden">
      <Glow tint={C.blue} />
      <View className="flex-1 p-3" style={{ gap: 8 }}>
        <View className="flex-row items-center">
          <Txt numberOfLines={1} className="flex-1 font-m600 text-[12px] text-t2">{t("wgWishesTitle")}</Txt>
          <Txt className="font-m800 text-[14px] text-white">8</Txt>
        </View>
        <View className="flex-1 flex-row flex-wrap" style={{ gap: 6 }}>
          {tiles.map((s) => (
            <View key={s} className="items-center justify-center overflow-hidden" style={{ width: tile, height: (W - 24 - 8 - 18 - 6) / 2, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.07)" }}>
              <Sticker emoji={s} size={28} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** something found in a shop goes straight into a new wish */
function PasteFace() {
  const { t } = useT();
  return (
    <View className="flex-1 overflow-hidden">
      <Glow tint={C.blue} />
      <View className="flex-1 p-3">
        <Sticker emoji="stk:gift" size={38} />
        <View className="flex-1" />
        <Txt numberOfLines={2} className="font-m800 text-[13px] leading-[16px] text-white">{t("wgPasteTitle")}</Txt>
        <View className="mt-2 h-7 flex-row items-center justify-center rounded-full" style={{ gap: 4, backgroundColor: C.blue }}>
          <Plus size={13} color="#fff" strokeWidth={2.6} />
          <Txt numberOfLines={1} className="font-m700 text-[12px] text-white">{t("wgPasteBtn")}</Txt>
        </View>
      </View>
    </View>
  );
}

function Face({ kind }: { kind: Kind }) {
  if (kind === "next") return <NextFace />;
  if (kind === "wishes") return <WishesFace />;
  return <PasteFace />;
}

export default function WidgetsScreen() {
  useAccent();
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const fade = useSharedValue(1);

  // each face fades in, holds, and gives way to the next
  useEffect(() => {
    fade.value = 0;
    fade.value = withTiming(1, { duration: 420, easing: EASE });
    const timer = setTimeout(() => setStep((i) => (i + 1) % STEPS.length), 2200);
    return () => clearTimeout(timer);
  }, [step, fade]);

  const face = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * fade.value }));

  return (
    <View className="flex-1 bg-card">
      <View className="flex-row items-center px-4 pb-2" style={{ paddingTop: insets.top + 8 }}>
        <GlassCircle onPress={() => router.back()} label={t("back")}>
          <SymbolView name="chevron.left" size={19} weight="semibold" tintColor={C.t1} fallback={<ChevronLeft size={22} color={C.t1} />} />
        </GlassCircle>
        <View pointerEvents="none" className="absolute bottom-2 left-0 right-0 h-sm items-center justify-center">
          <Txt className="font-m700 text-[17px]">{t("perkWidgets")}</Txt>
        </View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
        <View className="overflow-hidden rounded-card bg-raised pt-6">
          {/* the phone, cut off at the bottom like Apple's own explainers */}
          <View className="mx-6 overflow-hidden" style={{ height: 300, borderTopLeftRadius: 44, borderTopRightRadius: 44, backgroundColor: "#262B33" }}>
            <View className="self-center" style={{ marginTop: 14, width: 96, height: 28, borderRadius: 14, backgroundColor: "#15181D" }} />
            {/* the widget sits in the middle of the phone; the corner is the
                iPhone's own, 22 at this size: rounder than that ate the title */}
            <Animated.View className="self-center" style={[{ marginTop: 40, width: W, height: W, borderRadius: 22, overflow: "hidden", backgroundColor: C.card }, face]}>
              <Face kind={STEPS[step]} />
            </Animated.View>
            {/* the phone fades into the card at the bottom */}
            <LinearGradient pointerEvents="none" colors={["rgba(30,34,40,0)", C.raised]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 90 }} />
          </View>
          <View className="px-5 pb-6 pt-5">
            <Txt className="font-m700 text-[18px]">{t("wgHowTitle")}</Txt>
            <Txt className="mt-2 text-[15px] leading-[21px] text-t2">{t("wgHowText")}</Txt>
            <Txt className="mt-4 font-m700 text-[18px]">{t("wgLockTitle")}</Txt>
            <Txt className="mt-2 text-[15px] leading-[21px] text-t2">{t("wgLockText")}</Txt>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
