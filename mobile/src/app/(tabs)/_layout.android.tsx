// Android tabs: the Material 3 navigation bar (components/NavBarM3), wired to
// expo-router. The iOS build keeps the system tabs with SF Symbols
// (_layout.tsx) and the web build its own bar (_layout.web.tsx).

import { Tabs } from "expo-router";
import { CircleUserRound, Gift, Star, Users } from "lucide-react-native";
import type { BottomTabBarProps } from "expo-router/tabs";

import { NavBarM3, type NavItem } from "../../components/NavBarM3";
import { useT } from "../../i18n";
import { useSearchMode } from "../../lib/searchMode";
import { useBrands } from "../../lib/brands";
import { useAccent } from "../../theme/accent";

function Bar({ state, navigation, items }: BottomTabBarProps & { items: NavItem[] }) {
  const active = state.routes[state.index]?.name || "";
  const press = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (route.name !== active && !e.defaultPrevented) navigation.navigate(route.name, route.params);
  };
  return <NavBarM3 items={items} active={active} onPress={press} />;
}

export default function TabsLayout() {
  useAccent(); // re-render in place when the app colour changes
  const { t } = useT();
  // hidden while the Wishes search is open, as on iOS
  const searching = useSearchMode();
  // «Добірки» only while there is a brand to show (lib/brands.ts)
  const ideas = useBrands().length > 0;
  const items: NavItem[] = [
    { key: "(wishes)", icon: Gift, label: t("tabWishes") },
    { key: "rooms", icon: Users, label: t("tabRooms") },
    ...(ideas ? [{ key: "ideas", icon: Star, label: t("tabIdeas") }] : []),
    { key: "profile", icon: CircleUserRound, label: t("tabProfile") },
  ];
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: "none" }}
      tabBar={(props) => (searching ? null : <Bar {...props} items={items} />)}
    >
      <Tabs.Screen name="(wishes)" options={{ title: t("tabWishes") }} />
      <Tabs.Screen name="rooms" options={{ title: t("tabRooms") }} />
      <Tabs.Screen name="ideas" options={{ title: t("tabIdeas"), href: ideas ? undefined : null }} />
      <Tabs.Screen name="profile" options={{ title: t("tabProfile") }} />
    </Tabs>
  );
}
