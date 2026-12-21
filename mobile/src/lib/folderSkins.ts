// Premium folder looks: the back and the front of the folder as pictures (made
// with GPT from our folder silhouette, design/folders), with the wish photos
// tucked in between. The server keeps a room's look as `skin` (FOLDER_SKINS in
// server/util.js lists the same ids).

import { brandSkin } from "./brands";

export type FolderSkin = { id: string; back: number; front: number; /** the bare material (inside of the front), for the room screen's backdrop */ tex: number };

export const FOLDER_SKINS: FolderSkin[] = [
  { id: "suede", back: require("../../assets/folders/suede_back.webp"), front: require("../../assets/folders/suede_front.webp"), tex: require("../../assets/folders/suede_tex.webp") },
  { id: "fawn", back: require("../../assets/folders/fawn_back.webp"), front: require("../../assets/folders/fawn_front.webp"), tex: require("../../assets/folders/fawn_tex.webp") },
  { id: "pinkleo", back: require("../../assets/folders/pinkleo_back.webp"), front: require("../../assets/folders/pinkleo_front.webp"), tex: require("../../assets/folders/pinkleo_tex.webp") },
  { id: "croc", back: require("../../assets/folders/croc_back.webp"), front: require("../../assets/folders/croc_front.webp"), tex: require("../../assets/folders/croc_tex.webp") },
  { id: "knit", back: require("../../assets/folders/knit_back.webp"), front: require("../../assets/folders/knit_front.webp"), tex: require("../../assets/folders/knit_tex.webp") },
  { id: "puffer", back: require("../../assets/folders/puffer_back.webp"), front: require("../../assets/folders/puffer_front.webp"), tex: require("../../assets/folders/puffer_tex.webp") },
  { id: "cow", back: require("../../assets/folders/cow_back.webp"), front: require("../../assets/folders/cow_front.webp"), tex: require("../../assets/folders/cow_tex.webp") },
  { id: "airmail", back: require("../../assets/folders/airmail_back.webp"), front: require("../../assets/folders/airmail_front.webp"), tex: require("../../assets/folders/airmail_tex.webp") },
  { id: "frog", back: require("../../assets/folders/frog_back.webp"), front: require("../../assets/folders/frog_front.webp"), tex: require("../../assets/folders/frog_tex.webp") },
  { id: "chrome", back: require("../../assets/folders/chrome_back.webp"), front: require("../../assets/folders/chrome_front.webp"), tex: require("../../assets/folders/chrome_tex.webp") },
  { id: "giftwrap", back: require("../../assets/folders/giftwrap_back.webp"), front: require("../../assets/folders/giftwrap_front.webp"), tex: require("../../assets/folders/giftwrap_tex.webp") },
  { id: "gummy", back: require("../../assets/folders/gummy_back.webp"), front: require("../../assets/folders/gummy_front.webp"), tex: require("../../assets/folders/gummy_tex.webp") },
  { id: "xmas", back: require("../../assets/folders/xmas_back.webp"), front: require("../../assets/folders/xmas_front.webp"), tex: require("../../assets/folders/xmas_tex.webp") },
  { id: "violet", back: require("../../assets/folders/violet_back.webp"), front: require("../../assets/folders/violet_front.webp"), tex: require("../../assets/folders/violet_tex.webp") },
  { id: "web", back: require("../../assets/folders/web_back.webp"), front: require("../../assets/folders/web_front.webp"), tex: require("../../assets/folders/web_tex.webp") },
  { id: "wishful", back: require("../../assets/folders/wishful_back.webp"), front: require("../../assets/folders/wishful_front.webp"), tex: require("../../assets/folders/wishful_tex.webp") },
  { id: "cyano", back: require("../../assets/folders/cyano_back.webp"), front: require("../../assets/folders/cyano_front.webp"), tex: require("../../assets/folders/cyano_tex.webp") },
  { id: "stripes", back: require("../../assets/folders/stripes_back.webp"), front: require("../../assets/folders/stripes_front.webp"), tex: require("../../assets/folders/stripes_tex.webp") },
  { id: "sky", back: require("../../assets/folders/sky_back.webp"), front: require("../../assets/folders/sky_front.webp"), tex: require("../../assets/folders/sky_tex.webp") },
];

/** The picker's list: the admin page's order first (the rest after, as listed here), hidden ones left out. */
export function orderedSkins(cfg?: { order?: string[]; hidden?: string[] }): FolderSkin[] {
  const order = cfg?.order || [];
  const hidden = new Set(cfg?.hidden || []);
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length + FOLDER_SKINS.findIndex((s) => s.id === id));
  return FOLDER_SKINS.filter((s) => !hidden.has(s.id)).sort((a, b) => rank(a.id) - rank(b.id));
}

/** a premium look (bundled) or a brand's free one (lib/brands.ts, by URL) */
export const folderSkin = (id?: string): { back: number | { uri: string }; front: number | { uri: string }; tex: number | { uri: string } | null } | undefined =>
  id ? FOLDER_SKINS.find((s) => s.id === id) || brandSkin(id) : undefined;
