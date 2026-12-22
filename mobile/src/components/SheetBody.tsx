// The body of a fit-to-content sheet (wish, take, member, draw...). On iPhone the
// sheet grows with its content; on the web (Telegram) the screen has a fixed height,
// so a long wish was cut off with no way to scroll: there the body scrolls.
import type { ReactNode } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** iOS 26 floats sheets shorter than the screen (see below) */
export const SHEET_FLOATS = Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;
/** the bottom padding of a fit-to-content sheet's body */
export const sheetBottom = (insetBottom: number) => (SHEET_FLOATS ? 24 : insetBottom + 16);

export function SheetBody({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  if (Platform.OS === "web") {
    return (
      <ScrollView className="bg-card" style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: insets.bottom + 16 }}>
        {children}
      </ScrollView>
    );
  }
  // iOS 26 floats every sheet shorter than the screen: inset from the sides and
  // lifted off the bottom, iOS's own look that can't be turned off. Inside it the
  // home indicator's inset still reads 34, so the old padding left a tall empty
  // strip under the button and the sheet looked like it was hanging.
  return (
    <View className="bg-card px-4 pt-6" style={{ paddingBottom: sheetBottom(insets.bottom) }}>
      {children}
    </View>
  );
}
