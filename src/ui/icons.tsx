import Svg, { Circle, G, Path } from "react-native-svg";
import Animated, { cubicBezier } from "react-native-reanimated";
import { isAndroid } from "./metrics";
import { colors } from "./theme";
import { useTurns } from "./turns";

type Shape = { d: string; fill?: "always" | "active" };

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const ICONS = {
  home: [{ d: "M4 10.5 12 4l8 6.5V20H4z", fill: "active" }],
  search: [{ d: circle(11, 11, 6.5) }, { d: "m16 16 4.5 4.5" }],
  diary: [
    { d: "M6 3.5h13v17H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z" },
    { d: "M8.5 3.5v17M12 8.5h3.5M12 12h3.5" },
  ],
  you: [
    { d: circle(12, 8, 4), fill: "active" },
    { d: "M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6z", fill: "active" },
  ],
  back: [{ d: isAndroid ? "M20 12H4.5M11 5l-7 7 7 7" : "m14.5 5-7 7 7 7" }],
  chevron: [{ d: "m9 5 7 7-7 7" }],
  down: [{ d: "m5 9 7 7 7-7" }],
  close: [{ d: "m6 6 12 12M18 6 6 18" }],
  check: [{ d: "m5 12.5 4.5 4.5L19 7" }],
  more: [
    { d: circle(12, 5.5, 0.8), fill: "always" },
    { d: circle(12, 12, 0.8), fill: "always" },
    { d: circle(12, 18.5, 0.8), fill: "always" },
  ],
  info: [{ d: circle(12, 12, 8.5) }, { d: "M12 11v5M12 8v.01" }],
  archive: [{ d: "M4 8.5h16V20H4zM3 4h18v4.5H3zM10 12.5h4" }],
  grid: [{ d: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" }],
  list: [{ d: "M4 6h16M4 12h16M4 18h16" }],
  out: [{ d: "M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5" }],
  again: [{ d: "M5 12a7 7 0 1 0 2.3-5.2M5 4v4h4" }],
  play: [{ d: "M7 4.5v15l12.5-7.5z", fill: "always" }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color = colors.text,
  active = false,
}: {
  name: IconName;
  size?: number;
  color?: string;
  active?: boolean;
}) {
  const shapes: readonly Shape[] = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {shapes.map(({ d, fill }) => (
        <Path
          key={d}
          d={d}
          fill={fill === "always" || (fill === "active" && active) ? color : "none"}
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

const STAR =
  "M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95z";
const HALF_STAR = "M12 2.4 9.08 8.32 2.55 9.27l4.72 4.6-1.11 6.5L12 17.3z";

export function Star({ size = 11, color = colors.text2 }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={STAR} fill={color} />
    </Svg>
  );
}

/** Five stars in half steps. The number beside them carries the value for screen readers. */
export function Stars({ score, color = colors.text }: { score: number; color?: string }) {
  const rating = Math.round(score / 10) / 2;
  return [1, 2, 3, 4, 5].map((n) => (
    <Svg key={n} width={14} height={14} viewBox="0 0 24 24">
      <Path d={STAR} fill={rating >= n ? color : "rgba(255,255,255,0.2)"} />
      {rating === n - 0.5 && <Path d={HALF_STAR} fill={color} />}
    </Svg>
  ));
}

const SPOKES = [0, 45, 90, 135, 180, 225, 270, 315];

function WheelShape({ size, color, stroke }: { size: number; color: string; stroke: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx={32} cy={32} r={17} fill="none" stroke={color} strokeWidth={stroke} />
      <Circle cx={32} cy={32} r={4} fill={color} />
      {SPOKES.map((angle) => (
        <G key={angle} rotation={angle} origin="32, 32">
          <Path d="M32 9v17" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
          <Circle cx={32} cy={6.5} r={3.5} fill={color} />
        </G>
      ))}
    </Svg>
  );
}

const EASE = cubicBezier(0.22, 1, 0.36, 1);

/** The Mahoraga wheel. It turns one notch each time the user goes to another screen. */
export function Wheel({
  size,
  color = colors.text,
  stroke = 4,
}: {
  size: number;
  color?: string;
  stroke?: number;
}) {
  const turns = useTurns();
  return (
    <Animated.View
      style={{
        transform: [{ rotate: `${turns * 45}deg` }],
        transitionProperty: "transform",
        transitionDuration: "700ms",
        transitionTimingFunction: EASE,
      }}
    >
      <WheelShape size={size} color={color} stroke={stroke} />
    </Animated.View>
  );
}

export function SpinningWheel({ size, color = colors.text2 }: { size: number; color?: string }) {
  return (
    <Animated.View
      style={{
        animationName: { from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } },
        animationDuration: "2400ms",
        animationTimingFunction: "linear",
        animationIterationCount: "infinite",
      }}
    >
      <WheelShape size={size} color={color} stroke={4} />
    </Animated.View>
  );
}

export function GoogleLogo() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        fill="#4285f4"
        d="M22.5 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-7.9z"
      />
      <Path
        fill="#34a853"
        d="M12 23c3 0 5.5-1 7.2-2.8l-3.5-2.7a6.6 6.6 0 0 1-9.8-3.5H2.3v2.8A11 11 0 0 0 12 23z"
      />
      <Path fill="#fbbc05" d="M5.9 14a6.6 6.6 0 0 1 0-4.1V7H2.3a11 11 0 0 0 0 9.8z" />
      <Path
        fill="#ea4335"
        d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.3 7l3.6 2.9A6.6 6.6 0 0 1 12 5.4z"
      />
    </Svg>
  );
}
