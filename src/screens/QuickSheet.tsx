import { StyleSheet, View } from "react-native";
import { formatAnimeFormat, formatSeason } from "@/lib/anime";
import type { WatchHistoryItem } from "@/lib/history";
import { Art } from "@/ui/Art";
import { Sheet, SheetRow } from "@/ui/Sheet";
import { Txt, type } from "@/ui/Txt";
import { type QuickTarget, useActions } from "./actions-context";
import { episodeName, join, playState, positionOf } from "./anime-text";
import { useUser } from "./data";

export function QuickSheet({
  target,
  item,
  inSeries,
  canRestart,
  onRestart,
  onClosed,
}: {
  target: QuickTarget;
  item: WatchHistoryItem | undefined;
  inSeries: boolean;
  canRestart: boolean;
  onRestart: (episode: number) => void;
  onClosed: () => void;
}) {
  const { play, openSeries, archive } = useActions();
  const { userId } = useUser();
  const state = playState(target, item);
  const playable = state.kind !== "none";
  const at = playable ? positionOf(item, state.episode) : 0;
  const count = target.episodesCount;
  const meta = join(
    formatAnimeFormat(target.format ?? null),
    formatSeason(target.season ?? null, target.seasonYear ?? null),
    count > 0 &&
      !(target.format === "MOVIE" && count <= 1) &&
      (count === 1 ? "1 episode" : `${count} episodes`),
  );
  return (
    <Sheet
      title={target.title}
      onClosed={onClosed}
      header={
        <View style={styles.header}>
          <Art uri={target.poster} style={styles.poster} />
          <View style={styles.text}>
            <Txt style={styles.title} numberOfLines={3} accessibilityRole="header">
              {target.title}
            </Txt>
            {meta !== "" && <Txt style={[type.meta, styles.meta]}>{meta}</Txt>}
          </View>
        </View>
      }
    >
      {(close) => (
        <>
          {playable && (
            <SheetRow icon="play" label={state.label} onPress={() => close(() => play(target.slug))} />
          )}
          {playable && item && at > 0 && canRestart && (
            <SheetRow
              icon="again"
              label={`Start ${episodeName(target, state.episode)} from the beginning`}
              onPress={() => close(() => onRestart(state.episode))}
            />
          )}
          {!inSeries && (
            <SheetRow
              icon="info"
              label="Details"
              onPress={() => close(() => openSeries(target.slug))}
            />
          )}
          {item && (
            <SheetRow
              icon="archive"
              label={userId ? "Move to Archive" : "Remove and delete progress"}
              onPress={() => close(() => archive(item))}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 6, paddingBottom: 14 },
  poster: { width: 64, height: 94, borderRadius: 6 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: "600", lineHeight: 22 },
  meta: { marginTop: 4 },
});
