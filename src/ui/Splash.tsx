import * as SplashScreen from "expo-splash-screen";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { colors } from "./theme";
import { Txt } from "./Txt";

void SplashScreen.preventAutoHideAsync();

// The native splash in app.json has the same background, picture and size.
const BACKGROUND = "#0a0a0a";
const BRAND = "#f6821f";
const SIZE = 132;
const GLOW = 420;

const NOTCH = { duration: 420, easing: Easing.bezier(0.3, 1.5, 0.5, 1) };
const FIRST_AT = 140;
const SECOND_AT = 620;
const LEAVE_AT = 1120;
const LEAVE_MS = 460;

/** The wheel turns two notches, then the app opens through its centre. */
export function Splash() {
  const [done, setDone] = useState(false);
  const still = useReducedMotion();
  const turn = useSharedValue(0);
  const glow = useSharedValue(0);
  const name = useSharedValue(0);
  const leave = useSharedValue(0);

  const start = () => {
    SplashScreen.hide();
    const finish = () => {
      "worklet";
      scheduleOnRN(setDone, true);
    };
    if (still) {
      leave.set(withDelay(300, withTiming(1, { duration: 250 }, finish)));
      return;
    }
    turn.set(
      withSequence(
        withDelay(FIRST_AT, withTiming(45, NOTCH)),
        withDelay(SECOND_AT - FIRST_AT - NOTCH.duration, withTiming(90, NOTCH)),
      ),
    );
    glow.set(
      withSequence(
        withDelay(FIRST_AT, withTiming(0.55, { duration: 160 })),
        withTiming(0.3, { duration: SECOND_AT - FIRST_AT - 160 }),
        withTiming(1, { duration: 180 }),
      ),
    );
    name.set(withDelay(FIRST_AT + 120, withTiming(1, { duration: 480 })));
    leave.set(
      withDelay(
        LEAVE_AT,
        withTiming(1, { duration: LEAVE_MS, easing: Easing.bezier(0.6, 0, 0.8, 0.4) }, finish),
      ),
    );
  };

  const backStyle = useAnimatedStyle(() => ({
    opacity: interpolate(leave.get(), [0, 0.35, 1], [1, 1, 0]),
  }));
  const wheelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(leave.get(), [0, 0.5, 1], [1, 1, 0]),
    transform: [
      { rotate: `${turn.get() + (still ? 0 : leave.get() * 45)}deg` },
      { scale: still ? 1 : interpolate(leave.get(), [0, 1], [1, 11]) },
    ],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get() * (1 - leave.get()),
    transform: [{ scale: 0.8 + glow.get() * 0.3 + leave.get() }],
  }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: name.get() * interpolate(leave.get(), [0, 0.08], [1, 0], "clamp"),
    transform: [{ translateY: (1 - name.get()) * 10 }],
  }));

  if (done) return null;
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.centre]}
      onLayout={start}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.back, backStyle]} />
      <Animated.View style={[styles.glow, glowStyle]}>
        <Svg width={GLOW} height={GLOW}>
          <Defs>
            <RadialGradient id="glow">
              <Stop offset="0" stopColor={BRAND} stopOpacity={0.42} />
              <Stop offset="0.45" stopColor={BRAND} stopOpacity={0.12} />
              <Stop offset="1" stopColor={BRAND} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={wheelStyle}>
        <BrandWheel />
      </Animated.View>
      <Animated.View style={[styles.name, nameStyle]}>
        <Txt style={styles.nameText} allowFontScaling={false}>
          Mahoraga
        </Txt>
      </Animated.View>
    </View>
  );
}

const HANDLES = [
  [32, 8.5],
  [32, 55.5],
  [8.5, 32],
  [55.5, 32],
  [15.4, 15.4],
  [48.6, 48.6],
  [48.6, 15.4],
  [15.4, 48.6],
] as const;

/** The wheel from the website icon. */
function BrandWheel() {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="5 5 54 54">
      <Circle cx={32} cy={32} r={15.5} fill="none" stroke={BRAND} strokeWidth={3.2} />
      <Circle cx={32} cy={32} r={5} fill="none" stroke={BRAND} strokeWidth={3.2} />
      <Path
        d="M32 8.5V27M32 37V55.5M8.5 32H27M37 32H55.5M15.4 15.4 28.5 28.5M35.5 35.5 48.6 48.6M48.6 15.4 35.5 28.5M28.5 35.5 15.4 48.6"
        stroke={BRAND}
        strokeWidth={3.2}
        strokeLinecap="round"
      />
      {HANDLES.map(([x, y]) => (
        <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.8} fill={BRAND} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  centre: { zIndex: 100, alignItems: "center", justifyContent: "center" },
  back: { backgroundColor: BACKGROUND },
  glow: { position: "absolute" },
  name: { position: "absolute", top: "50%", marginTop: SIZE / 2 + 26 },
  nameText: { fontSize: 26, fontWeight: "600", letterSpacing: -0.6, color: colors.text },
});
