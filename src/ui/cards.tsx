import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { type AnimeCard, formatAnimeFormat } from "@/lib/anime";
import { useActions } from "@/screens/actions-context";
import { rating } from "@/screens/anime-text";
import { Art } from "./Art";
import { Icon, SpinningWheel, Star } from "./icons";
import { Press, ROW_SCALE } from "./Press";
import { colors } from "./theme";
import { Txt, type } from "./Txt";

export function Rating({ score }: { score: number }) {
  return (
    <View style={styles.rating} accessible accessibilityLabel={`${rating(score)} out of 5`}>
      <Star />
      <Txt style={[type.meta, type.num, styles.cardMeta]}>{rating(score)}</Txt>
    </View>
  );
}

export function PosterCard({ anime, style }: { anime: AnimeCard; style?: StyleProp<ViewStyle> }) {
  const { openSeries, showQuick } = useActions();
  const format = formatAnimeFormat(anime.format);
  return (
    <Press
      onPress={() => openSeries(anime.slug)}
      onLongPress={() => showQuick(anime)}
      accessibilityLabel={
        anime.averageScore ? `${anime.title}, ${rating(anime.averageScore)} out of 5` : anime.title
      }
      style={style}
    >
      <Art uri={anime.poster} style={styles.cardArt} />
      <Txt style={styles.cardTitle} numberOfLines={2}>
        {anime.title}
      </Txt>
      {anime.averageScore ? (
        <View style={styles.cardFoot}>
          <Rating score={anime.averageScore} />
        </View>
      ) : (
        format && <Txt style={[type.meta, styles.cardMeta, styles.cardFoot]}>{format}</Txt>
      )}
    </Press>
  );
}

/** One row of a poster grid. Empty cells keep a short last row aligned. */
export function PosterRow({ items, columns }: { items: readonly AnimeCard[]; columns: number }) {
  return (
    <View style={styles.gridRow}>
      {Array.from({ length: columns }, (_, i) => {
        const anime = items[i];
        return anime ? (
          <PosterCard key={i} anime={anime} style={styles.gridCell} />
        ) : (
          <View key={i} style={styles.gridCell} />
        );
      })}
    </View>
  );
}

export function AnimeRow({
  anime,
  meta,
  end,
  action,
  first = false,
  onPress,
}: {
  anime: AnimeCard;
  meta: string;
  end?: ReactNode;
  action?: ReactNode;
  first?: boolean;
  onPress?: () => void;
}) {
  const { openSeries, showQuick } = useActions();
  const content = (
    <Press
      scale={ROW_SCALE}
      onPress={onPress ?? (() => openSeries(anime.slug))}
      onLongPress={() => showQuick(anime)}
      style={action ? styles.rowOpen : [styles.row, !first && styles.rowLine]}
    >
      <Art uri={anime.poster} style={styles.rowArt} />
      <View style={styles.rowText}>
        <Txt style={styles.rowTitle} numberOfLines={2}>
          {anime.title}
        </Txt>
        {meta !== "" && (
          <Txt style={[type.meta, styles.rowMeta]} numberOfLines={1}>
            {meta}
          </Txt>
        )}
      </View>
      {end}
    </Press>
  );
  if (!action) return content;
  return (
    <View style={[styles.rowOuter, !first && styles.rowLine]}>
      {content}
      {action}
    </View>
  );
}

/** Plays when pressed. It shows progress while the details load. */
export function PlayEnd({
  slug,
  episode,
  title,
}: {
  slug: string;
  episode: number;
  title: string;
}) {
  const { openingSlug, play } = useActions();
  const busy = openingSlug === slug;
  return (
    <Press
      scale={0.88}
      onPress={() => play(slug, episode)}
      disabled={busy}
      accessibilityLabel={`Play Episode ${episode} of ${title}`}
      accessibilityState={{ busy, disabled: busy }}
      android_ripple={{ color: "rgba(140,150,165,0.3)", borderless: true, radius: 22 }}
      style={styles.playEnd}
    >
      {busy ? <SpinningWheel size={22} /> : <Icon name="play" color={colors.text2} />}
    </Press>
  );
}

export function EndText({ children }: { children: string }) {
  return <Txt style={[type.num, styles.end]}>{children}</Txt>;
}

const styles = StyleSheet.create({
  rating: { flexDirection: "row", alignItems: "center", gap: 3 },
  cardArt: { width: "100%", aspectRatio: 2 / 3, borderRadius: 6 },
  cardTitle: { fontSize: 13, lineHeight: 17, fontWeight: "500", marginTop: 7 },
  cardMeta: { fontSize: 12 },
  cardFoot: { marginTop: 2 },
  gridRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingBottom: 18 },
  gridCell: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7 },
  rowOuter: { flexDirection: "row", alignItems: "center" },
  rowOpen: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line2 },
  rowArt: { width: 46, height: 66, borderRadius: 6 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14.5, lineHeight: 18.5, fontWeight: "500" },
  rowMeta: { marginTop: 3 },
  playEnd: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  end: { fontSize: 13, fontWeight: "500", color: colors.airing },
});
