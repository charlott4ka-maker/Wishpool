// Home-screen widgets (Premium, iOS): the nearest occasion, what is coming up,
// your own wishes and a shortcut that pastes a shop link into a new wish
// (targets/widget/Widgets.swift). The app writes one JSON string into the App
// Group whenever rooms, wishes, Premium or the language change; the widgets
// count the days themselves, so they move at midnight without the app being
// opened. Every word a widget shows is translated here and travels in `s`, so
// the widgets carry no copy of their own.
import { useEffect } from "react";
import { Platform } from "react-native";

import { useT } from "../i18n";
import { useWishpool, wishImages } from "../store/WishpoolContext";
import { useSubscription } from "../subscription/SubscriptionContext";
import type { Room } from "../types";

export const APP_GROUP = "group.app.wishpool.ios";
// loaded only when the widgets run: a build without the widget module (they're off,
// WIDGETS_ENABLED) must not touch it, or the app fails at start
// eslint-disable-next-line @typescript-eslint/no-require-imports
const lib = () => require("@bacons/apple-targets") as typeof import("@bacons/apple-targets");
let storeInst: InstanceType<ReturnType<typeof lib>["ExtensionStorage"]> | null = null;
const store = () => (storeInst ??= new (lib().ExtensionStorage)(APP_GROUP));

const initial = (name: string) => (name.trim()[0] || "?").toUpperCase();

/** days to the next MM-DD (this year or next): birthdays come round every year */
function daysToBirthday(date?: string): number | null {
  if (!date) return null;
  const [, m, d] = date.split("-").map(Number);
  if (!m || !d) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), m - 1, d);
  if (next < today) next = new Date(now.getFullYear() + 1, m - 1, d);
  return Math.round((next.getTime() - today.getTime()) / 86400000);
}

/** days to a fixed date, which is gone once it passes */
function daysToDate(date?: string): number | null {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / 86400000);
}

export function WidgetSync() {
  const { rooms, wishes } = useWishpool();
  const { isPremium } = useSubscription();
  const { t, lang } = useT();

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    // Every room with a date ahead, nearest first. A birthday comes round every
    // year, so it is sent as MM-DD and the widget rolls it over itself; any
    // other date is a one-off and drops off the list once it has passed.
    const occasions = rooms
      .filter((r) => r.eventDate)
      .map((r) => {
        const bday = r.type === "birthday";
        const n = bday ? daysToBirthday(r.eventDate) : daysToDate(r.eventDate);
        const who = bday && r.bdayMode === "other" && r.celebrantName ? r.celebrantName : r.name;
        return { r, n, who, bday };
      })
      .filter((x): x is { r: Room; n: number; who: string; bday: boolean } => x.n != null && x.n >= 0)
      .sort((a, b) => a.n - b.n)
      .slice(0, 4)
      .map(({ r, who, bday }) => ({
        roomId: r.id,
        name: who,
        kind: bday ? t("wgBday") : r.type === "couple" ? t("wgKindAnniv") : r.eventTitle || t("wgKindEvent"),
        cap: bday ? t("wgUntilBday") : r.type === "couple" ? t("wgUntilAnniv") : t("wgUntilEvent"),
        md: bday ? (r.eventDate || "").slice(5) : null,
        date: bday ? null : r.eventDate || null,
        color: r.tint,
        initial: initial(who),
        sticker: r.emoji,
      }));

    const payload = {
      premium: isPremium ? 1 : 0,
      lang,
      next: occasions[0] || null,
      soon: occasions.slice(0, 3),
      // your own list: how many, and the newest few for the grid. A photo if the
      // wish has one (the widget downloads and keeps it), else its sticker; a
      // guest's photo lives in the app's own folder, which the widget can't
      // read, so only an uploaded one travels.
      wishes: {
        n: wishes.length,
        items: wishes
          .filter((w) => !w.giftedAt)
          .slice(0, 4)
          .map((w) => {
            const img = wishImages(w)[0] || "";
            return { img: img.startsWith("http") ? img : null, sticker: w.emoji };
          }),
      },
      s: {
        today: t("evToday"),
        nextEmpty: t("wgNextEmpty"),
        soonTitle: t("wgSoonTitle"),
        soonEmpty: t("wgSoonEmpty"),
        wishesTitle: t("wgWishesTitle"),
        wishesEmpty: t("wgWishesEmpty"),
        pasteTitle: t("wgPasteTitle"),
        pasteBtn: t("wgPasteBtn"),
        inDays: t("wgInDays"),
        locked: t("wgLocked"),
      },
    };
    store().set("wp_widget", JSON.stringify(payload));
    lib().ExtensionStorage.reloadWidget();
  }, [rooms, wishes, isPremium, lang, t]);

  return null;
}
