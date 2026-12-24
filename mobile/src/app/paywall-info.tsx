// "i" on the paywall (her Figma, 2026-12-24): what Premium includes, the terms
// in plain words, questions (the FAQ on the site), and under it all
// Terms | Privacy | Restore, which left the paywall itself, like Uklon's.
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { LifeBuoy, Link2, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { toast } from "../components/Toast";
import { GlassCircle, Pill, Txt } from "../components/ui";
import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { FOLDER_SKINS } from "../lib/folderSkins";
import { SUPPORT_EMAIL, writeSupport } from "../lib/support";
import { IN_TG } from "../lib/telegram";
import { useAuth } from "../auth/AuthContext";
import { PLAN_LIMITS } from "../subscription/featureFlags";
import { useSubscription } from "../subscription/SubscriptionContext";
import { useAccent } from "../theme/accent";

const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "https://wishpool.clickbrickk.com/terms";
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || "https://wishpool.clickbrickk.com/privacy";
const BLOCK = "#15181D";
const LINE = "#343C49";

export default function PaywallInfo() {
  useAccent();
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  const { restore } = useSubscription();
  const [busy, setBusy] = useState(false);

  // no app icons and no widgets in Telegram
  const incl = ["pwInc1", "pwInc2", "pwInc3", "pwInc4", "pwInc5", "pwInc6", "pwInc7", ...(IN_TG ? [] : ["pwInc8", "pwInc9"]), "pwInc10"];
  const terms = IN_TG ? ["pwTg1", "pwTg2", "pwT4", "pwT5"] : ["pwT1", "pwT2", "pwT3", "pwT4", "pwT5"];

  const onRestore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (await restore()) {
        haptic("success");
        toast.success(t("premiumRestored"));
      } else {
        toast.info(t("premiumNothing"));
      }
    } catch {
      toast.error(t("premiumUnavailable"));
    } finally {
      setBusy(false);
    }
  };
  const support = () => (status === "signedIn" ? router.push("/support") : writeSupport(t("supportCopied", { email: SUPPORT_EMAIL })));
  const faq = () => WebBrowser.openBrowserAsync(`https://wishpool.clickbrickk.com/about?lang=${lang}#faq`);
  // a page sheet on iOS starts below the status bar
  const top = IN_TG ? insets.top : 0;

  const card = { backgroundColor: BLOCK, borderRadius: 26, padding: 20 };
  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingTop: top + 72, paddingBottom: insets.bottom + 24, paddingHorizontal: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
        <View style={card}>
          <Txt className="mb-2 font-m700 text-[22px] leading-[28px] text-white">{t("pwIncl")}</Txt>
          {incl.map((k, i) => (
            <View key={k}>
              {i > 0 ? <View style={{ height: 1, marginLeft: 38, backgroundColor: "rgba(255,255,255,0.08)" }} /> : null}
              <View className="flex-row items-center" style={{ paddingVertical: 11, gap: 18 }}>
                <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                  <Txt className="font-m700 text-[11px]" style={{ color: BLOCK }}>{i + 1}</Txt>
                </View>
                <Txt className="flex-1 font-m500 text-[15px] leading-[20px] text-white">{t(k, { n: k === "pwInc2" ? FOLDER_SKINS.length : PLAN_LIMITS.premium.photosPerWish })}</Txt>
              </View>
            </View>
          ))}
        </View>

        <View style={card}>
          <Txt className="mb-3 font-m700 text-[22px] leading-[28px] text-white">{t("pwTerms")}</Txt>
          <View style={{ gap: 10 }}>
            {terms.map((k) => (
              <View key={k} className="flex-row" style={{ gap: 10 }}>
                <Txt className="font-m500 text-[14px] leading-[20px] text-t3">•</Txt>
                <Txt className="flex-1 font-m500 text-[14px] leading-[20px] text-t2">{t(k)}</Txt>
              </View>
            ))}
          </View>
        </View>

        <View style={card}>
          <Txt className="font-m700 text-[22px] leading-[28px] text-white">{t("pwQ")}</Txt>
          <Txt className="mt-2 font-m500 text-[14px] leading-[20px] text-t2">{t("pwQSub")}</Txt>
          <View className="mt-4">
            <Pill full kind="ghost" onPress={faq} icon={<Link2 size={18} color="#fff" />}>{t("pwQBtn")}</Pill>
          </View>
        </View>

        <View className="flex-row flex-wrap items-center justify-center" style={{ gap: 12, marginTop: 8 }}>
          <FooterLink label={t("legalTerms")} onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} />
          <Txt className="text-t3">|</Txt>
          <FooterLink label={t("legalPrivacy")} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
          <Txt className="text-t3">|</Txt>
          <FooterLink label={t("restoreShort")} onPress={onRestore} />
        </View>
      </ScrollView>

      {/* the top bar: a block edged on three sides, the list scrolls under it */}
      <View
        style={{
          position: "absolute", top: 0, left: 0, right: 0, height: top + 64,
          backgroundColor: BLOCK, borderBottomLeftRadius: 26, borderBottomRightRadius: 26,
          borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: LINE,
          flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: top, paddingHorizontal: 12,
        }}
      >
        <GlassCircle size={44} onPress={() => router.back()} label={t("back")}>
          <X size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
        <Txt className="font-m700 text-[17px] text-white">{t("pwInfoTitle")}</Txt>
        <GlassCircle size={44} onPress={support} label={t("support")}>
          <LifeBuoy size={20} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
      </View>
    </View>
  );
}

function FooterLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="h-sm justify-center">
      <Txt className="font-m500 text-sm text-white">{label}</Txt>
    </Pressable>
  );
}
