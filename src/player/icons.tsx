import Svg, { Path } from "react-native-svg";

const PATHS = {
  play: "M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z",
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  previous: "M6 5h2.4v14H6zM19 5.8v12.4a.7.7 0 0 1-1.1.6L9.4 12.6a.7.7 0 0 1 0-1.2l8.5-6.2a.7.7 0 0 1 1.1.6z",
  next: "M15.6 5H18v14h-2.4zM5 5.8v12.4a.7.7 0 0 0 1.1.6l8.5-6.2a.7.7 0 0 0 0-1.2L6.1 5.2A.7.7 0 0 0 5 5.8z",
} as const;

const LINES = {
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  back: "M15 6l-6 6 6 6",
  full: "M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3",
  unfull: "M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3",
  settings:
    "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  replay: "M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5",
  back10:
    "M4.4 10.5A8 8 0 1 0 12 5M14.3 2.7L11.6 5l2.7 2.3M8.2 11.7l1.4-1.1v5.8M14.1 10.6c1.3 0 2 1.1 2 2.9s-.7 2.9-2 2.9-2-1.1-2-2.9.7-2.9 2-2.9z",
  forward10:
    "M19.6 10.5A8 8 0 1 1 12 5M9.7 2.7L12.4 5 9.7 7.3M8.2 11.7l1.4-1.1v5.8M14.1 10.6c1.3 0 2 1.1 2 2.9s-.7 2.9-2 2.9-2-1.1-2-2.9.7-2.9 2-2.9z",
} as const;

export type IconName = keyof typeof PATHS | keyof typeof LINES;

export function Icon({
  name,
  size = 24,
  color = "#fff",
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name in PATHS ? (
        <Path d={PATHS[name as keyof typeof PATHS]} fill={color} />
      ) : (
        <Path
          d={LINES[name as keyof typeof LINES]}
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}
