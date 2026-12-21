// The price sheet of a brand category: from / to, a two-thumb slider over the
// category's own prices, the quick chips, and "Show N ideas" that applies it.

import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { PanResponder, Pressable, View } from "react-native";

import { SheetBody } from "../../components/SheetBody";
import { Chip, Pill, Txt } from "../../components/ui";
import { ideasWord } from "../../components/brands/BrandBits";
import { useT } from "../../i18n";
import { findBrand, getPriceRange, inRange, price, PRICE_CHIPS, setPriceRange, useBrands } from "../../lib/brands";
import { haptic } from "../../lib/haptics";
import { C } from "../../theme/tokens";
import { useAccent } from "../../theme/accent";

const THUMB = 28;

export default function PriceSheet() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const { b: bid, c: cid } = useLocalSearchParams<{ b: string; c: string }>();
  const b = findBrand(useBrands(), bid);
  const prices = (b?.products || []).filter((p) => p.cats.includes(cid || "")).map((p) => p.price);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 1000;
  const cur = getPriceRange();
  const [min, setMin] = useState(cur.min ?? lo);
  const [max, setMax] = useState(cur.max ?? hi);
  const [w, setW] = useState(0);
  const span = Math.max(1, hi - lo);
  const x = (v: number) => ((Math.min(hi, Math.max(lo, v)) - lo) / span) * Math.max(1, w - THUMB);
  const val = (px: number) => Math.round(lo + (Math.min(Math.max(0, px), w - THUMB) / Math.max(1, w - THUMB)) * span);
  // one responder per thumb; refs keep the latest values for the gesture
  const st = useRef({ min, max, w, start: 0 });
  st.current = { ...st.current, min, max, w };
  const pan = (which: "min" | "max") =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        st.current.start = x(which === "min" ? st.current.min : st.current.max);
        haptic("select");
      },
      onPanResponderMove: (_e, g) => {
        const v = val(st.current.start + g.dx);
        if (which === "min") setMin(Math.min(v, st.current.max));
        else setMax(Math.max(v, st.current.min));
      },
    });
  const minPan = useRef(pan("min")).current;
  const maxPan = useRef(pan("max")).current;
  if (!b) return null;
  const range = { min: min <= lo ? null : min, max: max >= hi ? null : max };
  const n = prices.filter((p) => inRange(p, range)).length;
  const box = (label: string, v: number) => (
    <View className="flex-1 rounded-2xl bg-raised px-4 py-3">
      <Txt className="font-m500 text-[12.5px] text-t2">{label}</Txt>
      <Txt className="mt-1 font-m600 text-[17px]">{price(b, v)}</Txt>
    </View>
  );

  return (
    <SheetBody>
      <View className="mb-5 flex-row items-center justify-between">
        <Txt className="font-m800 text-xl">{t("ideasPrice")}</Txt>
        <Pressable
          hitSlop={8}
          onPress={() => {
            haptic("light");
            setMin(lo);
            setMax(hi);
          }}
        >
          <Txt className="font-m600 text-base text-blueText">{t("ideasReset")}</Txt>
        </Pressable>
      </View>
      <View className="flex-row gap-3">
        {box(t("ideasFromL"), min)}
        {box(t("ideasToL"), max)}
      </View>
      <View className="my-6 justify-center" style={{ height: THUMB }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <View style={{ position: "absolute", left: THUMB / 2, right: THUMB / 2, height: 4, borderRadius: 2, backgroundColor: C.raised }} />
        <View style={{ position: "absolute", left: x(min) + THUMB / 2, width: Math.max(0, x(max) - x(min)), height: 4, borderRadius: 2, backgroundColor: C.blue }} />
        {[{ v: min, h: minPan }, { v: max, h: maxPan }].map((k, i) => (
          <View key={i} {...k.h.panHandlers} hitSlop={12} style={{ position: "absolute", left: x(k.v), width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: "#fff", borderWidth: 5, borderColor: C.blue }} />
        ))}
      </View>
      <View className="flex-row flex-wrap gap-2">
        {PRICE_CHIPS.map((c) => {
          const on = range.min === c.r.min && range.max === c.r.max;
          return (
            <Chip
              key={c.key}
              active={on}
              onPress={() => {
                setMin(c.r.min ?? lo);
                setMax(c.r.max ?? hi);
              }}
            >
              {t(c.r.max != null ? "ideasUpTo" : "ideasFrom", { p: price(b, (c.r.max ?? c.r.min)!) })}
            </Chip>
          );
        })}
      </View>
      <View className="mt-6">
        <Pill
          full
          onPress={() => {
            setPriceRange(range);
            router.back();
          }}
        >
          {t("ideasShow", { ideas: ideasWord(lang, n) })}
        </Pill>
      </View>
    </SheetBody>
  );
}
