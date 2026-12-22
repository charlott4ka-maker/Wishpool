// Telegram › Profile: the iPhone app in the App Store (Telegram gets Premium for
// Stars, but reminders, pushes and app icons only live in the iPhone app).
// Not on Android: there is no Android app.
import { Image } from "expo-image";
import { Linking, View } from "react-native";

import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { IN_TG, tgPlatform } from "../lib/telegram";
import { C } from "../theme/tokens";
import { Press } from "./Press";
import { Txt } from "./ui";

const APP_STORE = "https://apps.apple.com/ua/app/id6825104468";

export const showAppStoreCard = () => IN_TG && tgPlatform() !== "android";

export function AppStoreCard() {
  const { t } = useT();
  const open = () => {
    haptic("select");
    Linking.openURL(APP_STORE); // through Telegram's openLink (lib/telegram.ts)
  };
  return (
    <Press onPress={open} className="flex-row items-center gap-3 rounded-card p-4" style={{ backgroundColor: C.raised }}>
      <Image source={require("../../assets/icon.png")} style={{ width: 44, height: 44, borderRadius: 10 }} contentFit="cover" />
      <Txt className="flex-1 font-m700 text-[15px]" numberOfLines={1}>{t("appCardTitle")}</Txt>
      <View className="h-sm items-center justify-center rounded-full bg-white px-4">
        <Txt className="font-m700 text-[15px]" style={{ color: "#15181D" }}>{t("appCardGet")}</Txt>
      </View>
    </Press>
  );
}
