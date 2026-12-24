// Alternate app icons (Premium). Icon files are declared in app.json under the
// expo-alternate-app-icons plugin; names here must match those entries.

import { requireOptionalNativeModule } from "expo";

import { Platform } from "react-native";
import type { ImageSourcePropType } from "react-native";

import { accent } from "../theme/accent";

/** "Glow" is the blue one; the others are the same icon in each app colour (build 46+) */
export type AppIconName = "Glow" | "GlowViolet" | "GlowPink" | "GlowCoral" | "GlowGreen" | "GlowTeal" | "NewYear" | null;

const GLOW_BY_ACCENT: Record<string, AppIconName> = { blue: "Glow", violet: "GlowViolet", pink: "GlowPink", coral: "GlowCoral", green: "GlowGreen", teal: "GlowTeal" };
export const isGlow = (n: AppIconName | string | null | undefined) => !!n && String(n).startsWith("Glow");
/** the Glow icon in the app colour (blue for anything unknown) */
export const glowFor = (accentId: string): AppIconName => (colourIcons() && GLOW_BY_ACCENT[accentId]) || "Glow";
// the coloured Glow icons exist only in native builds from 47 on (1.1.4 build 45 lacks them,
// and OTAs reach both), so ask the build number; unknown means no
function colourIcons(): boolean {
  try {
    const m = requireOptionalNativeModule("ExpoApplication") as { nativeBuildVersion?: string } | null;
    return Number(m?.nativeBuildVersion || 0) >= 46;
  } catch {
    return false;
  }
}
/** the picture of the Glow icon in each colour, for the picker */
export const GLOW_IMAGES: Record<string, ImageSourcePropType> = {
  Glow: require("../../assets/icons/glow.png"),
  GlowViolet: require("../../assets/icons/glow-violet.png"),
  GlowPink: require("../../assets/icons/glow-pink.png"),
  GlowCoral: require("../../assets/icons/glow-coral.png"),
  GlowGreen: require("../../assets/icons/glow-green.png"),
  GlowTeal: require("../../assets/icons/glow-teal.png"),
};

export type AppIconOption = {
  /** null = the default icon. */
  name: AppIconName;
  titleKey: string;
  image: ImageSourcePropType;
  /** only in the New Year season */
  season?: "newYear";
};

// the default star; the Premium one (a glass star glowing on our dark blue);
// and the same icon in burgundy with the New Year star
export const APP_ICONS: AppIconOption[] = [
  { name: null, titleKey: "iconClassic", image: require("../../assets/icon.png") },
  { name: "Glow", titleKey: "iconGlow", image: require("../../assets/icons/glow.png") },
  { name: "NewYear", titleKey: "iconNewYear", image: require("../../assets/icons/newyear.png"), season: "newYear" },
];

// The native module isn't in Expo Go or on web. Importing the package there
// throws (and Expo Go shows it as a red error even inside try/catch), so check
// for the native side first and only then load the package.
type IconsModule = typeof import("expo-alternate-app-icons");
let mod: IconsModule | null | undefined;
function icons(): IconsModule | null {
  if (mod === undefined) {
    mod = requireOptionalNativeModule("ExpoAlternateAppIcons") ? (require("expo-alternate-app-icons") as IconsModule) : null;
  }
  return mod;
}

export const appIconsSupported = (): boolean => {
  // alternate icons are an iOS feature; on Android the same thing needs activity-alias
  if (Platform.OS !== "ios") return false;
  try {
    return !!icons()?.supportsAlternateIcons;
  } catch {
    return false;
  }
};

export function currentAppIcon(): AppIconName {
  try {
    return (icons()?.getAppIconName() as AppIconName) || null;
  } catch {
    return null;
  }
}

export async function changeAppIcon(name: AppIconName, isPremium: boolean): Promise<boolean> {
  if (name && !isPremium) return false; // going back to the default icon is always allowed
  if (!appIconsSupported()) return false;
  // "Glow" means the Glow icon in the current app colour
  const want = isGlow(name) ? glowFor(accent().id) : name;
  try {
    await icons()!.setAlternateAppIcon(want);
  } catch (e) {
    if (want === name) throw e;
    await icons()!.setAlternateAppIcon("Glow");
  }
  return true;
}

/** A new app colour picked while on Glow: the icon follows it. Only on a pick
 *  (iOS shows its own alert on every icon change), never by itself. */
export async function glowFollowAccent(accentId: string) {
  try {
    const cur = currentAppIcon();
    const want = glowFor(accentId);
    if (isGlow(cur) && cur !== want && appIconsSupported()) await icons()!.setAlternateAppIcon(want);
  } catch {}
}

/** "i=glow" for links people share, so the link preview shows the icon they use
 *  (the server puts it in the page's touch icon); empty for the classic one. */
export function shareIconParam(): string {
  const name = currentAppIcon();
  return name ? `i=${String(name).toLowerCase()}` : "";
}
