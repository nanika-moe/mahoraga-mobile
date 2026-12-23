import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import type { AnimeDetail } from "@/lib/anime";
import type { WatchHistoryItem } from "@/lib/history";
import { chunk } from "@/ui/metrics";
import { Button, IconButton, Press, ROW_SCALE } from "@/ui/Press";
import { Icon } from "@/ui/icons";
import { Sheet } from "@/ui/Sheet";
import { usePalette } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { Txt, type } from "@/ui/Txt";
import { episodeName, isWatched, minutesLeft, positionOf } from "./anime-text";

const RANGE_SIZE = 100;
const DEFAULT_MINUTES = 24;
export const TILE_GAP = 6;

export type Episodes = ReturnType<typeof useEpisodes>;

/** `playing` is the episode in the player. Without it, the current episode is the last one watched. */
export function useEpisodes(
  anime: AnimeDetail,
  item: WatchHistoryItem | undefined,
  playing?: number,
) {
  const count = anime.episodesCount;
  const current = playing ?? item?.episodeNumber ?? 0;
  const [mode, setMode] = useState<"list" | "grid">(count > 1 ? "grid" : "list");
  // A picked range holds until another episode starts.
  const [picked, setPicked] = useState({ range: 0, current: -1 });
  const ranges = Math.max(1, Math.ceil(count / RANGE_SIZE));
  const wanted =
    picked.current === current ? picked.range : Math.floor((Math.max(1, current) - 1) / RANGE_SIZE);
  const range = Math.min(wanted, ranges - 1);
  const from = range * RANGE_SIZE + 1;
  const to = Math.min(count, from + RANGE_SIZE - 1);
  const currentRange =
    current > 0 ? Math.min(Math.floor((current - 1) / RANGE_SIZE), ranges - 1) : -1;
  const minutes = anime.duration ?? DEFAULT_MINUTES;

  return {
    count,
    current,
    currentRange,
    mode,
    toggleMode: () => setMode(mode === "grid" ? "list" : "grid"),
    range,
    ranges,
    pickRange: (next: number) => setPicked({ range: next, current }),
    isLastRange: range === ranges - 1,
    from,
    to,
    numbers: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i),
    isFilm: episodeName(anime, 1) === "Movie",
    nameOf: (episode: number) => episodeName(anime, episode),
    length: anime.duration ? `${anime.duration} min` : "",
    // The website adds an episode to `watched` when it starts, so a saved position wins.
    stateOf: (episode: number) => {
      const isCurrent = episode === current;
      const at = positionOf(item, episode);
      if (at > 0) {
        return {
          isCurrent,
          status: "progress" as const,
          percent: Math.min(100, (at / (minutes * 60)) * 100),
          text: anime.duration ? minutesLeft(at, anime.duration) : "In progress",
        };
      }
      return { isCurrent, status: isWatched(item, episode) ? ("watched" as const) : null };
    },
  };
}

/** Opens the ranges of a long series. A short series shows only its number of episodes. */
export function EpisodeRangeButton({
  episodes,
  onPress,
  small = false,
}: {
  episodes: Episodes;
  onPress: () => void;
  small?: boolean;
}) {
  const { count, ranges, from, to, isFilm } = episodes;
  if (ranges === 1) {
    return (
      <Txt style={[type.num, styles.rangeText, small && styles.rangeTextSmall]}>
        {isFilm ? "Movie" : count === 1 ? "1 episode" : `${count} episodes`}
      </Txt>
    );
  }
  return (
    <Press
      testID="episode-range"
      onPress={onPress}
      style={styles.range}
      accessibilityLabel={`Episodes ${from} to ${to} of ${count}. Change range`}
    >
      <Txt
        style={[type.num, styles.rangeText, styles.rangeLabel, small && styles.rangeTextSmall]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {`Episodes ${from}–${to} of ${count}`}
      </Txt>
      <Icon name="down" size={18} />
    </Press>
  );
}

export function EpisodeBar({
  episodes,
  onPickRange,
  onToggleMode,
}: {
  episodes: Episodes;
  onPickRange: () => void;
  onToggleMode: () => void;
}) {
  const { count, mode } = episodes;
  return (
    <View style={styles.bar}>
      <EpisodeRangeButton episodes={episodes} onPress={onPickRange} />
      {count > 1 && (
        <IconButton
          icon={mode === "grid" ? "list" : "grid"}
          label={mode === "grid" ? "Show as list" : "Show as numbers"}
          color={colors.text2}
          onPress={onToggleMode}
        />
      )}
    </View>
  );
}

export function EpisodeRow({
  episode,
  episodes,
  onPress,
}: {
  episode: number;
  episodes: Episodes;
  onPress: () => void;
}) {
  const palette = usePalette();
  const state = episodes.stateOf(episode);
  const isWatched = state.status === "watched";
  return (
    <Press
      scale={ROW_SCALE}
      onPress={onPress}
      style={[styles.row, state.isCurrent && { backgroundColor: palette.bg3 }]}
    >
      <Txt
        style={[
          type.num,
          isWatched && !state.isCurrent && styles.dim,
          state.isCurrent && styles.strong,
        ]}
      >
        {episodes.nameOf(episode)}
      </Txt>
      <View style={styles.rowEnd}>
        {isWatched ? (
          <View style={styles.rowCheck}>
            <Icon name="check" size={14} color={colors.watched} />
          </View>
        ) : (
          state.status === "progress" && (
            <View style={[styles.dot, { backgroundColor: colors.progress }]} />
          )
        )}
        <Txt style={[type.num, styles.rowEndText, state.isCurrent && styles.dim]}>
          {state.status === "progress" ? state.text : isWatched ? "Watched" : episodes.length}
        </Txt>
      </View>
      {state.status === "progress" ? (
        <View style={styles.rowTrack}>
          <View style={[styles.fill, { width: `${state.percent}%` }]} />
        </View>
      ) : (
        <View style={styles.rowLine} />
      )}
    </Press>
  );
}

export function EpisodeTiles({
  numbers,
  columns,
  episodes,
  onPress,
  small = false,
}: {
  numbers: readonly number[];
  columns: number;
  episodes: Episodes;
  onPress: (episode: number) => void;
  small?: boolean;
}) {
  const palette = usePalette();
  // On a white tile the position stays orange. On a coloured tile orange can disappear.
  const fill = palette.accent === "#fff" ? palette.progress : palette.onAccent;
  return (
    <View style={styles.tiles}>
      {Array.from({ length: columns }, (_, i) => {
        const episode = numbers[i];
        if (episode === undefined) return <View key={i} style={styles.tileGap} />;
        const state = episodes.stateOf(episode);
        const isWatched = state.status === "watched";
        const status = isWatched ? ", watched" : state.status ? ", in progress" : "";
        return (
          <Press
            key={i}
            scale={0.92}
            onPress={() => onPress(episode)}
            testID={`episode-${episode}`}
            accessibilityLabel={`Episode ${episode}${status}`}
            accessibilityState={{ selected: state.isCurrent }}
            style={[
              styles.tile,
              {
                backgroundColor: state.isCurrent
                  ? palette.accent
                  : isWatched
                    ? palette.bg
                    : palette.bg3,
              },
            ]}
          >
            <Txt
              maxFontSizeMultiplier={1.2}
              style={[
                type.num,
                styles.tileText,
                small && styles.tileTextSmall,
                isWatched && styles.dim,
                state.isCurrent && { color: palette.onAccent },
              ]}
            >
              {episode}
            </Txt>
            {isWatched && !state.isCurrent && <View style={styles.tileBorder} />}
            {isWatched && (
              <View style={[styles.tileCheck, small && styles.tileCheckSmall]}>
                <Icon
                  name="check"
                  size={small ? 10 : 12}
                  color={state.isCurrent ? palette.onAccent : colors.watched}
                />
              </View>
            )}
            {state.status === "progress" && (
              <View
                style={[
                  styles.tileTrack,
                  small && styles.tileTrackSmall,
                  {
                    backgroundColor: state.isCurrent
                      ? "rgba(0,0,0,0.22)"
                      : "rgba(255,255,255,0.22)",
                  },
                ]}
              >
                <View
                  style={[
                    styles.tileFill,
                    {
                      width: `${state.percent}%`,
                      backgroundColor: state.isCurrent ? fill : colors.progress,
                    },
                  ]}
                />
              </View>
            )}
          </Press>
        );
      })}
    </View>
  );
}

export function RangeSheet({
  episodes,
  onPlay,
  onClosed,
}: {
  episodes: Episodes;
  onPlay: (episode: number) => void;
  onClosed: () => void;
}) {
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const palette = usePalette();
  const { count, current, currentRange, range, ranges, pickRange } = episodes;
  return (
    <Sheet title="Episodes" onClosed={onClosed}>
      {(close) => {
        const submit = () => {
          const episode = Number(text);
          if (Number.isInteger(episode) && episode >= 1 && episode <= count) {
            close(() => onPlay(episode));
          } else {
            setInvalid(true);
          }
        };
        return (
          <>
            <View style={styles.goTo}>
              <TextInput
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  setInvalid(false);
                }}
                onSubmitEditing={submit}
                keyboardType="number-pad"
                keyboardAppearance="dark"
                returnKeyType="go"
                placeholder={`Episode 1–${count}`}
                placeholderTextColor={colors.text2}
                accessibilityLabel="Episode number"
                maxFontSizeMultiplier={1.3}
                style={[styles.goToInput, { backgroundColor: palette.bg }]}
              />
              <Button label="Play" onPress={submit} style={styles.goToButton} />
            </View>
            {invalid && (
              <Txt style={styles.invalid} accessibilityLiveRegion="polite">
                {`Enter a number from 1 to ${count}`}
              </Txt>
            )}
            <View style={styles.ranges}>
              {chunk(
                Array.from({ length: ranges }, (_, i) => i),
                3,
              ).map((row) => (
                <View key={row[0]} style={styles.rangeRow}>
                  {[0, 1, 2].map((column) => {
                    const i = row[column];
                    if (i === undefined) return <View key={column} style={styles.tileGap} />;
                    const on = i === range;
                    const hasCurrent = i === currentRange;
                    const labelFrom = i * RANGE_SIZE + 1;
                    const labelTo = Math.min(count, (i + 1) * RANGE_SIZE);
                    return (
                      <Press
                        key={column}
                        onPress={() => {
                          pickRange(i);
                          close();
                        }}
                        accessibilityLabel={
                          hasCurrent
                            ? `Episodes ${labelFrom} to ${labelTo}, current episode ${current}`
                            : `Episodes ${labelFrom} to ${labelTo}`
                        }
                        accessibilityState={{ selected: on }}
                        style={[
                          styles.rangeButton,
                          { backgroundColor: on ? palette.accent : palette.raised },
                        ]}
                      >
                        <Txt
                          maxFontSizeMultiplier={1.2}
                          style={[
                            type.num,
                            styles.rangeButtonText,
                            on && { color: palette.onAccent },
                          ]}
                        >
                          {`${labelFrom}–${labelTo}`}
                        </Txt>
                        {hasCurrent && (
                          <View
                            style={[
                              styles.rangeDot,
                              { backgroundColor: on ? palette.onAccent : palette.accent },
                            ]}
                          />
                        )}
                      </Press>
                    );
                  })}
                </View>
              ))}
            </View>
          </>
        );
      }}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dim: { color: colors.text2 },
  strong: { fontWeight: "600" },
  fill: { height: "100%", backgroundColor: colors.progress },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 7 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    paddingLeft: 16,
    paddingRight: 6,
  },
  range: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, flexShrink: 1, minWidth: 0 },
  rangeText: { fontWeight: "600" },
  rangeTextSmall: { fontSize: 13.5 },
  rangeLabel: { flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 50, paddingHorizontal: 16 },
  rowEnd: { marginLeft: "auto", flexDirection: "row", alignItems: "center" },
  rowCheck: { marginRight: 5 },
  rowEndText: { fontSize: 13, color: colors.text3 },
  rowLine: {
    position: "absolute",
    left: 16,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line2,
  },
  rowTrack: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 0,
    height: 3,
    backgroundColor: colors.raised,
  },
  tiles: {
    flexDirection: "row",
    gap: TILE_GAP,
    paddingHorizontal: 16,
    paddingBottom: TILE_GAP,
  },
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 6,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  tileGap: { flex: 1 },
  // A border on the tile itself makes it wider than the other tiles in the row.
  tileBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tileText: { fontSize: 14.5, fontWeight: "500" },
  tileCheck: { position: "absolute", bottom: 4 },
  tileTrack: {
    position: "absolute",
    left: 6,
    right: 6,
    bottom: 6,
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
  },
  tileTextSmall: { fontSize: 13 },
  tileCheckSmall: { bottom: 2 },
  tileTrackSmall: { bottom: 5, height: 3 },
  tileFill: { height: "100%", minWidth: 4, borderRadius: 2 },
  goTo: { flexDirection: "row", gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  goToInput: {
    flex: 1,
    minWidth: 0,
    height: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line2,
    backgroundColor: colors.bg,
  },
  goToButton: { width: 92 },
  invalid: { fontSize: 13, color: colors.danger, paddingHorizontal: 20, paddingBottom: 6 },
  ranges: { gap: 8, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 14 },
  rangeRow: { flexDirection: "row", gap: 8 },
  rangeButton: {
    flex: 1,
    height: 48,
    borderRadius: 7,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.raised,
  },
  rangeButtonText: { fontSize: 14, fontWeight: "500" },
  rangeDot: {
    position: "absolute",
    bottom: 6,
    width: 5,
    height: 5,
    borderRadius: 3,
  },
});
