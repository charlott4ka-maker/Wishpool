// "Профіль": who you are, stats, Premium, language, sign out.

import { useRouter } from "expo-router";
import { Bell, Crown, Gift, Heart, Pencil, Settings, Sparkles, Users } from "lucide-react-native";
import { track } from "../../lib/track";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useMe } from "../../lib/me";
import { useNews } from "../../lib/news";
import { useAuth } from "../../auth/AuthContext";
import { BirthdayCard } from "../../components/BirthdayCard";
import { Press } from "../../components/Press";
import { SettingsCell, SettingsGroup } from "../../components/SettingsList";
import { StatusBarBackdrop } from "../../components/StatusBarBackdrop";
import { TabBarFade } from "../../components/TabBarFade";
import { Avatar, AvatarBadge, Card, Pill, Txt, GlassCircle } from "../../components/ui";
import { useT } from "../../i18n";
import { haptic } from "../../lib/haptics";
import { usePrefs } from "../../settings/prefs";
import { useWishpool } from "../../store/WishpoolContext";
import { PREVIEW_PREMIUM, showPremium } from "../../lib/premiumGate";
import { PremiumCard } from "../../components/PremiumCard";
import { AppStoreCard, showAppStoreCard } from "../../components/AppStoreCard";
import { useSubscription } from "../../subscription/SubscriptionContext";
import { C, hex } from "../../theme/tokens";
import { useAccent } from "../../theme/accent";
import { useFlag } from "../../lib/flags";

export default function ProfileScreen() {
  useAccent(); // re-render in place when the app colour changes
  const premiumCardOn = useFlag("premiumCard");
  const aiFlag = useFlag("giftAi");
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, status } = useAuth();
  const { wishes, rooms, inbox, admin } = useWishpool();
  const { isPremium } = useSubscription();
  const prefs = usePrefs();
  // your own name / photo from the profile editor win over the account's
  // the same name, photo and colour your avatar has in rooms
  const me = useMe();
  const { unread } = useNews();
  const [viewH, setViewH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  // the bottom padding (insets.bottom + 120) is room for the tab bar: it fits when the
  // real content ends above the floating tab bar (about 64pt over the home indicator).
  // The old check kept a 114pt margin, so with the Premium card it scrolled for nothing.
  const fits = viewH && contentH ? contentH - insets.bottom - 120 <= viewH - insets.bottom - 64 : null;
  const shared = wishes.reduce((n, w) => n + w.rooms.length, 0);
  const gifting = rooms.reduce((n, r) => n + (r.demoLists || []).reduce((k, l) => k + l.wishes.filter((x) => x.reservedByMe).length, 0), 0);


  return (
    <View className="flex-1 bg-card">
      {/* scrolls only when it doesn't fit (small phones); then a soft fade under the status bar, like everywhere */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        className="flex-1 bg-card"
        scrollEnabled={fits === false}
        bounces={fits === false}
        onLayout={(e) => setViewH(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContentH(h)}
        scrollEventThrottle={16}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 4)}
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 16, paddingBottom: insets.bottom + 120 }}
      >
        <View className="items-center">
          {/* notifications from us (the admin page): a bell with a red count of unread */}
          <View style={{ position: "absolute", right: 0, top: 0, zIndex: 2 }}>
            <GlassCircle onPress={() => router.push("/news")} label={t("newsTitle")}>
              <Bell size={20} color={C.t1} strokeWidth={1.5} absoluteStrokeWidth />
            </GlassCircle>
            {unread ? (
              <View pointerEvents="none" style={{ position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: "#FF3B30", alignItems: "center", justifyContent: "center" }}>
                <Txt className="font-m700 text-[11px] text-white">{unread}</Txt>
              </View>
            ) : null}
          </View>
          {/* tap: edit name and photo */}
          <Press scaleTo={0.95} onPress={() => router.push("/profile-edit")} accessibilityLabel={t("editProfile")}>
            <Avatar m={me} size={92} />
            <AvatarBadge bg={C.raised} ring={C.card} style={{ right: -3, bottom: -3 }}>
              <Pencil size={14} color={C.t1} />
            </AvatarBadge>
          </Press>
          <Txt className="mt-4 font-m800 text-2xl">{me.name}</Txt>
          <Txt className="mt-1 text-[14.5px] text-t2">{t("statsLine", { w: wishes.length, r: rooms.length })}</Txt>
        </View>

        <View className="mt-6 flex-row gap-3">
          <Card className="flex-1 items-center bg-raised p-5">
            {/* always the logo blue, whatever the accent */}
            <Gift size={22} color="#0A82F9" />
            <Txt className="mt-2 font-m800 text-[22px]">{shared}</Txt>
            <Txt className="text-[12.5px] text-t2">{t("sharedStat")}</Txt>
          </Card>
          <Card className="flex-1 items-center bg-raised p-5">
            <Heart size={22} color="#FF4D8D" />
            {/* gifts you took in rooms (only known from demo content until the backend sends it) */}
            <Txt className="mt-2 font-m800 text-[22px]">{gifting}</Txt>
            <Txt className="text-[12.5px] text-t2">{t("giftingStat")}</Txt>
          </Card>
        </View>

        <View className="mt-3">
          <BirthdayCard />
        </View>

        {/* Premium: the offer under the birthday until you have it (in Telegram, for Stars) */}
        {premiumCardOn && showPremium(admin) && !isPremium ? (
          <View className="mt-3">
            <PremiumCard />
          </View>
        ) : null}

        {/* Telegram: the iPhone app in the App Store */}
        {showAppStoreCard() ? (
          <View className="mt-3">
            <AppStoreCard />
          </View>
        ) : null}

        <View className="mt-8">
          <SettingsGroup>
            {/* friends, with a red count while requests / room invitations wait */}
            <SettingsCell
              icon={Users}
              tint="#34C759"
              label={t("friendsTitle")}
              onPress={() => router.push(status === "signedIn" ? "/friends" : "/friends-guest")}
              chevron
              right={
                inbox ? (
                  <View className="ml-2 h-6 min-w-6 items-center justify-center rounded-full px-2" style={{ backgroundColor: "#FF3B30" }}>
                    <Txt className="font-m700 text-[13px] text-white">{inbox}</Txt>
                  </View>
                ) : null
              }
            />
            {/* once you have Premium: its own page (colour, icon, subscription) */}
            {showPremium(admin) && (isPremium || admin || PREVIEW_PREMIUM) ? <SettingsCell icon={Crown} tint={C.blue} label="Premium" onPress={() => router.push("/premium")} /> : null}
            <SettingsCell icon={Settings} tint="#8E8E93" label={t("settings")} onPress={() => router.push("/settings")} />
            {/* always here, even with the star on Wishes hidden in Settings */}
            {aiFlag ? <SettingsCell icon={Sparkles} tint="#00C7BE" label="Wishpool AI" onPress={() => { track("ai_profile"); router.push(status === "signedIn" ? "/gift-ai" : "/sign-in-options"); }} /> : null}
          </SettingsGroup>
        </View>
        {/* guest: just the button, the data-on-this-phone note lives on Wishes */}
        {status === "guest" && !prefs.demo ? (
          <View>
            <Pill full onPress={() => router.push("/sign-in-options")}>{t("signInLogin")}</Pill>
          </View>
        ) : null}
      </ScrollView>
      {scrolled ? <LinearGradient pointerEvents="none" colors={[C.card, hex(C.card, 0)]} style={{ position: "absolute", top: insets.top, left: 0, right: 0, height: 32 }} /> : null}
      <TabBarFade />
      <StatusBarBackdrop color={C.card} />
    </View>
  );
}
