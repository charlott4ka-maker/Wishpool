// A short list of actions on Android: the Material 3 bottom sheet that takes
// the place of the iOS action sheet (her call 2026-12-24, Material on Android
// instead of a copy of iOS). The scrim and a tap outside close it.
//
// It is called from anywhere (lib/actionSheet.ts), so one host lives in the
// root layout and the call only hands it what to show.

import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { C, R } from "../theme/tokens";
import { Txt } from "./ui";

export type SheetRequest = {
  title: string;
  cancel: string;
  actions: [string, () => void][];
  /** index of the action that destroys something: it is red */
  destructive?: number;
  /** a second, quieter line under the title (e.g. the shop a wish links to) */
  message?: string;
};

let open: ((r: SheetRequest) => void) | null = null;
/** true while a host is mounted (Android); elsewhere the caller falls back to an alert */
export const actionSheetReady = () => !!open;
export const openActionSheet = (r: SheetRequest) => open?.(r);

/** M3 list item height, and the side padding of a list in a sheet. */
const ROW = 56;
const PAD = 24;

export function ActionSheetHost() {
  const [req, setReq] = useState<SheetRequest | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    open = (r) => setReq(r);
    return () => {
      open = null;
    };
  }, []);
  const close = () => setReq(null);
  // the action runs after the sheet has gone, so a screen it pushes isn't covered
  const run = (fn: () => void) => {
    setReq(null);
    setTimeout(fn, 10);
  };
  return (
    <Modal visible={!!req} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} onPress={close} accessibilityLabel={req?.cancel || ""} />
      <View style={{ backgroundColor: C.card, borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, paddingBottom: insets.bottom + 16 }}>
        <View style={{ alignSelf: "center", width: 32, height: 4, borderRadius: 2, backgroundColor: C.t3, marginTop: 12 }} />
        {req?.title ? (
          <View style={{ paddingHorizontal: PAD, paddingTop: 16, paddingBottom: 8 }}>
            <Txt className="font-m700 text-[16px] leading-[22px]" numberOfLines={2}>{req.title}</Txt>
            {req.message ? (
              <Txt className="font-m600 text-[13px] leading-[18px]" style={{ color: C.t3, marginTop: 4 }} numberOfLines={1}>{req.message}</Txt>
            ) : null}
          </View>
        ) : (
          <View style={{ height: 8 }} />
        )}
        {(req?.actions || []).map(([label, fn], i) => (
          <Pressable
            key={label}
            onPress={() => run(fn)}
            android_ripple={{ color: "rgba(255,255,255,0.10)" }}
            style={{ height: ROW, justifyContent: "center", paddingHorizontal: PAD }}
          >
            <Txt className="font-m600 text-[16px]" style={{ color: i === req?.destructive ? C.danger : C.t1 }}>
              {label}
            </Txt>
          </Pressable>
        ))}
        <View style={{ height: 1, backgroundColor: C.line, marginTop: 8 }} />
        <Pressable onPress={close} android_ripple={{ color: "rgba(255,255,255,0.10)" }} style={{ height: ROW, justifyContent: "center", paddingHorizontal: PAD }}>
          <Txt className="font-m600 text-[16px]" style={{ color: C.t2 }}>
            {req?.cancel || ""}
          </Txt>
        </Pressable>
      </View>
    </Modal>
  );
}
