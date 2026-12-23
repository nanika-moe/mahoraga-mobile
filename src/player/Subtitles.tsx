import type { VideoPlayer } from "expo-video";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SubtitleStyle } from "@/lib/subtitle-style";
import { getActiveCues, getNextCueBoundary, type VttCue } from "@/lib/vtt";

const SIZE = { small: 0.044, normal: 0.056, large: 0.07, huge: 0.088 } as const;
const BOTTOM = { bottom: 11, raised: 30, high: 56, top: 78 } as const;
const BACKGROUND = { none: "transparent", soft: "rgba(0,0,0,0.5)", solid: "#000" } as const;

function same(a: readonly VttCue[], b: readonly VttCue[]): boolean {
  return a.length === b.length && a.every((cue, i) => cue === b[i]);
}

/** The time updates come four times a second; a timer shows each line at its exact moment. */
function useActiveCues(player: VideoPlayer, cues: readonly VttCue[]): readonly VttCue[] {
  const [active, setActive] = useState<readonly VttCue[]>([]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      const time = player.currentTime;
      const next = getActiveCues(cues, time);
      setActive((prev) => (same(prev, next) ? prev : next));
      const boundary = player.playing ? getNextCueBoundary(cues, time) : null;
      if (boundary === null) return;
      const delay = ((boundary - time) / (player.playbackRate || 1)) * 1000 + 12;
      if (delay < 1000) timer = setTimeout(sync, Math.max(16, delay));
    };
    sync();
    const subscriptions = [
      player.addListener("timeUpdate", sync),
      player.addListener("playingChange", sync),
    ];
    return () => {
      clearTimeout(timer);
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player, cues]);
  return active;
}

export function Subtitles({
  player,
  cues,
  look,
  height,
  preview,
  controls,
  topControls = 0,
  sides,
}: {
  player: VideoPlayer;
  cues: readonly VttCue[];
  look: SubtitleStyle;
  height: number;
  preview: boolean;
  /** Space at the bottom that the player controls or skip button use now. */
  controls: number;
  /** Space at the top that the player controls use now. */
  topControls?: number;
  /** Side margins, when something at the side uses the space. */
  sides?: { left: number; right: number };
}) {
  const active = useActiveCues(player, cues);
  if (active.length === 0 && !preview) return null;

  const fontSize = Math.max(12, height * SIZE[look.size] * 1.15);
  const text = [
    styles.text,
    {
      fontSize,
      lineHeight: fontSize * 1.3,
      color: look.color === "yellow" ? "#ffe14a" : "#fff",
      backgroundColor: BACKGROUND[look.background],
    },
  ];
  const bottom = Math.max(controls, (height * BOTTOM[look.position]) / 100);
  const top = Math.max(topControls, height * 0.08);
  const place = look.position === "top" ? { top } : { bottom };

  return (
    <View style={[styles.box, place, sides]} pointerEvents="none">
      {active.length === 0 && (
        <Text allowFontScaling={false} style={text}>
          Subtitles look like this
        </Text>
      )}
      {active.map((cue, i) => (
        <Text key={`${cue.start}-${i}`} allowFontScaling={false} style={text}>
          {cue.lines.map((line, n) => (
            <Text key={n}>
              {n > 0 && "\n"}
              {line.map((part, p) => (
                <Text key={p} style={part.italic && styles.italic}>
                  {part.text}
                </Text>
              ))}
            </Text>
          ))}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: "absolute", left: "8%", right: "8%", alignItems: "center", gap: 2 },
  text: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: "hidden",
    fontWeight: "600",
    textAlign: "center",
    textShadowColor: "#000",
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  italic: { fontStyle: "italic" },
});
