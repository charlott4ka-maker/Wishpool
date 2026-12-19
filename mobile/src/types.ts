// Shapes returned by the Wishpool backend (server/app.js), shared with the web app.

export type Member = {
  id: string;
  name: string;
  color: string;
  photo?: string | null;
  blocked?: boolean;
};

export type Wish = {
  id: string;
  /** "stk:<name>" sticker id (older wishes may hold a plain emoji). */
  emoji: string;
  image: string | null;
  images: string[];
  link: string | null;
  title: string;
  price: string;
  note: string;
  giftedAt: number | null;
  /** Room ids the wish is shared to; empty = private. */
  rooms: string[];
};

export type RoomType = "friends" | "couple" | "birthday";

export type Room = {
  id: string;
  name: string;
  type: RoomType;
  emoji: string;
  tint: string;
  members: Member[];
  /** Newest photos from everyone's wishes in the room (server), for the folder. */
  photos?: string[];
  eventTitle?: string;
  eventDate?: string;
  iAmCelebrant?: boolean;
  /** birthday rooms: whose birthday it is, and the celebrant's name when it's someone else's */
  bdayMode?: "self" | "other";
  celebrantName?: string;
  sharedCount?: number;
  /** The sticker's spot on the folder, "x,y": its top-left as fractions of the folder; empty = the default. */
  stickerPos?: string;
  /** a premium folder look (lib/folderSkins.ts); empty: the plain tinted folder */
  skin?: string;
  /** the room's own photo on the folder (skin "photo") */
  cover?: string;
  /** premium decorations: up to two more stickers on the folder, and a name tag */
  charms?: { e: string; pos: string }[];
  tag?: string;
  /** Demo content only (lib/demo.ts): friends' lists shown offline. */
  demoLists?: { member: Member; wishes: (Wish & { reservedByMe?: boolean; taken?: boolean })[] }[];
};

export type AppState = {
  wishes: Wish[];
  rooms: Room[];
  /** Friend requests and room invitations waiting (server), for the dot on the profile. */
  inbox?: number;
  /** this account can use the admin page (and try premium looks before launch) */
  admin?: boolean;
  /** Premium given on the admin page: until when (ms), or forever */
  premiumGift?: { until: number; forever: boolean; stars?: boolean } | null;
  /** answers from support not read yet (a red count on Settings › Support) */
  supportUnread?: number;
};

export type NewWish = Omit<Wish, "id" | "giftedAt"> & { rooms: string[] };
