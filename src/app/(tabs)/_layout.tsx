import { Tabs, usePathname } from "expo-router";
import { useEffect } from "react";
import { startHistorySync, stopHistorySync } from "@/lib/history-store";
import { ActionsProvider } from "@/screens/actions";
import { useAppActive, useUser } from "@/screens/data";
import { TabBar } from "@/screens/TabBar";
import { colors } from "@/ui/theme";
import { turnWheel } from "@/ui/turns";

// Expo Go starts with an empty path. Without an anchor, the router can open another tab.
export const unstable_settings = { anchor: "(home)" };

// The local history stays as it is until the next sync.
const sync = () => void startHistorySync().catch(() => {});

export default function TabsLayout() {
  const { userId } = useUser();
  const pathname = usePathname();

  useEffect(() => {
    if (!userId) return;
    sync();
    return stopHistorySync;
  }, [userId]);
  useAppActive(() => {
    if (userId) sync();
  });
  useEffect(() => turnWheel(), [pathname]);

  return (
    <ActionsProvider>
      <Tabs
        backBehavior="initialRoute"
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: "fade",
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen name="(home)" />
        <Tabs.Screen name="(search)" />
        <Tabs.Screen name="(diary)" />
        <Tabs.Screen name="(you)" />
      </Tabs>
    </ActionsProvider>
  );
}
