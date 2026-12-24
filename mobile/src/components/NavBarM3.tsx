// Material 3 navigation bar, the Android tab bar (her call 2026-12-24: on
// Android we build the Material layer, not a copy of the iOS one). Ours by
// colour: the block fill, the slate of the selected segment for the pill
// behind the selected icon, the app colour for that icon and its label.
// A tap springs like everywhere else in the app, no ripple (her call 2026-12-24).
//
// Only a bar: who is selected and what a tap does come from the layout
// (app/(tabs)/_layout.android.tsx), so it can also be drawn on its own.

import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { C } from "../theme/tokens";
import { Press } from "./Press";
import { Txt } from "./ui";

/** M3: a 64x32 indicator, 4 under it, then the label. Multiples of 4 all the way. */
const IND_W = 64;
const IND_H = 32;
/** the neutral selected segment (CLAUDE.md: a cool slate, never a warm grey) */
const SEG_ON = "#353C49";

export type NavItem = { key: string; icon: LucideIcon; label: string };

export function NavBarM3({ items, active, onPress }: { items: NavItem[]; active: string; onPress: (key: string) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: C.card,
        borderTopWidth: 1,
        borderTopColor: C.line,
        paddingTop: 12,
        paddingBottom: 8 + insets.bottom,
      }}
    >
      {items.map((it) => {
        const on = it.key === active;
        const Icon = it.icon;
        return (
          <Press
            key={it.key}
            onPress={() => onPress(it.key)}
            accessibilityRole="button"
            accessibilityState={on ? { selected: true } : {}}
            accessibilityLabel={it.label}
            scaleTo={0.94}
            className="flex-1 items-center"
          >
            <View
              style={{
                width: IND_W,
                height: IND_H,
                borderRadius: IND_H / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? SEG_ON : "transparent",
              }}
            >
              <Icon size={24} color={on ? C.blue : C.t2} strokeWidth={1.75} absoluteStrokeWidth />
            </View>
            <Txt className="font-m600 text-[12px] leading-[16px]" style={{ marginTop: 4, color: on ? C.blue : C.t2 }} numberOfLines={1}>
              {it.label}
            </Txt>
          </Press>
        );
      })}
    </View>
  );
}
