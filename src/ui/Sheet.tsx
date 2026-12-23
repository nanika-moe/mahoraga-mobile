import { type ReactNode, useEffect } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { Icon, type IconName } from "./icons";
import { isAndroid } from "./metrics";
import { IconButton, Press, ROW_SCALE } from "./Press";
import { usePalette } from "./palette";
import { colors } from "./theme";
import { Txt } from "./Txt";

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/** Closes the sheet, then runs `after`, so that the next screen does not open below it. */
export type CloseSheet = (after?: () => void) => void;

/** A bottom sheet. It is open while it is mounted; `onClosed` must unmount it. */
export function Sheet({
  title,
  header,
  onClosed,
  children,
}: {
  title: string;
  header?: ReactNode;
  onClosed: () => void;
  children: (close: CloseSheet) => ReactNode;
}) {
  const { height } = useWindowDimensions();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(height);
  const closing = useSharedValue(false);

  useEffect(() => {
    y.set(withTiming(0, { duration: 340, easing: EASE }));
  }, [y]);

  const close: CloseSheet = (after) => {
    if (closing.get()) return;
    closing.set(true);
    const finish = () => {
      onClosed();
      after?.();
    };
    y.set(withTiming(height, { duration: 230 }, () => scheduleOnRN(finish)));
  };

  const pan = usePanGesture({
    activeOffsetY: 5,
    onUpdate: (e) => {
      y.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      if (e.translationY > 90 || e.velocityY > 600) scheduleOnRN(close);
      else y.set(withTiming(0, { duration: 260, easing: EASE }));
    },
  });
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const dim = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [0, height * 0.6], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent onRequestClose={() => close()}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
          <Pressable style={styles.fill} onPress={() => close()} accessible={false} />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" style={styles.place} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.box,
              { maxHeight: height - insets.top - 24, backgroundColor: palette.bg3 },
              move,
            ]}
            accessibilityViewIsModal
          >
            <GestureDetector gesture={pan}>
              <View style={styles.head} collapsable={false}>
                <View style={styles.grip} />
                <View style={styles.headText}>
                  {header ?? (
                    <Txt style={styles.title} accessibilityRole="header">
                      {title}
                    </Txt>
                  )}
                </View>
                <IconButton icon="close" label="Close" onPress={() => close()} />
              </View>
            </GestureDetector>
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: insets.bottom + 10 }}
            >
              {children(close)}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function SheetRow({
  icon,
  label,
  checked,
  onPress,
}: {
  icon?: IconName;
  label: string;
  /** Set it for a choice in a list. */
  checked?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      scale={ROW_SCALE}
      onPress={onPress}
      accessibilityRole={checked === undefined ? "button" : "radio"}
      accessibilityState={checked === undefined ? undefined : { checked }}
      style={styles.row}
    >
      {icon && <Icon name={icon} />}
      <Txt style={styles.rowText}>{label}</Txt>
      {checked && <Icon name="check" size={21} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dim: { backgroundColor: "rgba(0,0,0,0.56)" },
  place: { flex: 1, justifyContent: "flex-end" },
  box: {
    borderTopLeftRadius: isAndroid ? 28 : 14,
    borderTopRightRadius: isAndroid ? 28 : 14,
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    minHeight: 58,
    paddingTop: 14,
    // Equal on both sides, so that the grip is in the exact centre.
    paddingHorizontal: 8,
  },
  grip: {
    position: "absolute",
    top: 8,
    left: "50%",
    width: 36,
    marginLeft: -18,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  headText: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center", paddingLeft: 12 },
  title: { fontSize: 18, fontWeight: "600" },
  row: {
    minHeight: 52,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  rowText: { flex: 1, fontVariant: ["tabular-nums"] },
});
