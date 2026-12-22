// "What to gift?": the AI gift helper behind the star on Wishes (components/AiStar).
// Two modes: ideas for a friend (pick someone from your friends and rooms, the
// server reads what they share with you; or describe someone in a few words),
// or more ideas for your own wishlist. Five idea cards come back; a friend's
// idea opens a shop search, your own one goes straight into the wishlist.
// Three asks are free, then Premium (server/ai.js counts them).
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { Check, Plus, Search, Sparkles } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Platform, ScrollView, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { useFriendList } from "../components/FriendPicker";
import { Press } from "../components/Press";
import { FormHeader, formHeaderSpace } from "../components/SheetHeader";
import { toast, ToastHost } from "../components/Toast";
import { Avatar, Field, Pill, Segmented, Txt } from "../components/ui";
import { useT } from "../i18n";
import { haptic } from "../lib/haptics";
import { track } from "../lib/track";
import { api, ApiError, type AiIdea } from "../services/api";
import { useWishpool } from "../store/WishpoolContext";
import { useSubscription } from "../subscription/SubscriptionContext";
import { useAccent } from "../theme/accent";
import { C } from "../theme/tokens";
import type { Member } from "../types";

type Mode = "friend" | "me";
const OTHER = "__other";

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

  const [mode, setMode] = useState<Mode>("friend");
  const [who, setWho] = useState<string>(OTHER);
  const [about, setAbout] = useState("");
  const [budget, setBudget] = useState("");
  const [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<AiIdea[] | null>(null);
  const [left, setLeft] = useState<number | null | undefined>(undefined);
  const [aboutErr, setAboutErr] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const scroll = useRef<ScrollView>(null);
  const [scrolled, setScrolled] = useState(false);

  // pick the first person once the list arrives
  const picked = useRef(false);
  useEffect(() => {
    if (!picked.current && people.length) {
      picked.current = true;
      setWho(people[0].id);
    }
  }, [people]);
  useEffect(() => {
    if (isPremium) return setLeft(null);
    api.aiLeft().then((r) => setLeft(r.left)).catch(() => {});
  }, [isPremium]);

  const locked = !isPremium && left === 0;
  const paywall = () => {
    track("paywall_ai");
    router.back();
    // the sheet closes first, then the paywall (never push over an open sheet)
    setTimeout(() => router.push({ pathname: "/paywall", params: { src: "ai" } }), 350);
  };

  const ask = async () => {
    if (busy) return;
    if (locked) return paywall();
    const other = mode === "friend" && who === OTHER;
    if (other && !about.trim()) {
      haptic("error");
      return setAboutErr(true);
    }
    setBusy(true);
    try {
      const r = await api.aiIdeas({ mode, friendId: mode === "friend" && !other ? who : undefined, about: about.trim(), budget: budget.trim(), lang });
      setIdeas(r.ideas);
      setLeft(r.left);
      setAdded([]);
      haptic("success");
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 150);
    } catch (e) {
      const code = e instanceof ApiError ? e.message : "";
      haptic("error");
      // Premium bought a moment ago can take a few seconds to reach the server
      if (code === "premium" && !isPremium) {
        setLeft(0);
        return paywall();
      }
      toast.error(t(code === "day_cap" ? "aiDayCap" : code.startsWith("ai_") || code === "premium" ? "aiBusy" : "toastError"));
    } finally {
      setBusy(false);
    }
  };

  const find = (q: string) => {
    track("ai_find");
    const url = "https://www.google.com/search?tbm=shop&q=" + encodeURIComponent(q);
    if (Platform.OS === "web") Linking.openURL(url).catch(() => {});
    else WebBrowser.openBrowserAsync(url).catch(() => {});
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

  const switchMode = (m: Mode) => {
    setMode(m);
    setIdeas(null);
    setAboutErr(false);
  };

  return (
    <View className="flex-1 bg-card">
      {/* a full-screen form like New wish: the title and the close stay pinned */}
      <ScrollView ref={scroll} className="flex-1" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 4)} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: formHeaderSpace(insets.top), paddingBottom: insets.bottom + 24 }}>
        <Segmented options={[["friend", t("aiForFriend")], ["me", t("aiForMe")]]} value={mode} onChange={switchMode} neutral className="mb-6" />

        {mode === "friend" ? (
          <>
            <Txt className="mb-2 font-m600 text-[13px] text-t2">{t("aiWho")}</Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4 mb-4" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
              {friends === null ? <ActivityIndicator color={C.t2} style={{ height: 72 }} /> : null}
              {people.map((m) => (
                <PersonChip key={m.id} on={who === m.id} label={m.name.split(" ")[0]} onPress={() => setWho(m.id)}>
                  <Avatar m={m} size={52} />
                </PersonChip>
              ))}
              <PersonChip on={who === OTHER} label={t("aiSomeoneElse")} onPress={() => setWho(OTHER)}>
                <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.card2, alignItems: "center", justifyContent: "center" }}>
                  <Plus size={22} color={C.t2} absoluteStrokeWidth strokeWidth={1.5} />
                </View>
              </PersonChip>
            </ScrollView>
            <Field
              label={t("aiAbout")}
              value={about}
              onChangeText={(v) => {
                setAbout(v);
                if (v.trim()) setAboutErr(false);
              }}
              placeholder={t("aiAboutHint")}
              maxLength={200}
              error={aboutErr && t("requiredField")}
            />
          </>
        ) : (
          <Field label={t("aiAboutMe")} value={about} onChangeText={setAbout} placeholder={t("aiAboutMeHint")} maxLength={200} />
        )}
        <Field label={t("aiBudget")} value={budget} onChangeText={setBudget} placeholder={t("aiBudgetHint")} maxLength={40} />

        {locked ? (
          <Pill full onPress={paywall} icon={<Sparkles size={18} color="#fff" />}>{t("aiUnlock")}</Pill>
        ) : (
          <Pill full loading={busy} onPress={ask} icon={<Sparkles size={18} color="#fff" />}>{t(ideas ? "aiAgain" : "aiAsk")}</Pill>
        )}
        {left != null ? (
          <Txt className="mt-3 text-center text-[13px] text-t3">{left > 0 ? t("aiLeft", { n: left }) : t("aiLeftNone")}</Txt>
        ) : null}

        {busy && !ideas ? (
          <View className="mt-8 items-center gap-3">
            <ActivityIndicator color={C.t2} />
            <Txt className="text-[14px] text-t2">{t("aiThinking")}</Txt>
          </View>
        ) : null}

        {ideas ? (
          <View className="mt-6 gap-2" style={{ opacity: busy ? 0.5 : 1 }}>
            {ideas.map((x, i) => (
              <Animated.View key={x.title + i} entering={FadeIn.duration(250).delay(i * 60)}>
                <View className="flex-row items-center gap-3 rounded-[20px] bg-raised p-4">
                  <View className="flex-1">
                    <Txt className="font-m700 text-[15.5px]" numberOfLines={2}>{x.title}</Txt>
                    {x.price ? <Txt className="mt-0.5 font-m600 text-[13px] text-blueText">{x.price}</Txt> : null}
                    {x.why ? <Txt className="mt-1 text-[13px] leading-[18px] text-t2">{x.why}</Txt> : null}
                  </View>
                  {mode === "me" ? (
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
            <Txt className="mt-2 text-center text-[12.5px] text-t3">{t("aiNote")}</Txt>
          </View>
        ) : null}
      </ScrollView>
      <FormHeader title={t("aiTitle")} scrolled={scrolled} />
      <ToastHost />
    </View>
  );
}

function PersonChip({ on, label, onPress, children }: { on: boolean; label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Press onPress={() => { haptic("select"); onPress(); }} className="items-center" style={{ width: 64 }}>
      <View style={{ padding: 2, borderRadius: 30, borderWidth: 2, borderColor: on ? C.blue : "transparent" }}>{children}</View>
      <Txt className={`mt-1 text-center text-[12px] ${on ? "font-m700 text-t1" : "text-t2"}`} numberOfLines={1}>{label}</Txt>
    </Press>
  );
}
