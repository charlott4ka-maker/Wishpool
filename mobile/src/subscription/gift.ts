// Premium handed out on the admin page (a gift: for a while or forever, no
// purchase). It comes with /state; the subscription context adds it to the
// store's own status, so a gift unlocks everything a purchase does.
import { useEffect, useState } from "react";

/** stars: bought for Telegram Stars (server/stars.js), not handed out */
export type Gift = { until: number; forever: boolean; stars?: boolean } | null;

let gift: Gift = null;
const subs = new Set<(g: Gift) => void>();

export function setGift(g: Gift | undefined) {
  const next = g && typeof g.until === "number" ? { until: g.until, forever: !!g.forever, stars: !!g.stars } : null;
  if (next?.until === gift?.until && next?.forever === gift?.forever && next?.stars === gift?.stars) return;
  gift = next;
  subs.forEach((cb) => cb(next));
}

export const giftActive = (g: Gift) => !!g && g.until > Date.now();

export function useGift(): Gift {
  const [g, setG] = useState(gift);
  useEffect(() => {
    subs.add(setG);
    setG(gift);
    return () => {
      subs.delete(setG);
    };
  }, []);
  return g;
}
