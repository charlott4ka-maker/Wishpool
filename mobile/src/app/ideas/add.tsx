// "Add to wishlist" from «Добірки»: the product in a row, who sees it (only you,
// or your rooms), and Save. The wish is an ordinary one: the brand's photo, the
// price, the brand's sticker and a link to the shop that says it came from us.

import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { markAdded } from "../../components/brands/BrandBits";
import { SheetBody } from "../../components/SheetBody";
import { SheetHeader } from "../../components/SheetHeader";
import { toast, ToastHost } from "../../components/Toast";
import { Chip, Pill, Txt } from "../../components/ui";
import { useT } from "../../i18n";
import { brandAsset, brandEv, buyUrl, findBrand, lt, price, useBrands } from "../../lib/brands";
import { haptic } from "../../lib/haptics";
import { useWishpool } from "../../store/WishpoolContext";
import { useAccent } from "../../theme/accent";

export default function AddFromBrand() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const { b: bid, p: pid, src } = useLocalSearchParams<{ b: string; p: string; src?: string }>();
  const b = findBrand(useBrands(), bid);
  const p = b?.products.find((x) => x.id === pid);
  const { rooms, addWish } = useWishpool();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!b || !p) return null;

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const photo = p.photo ? brandAsset(p.photo) : null;
      await addWish({
        emoji: p.sticker ? "stk:" + p.sticker : "stk:gift",
        image: photo,
        images: photo ? [photo] : [],
        link: buyUrl(b, p, "wishlist") || null,
        title: lt(p.name, lang),
        price: p.price ? price(b, p.price) : "",
        note: "",
        rooms: picked,
      });
      markAdded(b.id + ":" + p.id);
      brandEv("add_to_wishlist", b.id, p.id, src || "product");
      haptic("success");
      toast.success(t("ideasAdded"), { root: true });
      router.back();
    } catch {
      haptic("error");
      toast.error(t("toastError"));
      setBusy(false);
    }
  };

  return (
    <SheetBody>
      <SheetHeader title={t("ideasAddWish")} />
      <View className="flex-row items-center gap-3 rounded-[20px] bg-raised p-3">
        <View className="overflow-hidden rounded-[14px] bg-card2" style={{ width: 64, height: 64 }}>
          {p.photo ? <Image source={{ uri: brandAsset(p.photo) }} style={{ width: 64, height: 64 }} contentFit="cover" /> : null}
        </View>
        <View className="flex-1 gap-1">
          <Txt numberOfLines={2} className="font-m700 text-base">{lt(p.name, lang)}</Txt>
          <Txt numberOfLines={1} className="font-m500 text-[12.5px] text-t2">{[p.price ? price(b, p.price) : "", b.name].filter(Boolean).join(", ")}</Txt>
        </View>
      </View>
      <Txt className="mb-3 mt-6 font-m600 text-[13px] text-t2">{t("ideasWhoSees")}</Txt>
      <View className="flex-row flex-wrap gap-2">
        <Chip active={!picked.length} onPress={() => setPicked([])}>{t("ideasOnlyMe")}</Chip>
        {rooms.map((r) => (
          <Chip key={r.id} active={picked.includes(r.id)} onPress={() => setPicked((x) => (x.includes(r.id) ? x.filter((y) => y !== r.id) : [...x, r.id]))}>
            {r.name}
          </Chip>
        ))}
      </View>
      <View className="mt-6">
        <Pill full loading={busy} onPress={save}>{t("ideasSave")}</Pill>
      </View>
      <ToastHost inSheet />
    </SheetBody>
  );
}
