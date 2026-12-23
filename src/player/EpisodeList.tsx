import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import type { AnimeDetail } from "@/lib/anime";
import { useHistory } from "@/lib/history-store";
import {
  EpisodeRangeButton,
  EpisodeTiles,
  RangeSheet,
  TILE_GAP,
  useEpisodes,
} from "@/screens/episodes";
import { chunk, columnsFor, useStableWidth } from "@/ui/metrics";
import { colors } from "@/ui/theme";
import { ToggleTrack } from "@/ui/ToggleTrack";
import { Txt } from "@/ui/Txt";

const SIDE = 16;
/** Seven tiles in a row on most phones, and still large enough to tap. */
const MIN_TILE = 43;

export function EpisodeList({
  anime,
  episode,
  autoNext,
  onAutoNext,
  onPick,
  insetBottom,
}: {
  anime: AnimeDetail;
  episode: number;
  autoNext: boolean;
  onAutoNext: (on: boolean) => void;
  onPick: (episode: number) => void;
  insetBottom: number;
}) {
  const item = useHistory().find((entry) => entry.id === anime.id);
  const episodes = useEpisodes(anime, item, episode);
  const [picking, setPicking] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const width = useStableWidth();

  const columns = columnsFor(width, MIN_TILE, TILE_GAP);
  const rowHeight = (width - SIDE * 2 - TILE_GAP * (columns - 1)) / columns + TILE_GAP;
  const rows = episodes.count > 1 ? chunk(episodes.numbers, columns) : [];
  const currentRow = rows.findIndex((numbers) => numbers.includes(episode));
  const currentY = Math.max(0, currentRow - 1) * rowHeight;

  useEffect(() => {
    scroll.current?.scrollTo({ y: currentY });
  }, [currentY]);

  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <EpisodeRangeButton episodes={episodes} onPress={() => setPicking(true)} small />
        <Pressable
          style={styles.auto}
          onPress={() => onAutoNext(!autoNext)}
          accessibilityRole="switch"
          accessibilityLabel="Play next episode automatically"
          accessibilityState={{ checked: autoNext }}
        >
          <Txt style={styles.autoText} maxFontSizeMultiplier={1.3}>
            Autoplay
          </Txt>
          <ToggleTrack on={autoNext} small />
        </Pressable>
      </View>
      <ScrollView
        // A new range starts at its own position.
        key={`${anime.id}-${episodes.range}`}
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollTo({ y: currentY, animated: false })}
        contentContainerStyle={{ paddingBottom: insetBottom + 16 }}
      >
        {rows.map((numbers) => (
          <EpisodeTiles
            key={numbers[0]}
            numbers={numbers}
            columns={columns}
            episodes={episodes}
            onPress={onPick}
            small
          />
        ))}
      </ScrollView>
      {picking && (
        <RangeSheet episodes={episodes} onPlay={onPick} onClosed={() => setPicking(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: SIDE,
  },
  auto: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingLeft: 8,
    flexShrink: 0,
  },
  autoText: { fontSize: 12.5, color: colors.text2 },
});
