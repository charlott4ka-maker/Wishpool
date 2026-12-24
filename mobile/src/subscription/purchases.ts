// RevenueCat (react-native-purchases) behind a small interface, so screens
// never import the SDK directly and the app still runs where it can't work:
// Expo Go, simulators without StoreKit config, a build without an API key.
// In those cases a mock store is used: in dev builds (or with
// EXPO_PUBLIC_REVENUECAT_MOCK=1) "buying" flips Premium on locally; in a release
// build without a key it offers nothing, so Premium can't be unlocked for free.
//
// RevenueCat setup (dashboard):
//   Entitlement id: "premium"
//   Offering: "default" with monthly + annual packages
//   Products: App Store Connect auto-renewable subscriptions and the Google
//     Play subscriptions with the same ids, e.g.
//     app.wishpool.premium.monthly, app.wishpool.premium.annual

import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

import { IN_TG, tgOpenInvoice, tgLanguage } from "../lib/telegram";
import { api } from "../services/api";
import { setGift } from "./gift";

export const ENTITLEMENT_ID = "premium";

export type PremiumPackage = {
  id: string;
  /** "monthly" | "annual" | ... from RevenueCat's packageType. */
  kind: string;
  title: string;
  priceString: string;
  /** Numeric price, for "per month" and "save N%". */
  price: number;
  currencyCode: string;
  /** "2,50 $" for an annual plan; null when the store doesn't give it. */
  pricePerMonthString: string | null;
  /** Free trial length in days (0 = no trial). */
  trialDays: number;
  /** SDK object, passed back to purchase(). */
  raw?: unknown;
};

export interface PurchasesAdapter {
  mock: boolean;
  init(appUserId: string | null): Promise<void>;
  isPremium(): Promise<boolean>;
  packages(): Promise<PremiumPackage[]>;
  purchase(pkg: PremiumPackage): Promise<boolean>;
  restore(): Promise<boolean>;
  onChange(cb: (isPremium: boolean) => void): () => void;
  /** when the current period ends: the next payment if it renews, null if unknown */
  expiresAt(): Promise<{ date: Date; renews: boolean } | null>;
  /** test builds only (mock store): take Premium away again */
  resetMock?(): void;
}

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || "";
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || "";
// RevenueCat has one public SDK key per store ("appl_..." for the App Store,
// "goog_..." for Google Play); the web build (Telegram) sells through Stars and
// never gets here.
const STORE_KEY = Platform.OS === "ios" ? IOS_KEY : Platform.OS === "android" ? ANDROID_KEY : "";
// The store build (channel "production") never uses the pretend store, even if an update was
// published with EXPO_PUBLIC_REVENUECAT_MOCK left on in the shell (2026-11-24: that showed the
// test prices 24,99 $ / 4,99 $ in the real 1.0.2 build).
const STORE_BUILD = (() => {
  try {
    return (require("expo-updates") as typeof import("expo-updates")).channel === "production";
  } catch {
    return false;
  }
})();
const FORCE_MOCK = process.env.EXPO_PUBLIC_REVENUECAT_MOCK === "1" && !STORE_BUILD;
const IN_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

const MOCK_KEY = "wp_mock_premium";
function createMock(fakePurchases: boolean): PurchasesAdapter {
  let premium = false;
  let until: Date | null = null;
  const subs = new Set<(v: boolean) => void>();
  const set = (v: boolean) => {
    premium = v;
    subs.forEach((cb) => cb(v));
    // test builds keep the pretend purchase across restarts
    if (fakePurchases) AsyncStorage.setItem(MOCK_KEY, v && until ? until.toISOString() : "").catch(() => {});
  };
  if (fakePurchases)
    AsyncStorage.getItem(MOCK_KEY)
      .then((iso) => {
        if (iso && new Date(iso) > new Date()) {
          until = new Date(iso);
          set(true);
        }
      })
      .catch(() => {});
  return {
    mock: true,
    async init() {},
    async isPremium() {
      return premium;
    },
    async packages() {
      if (!fakePurchases) return [];
      return [
        { id: "mock_annual", kind: "annual", title: "Wishpool Premium", priceString: "24,99 $", price: 24.99, currencyCode: "USD", pricePerMonthString: "2,08 $", trialDays: 7 },
        { id: "mock_monthly", kind: "monthly", title: "Wishpool Premium", priceString: "4,99 $", price: 4.99, currencyCode: "USD", pricePerMonthString: "4,99 $", trialDays: 0 },
      ];
    },
    async purchase(pkg) {
      if (!fakePurchases) throw new Error("purchases_unavailable");
      // a pretend period: a year (with the trial: 7 days first) or a month
      const d = new Date();
      if (pkg.kind === "monthly") d.setMonth(d.getMonth() + 1);
      else if (pkg.trialDays) d.setDate(d.getDate() + pkg.trialDays);
      else d.setFullYear(d.getFullYear() + 1);
      until = d;
      set(true);
      return true;
    },
    async restore() {
      return premium;
    },
    onChange(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    async expiresAt() {
      return premium && until ? { date: until, renews: true } : null;
    },
    resetMock() {
      until = null;
      set(false);
    },
  };
}

const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
function trialDays(intro: { price: number; periodUnit: string; periodNumberOfUnits: number } | null): number {
  if (!intro || intro.price > 0) return 0;
  return (UNIT_DAYS[intro.periodUnit] || 0) * intro.periodNumberOfUnits;
}

function createRevenueCat(): PurchasesAdapter {
  // Required lazily: the native module isn't there in Expo Go.
  const Purchases = require("react-native-purchases").default as typeof import("react-native-purchases").default;
  const active = (info: { entitlements: { active: Record<string, unknown> } }) => !!info.entitlements.active[ENTITLEMENT_ID];
  return {
    mock: false,
    async init(appUserId) {
      if (!(await Purchases.isConfigured())) {
        Purchases.configure({ apiKey: STORE_KEY, appUserID: appUserId || undefined });
      } else if (appUserId) {
        await Purchases.logIn(appUserId);
      } else if (!(await Purchases.isAnonymous())) {
        // signed out: back to an anonymous store user, or the last account's
        // Premium stayed on for the guest (2026-12-02); what this Apple ID
        // really bought still comes back through its receipt
        await Purchases.logOut();
      }
      // Bought as a guest, then signed in (or the other way round): the purchase
      // belongs to this Apple ID, so hand it to whoever is signed in now. A silent
      // sync (no Apple ID prompt), only when the store shows no Premium yet
      // (2026-12-02: a trial taken as a guest vanished on sign-in).
      if (!active(await Purchases.getCustomerInfo())) {
        try {
          await Purchases.syncPurchases();
        } catch {
          /* offline: the next launch tries again */
        }
      }
    },
    async isPremium() {
      return active(await Purchases.getCustomerInfo());
    },
    async packages() {
      const offerings = await Purchases.getOfferings();
      return (offerings.current?.availablePackages || []).map((p) => ({
        id: p.identifier,
        kind: String(p.packageType).toLowerCase(),
        title: p.product.title,
        priceString: p.product.priceString,
        price: p.product.price,
        currencyCode: p.product.currencyCode,
        pricePerMonthString: p.product.pricePerMonthString,
        trialDays: trialDays(p.product.introPrice),
        raw: p,
      }));
    },
    async purchase(pkg) {
      try {
        const { customerInfo } = await Purchases.purchasePackage(pkg.raw as any);
        return active(customerInfo);
      } catch (e: any) {
        if (e && e.userCancelled) return false;
        throw e;
      }
    },
    async restore() {
      return active(await Purchases.restorePurchases());
    },
    async expiresAt() {
      const e = (await Purchases.getCustomerInfo()).entitlements.active[ENTITLEMENT_ID] as { expirationDate?: string | null; willRenew?: boolean } | undefined;
      return e?.expirationDate ? { date: new Date(e.expirationDate), renews: !!e.willRenew } : null;
    },
    onChange(cb) {
      const listener = (info: any) => cb(active(info));
      Purchases.addCustomerInfoUpdateListener(listener);
      return () => {
        Purchases.removeCustomerInfoUpdateListener(listener);
      };
    },
  };
}

// The Telegram Mini App sells Premium for Stars (server/stars.js): the bot sends an
// invoice, Telegram's own sheet takes the payment, and the server turns it into
// Premium the way an admin gift works (it comes back in /state as premiumGift,
// stars: true). So this store never says "premium" itself: the gift does.
function createStars(): PurchasesAdapter {
  const lang = (tgLanguage() || "").slice(0, 2);
  // the bot's note about the payment can land a moment after Telegram's sheet closes
  const waitForGift = async (tries: number) => {
    for (let i = 0; i < tries; i++) {
      try {
        const { gift } = await api.starsStatus();
        if (gift && gift.until > Date.now()) {
          setGift(gift);
          return true;
        }
      } catch {
        /* offline for a moment: try again */
      }
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  };
  return {
    mock: false,
    async init() {},
    async isPremium() {
      return false;
    },
    async packages() {
      const { plans } = await api.starsPlans();
      return plans.map((p) => ({
        id: p.id,
        kind: p.id === "year" ? "annual" : "monthly",
        title: "Wishpool Premium",
        priceString: `${p.stars} ⭐`,
        price: p.stars,
        currencyCode: "XTR",
        pricePerMonthString: null,
        trialDays: 0,
      }));
    },
    async purchase(pkg) {
      const { url } = await api.starsInvoice(pkg.id, lang);
      const status = await tgOpenInvoice(url);
      if (status === "cancelled") return false;
      if (status === "failed") throw new Error("stars_failed");
      // paid (or pending): Premium turns on once the server has the payment
      return waitForGift(status === "paid" ? 10 : 4);
    },
    async restore() {
      return waitForGift(1);
    },
    async expiresAt() {
      return null;
    },
    onChange() {
      return () => {};
    },
  };
}

export const purchases: PurchasesAdapter = IN_TG
  ? createStars()
  : STORE_KEY && !FORCE_MOCK && !IN_EXPO_GO
    ? createRevenueCat()
    : createMock(__DEV__ || FORCE_MOCK);
