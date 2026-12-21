// A brand's category (from «Добірки»): its title and "ORNER, 6 ideas" over price
// chips, then the products as wish cards; "+" on a photo opens the add sheet,
// a tap opens the product.

import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronDown, ChevronLeft } from "lucide-react-native";
import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ideasWord, ProductTile, useAdded } from "../../components/brands/BrandBits";
import { Press } from "../../components/Press";
import { Empty, GlassCircle, Txt } from "../../components/ui";
import { useT } from "../../i18n";
import { brandEv, findBrand, inRange, lt, price, PRICE_CHIPS, setPriceRange, useBrands, usePriceRange } from "../../lib/brands";
import { haptic } from "../../lib/haptics";
import { C } from "../../theme/tokens";
import { useAccent } from "../../theme/accent";

export default function BrandCategory() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { b: bid, c: cid } = useLocalSearchParams<{ b: string; c: string }>();
  const b = findBrand(useBrands(), bid);
  const cat = b?.categories.find((c) => c.id === cid);
  const range = usePriceRange();
  const isAdded = useAdded();
  // every category opens without a price filter
  useEffect(() => setPriceRange({ min: null, max: null }), [cid]);
  if (!b || !cat) return <View className="flex-1 bg-bg" />;
  const all = b.products.filter((p) => p.cats.includes(cat.id));
  const list = all.filter((p) => inRange(p.price, range));
  const rows: (typeof list)[] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  const chipOn = (k: string) => {
    const r = PRICE_CHIPS.find((x) => x.key === k)!.r;
    return range.min === r.min && range.max === r.max;
  };
  const filtered = range.min != null || range.max != null;
  const custom = filtered && !PRICE_CHIPS.some((x) => chipOn(x.key));
  const chip = (label: string, on: boolean, onPress: () => void, icon?: React.ReactNode) => (
    <Press
      key={label}
      onPress={() => {
        haptic("select");
        onPress();
      }}
      className="h-sm flex-row items-center gap-2 rounded-full px-4"
      style={{ borderWidth: 1, borderColor: on ? C.blueLine : C.line, backgroundColor: on ? C.blueSoft : "transparent" }}
    >
      {icon}
      <Txt className={`font-m600 text-sm ${on ? "text-blueText" : "text-t2"}`}>{label}</Txt>
    </Press>
  );
  const add = (pid: string) => router.push({ pathname: "/ideas/add", params: { b: b.id, p: pid, src: "category" } });

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top + 8 }}>
        <View className="h-sm flex-row items-center px-4">
          <GlassCircle onPress={() => router.back()} label="Back">
            <ChevronLeft size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
          </GlassCircle>
          <View className="flex-1 items-center px-2">
            <Txt numberOfLines={1} className="font-m700 text-base">{lt(cat.title, lang)}</Txt>
            <Txt numberOfLines={1} className="font-m500 text-[12.5px] text-t2">{`${b.name}, ${ideasWord(lang, all.length)}`}</Txt>
          </View>
          <View style={{ width: 40 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }}>
          {chip(custom ? `${range.min != null ? price(b, range.min) : ""} - ${range.max != null ? price(b, range.max) : ""}` : t("ideasPrice"), custom, () => router.push({ pathname: "/ideas/price", params: { b: b.id, c: cat.id } }), <ChevronDown size={16} color={custom ? C.blueText : C.t2} strokeWidth={1.5} absoluteStrokeWidth />)}
          {PRICE_CHIPS.map((x) =>
            chip(t(x.r.max != null ? "ideasUpTo" : "ideasFrom", { p: price(b, (x.r.max ?? x.r.min)!) }), chipOn(x.key), () => setPriceRange(chipOn(x.key) ? { min: null, max: null } : x.r)),
          )}
        </ScrollView>
      </View>
      <View style={{ flex: 1, backgroundColor: C.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" }}>
        {list.length ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
            {rows.map((row, i) => (
              <View key={i} className="flex-row gap-3">
                {row.map((p) => (
                  <ProductTile
                    key={p.id}
                    b={b}
                    p={p}
                    lang={lang}
                    done={isAdded(b.id + ":" + p.id)}
                    onAdd={() => add(p.id)}
                    onPress={() => {
                      brandEv("product_open", b.id, p.id, "category");
                      router.push({ pathname: "/ideas/product", params: { b: b.id, p: p.id, c: cat.id } });
                    }}
                  />
                ))}
                {row.length === 1 ? <View className="flex-1" /> : null}
              </View>
            ))}
          </ScrollView>
        ) : (
          <Empty fill emoji="stk:eyes" title={t("ideasEmpty")} sub={filtered ? t("ideasEmptySub") : undefined} />
        )}
      </View>
    </View>
  );
}
