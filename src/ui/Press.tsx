import { type ReactNode, useState } from "react";
import {
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  type CSSTransitionProperties,
  cubicBezier,
  useReducedMotion,
} from "react-native-reanimated";
import { Icon, type IconName, SpinningWheel } from "./icons";
import { isAndroid } from "./metrics";
import { usePalette } from "./palette";
import { colors } from "./theme";
import { Txt } from "./Txt";

const RIPPLE = "rgba(140,150,165,0.3)";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EASE_OUT = cubicBezier(0.22, 1, 0.36, 1);

const PRESS_IN: CSSTransitionProperties = {
  transitionProperty: ["opacity", "transform", "backgroundColor"],
  transitionDuration: "90ms",
  transitionTimingFunction: "ease-out",
};
const PRESS_OUT: CSSTransitionProperties = {
  ...PRESS_IN,
  transitionDuration: "260ms",
  transitionTimingFunction: EASE_OUT,
};

/** The size of a wide row while it is pressed. A smaller value moves its ends too far. */
export const ROW_SCALE = 0.985;

export type PressProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  /** Replaces the fade while the finger is down. */
  pressedStyle?: StyleProp<ViewStyle>;
  /** The size while the finger is down. Use 1 for content that touches the screen edges. */
  scale?: number;
  /** The Android ripple. Without it, Android shows the same fade as iOS. */
  ripple?: boolean;
  children?: ReactNode;
};

/** It becomes a little smaller under the finger, with a ripple on Android and a fade on iOS. */
export function Press({
  style,
  pressedStyle,
  scale = 0.97,
  ripple = true,
  onPressIn,
  onPressOut,
  ...props
}: PressProps) {
  const [held, setHeld] = useState(false);
  const still = useReducedMotion();
  const pressed = held && !props.disabled;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      android_ripple={ripple ? { color: RIPPLE, foreground: true } : undefined}
      {...props}
      onPressIn={(e) => {
        setHeld(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setHeld(false);
        onPressOut?.(e);
      }}
      style={[
        styles.rest,
        style,
        pressed && (pressedStyle ?? ((!isAndroid || !ripple) && styles.pressed)),
        pressed && !still && { transform: [{ scale }] },
        pressed ? PRESS_IN : PRESS_OUT,
      ]}
    />
  );
}

export function IconButton({
  icon,
  label,
  color,
  size,
  style,
  onPress,
}: {
  icon: IconName;
  label: string;
  color?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={label}
      android_ripple={{ color: RIPPLE, borderless: true, radius: 22 }}
      scale={0.88}
      style={[styles.icon, style]}
    >
      <Icon name={icon} color={color} size={size} />
    </Press>
  );
}

export function Button({
  label,
  icon,
  left,
  kind = "primary",
  color,
  busy = false,
  disabled = false,
  style,
  onPress,
  testID,
}: {
  label: string;
  icon?: IconName;
  left?: ReactNode;
  kind?: "primary" | "secondary";
  color?: string;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  testID?: string;
}) {
  const palette = usePalette();
  const primary = kind === "primary";
  const text = disabled ? colors.text2 : (color ?? (primary ? palette.onAccent : colors.text));
  const fill = disabled ? palette.bg3 : primary ? palette.accent : palette.raised;
  return (
    <Press
      testID={testID}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={[styles.button, { backgroundColor: fill }, style]}
    >
      {busy ? (
        <SpinningWheel size={19} color={text} />
      ) : (
        (left ?? (icon && <Icon name={icon} size={19} color={text} />))
      )}
      <Txt
        style={[styles.buttonText, { color: text }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Txt>
    </Press>
  );
}

export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  const palette = usePalette();
  return (
    <Press onPress={onPress} style={[styles.chip, { backgroundColor: palette.bg3 }]}>
      <Txt style={styles.chipText} maxFontSizeMultiplier={1.3}>
        {label}
      </Txt>
    </Press>
  );
}

const THUMB: CSSTransitionProperties = {
  transitionProperty: ["transform", "backgroundColor"],
  transitionDuration: "260ms",
  transitionTimingFunction: EASE_OUT,
};

/** The background of the selected segment. It slides to the new choice. */
export function SegmentThumb({
  count,
  index,
  style,
}: {
  count: number;
  index: number;
  style: StyleProp<ViewStyle>;
}) {
  const still = useReducedMotion();
  if (index < 0) return null;
  return (
    <View style={styles.thumbPlace} pointerEvents="none">
      <Animated.View
        style={[
          { width: `${100 / count}%`, height: "100%" },
          style,
          { transform: [{ translateX: `${index * 100}%` }] },
          !still && THUMB,
        ]}
      />
    </View>
  );
}

/** One choice from a short list, for example All and Archive. */
export function Segments<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments}>
      <SegmentThumb
        count={options.length}
        index={options.findIndex((option) => option.value === value)}
        style={styles.thumb}
      />
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Press
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityState={{ selected: on }}
            style={styles.segment}
          >
            <Txt
              style={[styles.segmentText, on && styles.segmentTextOn]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {option.label}
            </Txt>
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rest: { opacity: 1, transform: [{ scale: 1 }] },
  pressed: { opacity: 0.7 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 8,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonText: { fontWeight: "600", flexShrink: 1, fontVariant: ["tabular-nums"] },
  chip: {
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "center",
  },
  chipText: { fontSize: 14, fontWeight: "500" },
  segments: {
    flexDirection: "row",
    minHeight: 48,
    padding: 2,
    borderRadius: isAndroid ? 24 : 9,
    backgroundColor: colors.bg3,
  },
  segment: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: isAndroid ? 22 : 7,
    overflow: "hidden",
  },
  thumbPlace: { position: "absolute", top: 2, bottom: 2, left: 2, right: 2 },
  thumb: { borderRadius: isAndroid ? 22 : 7, backgroundColor: "#fff" },
  segmentText: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.text2,
    fontVariant: ["tabular-nums"],
  },
  segmentTextOn: { color: colors.bg, fontWeight: "600" },
});
