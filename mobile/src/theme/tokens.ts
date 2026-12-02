import { accent } from "./accent";

// Tokens for the iOS app (tailwind.config.js has the same colours). Surfaces
// follow the block layout: blocks (card) on a lighter page (bg) with 4pt gaps.
// Use Tailwind classes for layout; these are for props that take raw values
// (icon colors, SVG fills, shadows, gradients).
export const C = {
  bg: "#222831",
  card: "#15181D",
  card2: "#222831",
  /** cards on screens whose own fill is the block colour (profile, settings) */
  raised: "#1E2228",
  line: "rgba(255,255,255,0.08)",
  t1: "#FFFFFF",
  t2: "#8B93A3",
  t3: "#626B7D",
  /** placeholder (and the search glass) in inputs: a cool grey that sits on the blue-grey fill */
  hint: "#6B7487",
  // the accent (logo blue by default; Premium themes change it, see theme/accent.ts)
  get blue(): string {
    return accent().base;
  },
  get blueSoft(): string {
    return accent().soft;
  },
  get blueLine(): string {
    return accent().line;
  },
  get blueText(): string {
    return accent().text;
  },
  green: "#34C759",
  greenText: "#7EE29A",
  danger: "#FF5A5A",
  gold: "#FFC94D",
  // the strip that peeks out from behind a block (sign-in prompt): the app icon's
  // blue by default; with another app colour, a deeper shade of that colour
  get brand(): string {
    const a = accent();
    return a.id === "blue" ? "#047DFB" : mixHex(a.base, "#0B0E12", 0.38);
  },
  get brand2(): string {
    const a = accent();
    return a.id === "blue" ? "#2290F6" : mixHex(a.base, "#0B0E12", 0.2);
  },
};

// Exactly two control heights.
export const H = { lg: 52, sm: 40 } as const;
export const R = { card: 26, tile: 18, sheet: 32, pill: 999 } as const;
// Spacing scale: 4 / 8 / 12 / 16 / 24 / 32.
export const S = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

export const ROOM_COLORS = ["#0A82F9", "#38BDF8", "#34C759", "#FF7A45", "#FF4D8D", "#AF52DE"];

export function hex(h: string, a: number): string {
  const n = h.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export function mixHex(c1: string, c2: string, k: number): string {
  const p = (c: string) => [0, 2, 4].map((i) => parseInt(c.replace("#", "").slice(i, i + 2), 16));
  const a = p(c1), b = p(c2);
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, "0")).join("");
}
