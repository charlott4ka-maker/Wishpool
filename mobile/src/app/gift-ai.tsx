// «Что подарить?»: the AI gift helper behind the star on Wishes (components/AiStar),
// a chat like any AI assistant: back, its name and status, info (gift-ai-info sheet).
// Quick asks over the field (a friend from your friends and rooms, "ideas for me",
// "more"), or free text ("маме, 55, любит сад, до 2000 грн"). What was asked is kept
// between messages, so a follow-up refines it. Each answer is a line plus idea
// cards; a friend's idea opens a shop search, your own goes into the wishlist.
// Three asks are free, then Premium (server/ai.js counts them).
import * as WebBrowser from "expo-web-browser";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ArrowUp, Check, Crown, Gift, Info, Plus, Search, Sparkles } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, TextInput, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { useFriendList } from "../components/FriendPicker";
import { Press } from "../components/Press";
import { toast, ToastHost } from "../components/Toast";
import { Avatar, GlassCircle, Pill, Txt } from "../components/ui";
import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { track } from "../lib/track";
import { api, ApiError, type AiIdea, type AiSet, type AiWish } from "../services/api";
import { useWishpool } from "../store/WishpoolContext";
import { useSubscription } from "../subscription/SubscriptionContext";
import { useAccent } from "../theme/accent";
import { C } from "../theme/tokens";
import type { Member } from "../types";
import { BackIcon } from "../components/BackIcon";

type Mode = "friend" | "me";
/** what the next request is about: kept between messages, so "до 1000 грн" after "Для Олега" still means Олег */
type Ctx = { mode: Mode; friendId?: string; name?: string };
type Msg =
  | { id: number; from: "me"; text: string }
  | { id: number; from: "ai"; text?: string; ideas?: AiIdea[]; set?: AiSet | null; wish?: AiWish | null; locked?: boolean; mode?: Mode; error?: boolean };

let seq = 0;
// the chat lives in memory while the app runs: leave the screen and come back,
// it's all there; close the app for good and it starts fresh (like her Ago assistant)
const keep: {
  msgs: Msg[];
  ctx: Ctx | null;
  talk: { role: "user" | "ai"; text: string }[];
  seen: string[];
  chips: string[];
  added: string[];
} = { msgs: [], ctx: null, talk: [], seen: [], chips: [], added: [] };

export default function GiftAi() {
  useAccent(); // re-render in place when the app colour changes
  const { t, lang } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { rooms, addWish } = useWishpool();
  const { isPremium } = useSubscription();
  const friends = useFriendList(true);

  // everyone you could be buying for: friends first, then people from your rooms
  const people = useMemo(() => {
    const seen = new Set<string>([user?.id || "", "me"]);
    const out: Member[] = [];
    const add = (m: Member & { you?: boolean }) => {
      if (!m || m.you || m.blocked || seen.has(m.id)) return;
      seen.add(m.id);
      out.push(m);
    };
    (friends || []).forEach(add);
    rooms.forEach((r) => (r.members || []).forEach(add));
    return out.slice(0, 24);
  }, [friends, rooms, user?.id]);

  const [msgs, setMsgs] = useState<Msg[]>(keep.msgs);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null | undefined>(undefined);
  const [added, setAdded] = useState<string[]>(keep.added);
  const [reported, setReported] = useState<number[]>([]);
  const reporting = useRef(false);
  const reportAnswer = (m: Extract<Msg, { from: "ai" }>) => {
    Alert.alert(t("aiReport"), t("aiReportConfirm"), [
      { text: t("aiReportCancel"), style: "cancel" },
      { text: t("aiReportSend"), onPress: async () => {
        if (reporting.current) return;
        reporting.current = true;
        try {
          const content = [m.text, m.wish?.title, m.set?.title, ...(m.set?.items || []).map(x => x.title), ...(m.ideas || []).map(x => [x.title, x.why].filter(Boolean).join(" — "))].filter(Boolean).join("\n");
          await api.sendSupport("AI content report\n" + content.slice(0, 3900), "Wishpool AI content report");
          setReported(ids => [...ids, m.id]);
          toast.success(t("aiReportSent"));
        } catch {
          toast.error(t("toastError"));
        } finally {
          reporting.current = false;
        }
      } },
    ]);
  };
  const ctx = useRef<Ctx | null>(keep.ctx);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    if (isPremium) return setLeft(null);
    api.aiLeft().then((r) => setLeft(r.left)).catch(() => {});
  }, [isPremium]);

  const locked = !isPremium && left === 0;
  const paywall = () => {
    track("paywall_ai");
    router.push({ pathname: "/paywall", params: { src: "ai" } });
  };

  // the talk of the current person, sent with every ask so the AI can follow up
  const talk = useRef<{ role: "user" | "ai"; text: string }[]>(keep.talk);
  const seen = useRef<string[]>(keep.seen);
  const [chipsAi, setChipsAi] = useState<string[]>(keep.chips);
  // copy everything back into memory as it changes
  useEffect(() => {
    keep.msgs = msgs;
    keep.added = added;
    keep.chips = chipsAi;
    keep.ctx = ctx.current;
    keep.talk = talk.current;
    keep.seen = seen.current;
  }, [msgs, added, chipsAi]);

  const run = async (c: Ctx, said: string, fresh: boolean) => {
    if (busy) return;
    if (locked) return paywall();
    if (fresh) {
      talk.current = [];
      seen.current = [];
    }
    ctx.current = c;
    talk.current = [...talk.current, { role: "user" as const, text: said }].slice(-10);
    setChipsAi([]);
    setMsgs((m) => [...m, { id: ++seq, from: "me", text: said }]);
    setBusy(true);
    try {
      const r = await api.aiIdeas({ mode: c.mode, friendId: c.friendId, about: "", budget: "", lang, history: talk.current, seen: seen.current });
      setLeft(r.left);
      haptic("success");
      const titles = [...(r.ideas || []).map((x) => x.title), ...((r.set && r.set.items) || []).map((x) => x.title)];
      seen.current = [...seen.current, ...titles].slice(-25);
      // what the AI said goes back into the talk, with the titles, so "cheaper" knows what it's about
      talk.current = [...talk.current, { role: "ai" as const, text: [r.reply, titles.join("; ")].filter(Boolean).join(" ") }].slice(-10);
      setChipsAi(r.chips || []);
      if (r.locked) track("ai_locked");
      setMsgs((m) => [...m, { id: ++seq, from: "ai", ideas: r.ideas, set: r.set, wish: r.wish, locked: r.locked, mode: c.mode, text: r.reply || t(c.mode === "me" ? "aiReplyMe" : c.name ? "aiReplyFor" : "aiReplyFriend", { name: c.name || "" }) }]);
    } catch (e) {
      const code = e instanceof ApiError ? e.message : "";
      haptic("error");
      talk.current = talk.current.slice(0, -1);
      // Premium bought a moment ago can take a few seconds to reach the server
      if (code === "premium" && !isPremium) {
        setLeft(0);
        setMsgs((m) => [...m, { id: ++seq, from: "ai", text: t("aiLeftNone"), error: true }]);
        return paywall();
      }
      setMsgs((m) => [...m, { id: ++seq, from: "ai", error: true, text: t(code === "day_cap" ? "aiDayCap" : code === "about_required" ? "aiNeedMore" : code.startsWith("ai_") || code === "premium" ? "aiBusy" : "toastError") }]);
    } finally {
      setBusy(false);
    }
  };

  // free text: about someone new when nothing was asked yet, else the next line of the talk
  const send = (preset?: string) => {
    const v = (preset ?? text).trim();
    if (!v) return haptic("error");
    if (preset === undefined) setText("");
    const c = ctx.current;
    run(c || { mode: "friend" }, v, !c);
  };
  const forPerson = (m: Member) => run({ mode: "friend", friendId: m.id, name: m.name.split(" ")[0] }, t("aiChipFor", { name: m.name.split(" ")[0] }), true);
  const forMe = () => run({ mode: "me" }, t("aiChipMe"), true);
  const again = () => ctx.current && run(ctx.current, t("aiAgain"), false);

  const find = (q: string) => {
    track("ai_find");
    const url = "https://www.google.com/search?tbm=shop&q=" + encodeURIComponent(q);
    if (Platform.OS === "web") Linking.openURL(url).catch(() => {});
    else WebBrowser.openBrowserAsync(url).catch(() => {});
  };
  // a wish the AI drafted (Premium): photo and link from the shop page when it read one
  const saveWish = async (w: AiWish) => {
    if (added.includes(w.title)) return;
    try {
      await addWish({ emoji: "stk:gift", image: w.image || null, images: w.image ? [w.image] : [], link: w.url || null, title: w.title, price: w.price, note: w.note || "", rooms: [] });
      setAdded((a) => [...a, w.title]);
      track("ai_wish_add");
      haptic("success");
      toast.success(t("aiAdded"));
    } catch {
      haptic("error");
      toast.error(t("toastError"));
    }
  };
  const toList = async (x: AiIdea) => {
    if (added.includes(x.title)) return;
    try {
      await addWish({ emoji: "stk:gift", image: null, images: [], link: null, title: x.title, price: x.price, note: "", rooms: [] });
      setAdded((a) => [...a, x.title]);
      track("ai_add");
      haptic("success");
      toast.success(t("aiAdded"));
    } catch {
      haptic("error");
      toast.error(t("toastError"));
    }
  };

  // only the free version says how many are left; Premium says nothing
  const status = left == null ? "" : left > 0 ? t("aiLeft", { n: left }) : t("aiLeftNone");
  // the quick asks over the field: people first, then ideas for me; after an answer, "more" leads
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const chips: { key: string; label: string; onPress: () => void; avatar?: Member; ai?: boolean }[] = [
    // the AI's own suggestions for the next step come first (answers to its question, "cheaper"...)
    ...(busy ? [] : chipsAi.map((c, i) => ({ key: "ai" + i, label: cap(c), onPress: () => send(cap(c)), ai: true }))),
    ...(ctx.current && msgs.length && !chipsAi.length ? [{ key: "again", label: t("aiAgain"), onPress: again }] : []),
    ...people.slice(0, 6).map((m) => ({ key: m.id, label: m.name.split(" ")[0], onPress: () => forPerson(m), avatar: m })),
    { key: "me", label: t("aiChipMe"), onPress: forMe },
  ];

  return (
    <KeyboardAvoidingView className="flex-1 bg-card" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {/* like a chat: back, the assistant's name with a status line, info */}
      <View className="flex-row items-center gap-3 px-4 pb-2" style={{ paddingTop: insets.top + 8 }}>
        <GlassCircle onPress={() => router.back()} label={t("back")}>
          <BackIcon />
        </GlassCircle>
        <View className="flex-1">
          <Txt numberOfLines={1} className="font-m800 text-[18px]">{t("aiName")}</Txt>
          <Txt numberOfLines={1} className="font-m500 text-[12.5px] text-t2">{busy ? t("aiTyping") : t("aiOnline")}</Txt>
        </View>
        <GlassCircle onPress={() => router.push("/gift-ai-info")} label={t("aiInfo")}>
          <Info size={20} color={C.t1} strokeWidth={1.5} absoluteStrokeWidth />
        </GlassCircle>
      </View>

      {msgs.length === 0 ? (
        // centred in the free space: the star, hello, what to write, how many are left
        <View className="flex-1 items-center justify-center px-8">
          <Image source={require("../../assets/premium-star.png")} style={{ width: 96, height: 92 }} contentFit="contain" />
          <Txt className="mt-6 text-center font-m800 text-[20px]">{t("aiHello")}</Txt>
          <Txt className="mt-2 text-center text-[15px] leading-[21px] text-t2">{t("aiHelloSub")}</Txt>
          {status ? <Txt className="mt-3 text-center text-[12.5px] text-t3">{status}</Txt> : null}
        </View>
      ) : (
        <ScrollView
          ref={scroll}
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", padding: 16, gap: 12 }}
        >
          {msgs.map((m) =>
            m.from === "me" ? (
              <View key={m.id} style={{ alignSelf: "flex-end", maxWidth: "82%" }}>
                <View className="rounded-[20px] bg-blue px-4 py-3">
                  <Txt className="text-[15.5px] leading-[21px] text-white">{m.text}</Txt>
                </View>
              </View>
            ) : (
              <Animated.View key={m.id} entering={FadeIn.duration(250)} style={{ alignSelf: "stretch", gap: 8 }}>
                {m.text ? (
                  <View className="flex-row items-end gap-2">
                    <Bot />
                    <View className="rounded-[20px] bg-raised px-4 py-3" style={{ maxWidth: "78%" }}>
                      <Txt className={`text-[15.5px] leading-[21px] ${m.error ? "text-t2" : "text-t1"}`}>{m.text}</Txt>
                    </View>
                  </View>
                ) : null}
                {m.locked ? (
                  <View style={{ marginLeft: 36, alignSelf: "flex-start" }}>
                    <Pill size="sm" icon={<Crown size={14} color="#fff" />} onPress={paywall}>{t("aiUnlock")}</Pill>
                  </View>
                ) : null}
                {m.wish ? (
                  <Animated.View entering={FadeIn.duration(250).delay(100)} style={{ marginLeft: 36 }}>
                    <View className="flex-row gap-3 rounded-[20px] bg-raised p-3">
                      {m.wish.image ? (
                        <Image source={{ uri: m.wish.image }} style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: "#252B36" }} contentFit="cover" />
                      ) : (
                        <View style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: "#252B36", alignItems: "center", justifyContent: "center" }}>
                          <Gift size={28} color={C.t2} strokeWidth={1.5} absoluteStrokeWidth />
                        </View>
                      )}
                      <View className="flex-1">
                        <Txt className="font-m700 text-[15px]" numberOfLines={2}>{m.wish.title}</Txt>
                        {m.wish.price ? <Txt className="mt-0.5 font-m600 text-[13.5px] text-blueText">{m.wish.price}</Txt> : null}
                        {m.wish.note ? <Txt className="mt-0.5 text-[13px] text-t2" numberOfLines={2}>{m.wish.note}</Txt> : null}
                        <View className="mt-2 flex-row">
                          {added.includes(m.wish.title) ? (
                            <Pill size="sm" kind="soft" icon={<Check size={14} color={C.blueText} />}>{t("aiInList")}</Pill>
                          ) : (
                            <Pill size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => saveWish(m.wish!)}>{t("aiToList")}</Pill>
                          )}
                        </View>
                      </View>
                    </View>
                  </Animated.View>
                ) : null}
                {m.set ? (
                  <Animated.View entering={FadeIn.duration(250).delay(100)} style={{ marginLeft: 36 }}>
                    <View className="rounded-[20px] bg-raised p-4">
                      <View className="flex-row items-center gap-2">
                        <Gift size={16} color={C.blueText} strokeWidth={1.5} absoluteStrokeWidth />
                        <Txt className="flex-1 font-m700 text-[15.5px]" numberOfLines={2}>{m.set.title || t("aiSet")}</Txt>
                      </View>
                      <View className="mt-3 gap-2">
                        {m.set.items.map((x, i) => (
                          <Press key={x.title + i} onPress={() => find(x.title)} className="flex-row items-center gap-3">
                            <Search size={14} color={C.t3} strokeWidth={1.5} absoluteStrokeWidth />
                            <Txt className="flex-1 text-[14.5px]" numberOfLines={2}>{x.title}</Txt>
                            <Txt className="font-m600 text-[13px] text-t2">{x.price}</Txt>
                          </Press>
                        ))}
                      </View>
                      {m.set.total ? (
                        <View className="mt-3 flex-row justify-between border-t border-white/10 pt-3">
                          <Txt className="font-m600 text-[14px] text-t2">{t("aiSetTotal")}</Txt>
                          <Txt className="font-m700 text-[14px] text-blueText">{m.set.total}</Txt>
                        </View>
                      ) : null}
                    </View>
                  </Animated.View>
                ) : null}
                {(m.ideas || []).map((x, i) => (
                  <Animated.View key={x.title + i} entering={FadeIn.duration(250).delay(120 + i * 70)} style={{ marginLeft: 36 }}>
                  <View className="flex-row items-center gap-3 rounded-[20px] bg-raised p-4">
                    <View className="flex-1">
                      <Txt className="font-m700 text-[15.5px]" numberOfLines={2}>{x.title}</Txt>
                      {x.price ? <Txt className="mt-0.5 font-m600 text-[13px] text-blueText">{x.price}</Txt> : null}
                      {x.why ? <Txt className="mt-1 text-[13px] leading-[18px] text-t2">{x.why}</Txt> : null}
                    </View>
                    {m.mode === "me" ? (
                      added.includes(x.title) ? (
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}>
                          <Check size={18} color={C.blueText} absoluteStrokeWidth strokeWidth={2} />
                        </View>
                      ) : (
                        <Pill size="sm" kind="soft" icon={<Plus size={14} color={C.blueText} />} onPress={() => toList(x)}>{t("aiToList")}</Pill>
                      )
                    ) : (
                      <Pill size="sm" kind="soft" icon={<Search size={14} color={C.blueText} />} onPress={() => find(x.query || x.title)}>{t("aiFind")}</Pill>
                    )}
                  </View>
                  </Animated.View>
                ))}
                {!m.error && !m.locked && (m.text || m.wish || m.set || m.ideas?.length) ? (
                  <Press onPress={() => reportAnswer(m)} disabled={reported.includes(m.id)} className="self-start" style={{ marginLeft: 36 }}>
                    <Txt className="text-[12px] text-t3">{t(reported.includes(m.id) ? "aiReportSent" : "aiReport")}</Txt>
                  </Press>
                ) : null}
              </Animated.View>
            ),
          )}
          {busy ? (
            <Animated.View entering={FadeIn.duration(200)}>
              <View className="flex-row items-end gap-2">
                <Bot />
                <View className="rounded-[20px] bg-raised px-4" style={{ height: 44, justifyContent: "center" }}>
                  <Dots />
                </View>
              </View>
            </Animated.View>
          ) : null}
          {!busy && msgs.length && status ? <Txt className="text-center text-[12.5px] text-t3">{status}</Txt> : null}
        </ScrollView>
      )}

      {/* quick asks, then the field pinned above the keyboard */}
      {locked ? (
        <View className="px-4 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
          <Pill full onPress={paywall} icon={<Sparkles size={18} color="#fff" />}>{t("aiUnlock")}</Pill>
        </View>
      ) : (
        <>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
            {chips.map((c) => (
              <Press key={c.key} onPress={() => { haptic("select"); c.onPress(); }} className={`h-sm flex-row items-center gap-2 rounded-full px-4 ${c.ai ? "bg-blueSoft" : "bg-raised"}`} style={{ paddingLeft: c.avatar ? 6 : 16 }}>
                {c.avatar ? <Avatar m={c.avatar} size={28} /> : null}
                <Txt className={`font-m600 text-[14px] ${c.ai ? "text-blueText" : ""}`}>{c.label}</Txt>
              </Press>
            ))}
          </ScrollView>
          <View className="flex-row items-end gap-2 px-4 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t(ctx.current ? "aiPlaceholderMore" : "aiPlaceholder")}
              placeholderTextColor={C.hint}
              multiline
              maxLength={200}
              numberOfLines={1}
              className="flex-1 rounded-[20px] bg-card2 px-4 font-m500 text-[16px] text-t1"
              style={{ minHeight: 40, maxHeight: 120, paddingTop: 10, paddingBottom: 10 }}
            />
            {/* never greyed out: an empty tap just buzzes */}
            <Press onPress={() => send()} accessibilityLabel={t("supportSend")}>
              <View className="h-sm w-[40px] items-center justify-center rounded-full bg-blue">
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <ArrowUp size={20} color="#fff" strokeWidth={2} absoluteStrokeWidth />}
              </View>
            </Press>
          </View>
        </>
      )}
      <ToastHost />
    </KeyboardAvoidingView>
  );
}


/** the assistant's face by its messages: our glass star */
function Bot() {
  return <Image source={require("../../assets/premium-star.png")} style={{ width: 28, height: 27 }} contentFit="contain" />;
}

/** "typing": three dots rising one after another while the answer is on its way */
function Dot({ i }: { i: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(i * 160, withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 }), withTiming(0, { duration: 320 })), -1));
  }, [i, v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * v.value, transform: [{ translateY: -3 * v.value }] }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.t2 }, st]} />;
}
function Dots() {
  return (
    <View style={{ flexDirection: "row", gap: 5 }}>
      {[0, 1, 2].map((i) => <Dot key={i} i={i} />)}
    </View>
  );
}
