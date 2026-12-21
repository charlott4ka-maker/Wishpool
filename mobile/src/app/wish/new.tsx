// New / edit wish. Paste a product link and the title, price and photo are
// filled in from the page (OG tags). On save the link is turned into our
// affiliate link when the shop is a known one (services/affiliateConverter).
// Photo count follows the plan: 1 on Free, more with Premium. Full screen, like
// new / edit room.

import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, ClipboardPaste, ImageIcon, Lock, Plus, RefreshCw, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DragTile } from "../../components/DragTile";
import { Press } from "../../components/Press";
import { Sticker } from "../../components/Sticker";
import { StickerTabs } from "../../components/StickerTabs";
import { useRemoteConfig } from "../../lib/remoteConfig";
import { Chip, Field, Pill, SEG_ON, Segmented, Txt } from "../../components/ui";
import { SheetFooter, SHEET_FOOTER_SPACE } from "../../components/SheetFooter";
import { FormHeader, formHeaderSpace } from "../../components/SheetHeader";
import { ToastHost, toast } from "../../components/Toast";
import { startUpload } from "../../components/UploadBar";
import { rememberStickers } from "../../lib/recentStickers";
import { EdgeGlow } from "../../components/EdgeGlow";
import { Spin } from "../../components/Spin";
import { useT } from "../../i18n";
import { haptic } from "../../lib/haptics";
import { priceRangeText, RANGE_RE, withCurrency } from "../../lib/price";
import { toAffiliateUrl } from "../../services/affiliateConverter";
import { fetchLinkPreview } from "../../services/linkPreview";
import { useWishpool, wishImages } from "../../store/WishpoolContext";
import { defaultSticker, PLAN_LIMITS, PREMIUM_ENABLED } from "../../subscription/featureFlags";
import { wishAdded } from "../../lib/review";
import { brandEv, brandOfSticker, useBrands } from "../../lib/brands";
import { usePrefs } from "../../settings/prefs";
import { useSubscription } from "../../subscription/SubscriptionContext";
import { C } from "../../theme/tokens";
import { useAccent } from "../../theme/accent";

type LinkState = null | "loading" | "done" | "guess" | "fail" | "nophoto";

// price fields take numbers only (a decimal point or comma for cents); the
// currency sign is added on save
const digits = (v: string) => v.replace(/[^\d.,]/g, "");

// Same size/quality as compressImage() in the Mini App: keeps request bodies small.
async function toDataUrl(uri: string): Promise<string> {
  const r = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1000 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${r.base64}`;
}

export default function AddWishScreen() {
  useAccent(); // re-render in place when the app colour changes
  const brands = useBrands();
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // link: shared into Wishpool from another app (ShareIntentHandler)
  // room: "New wish" from inside a room puts it in that room right away
  // paste: the widget's "Paste" button, the link is already on the clipboard
  const { id, link: sharedLink, room: presetRoom, paste: pasteNow } = useLocalSearchParams<{ id?: string; link?: string; room?: string; paste?: string }>();
  const { wishes, rooms, addWish, updateWish, ready: dataReady, online, admin } = useWishpool();
  const demo = usePrefs().demo;
  const { photoLimit, isPremium, isStickerLocked, loading: subLoading } = useSubscription();
  const initial = id ? wishes.find((w) => w.id === id) : undefined;

  const [title, setTitle] = useState(initial?.title || "");
  const [scrolled, setScrolled] = useState(false);
  // "Price" or "From / to", like the Mini App; an existing range is split back
  const initRange = initial?.price ? initial.price.match(RANGE_RE) : null;
  const [price, setPrice] = useState(initRange ? "" : initial?.price || "");
  const [priceMode, setPriceMode] = useState<"one" | "range">(initRange ? "range" : "one");
  const [priceA, setPriceA] = useState(initRange ? initRange[1] : "");
  const [priceB, setPriceB] = useState(initRange ? initRange[2] : "");
  const [note, setNote] = useState(initial?.note || "");
  // Editing: show the shop's own URL, not our affiliate redirect.
  const initialLink = initial?.link ? toAffiliateUrl(initial.link).clean : "";
  const [link, setLink] = useState(initialLink || sharedLink || "");
  const stickerCfg = useRemoteConfig().stickers;
  const [emoji, setEmoji] = useState(initial?.emoji?.startsWith("stk:") ? initial.emoji : defaultSticker(stickerCfg));
  const [images, setImages] = useState<string[]>(initial ? wishImages(initial) : []);
  const [cover, setCover] = useState<"photo" | "emoji">(initial && !wishImages(initial).length ? "emoji" : "photo");
  const [inRooms, setInRooms] = useState<string[]>(presetRoom ? [presetRoom] : []);
  const [busy, setBusy] = useState(false);
  // No Premium (any more): a premium sticker on this wish goes back to the free default
  const basicDone = useRef(false);
  useEffect(() => {
    if (basicDone.current || subLoading || (online && !dataReady)) return;
    basicDone.current = true;
    if (!isPremium && !admin && !__DEV__ && isStickerLocked(emoji)) setEmoji(defaultSticker(stickerCfg));
  }, [subLoading, dataReady, online, isPremium, admin]); // eslint-disable-line react-hooks/exhaustive-deps
  const [linkState, setLinkState] = useState<LinkState>(null);
  const [gridW, setGridW] = useState(0);
  // photo being dragged (scroll is off meanwhile) and the one just dropped
  const [lifted, setLifted] = useState<string | null>(null);
  const [dropped, setDropped] = useState<string | null>(null);
  const [clip, setClip] = useState(false);
  const [tried, setTried] = useState(false);
  const tile = gridW ? (gridW - 16) / 3 : "31%";

  // The product name from a link replaces the title even if something was
  // typed (only a guessed one leaves typed text alone); price and photo only
  // replace what an earlier link filled in, never what the user typed.
  const lastLink = useRef(initialLink.trim());
  const resolved = useRef<string | null>(null);
  const auto = useRef({ title: "", price: "", image: null as string | null });
  const fill = useRef({ title, price });
  fill.current = { title, price };

  useEffect(() => {
    const url = link.trim();
    if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(url) || url === lastLink.current) return;
    const timer = setTimeout(async () => {
      lastLink.current = url;
      setLinkState("loading");
      try {
        const p = await fetchLinkPreview(url);
        if (lastLink.current !== url) return;
        resolved.current = p.url;
        const a = auto.current, cur = fill.current;
        const mine = (v: string, prev: string) => !v.trim() || v === prev;
        if (p.title && (!p.guess || mine(cur.title, a.title))) {
          setTitle(p.title);
          a.title = p.title;
        }
        if (p.price && mine(cur.price, a.price)) {
          setPrice(p.price);
          a.price = p.price;
        }
        const prev = a.image;
        a.image = p.image;
        setImages((xs) => {
          const rest = prev ? xs.filter((x) => x !== prev) : xs;
          return p.image && rest.length < photoLimit ? [p.image, ...rest] : rest;
        });
        if (p.image) setCover("photo");
        // found the item but no picture: say so, never leave an empty tile
        setLinkState(p.guess ? "guess" : p.image ? "done" : "nophoto");
        haptic(p.guess || !p.image ? "warning" : "success");
      } catch {
        if (lastLink.current === url) setLinkState("fail");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [link, photoLimit]);

  // A link on the clipboard: offer to paste it (hasUrl doesn't read the text,
  // so iOS shows no paste prompt until the button is tapped). Coming from the
  // widget's "Paste" the tap already happened, so read it right away.
  useEffect(() => {
    if (initial || link) return;
    if (pasteNow) {
      (async () => {
        const url = (await Clipboard.getUrlAsync().catch(() => null)) || (await Clipboard.getStringAsync().catch(() => ""));
        if (url && /^https?:\/\//i.test(url.trim())) setLink(url.trim());
        else setClip(await Clipboard.hasUrlAsync().catch(() => false));
      })();
      return;
    }
    Clipboard.hasUrlAsync()
      .then(setClip)
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPhotos = async () => {
    const left = photoLimit - images.length;
    if (left <= 0) return;
    haptic("light");
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: left > 1, selectionLimit: left, quality: 1 });
    if (res.canceled) return;
    setImages((xs) => [...xs, ...res.assets.map((a) => a.uri)].slice(0, photoLimit));
  };

  const submit = async () => {
    if (busy) return;
    // no greyed-out Save: a tap with no title outlines the field in red
    if (!title.trim()) {
      setTried(true);
      return haptic("error");
    }
    // a new wish: the form closes at once and the bar at the bottom shows the upload
    if (!initial) {
      const thumbs = cover === "photo" ? images.slice(0, photoLimit) : [];
      const run = async () => {
        const pics = await Promise.all(thumbs.map((u) => (/^(https?|data):/.test(u) ? u : toDataUrl(u))));
        const raw = link.trim();
        const affiliate = raw ? toAffiliateUrl(resolved.current && raw === lastLink.current ? resolved.current : raw).url : null;
        await addWish({ emoji, images: pics, image: pics[0] || null, link: affiliate, title: title.trim(), price: priceMode === "range" ? priceRangeText(priceA.trim(), priceB.trim(), lang, t) : withCurrency(price, lang), note: note.trim(), rooms: inRooms });
        // a sticker wish saved: its sticker joins Recent
        if (!thumbs.length) {
          rememberStickers([emoji]);
          const bk = brandOfSticker(brands, emoji);
          if (bk) brandEv("sticker_used", bk.id, undefined, emoji);
        }
      };
      router.back();
      startUpload({ thumbs, emoji: thumbs.length ? undefined : emoji, run, onDone: () => wishAdded(demo) });
      return;
    }
    setBusy(true);
    try {
      const pics = cover === "photo" ? await Promise.all(images.slice(0, photoLimit).map((u) => (/^(https?|data):/.test(u) ? u : toDataUrl(u)))) : [];
      // Convert the shop's final URL (short links resolved by the preview) when we have it.
      const raw = link.trim();
      const affiliate = raw ? toAffiliateUrl(resolved.current && raw === lastLink.current ? resolved.current : raw).url : null;
      const data = { emoji, images: pics, image: pics[0] || null, link: affiliate, title: title.trim(), price: priceMode === "range" ? priceRangeText(priceA.trim(), priceB.trim(), lang, t) : withCurrency(price, lang), note: note.trim(), rooms: inRooms };
      if (initial) await updateWish(initial.id, data);
      else await addWish(data);
      if (cover !== "photo") {
        rememberStickers([emoji]);
        const bk = brandOfSticker(brands, emoji);
        if (bk && emoji !== initial?.emoji) brandEv("sticker_used", bk.id, undefined, emoji);
      }
      haptic("success");
      router.back();
      toast.success(t(initial ? "toastSaved" : "toastWishAdded"), { root: true });
      if (!initial) wishAdded(demo);
    } catch {
      setBusy(false);
      haptic("error");
      toast.error(t("toastError"));
    }
  };

  const hintColor = linkState === "fail" ? "#FF8A80" : linkState === "guess" || linkState === "nophoto" ? "#FFB27A" : linkState === "done" ? C.greenText : C.t3;
  const hint = linkState === "loading" ? t("linkLoading") : linkState === "done" ? t("linkDone") : linkState === "fail" ? t("linkFail") : linkState === "guess" ? t("linkGuess") : linkState === "nophoto" ? t("linkNoPhoto") : t("linkHint");
  const shareable = rooms.filter((r) => r.type !== "birthday" || r.iAmCelebrant);

  return (
    // a fragment, not a wrapping View: a formSheet lays out its root child
    // itself, and a flex-1 View around the ScrollView came out empty
    <>
    <ScrollView showsVerticalScrollIndicator={false} className="flex-1 bg-card" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets scrollEnabled={!lifted} scrollEventThrottle={16} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 4)} contentContainerStyle={{ padding: 16, paddingTop: formHeaderSpace(insets.top), paddingBottom: insets.bottom + 16 + SHEET_FOOTER_SPACE }}>

      <Segmented options={[["photo", t("photo")], ["emoji", t("emojiTab")]]} value={cover} onChange={setCover} neutral fill={C.bg} className="mb-4" />

      {cover === "photo" ? (
        <View className="mb-4">
          {images.length ? (
            // 3-column grid; photos fade in and out, the rest slide over (no bounce)
            <View className="flex-row gap-2" onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
              {images.map((src, i) => (
                <Animated.View
                  key={src}
                  entering={FadeIn.duration(200)}
                  exiting={FadeOut.duration(160)}
                  // the dropped photo lands where the finger left it; the others slide
                  layout={dropped === src ? undefined : LinearTransition.duration(200)}
                  style={{ width: tile, aspectRatio: 1, zIndex: lifted === src ? 10 : 0 }}
                >
                  <DragTile
                    index={i}
                    count={images.length}
                    step={typeof tile === "number" ? tile + 8 : 0}
                    onLift={(on) => setLifted(on ? src : null)}
                    onDrop={(from, to) => {
                      setDropped(src);
                      setTimeout(() => setDropped(null), 300);
                      setImages((xs) => {
                        const next = [...xs];
                        const [m] = next.splice(from, 1);
                        next.splice(to, 0, m);
                        return next;
                      });
                    }}
                  >
                    <View style={{ flex: 1, overflow: "hidden", borderRadius: 18, backgroundColor: C.card2 }}>
                      <Image
                        source={{ uri: src }}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                        transition={200}
                        // a picture the phone can't open (an odd format from a shop): drop the
                        // tile and ask for a photo instead of showing an empty square
                        onError={() => {
                          setImages((xs) => xs.filter((x) => x !== src));
                          if (src === auto.current.image) {
                            auto.current.image = null;
                            setLinkState("nophoto");
                          }
                        }}
                      />
                      <Press
                        scaleTo={0.85}
                        onPress={() => {
                          haptic("light");
                          setImages((xs) => xs.filter((x) => x !== src));
                        }}
                        className="absolute right-1.5 top-1.5 h-7 w-7 items-center justify-center rounded-full bg-black/60"
                        accessibilityLabel={t("remove")}
                      >
                        <X size={15} color="#fff" />
                      </Press>
                    </View>
                  </DragTile>
                </Animated.View>
              ))}
              {images.length < photoLimit ? (
                <Animated.View layout={LinearTransition.duration(200)} style={{ width: tile }}>
                  <Press scaleTo={0.92} onPress={pickPhotos} className="aspect-square items-center justify-center rounded-tile bg-card2" accessibilityLabel={t("uploadPhoto")}>
                    <Plus size={24} color={C.t2} />
                  </Press>
                </Animated.View>
              ) : PREMIUM_ENABLED && !isPremium ? (
                // the Profile Premium card's look: our block with a blue glow from the bottom
                <Press onPress={() => router.push("/paywall")} className="aspect-square items-center justify-center gap-1 overflow-hidden rounded-tile" style={{ width: tile, backgroundColor: C.raised }}>
                  <EdgeGlow side="bottom" />
                  <Lock size={18} color="#fff" strokeWidth={1.5} absoluteStrokeWidth />
                  <Txt className="font-m600 text-[11.5px] text-white">Premium</Txt>
                </Press>
              ) : null}
            </View>
          ) : (
            <Animated.View entering={FadeIn.duration(220)}>
              <Press scaleTo={0.97} onPress={pickPhotos} className="items-center gap-2 rounded-card bg-card2 p-6">
                <ImageIcon size={26} color={C.t2} />
                <Txt className="font-m600 text-sm text-t2">{t("uploadPhoto")}</Txt>
                {/* how many photos you get: the box's own line says it, so there is no second line under the box */}
                <Txt className="text-[12.5px] text-t3">{PREMIUM_ENABLED && !isPremium ? t("photosHintFree", { n: PLAN_LIMITS.premium.photosPerWish }) : t("photosHint")}</Txt>
              </Press>
            </Animated.View>
          )}
          {images.length > 1 ? <Txt className="mt-2 text-[12.5px] text-t3">{t("photosDragHint")}</Txt> : null}
        </View>
      ) : (
        <View className="mb-4">
          <StickerTabs value={emoji} onChange={setEmoji} />
        </View>
      )}

      {clip && !link ? (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
          <Press
            scaleTo={0.98}
            onPress={async () => {
              const url = (await Clipboard.getUrlAsync().catch(() => null)) || (await Clipboard.getStringAsync().catch(() => ""));
              setClip(false);
              if (url && /^https?:\/\//i.test(url.trim())) {
                haptic("select");
                setLink(url.trim());
              }
            }}
            className="mb-3 h-sm flex-row items-center gap-2 self-start rounded-full bg-blueSoft px-4"
          >
            <ClipboardPaste size={16} color={C.blueText} />
            <Txt className="font-m600 text-[14px] text-blueText">{t("pasteLink")}</Txt>
          </Press>
        </Animated.View>
      ) : null}
      <Field label={t("linkLabel")} value={link} onChangeText={setLink} placeholder="https://…" keyboardType="url" autoCapitalize="none" />
      <View className="-mt-2 mb-4 flex-row items-center gap-2">
        {linkState === "loading" ? <Spin><RefreshCw size={13} color={hintColor} /></Spin> : linkState === "done" ? <Check size={13} color={hintColor} /> : null}
        <Txt className="flex-1 text-[12.5px]" style={{ color: hintColor }}>{hint}</Txt>
      </View>
      <Field label={t("whatYouWant")} value={title} onChangeText={setTitle} placeholder={t("whatYouWantPh")} error={tried && !title.trim() && t("requiredField")} />
      <View className="mb-2 flex-row items-center justify-between">
        <Txt className="font-m600 text-[13px] text-t2">{t("priceOpt")}</Txt>
        <View className="h-sm flex-row gap-1 rounded-full bg-bg p-1">
          {([["one", t("priceOne")], ["range", t("priceRangeTab")]] as const).map(([k, l]) => (
            <Pressable
              key={k}
              onPress={() => {
                if (k === priceMode) return;
                haptic("select");
                // carry what was typed over to the other mode
                if (k === "range") {
                  setPriceA(price);
                  setPriceB("");
                } else setPrice(priceB || priceA);
                setPriceMode(k);
              }}
              className="justify-center rounded-full px-3"
              style={{ backgroundColor: priceMode === k ? SEG_ON : "transparent" }}
            >
              <Txt className={`font-m600 text-[12.5px] ${priceMode === k ? "text-white" : "text-t2"}`}>{l}</Txt>
            </Pressable>
          ))}
        </View>
      </View>
      {priceMode === "one" ? (
        <Field value={price} onChangeText={(v) => setPrice(digits(v))} keyboardType="decimal-pad" placeholder={lang === "en" ? "$50" : "4 200 ₴"} />
      ) : (
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Field value={priceA} onChangeText={(v) => setPriceA(digits(v))} keyboardType="decimal-pad" placeholder={t("priceFrom") + (lang === "en" ? " $20" : " 1 000")} />
          </View>
          <View className="flex-1">
            <Field value={priceB} onChangeText={(v) => setPriceB(digits(v))} keyboardType="decimal-pad" placeholder={t("priceTo") + (lang === "en" ? " $50" : " 2 000 ₴")} />
          </View>
        </View>
      )}
      <Field label={t("noteLabel")} value={note} onChangeText={setNote} placeholder={t("notePh")} multiline />

      {!initial ? (
        <>
          <Txt className="mb-2 mt-1.5 font-m600 text-[13px] text-t2">{t("showInRooms")}</Txt>
          <View className="mb-2 flex-row flex-wrap gap-2">
            {shareable.map((r) => (
              <Chip key={r.id} active={inRooms.includes(r.id)} color={r.tint} onPress={() => setInRooms((x) => (x.includes(r.id) ? x.filter((i) => i !== r.id) : [...x, r.id]))}>
                <Sticker emoji={r.emoji} size={15} />
                {r.name}
              </Chip>
            ))}
          </View>
          <View className="h-4" />
        </>
      ) : (
        <View className="h-2" />
      )}

    </ScrollView>
    {/* the action stays at the bottom of the screen */}
    <SheetFooter>
      <Pill full loading={busy} onPress={submit}>
        {t(initial ? "saveChanges" : "saveWish")}
      </Pill>
    </SheetFooter>
    {/* full screen: the title and close stay pinned while the form scrolls under them */}
    <FormHeader title={t(initial ? "editWish" : "newWish")} scrolled={scrolled} />
    <ToastHost />
    </>
  );
}
