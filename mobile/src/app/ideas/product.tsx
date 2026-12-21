// A product from «Добірки»: the big photo, the brand with the category, name,
// price and a few lines, then "Add to wishlist" and "Buy at <brand>" (the shop's
// page with our UTM tags). Share sends the shop link.

import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ChevronLeft, Link2, Plus, Share2 } from "lucide-react-native";
import { Linking, Platform, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandLogo } from "../../components/brands/BrandBits";
import { GlassCircle, Pill, Txt } from "../../components/ui";
import { useT } from "../../i18n";
import { brandAsset, brandEv, buyUrl, findBrand, lt, price, useBrands } from "../../lib/brands";
import { hex, C } from "../../theme/tokens";
import { useAccent } from "../../theme/accent";

export default function BrandProduct() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { b: bid, p: pid, c: cid } = useLocalSearchParams<{ b: string; p: string; c?: string }>();
  const b = findBrand(useBrands(), bid);
  const p = b?.products.find((x) => x.id === pid);
  if (!b || !p) return <View className="flex-1 bg-card" />;
  const cat = b.categories.find((c) => c.id === (cid && p.cats.includes(cid) ? cid : p.cats[0]));
  const url = buyUrl(b, p, "app");
  const buy = () => {
    if (!url) return;
    brandEv("buy_click", b.id, p.id);
    if (Platform.OS === "web") Linking.openURL(url).catch(() => {});
    else WebBrowser.openBrowserAsync(url).catch(() => {});
  };
  const share = () => {
    const link = buyUrl(b, p, "app") || url;
    Share.share(Platform.OS === "ios" ? { url: link, message: lt(p.name, lang) } : { message: `${lt(p.name, lang)} ${link}` }).catch(() => {});
  };
  const desc = lt(p.desc, lang);

  return (
    <View className="flex-1 bg-card">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8 + 40 + 16, paddingHorizontal: 16, paddingBottom: insets.bottom + 160 }}>
        <View className="w-full overflow-hidden rounded-[28px]" style={{ aspectRatio: 1, backgroundColor: "#252B36" }}>
          {p.photo ? <Image source={{ uri: brandAsset(p.photo) }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={150} /> : null}
        </View>
        <View className="mt-4 flex-row items-center gap-2">
          <BrandLogo b={b} height={12} color={C.t2} />
          {cat ? (
            <View className="rounded-full px-3 py-1" style={{ backgroundColor: hex(b.accent, 0.16) }}>
              <Txt className="font-m500 text-[12.5px]" style={{ color: b.accentLight }}>{lt(cat.title, lang)}</Txt>
            </View>
          ) : null}
        </View>
        <Txt className="mt-2 font-m800 text-[22px] leading-[26px]" style={{ letterSpacing: -0.22 }}>{lt(p.name, lang)}</Txt>
        {p.price ? <Txt className="mt-2 font-m700 text-[18px] leading-6" style={{ color: C.blue }}>{price(b, p.price)}</Txt> : null}
        {desc ? <Txt className="mt-2 font-m500 text-[15px] leading-[21px] text-t2">{desc}</Txt> : null}
      </ScrollView>
      <View className="absolute left-4 right-4 flex-row justify-between" style={{ top: insets.top + 8 }}>
        <GlassCircle onPress={() => router.back()} label="Back">
          <ChevronLeft size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
        {url ? (
          <GlassCircle onPress={share} label="Share">
            <Share2 size={18} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
          </GlassCircle>
        ) : null}
      </View>
      <View className="absolute left-4 right-4 gap-3" style={{ bottom: insets.bottom + 16 }}>
        <Pill full icon={<Plus size={18} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />} onPress={() => router.push({ pathname: "/ideas/add", params: { b: b.id, p: p.id, src: "product" } })}>
          {t("ideasAddWish")}
        </Pill>
        {url ? (
          <Pill full kind="ghost" icon={<Link2 size={18} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />} onPress={buy}>
            {t("ideasBuy", { brand: b.name })}
          </Pill>
        ) : null}
      </View>
    </View>
  );
}
