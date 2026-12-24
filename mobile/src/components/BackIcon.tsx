// The back arrow in the round button at the top left. iOS keeps the SF Symbol
// chevron; Android is Material 3, where back is an arrow (her call 2026-12-24).

import { SymbolView } from "expo-symbols";
import { ArrowLeft, ChevronLeft } from "lucide-react-native";
import { Platform } from "react-native";

import { C } from "../theme/tokens";

export function BackIcon({ size = 22, color = C.t1 }: { size?: number; color?: string }) {
  if (Platform.OS === "android") return <ArrowLeft size={size} color={color} strokeWidth={2} absoluteStrokeWidth />;
  return <SymbolView name="chevron.left" size={19} weight="semibold" tintColor={color} fallback={<ChevronLeft size={size} color={color} />} />;
}
