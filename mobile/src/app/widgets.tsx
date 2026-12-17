// How to add our widgets (Premium › Widgets), like Mononote's explainer: a
// phone in a card where a widget grows from small to medium and runs through
// our four widgets on a loop, and the steps under it. Every face here is drawn
// the same way as in targets/widget/Widgets.swift.

import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ChevronLeft, ClipboardPaste } from "lucide-react-native";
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

const SMALL = 132; // a small widget, the phone mockup's scale
const MEDIUM = 288;
const H = 132;
const PINK = "#FF4D8D"; // the demo birthday room's colour
const EASE = Easing.bezier(0.3, 0, 0.2, 1);

type Kind = "next" | "soon" | "wishes" | "paste";
const STEPS: { kind: Kind; wide: boolean }[] = [
  { kind: "next", wide: false },
  { kind: "soon", wide: true },
  { kind: "wishes", wide: false },
  { kind: "paste", wide: false },
];

/** the room colour as a soft light out of the top right corner (TintGlow in Widgets.swift) */
function Glow({ tint, wide }: { tint: string; wide: boolean }) {
  const w = wide ? MEDIUM : SMALL;
  const side = Math.max(w, H) * 1.6;
  const id = `wg-${wide ? "w" : "s"}-${tint.replace("#", "")}`;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.raised }}>
      <Svg width={w} height={H} style={{ position: "absolute" }}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={tint} stopOpacity={0.85} />
            <Stop offset="0.5" stopColor={tint} stopOpacity={0.28} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={w * 0.92 - side / 2} y={H * 0.02 - side / 2} width={side} height={side} fill={`url(#${id})`} />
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

function Pill({ text, accent }: { text: string; accent?: boolean }) {
  return (
    <View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: accent ? C.blue : "rgba(255,255,255,0.08)" }}>
      <Txt numberOfLines={1} className="font-m600 text-[12px]" style={{ color: accent ? "#fff" : C.t2 }}>{text}</Txt>
    </View>
  );
}

/** the nearest occasion: who, how many days, and what the day is */
function NextFace() {
  const { t } = useT();
  return (
    <View className="flex-1">
      <Glow tint={PINK} wide={false} />
      <View className="flex-1 p-3">
        <Avatar letter={t("wgDemoBdayName")[0]} tint={PINK} size={30} />
        <Txt numberOfLines={1} className="mt-1.5 font-m800 text-[14px] text-white">{t("wgDemoBdayName")}</Txt>
        <View className="flex-1" />
        <View className="flex-row items-baseline" style={{ gap: 5 }}>
          <Txt className="font-m800 text-[40px] leading-[42px] text-white">5</Txt>
          <Txt className="font-m700 text-[15px]" style={{ color: "rgba(255,255,255,0.9)" }}>{t("wgDemoDays")}</Txt>
        </View>
        <Txt numberOfLines={1} className="text-[11px]" style={{ color: "rgba(255,255,255,0.6)" }}>{t("wgUntilBday")}</Txt>
      </View>
      <View pointerEvents="none" className="absolute" style={{ top: -14, right: -22 }}>
        <Sticker emoji="stk:cake" size={76} />
      </View>
    </View>
  );
}

/** what is coming up: the nearest dates as a list */
function SoonFace() {
  const { t } = useT();
  const rows: [string, string, number, string][] = [
    [t("wgDemoBdayName"), t("wgBday"), 5, PINK],
    [t("wgDemoSantaName"), t("wgKindEvent"), 12, "#0A82F9"],
    [t("wgDemoName3"), t("wgKindAnniv"), 20, "#AF52DE"],
  ];
  return (
    <View className="flex-1">
      <Glow tint={PINK} wide />
      <View className="flex-1 p-3">
        <View className="flex-row items-start">
          <Txt className="flex-1 font-m800 text-[15px] text-white">{t("wgSoonTitle")}</Txt>
          <Sticker emoji="stk:cake" size={26} />
        </View>
        <View className="flex-1 justify-end" style={{ gap: 6 }}>
          {rows.map(([name, kind, days, tint], i) => (
            <View key={name} className="flex-row items-center" style={{ gap: 8 }}>
              <Avatar letter={name[0]} tint={tint} size={22} />
              <Txt numberOfLines={1} className="font-m700 text-[13px] text-white">{name}</Txt>
              <Txt numberOfLines={1} className="flex-1 text-[13px] text-t2">{kind}</Txt>
              <Pill text={`${days} ${t("wgDemoDays")}`} accent={i === 0} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** your own list: how many wishes, and the stickers of the newest few */
function WishesFace() {
  const { t } = useT();
  const tiles = ["stk:headphones", "stk:lipstick", "stk:book", "stk:camera"];
  return (
    <View className="flex-1">
      <Glow tint={C.blue} wide={false} />
      <View className="flex-1 p-3" style={{ gap: 10 }}>
        <View className="flex-row items-center">
          <Txt numberOfLines={1} className="flex-1 font-m600 text-[13px] text-t2">{t("wgWishesTitle")}</Txt>
          <Txt className="font-m800 text-[15px] text-white">8</Txt>
        </View>
        <View className="flex-1 flex-row flex-wrap" style={{ gap: 6 }}>
          {tiles.map((s) => (
            <View key={s} className="items-center justify-center" style={{ width: (SMALL - 24 - 6) / 2, flexBasis: (SMALL - 24 - 6) / 2, flexGrow: 1, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.07)" }}>
              <Sticker emoji={s} size={32} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** a link you copied in a shop goes straight into a new wish */
function PasteFace() {
  const { t } = useT();
  return (
    <View className="flex-1">
      <Glow tint={C.blue} wide={false} />
      <View className="flex-1 p-3">
        <Sticker emoji="stk:gift" size={44} />
        <View className="flex-1" />
        <Txt numberOfLines={2} className="font-m800 text-[15px] leading-[18px] text-white">{t("wgPasteTitle")}</Txt>
        <View className="mt-2.5 h-7 flex-row items-center justify-center rounded-full" style={{ gap: 6, backgroundColor: C.blue }}>
          <ClipboardPaste size={12} color="#fff" strokeWidth={2.4} />
          <Txt numberOfLines={1} className="font-m700 text-[13px] text-white">{t("wgPasteBtn")}</Txt>
        </View>
      </View>
    </View>
  );
}

function Face({ kind }: { kind: Kind }) {
  if (kind === "next") return <NextFace />;
  if (kind === "soon") return <SoonFace />;
  if (kind === "wishes") return <WishesFace />;
  return <PasteFace />;
}

export default function WidgetsScreen() {
  useAccent();
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const width = useSharedValue(SMALL);
  const fade = useSharedValue(1);

  // grow / shrink, then swap the face while it is faded down a touch
  useEffect(() => {
    const s = STEPS[step];
    width.value = withTiming(s.wide ? MEDIUM : SMALL, { duration: 650, easing: EASE });
    fade.value = 0;
    fade.value = withTiming(1, { duration: 420, easing: EASE });
    const timer = setTimeout(() => setStep((i) => (i + 1) % STEPS.length), 2200);
    return () => clearTimeout(timer);
  }, [step, width, fade]);

  const box = useAnimatedStyle(() => ({ width: width.value }));
  const face = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * fade.value }));
  const s = STEPS[step];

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
            <View style={{ marginTop: 36, marginLeft: 18 }}>
              <Animated.View style={[{ height: H, borderRadius: 26, overflow: "hidden", backgroundColor: C.card, borderWidth: 0.5, borderColor: "rgba(255,255,255,0.08)" }, box]}>
                <Animated.View style={[{ flex: 1 }, face]}>
                  <Face kind={s.kind} />
                </Animated.View>
              </Animated.View>
            </View>
            {/* the phone fades into the card at the bottom */}
            <LinearGradient pointerEvents="none" colors={["rgba(30,34,40,0)", C.raised]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 90 }} />
          </View>
          <View className="px-5 pb-6 pt-5">
            <Txt className="font-m700 text-[18px]">{t("wgHowTitle")}</Txt>
            <Txt className="mt-2 text-[15px] leading-[21px] text-t2">{t("wgHowText")}</Txt>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
