import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import type { SkipSegment } from "@/lib/skip";
import { usePalette } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { formatTime } from "./format";

export function SeekBar({
  time,
  duration,
  segments,
  showKnob,
  trackBottom = 12,
  rounded = false,
  onScrub,
  onSeek,
}: {
  time: number;
  duration: number;
  segments: readonly SkipSegment[];
  showKnob: boolean;
  /** Distance from the bottom of the 44 pt touch box to the progress line. */
  trackBottom?: number;
  rounded?: boolean;
  onScrub: (active: boolean) => void;
  onSeek: (seconds: number) => void;
}) {
  const palette = usePalette();
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const toSeconds = (x: number) =>
    width > 0 ? Math.min(1, Math.max(0, x / width)) * Math.max(0, duration - 1) : 0;

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onActivate: (e) => {
      setScrub(toSeconds(e.x));
      onScrub(true);
    },
    onUpdate: (e) => setScrub(toSeconds(e.x)),
    onDeactivate: (e) => {
      onSeek(toSeconds(e.x));
    },
    onFinalize: () => {
      setScrub(null);
      onScrub(false);
    },
  });

  const shown = scrub ?? time;
  const percent = duration > 0 ? Math.min(100, (shown / duration) * 100) : 0;

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Position"
        accessibilityValue={{ text: `${formatTime(shown)} of ${formatTime(duration)}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          onSeek(time + (e.nativeEvent.actionName === "increment" ? 10 : -10))
        }
      >
        <View style={[styles.track, { bottom: trackBottom }, rounded && { borderRadius: 2 }]}>
          {duration > 0 &&
            segments.map((s) => (
              <View
                key={s.type}
                style={[
                  styles.segment,
                  {
                    left: `${(s.start / duration) * 100}%`,
                    width: `${((s.end - s.start) / duration) * 100}%`,
                  },
                ]}
              />
            ))}
          <View
            style={[styles.fill, { width: `${percent}%`, backgroundColor: palette.progress }]}
          />
        </View>
        {(showKnob || scrub !== null) && (
          <View
            style={[
              styles.knob,
              {
                bottom: trackBottom - 5,
                left: `${percent}%`,
                backgroundColor: palette.progress,
                transform: [{ scale: scrub === null ? 1 : 1.4 }],
              },
            ]}
          />
        )}
        {scrub !== null && (
          <View
            style={[
              styles.tip,
              {
                bottom: trackBottom + 24,
                left: Math.min(width - 74, Math.max(4, (percent / 100) * width - 35)),
              },
            ]}
          >
            <Text maxFontSizeMultiplier={1.3} style={styles.tipText}>
              {formatTime(scrub)}
            </Text>
          </View>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  touch: { height: 44 },
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: "rgba(255,255,255,0.3)",
    overflow: "hidden",
  },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  segment: { position: "absolute", top: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.42)" },
  knob: {
    position: "absolute",
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
  },
  tip: {
    position: "absolute",
    minWidth: 62,
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "#fff",
  },
  tipText: { color: colors.bg, fontWeight: "600", fontSize: 14, fontVariant: ["tabular-nums"] },
});
