// Someone hid the Wishpool AI star (Settings › General) and then got Premium:
// once, right after the purchase, ask whether to bring the star back, since the
// chat can now do more (wishes from a link, gift reviews). Only on a real
// change from "no Premium" to "Premium" within this session, never at launch.
import { useEffect, useRef } from "react";
import { Alert, Platform } from "react-native";
import { useT } from "../i18n";
import { track } from "../lib/track";
import { setPref, usePrefs } from "../settings/prefs";
import { useSubscription } from "../subscription/SubscriptionContext";

export function AiBackAsk() {
  const { isPremium, loading } = useSubscription();
  const hidden = usePrefs().aiStar === false;
  const { t } = useT();
  const prev = useRef<boolean | null>(null);

  useEffect(() => {
    if (loading) return;
    const was = prev.current;
    prev.current = isPremium;
    if (was !== false || !isPremium || !hidden) return;
    const on = () => { setPref("aiStar", true); track("ai_star_back"); };
    // after the paywall has closed
    const id = setTimeout(() => {
      track("ai_back_ask");
      if (Platform.OS === "web") {
        if (typeof window !== "undefined" && window.confirm(t("aiBackTitle") + "\n\n" + t("aiBackText"))) on();
        return;
      }
      Alert.alert(t("aiBackTitle"), t("aiBackText"), [
        { text: t("aiBackNo"), style: "cancel" },
        { text: t("aiBackYes"), style: "default", onPress: on },
      ]);
    }, 1500);
    return () => clearTimeout(id);
  }, [isPremium, loading, hidden, t]);

  return null;
}
