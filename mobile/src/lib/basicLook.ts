// Premium is gone (it lapsed, or the trial was declined): every room goes back
// to the basic folder, the one everybody gets, the plain tinted folder with a
// colour and a sticker from the free pickers. Nothing is deleted: the look
// stays in the room's data and comes back the moment Premium is on again, so
// the edit screens must read the room through rawRoom(), never through the
// rooms this strips (or saving a name would write the basic look back).
import { defaultSticker, isStickerLocked } from "../subscription/featureFlags";
import { ROOM_COLORS } from "../theme/tokens";
import type { Room } from "../types";

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** A custom colour (premium) snaps to the nearest of the six free ones, so the
 *  folder keeps roughly the colour she chose instead of jumping to blue. */
export function nearestRoomColor(tint: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(tint)) return ROOM_COLORS[0];
  if (ROOM_COLORS.some((c) => c.toLowerCase() === tint.toLowerCase())) return tint;
  const [r, g, b] = rgb(tint);
  let best = ROOM_COLORS[0], bestD = Infinity;
  for (const c of ROOM_COLORS) {
    const [cr, cg, cb] = rgb(c);
    // weighted so the match follows the eye rather than the raw numbers
    const d = 2 * (r - cr) ** 2 + 4 * (g - cg) ** 2 + 3 * (b - cb) ** 2;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** The room as it looks without Premium. `locked` false gives it back untouched. */
export function basicLook(room: Room, locked: boolean, stickerCfg?: Parameters<typeof defaultSticker>[0]): Room {
  if (!locked) return room;
  const custom = !ROOM_COLORS.some((c) => c.toLowerCase() === (room.tint || "").toLowerCase());
  const lockedSticker = isStickerLocked(room.emoji || "", false);
  if (!room.skin && !room.cover && !room.charms?.length && !room.tag && !custom && !lockedSticker) return room;
  return {
    ...room,
    skin: undefined,
    cover: undefined,
    charms: undefined,
    tag: undefined,
    stickerPos: lockedSticker ? "" : room.stickerPos,
    tint: custom ? nearestRoomColor(room.tint) : room.tint,
    emoji: lockedSticker ? defaultSticker(stickerCfg) : room.emoji,
  };
}
