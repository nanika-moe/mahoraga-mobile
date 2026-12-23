import type { BottomTabBarProps } from "expo-router/js-tabs";
import { StyleSheet, View } from "react-native";
import Animated, { type CSSTransitionProperties, cubicBezier } from "react-native-reanimated";
import { MiniPlayer } from "@/player/MiniPlayer";
import { Icon } from "@/ui/icons";
import { DOCK_HEIGHT, isAndroid, TAB_BAR_HEIGHT } from "@/ui/metrics";
import { Press } from "@/ui/Press";
import { colors } from "@/ui/theme";
import { Txt } from "@/ui/Txt";
import { UpdateNotice } from "@/ui/UpdateNotice";
import { useIsSeries } from "./routes";

const TABS = new Map([
  ["(home)", { icon: "home", label: "Home" }],
  ["(search)", { icon: "search", label: "Search" }],
  ["(diary)", { icon: "diary", label: "Diary" }],
  ["(you)", { icon: "you", label: "You" }],
] as const);

/** The tab bar moves away on a series, where the Play bar takes its place. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const away = useIsSeries();
  const height = TAB_BAR_HEIGHT + insets.bottom;
  return (
    <>
      <Animated.View
        style={[
          styles.mini,
          SLIDE,
          { bottom: height, transform: [{ translateY: away ? TAB_BAR_HEIGHT - DOCK_HEIGHT : 0 }] },
        ]}
        pointerEvents="box-none"
      >
        <UpdateNotice />
        <MiniPlayer />
      </Animated.View>
      <Animated.View
        style={[
          styles.bar,
          SLIDE,
          {
            height,
            paddingBottom: insets.bottom,
            transform: [{ translateY: away ? height + 1 : 0 }],
          },
        ]}
        pointerEvents={away ? "none" : "auto"}
        accessibilityElementsHidden={away}
        importantForAccessibility={away ? "no-hide-descendants" : "auto"}
        accessibilityRole="tablist"
      >
        {state.routes.map((route, index) => {
          const tab = [...TABS].find(([name]) => name === route.name)?.[1];
          if (!tab) return null;
          const focused = index === state.index;
          const color = focused ? "#fff" : colors.text3;
          return (
            <Press
              key={route.name}
              scale={0.9}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: focused }}
              android_ripple={{ color: colors.line2, borderless: true, radius: 44 }}
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
            >
              <View style={[styles.icon, isAndroid && focused && styles.iconOn]}>
                <Icon name={tab.icon} size={24} color={color} active={focused} />
              </View>
              <Txt style={[styles.label, { color }]} maxFontSizeMultiplier={1.2}>
                {tab.label}
              </Txt>
            </Press>
          );
        })}
      </Animated.View>
    </>
  );
}

const SLIDE: CSSTransitionProperties = {
  transitionProperty: "transform",
  transitionDuration: "320ms",
  transitionTimingFunction: cubicBezier(0.22, 1, 0.36, 1),
};

const styles = StyleSheet.create({
  mini: { position: "absolute", left: 0, right: 0 },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    backgroundColor: colors.bg2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: isAndroid ? 2 : 3 },
  icon: isAndroid
    ? { width: 56, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" }
    : {},
  iconOn: { backgroundColor: colors.raised },
  label: { fontSize: isAndroid ? 12 : 11, fontWeight: "500" },
});
