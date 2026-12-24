// Asking for a store rating: the system prompt (Apple, and Google's in-app
// review on Android, decide whether it actually shows, at most 3 times a year
// on iOS), at moments where the app has just
// done something good, not where the person has just done work:
//   wish    the 3rd wish added, and the 10th
//   draw    the gift box opened and showed who you got in a Secret Santa
//   room    someone else is in a room of yours, so the invite worked
// Each moment asks once, at most 3 times in all, 60 days apart, and never in
// the five minutes after the paywall (nobody rates an app that just asked for
// money). No "do you like the app?" pre-question: App Review doesn't allow
// filtering. Settings also has "Rate Wishpool", which opens the review page.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform } from "react-native";

import { flagOn } from "./flags";

const KEY = "wp_review";
const ASK_AT = [3, 10];
const MAX = 3;
const GAP = 60 * 24 * 60 * 60 * 1000;
const AFTER_PAYWALL = 5 * 60 * 1000;
export const REVIEW_URL =
  Platform.OS === "android"
    ? "market://details?id=app.wishpool.android"
    : "itms-apps://apps.apple.com/app/id6825104468?action=write-review";
/** where the market:// link cannot open (no Play app): the web page */
const REVIEW_URL_WEB = "https://play.google.com/store/apps/details?id=app.wishpool.android";

type State = { added: number; askedAt: number; asks: number; used: string[] };

const read = async (): Promise<State> => ({ added: 0, askedAt: 0, asks: 0, used: [], ...JSON.parse((await AsyncStorage.getItem(KEY)) || "{}") });

let paywallAt = 0;
/** The paywall opened: hold the ask off for a few minutes. */
export const paywallShown = () => {
  paywallAt = Date.now();
};

/** Everything the moment itself doesn't decide. */
const allowed = (s: State, moment: string) =>
  !s.used.includes(moment) && s.asks < MAX && Date.now() - s.askedAt > (s.asks ? GAP : 0) && Date.now() - paywallAt > AFTER_PAYWALL;

async function prompt(moment: string, count: boolean) {
  if (Platform.OS === "web" || !flagOn("ratePrompt")) return;
  try {
    const s = await read();
    if (count) s.added++;
    // a counted moment is the same moment every time, so it keeps its own place in `used`
    const key = count ? `${moment}${s.added}` : moment;
    const due = (count ? ASK_AT.includes(s.added) : true) && allowed(s, key);
    if (due) {
      s.asks++;
      s.askedAt = Date.now();
      s.used.push(key);
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(s));
    if (!due) return;
    // a build without the native module (an update over an older build) just skips it
    const StoreReview = require("expo-store-review") as typeof import("expo-store-review");
    if (!(await StoreReview.hasAction())) return;
    // after the sheet has closed and the toast has shown
    setTimeout(() => StoreReview.requestReview().catch(() => {}), 1500);
  } catch {
    // never in the way of what the person was doing
  }
}

/** Call after a new wish was added (not edits, not undo). */
export const wishAdded = (demo: boolean) => (demo ? undefined : prompt("wish", true));

/** Call once the Secret Santa reveal has been closed: the happiest moment we have. */
export const drawRevealed = () => prompt("draw", false);

/** Call when a room of yours has somebody else in it: the invite worked. */
export const roomJoined = () => prompt("room", false);

export const openReviewPage = () =>
  Linking.openURL(REVIEW_URL).catch(() => {
    if (Platform.OS === "android") Linking.openURL(REVIEW_URL_WEB).catch(() => {});
  });
