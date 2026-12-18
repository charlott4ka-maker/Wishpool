// Demo content for App Store screenshots (dev builds only, Settings › Demo):
// a filled wishlist, rooms with friends and their lists, a gift you're giving
// and one someone else took. Written to the guest's local state; the friends'
// lists live on the rooms (demoLists) since there's no server behind them.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { toISODate } from "../components/DateRow";
import type { Lang } from "../i18n";
import { remoteStickerUrl } from "./remoteConfig";
import { fetchLinkPreview } from "../services/linkPreview";
import { setPref } from "../settings/prefs";
import type { AppState, Member, Room, Wish } from "../types";

const LOCAL_KEY = "wp_local_state";

// Real shop links for the wishes that should show a product photo. The demo
// pulls each photo through the ordinary link preview, the same way a wish does
// when you paste a link, so no picture is generated and none is kept in the
// repo. Swap a link for another product and the photo follows by itself.
// A shop that refuses leaves the wish with its sticker, which the store
// pictures need anyway: half the grid is photos, half is stickers.
const LINKS: Record<string, string> = {
  w1: "https://newbalance.ua/store/new-balance-725-newbalance-ml725aa-sirij",
  w3: "https://bt.rozetka.com.ua/ua/dyson-hs08swpbrc/p560167470/",
  w4: "https://www.notino.ua/paco-rabanne/fame-parfumovana-voda-dlja-zhinok/p-16136900/",
  w5: "https://answear.ua/p/bavovnyana-futbolka-adidas-originals-kolir-korychnevyj-z-pryntom-kg6436-1715880",
  w6: "https://rozetka.com.ua/ua/fit_on_2010_0003/p263916581/",
};

// Faces for the demo people. Our own stickers, served from our own domain, so
// nothing here is anyone else's picture. To use real photos instead, drop them
// in web/public/demo/ and put "/demo/<name>.webp" here: the app reads them off
// the same domain. Not everyone has one on purpose, the letter avatar is what
// most people really see.
const FACE = {
  kate: remoteStickerUrl("kitty"),
  oleg: remoteStickerUrl("ball8"),
  lena: remoteStickerUrl("swan"),
};

/** Fills in each wish's photo from its shop link. Never throws: a wish without
 *  a photo simply keeps its sticker. */
async function pullPhotos(list: Wish[]) {
  await Promise.all(
    list.map(async (wish) => {
      const link = LINKS[wish.id];
      if (!link) return;
      wish.link = link;
      try {
        const preview = await Promise.race([
          fetchLinkPreview(link),
          new Promise<null>((done) => setTimeout(() => done(null), 8000)),
        ]);
        if (preview?.image) wish.image = preview.image;
      } catch {
        // the sticker stays
      }
    }),
  );
}

type L = Record<Lang, string>;
const pick = (lang: Lang, v: L) => v[lang] || v.en;

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return toISODate(d);
};

export async function fillDemo(lang: Lang) {
  const p = (v: L) => pick(lang, v);
  const me: Member = { id: "me", name: p({ uk: "Аня", ru: "Аня", en: "Anna" }), color: "#7B61FF" };
  const max: Member = { id: "max", name: p({ uk: "Макс", ru: "Макс", en: "Max" }), color: "#34C759" };
  const kate: Member = { id: "kate", name: p({ uk: "Катя", ru: "Катя", en: "Kate" }), color: "#FF4D8D", photo: FACE.kate };
  const oleg: Member = { id: "oleg", name: p({ uk: "Олег", ru: "Олег", en: "Oleg" }), color: "#FF7A45", photo: FACE.oleg };
  const lena: Member = { id: "lena", name: p({ uk: "Лєна", ru: "Лена", en: "Lena" }), color: "#38BDF8", photo: FACE.lena };
  const tom: Member = { id: "tom", name: p({ uk: "Тарас", ru: "Тарас", en: "Tom" }), color: "#AF52DE" };

  const uah = lang === "en";
  const price = (uahText: string, usd: string) => (uah ? usd : uahText);

  const w = (id: string, emoji: string, title: L, pr: string, rooms: string[], extra: Partial<Wish> = {}): Wish => ({
    id, emoji, title: p(title), price: pr, rooms, image: null, images: [], link: null, note: "", giftedAt: null, ...extra,
  });

  // three of the four rooms wear a premium folder, one stays plain: the store
  // pictures have to show both what Premium gives and what everyone gets
  const rooms: Room[] = [
    { id: "r-friends", name: p({ uk: "Друзі", ru: "Друзья", en: "Friends" }), type: "friends", emoji: "stk:uno", tint: "#0A82F9", members: [me, max, kate, oleg, lena] },
    { id: "r-max", name: p({ uk: "ДР Макса", ru: "ДР Макса", en: "Max's birthday" }), type: "birthday", emoji: "stk:cake", tint: "#34C759", members: [me, kate, oleg, lena, tom], eventDate: day(1), eventTitle: "", bdayMode: "other", celebrantName: max.name, skin: "giftwrap", charms: [{ e: "stk:bow", pos: "" }] },
    { id: "r-us", name: p({ uk: "Ми вдвох", ru: "Мы вдвоём", en: "Us two" }), type: "couple", emoji: "stk:ring", tint: "#FF4D8D", members: [me, oleg], skin: "gummy" },
    { id: "r-family", name: p({ uk: "Сімʼя", ru: "Семья", en: "Family" }), type: "friends", emoji: "stk:piggy", tint: "#FF7A45", members: [me, lena, tom], skin: "knit" },
  ];

  // half of them carry a photo, half only a sticker, and no two stickers repeat:
  // the wishes grid has to look like a real list, not a row of identical cards
  const wishes: Wish[] = [
    w("w1", "stk:sneakers", { uk: "Кросівки", ru: "Кроссовки", en: "Sneakers" }, price("3 400 ₴", "$85"), ["r-friends"], {
      link: "https://rozetka.com.ua/ua/krossovki/c4635374/", note: p({ uk: "38 розмір, світлі", ru: "38 размер, светлые", en: "Size 38, light ones" }),
    }),
    w("w2", "stk:headphones", { uk: "Бездротові навушники", ru: "Беспроводные наушники", en: "Wireless headphones" }, price("4 200 ₴", "$99"), ["r-friends", "r-us"], {
      link: "https://rozetka.com.ua/ua/headphones/", note: p({ uk: "Чорні або білі, з шумодавом", ru: "Чёрные или белые, с шумоподавлением", en: "Black or white, with noise cancelling" }),
    }),
    w("w3", "stk:kiss", { uk: "Стайлер для волосся", ru: "Стайлер для волос", en: "Hair styler" }, price("24 999 ₴", "$600"), ["r-friends"], {
      note: p({ uk: "Та сама мрія, можна скинутись", ru: "Та самая мечта, можно скинуться", en: "The dream one, chip in together" }),
    }),
    w("w4", "stk:hibiscus", { uk: "Парфуми", ru: "Парфюм", en: "Perfume" }, price("4 500 ₴", "$110"), ["r-us"]),
    w("w5", "stk:bear", { uk: "Футболка з принтом", ru: "Футболка с принтом", en: "Printed T-shirt" }, price("1 400 ₴", "$40"), ["r-family"], {
      note: p({ uk: "Розмір S, коричнева", ru: "Размер S, коричневая", en: "Size S, brown" }),
    }),
    w("w6", "stk:ball8", { uk: "Гантелі 2 кг", ru: "Гантели 2 кг", en: "Dumbbells, 2 kg" }, price("700 ₴", "$20"), []),
    w("w7", "stk:plane", { uk: "Квитки до Барселони", ru: "Билеты в Барселону", en: "Trip to Barcelona" }, p({ uk: "від 6 000 ₴", ru: "от 6 000 ₴", en: "from $150" }), ["r-us"]),
    w("w8", "stk:book", { uk: "Книга «Атомні звички»", ru: "Книга «Атомные привычки»", en: "Atomic Habits book" }, price("450 ₴", "$15"), ["r-friends", "r-family"], { link: "https://www.yakaboo.ua/" }),
    w("w9", "stk:matcha", { uk: "Набір для матчі", ru: "Набор для матчи", en: "Matcha set" }, price("1 300 ₴", "$35"), []),
    w("w10", "stk:camera", { uk: "Плівковий фотоапарат", ru: "Плёночный фотоаппарат", en: "Film camera" }, price("2 100 ₴", "$55"), ["r-friends"]),
    w("w11", "stk:candle", { uk: "Аромасвічка", ru: "Аромасвеча", en: "Scented candle" }, price("650 ₴", "$18"), ["r-family"]),
    w("w12", "stk:picture", { uk: "Постер у спальню", ru: "Постер в спальню", en: "Bedroom poster" }, price("800 ₴", "$20"), []),
  ];

  // friends' lists inside rooms: one gift you're giving, one taken by someone else
  type RW = Wish & { reservedByMe?: boolean; taken?: boolean };
  const fw = (id: string, emoji: string, title: L, pr: string, extra: Partial<RW> = {}): RW => ({ ...w(id, emoji, title, pr, [], extra), ...extra });
  const demoLists: Record<string, { member: Member; wishes: RW[] }[]> = {
    "r-friends": [
      { member: kate, wishes: [
        fw("k1", "stk:flower", { uk: "Букет півоній", ru: "Букет пионов", en: "Peony bouquet" }, price("1 200 ₴", "$30"), { reservedByMe: true }),
        fw("k2", "stk:coconut", { uk: "Кокосовий скраб", ru: "Кокосовый скраб", en: "Coconut body scrub" }, price("390 ₴", "$12"), { taken: true }),
        fw("k3", "stk:orange", { uk: "Соковижималка", ru: "Соковыжималка", en: "Juicer" }, price("1 700 ₴", "$40")),
      ] },
      { member: oleg, wishes: [
        fw("o1", "stk:gamepad", { uk: "Підписка PS Plus", ru: "Подписка PS Plus", en: "PS Plus subscription" }, price("1 500 ₴", "$60")),
        fw("o2", "stk:book", { uk: "Комікс Batman", ru: "Комикс Batman", en: "Batman comic" }, price("520 ₴", "$15"), { taken: true }),
      ] },
    ],
    "r-max": [
      { member: max, wishes: [
        fw("m1", "stk:headphones", { uk: "Навушники", ru: "Наушники", en: "Headphones" }, price("3 800 ₴", "$89"), { reservedByMe: true, note: p({ uk: "Сірі", ru: "Серые", en: "Grey ones" }) }),
        fw("m2", "stk:plane", { uk: "Сертифікат на політ", ru: "Сертификат на полёт", en: "Flight experience" }, price("2 500 ₴", "$70"), { taken: true }),
        fw("m3", "stk:shell", { uk: "Набір для дайвінгу", ru: "Набор для дайвинга", en: "Snorkel set" }, price("1 100 ₴", "$30")),
      ] },
    ],
    "r-us": [
      { member: oleg, wishes: [
        fw("u1", "stk:ring", { uk: "Каблучка", ru: "Колечко", en: "A little ring" }, price("2 900 ₴", "$75")),
        fw("u2", "stk:cake", { uk: "Майстер-клас з випічки", ru: "Мастер-класс по выпечке", en: "Baking class" }, price("1 400 ₴", "$40"), { reservedByMe: true }),
      ] },
    ],
    "r-family": [
      { member: lena, wishes: [fw("l1", "stk:candle", { uk: "Свічки", ru: "Свечи", en: "Candles" }, price("500 ₴", "$14"))] },
      { member: tom, wishes: [fw("t1", "stk:piggy", { uk: "Скарбничка", ru: "Копилка", en: "Piggy bank" }, price("350 ₴", "$10"), { taken: true })] },
    ],
  };
  await pullPhotos(wishes);
  const state: AppState = { wishes, rooms: rooms.map((r) => ({ ...r, demoLists: demoLists[r.id] })) };

  await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  setPref("displayName", me.name);
  setPref("birthday", day(29).replace(/^\d{4}/, "1998"));
  setPref("demo", true);
}

export async function clearDemo() {
  await AsyncStorage.removeItem(LOCAL_KEY);
  setPref("displayName", null);
  setPref("demo", false);
}
