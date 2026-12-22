// The info sheet of the AI gift helper (the "i" in its header): what it does,
// what it reads, the limits.
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { View } from "react-native";

import { SheetBody } from "../components/SheetBody";
import { SheetHeader } from "../components/SheetHeader";
import { Pill, Txt } from "../components/ui";
import { useT } from "../i18n";
import { useAccent } from "../theme/accent";
import { C } from "../theme/tokens";

export default function GiftAiInfo() {
  useAccent();
  const { t } = useT();
  const router = useRouter();
  return (
    <SheetBody>
      <SheetHeader title={t("aiInfoTitle")} />
      <View className="items-center">
        <Image source={require("../../assets/premium-star.png")} style={{ width: 72, height: 69 }} contentFit="contain" />
      </View>
      <Txt className="mt-4 text-[15px] leading-[21px] text-t2">{t("aiInfoSub")}</Txt>
      <View className="mt-4 gap-2">
        {(["aiInfo1", "aiInfo2", "aiInfo3", "aiInfo4", "aiInfo5"] as const).map((k) => (
          <View key={k} className="flex-row gap-3 rounded-[20px] bg-raised px-4 py-3">
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.blue, marginTop: 7 }} />
            <Txt className="flex-1 text-[15px] leading-[21px]">{t(k)}</Txt>
          </View>
        ))}
      </View>
      <View className="mt-6">
        <Pill full onPress={() => router.back()}>{t("aiInfoOk")}</Pill>
      </View>
    </SheetBody>
  );
}
