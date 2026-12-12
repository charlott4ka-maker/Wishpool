// Most trials start on the day of the install (RevenueCat: 82% the same day), so
// the paywall shows by itself: on every launch (the app fully closed and opened
// again) while someone has no Premium (her call, 2026-12-12; the admin flag
// "paywallEveryLaunch"), or, with that flag off, only once ever.
// Its × closes it as usual; nothing free is locked behind it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { useFlag } from "../lib/flags";
import { PREMIUM_ENABLED } from "../subscription/featureFlags";
import { useSubscription } from "../subscription/SubscriptionContext";

const KEY = "wp_first_paywall";
// once per launch: a module value lives until the app is closed (or restarted by an update)
let shownThisLaunch = false;

export function FirstPaywall() {
  const router = useRouter();
  const { isPremium, loading } = useSubscription();
  const everyLaunch = useFlag("paywallEveryLaunch");
  // only over the Wishes tab: not on top of an invite, a shared link or another screen
  const path = usePathname();
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    if (Platform.OS === "web" || !PREMIUM_ENABLED || loading || isPremium || shownThisLaunch) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    AsyncStorage.getItem(KEY)
      .then((seen) => {
        if (seen && !everyLaunch) return;
        // a moment after the Wishes tab is up, so it slides in over the app
        timer = setTimeout(() => {
          if (pathRef.current !== "/" || shownThisLaunch) return; // next launch then
          shownThisLaunch = true;
          AsyncStorage.setItem(KEY, "1").catch(() => {});
          router.push({ pathname: "/paywall", params: { src: "onboarding" } });
        }, 1200);
      })
      .catch(() => {});
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [loading, isPremium, everyLaunch]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
