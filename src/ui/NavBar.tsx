import type { ReactNode } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { isAndroid, useNavHeight } from "./metrics";
import { IconButton } from "./Press";
import { TINT, usePalette } from "./palette";
import { colors } from "./theme";
import { Txt } from "./Txt";

/** The circle behind a button on the art of an anime. It stays dark on bright art. */
export const OVER_ART: ViewStyle = { backgroundColor: "rgba(17,20,24,0.8)" };

/** An opaque status bar area, so that scrolled content does not show behind the clock. */
export function StatusBarCover() {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.statusBar, { height: top }]} />;
}

/** The top bar. With `fade` it is clear over the art and becomes solid between two offsets. */
export function NavBar({
  title,
  left,
  right,
  fade,
}: {
  title?: string;
  left?: ReactNode;
  right?: ReactNode;
  fade?: { scrollY: SharedValue<number>; from: number; to: number };
}) {
  const height = useNavHeight();
  const palette = usePalette();
  const { top } = useSafeAreaInsets();
  const solid = useAnimatedStyle(() => ({
    opacity: fade
      ? interpolate(fade.scrollY.get(), [fade.from, fade.to], [0, 1], Extrapolation.CLAMP)
      : 1,
  }));
  return (
    <View style={[styles.bar, { height, paddingTop: top }]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, solid]} pointerEvents="none">
        <Animated.View style={[styles.solid, TINT, { backgroundColor: palette.bg }]} />
      </Animated.View>
      {left ?? (
        <IconButton
          icon="back"
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={fade ? OVER_ART : undefined}
        />
      )}
      {title !== undefined && (
        <Animated.View style={[styles.title, solid]} pointerEvents="none">
          <Txt style={styles.titleText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {title}
          </Txt>
        </Animated.View>
      )}
      {right ?? (title !== undefined && <View style={styles.spacer} />)}
    </View>
  );
}

/** A large title that scrolls away, above a control that stays at the top. */
export function LargeTitle({
  title,
  scrollY,
  titleHeight,
  onTitleHeight,
  children,
}: {
  title: string;
  scrollY: SharedValue<number>;
  titleHeight: number;
  onTitleHeight: (height: number) => void;
  children: ReactNode;
}) {
  const move = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(titleHeight, Math.max(0, scrollY.get())) }],
  }));
  return (
    <View style={styles.large} pointerEvents="box-none">
      <StatusBarCover />
      {/* The title slides up to the status bar and stops there. */}
      <View style={styles.titleClip} pointerEvents="none">
        <Animated.View style={move} onLayout={(e) => onTitleHeight(e.nativeEvent.layout.height)}>
          <Title>{title}</Title>
        </Animated.View>
      </View>
      <View style={styles.control}>{children}</View>
    </View>
  );
}

export const LARGE_TITLE_ESTIMATE = 50;
export const LARGE_TITLE_CONTROL = isAndroid ? 72 : 68;

export function Title({ children }: { children: string }) {
  return (
    <Txt style={styles.largeTitle} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
      {children}
    </Txt>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    zIndex: 5,
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  solid: {
    flex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line2,
  },
  over: { backgroundColor: "rgba(17,20,24,0.62)" },
  title: { flex: 1, minWidth: 0 },
  titleText: isAndroid
    ? { fontSize: 19, fontWeight: "600", paddingLeft: 8 }
    : { fontSize: 16, fontWeight: "600", textAlign: "center" },
  spacer: { width: 44 },
  statusBar: { backgroundColor: colors.bg },
  large: { position: "absolute", zIndex: 4, top: 0, left: 0, right: 0 },
  titleClip: { overflow: "hidden" },
  largeTitle: {
    paddingTop: 14,
    paddingHorizontal: 16,
    fontSize: isAndroid ? 27 : 30,
    fontWeight: isAndroid ? "600" : "700",
    letterSpacing: -0.9,
  },
  control: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.bg },
});
