import { FlatList, StyleSheet, View } from "react-native";
import { type CuratedCategoryId, CURATED_CATEGORY_LABELS, formatAiringCountdown, formatTimeAgo } from "@/lib/anime";
import { AnimeRow, EndText, PlayEnd, PosterRow } from "@/ui/cards";
import { chunk, columnsFor, useBottomSpace, useNavHeight, useStableWidth } from "@/ui/metrics";
import { NavBar } from "@/ui/NavBar";
import { LoadError, Loading, Message } from "@/ui/States";
import { colors } from "@/ui/theme";
import { useHome, useNow, usePages } from "./data";

const TITLES: ReadonlyMap<string, string> = new Map<CuratedCategoryId | "latest", string>([
  ["latest", "Latest Episodes"],
  ["trending", CURATED_CATEGORY_LABELS.trending],
  ["season", CURATED_CATEGORY_LABELS.season],
  ["airing", CURATED_CATEGORY_LABELS.airing],
  ["popular", CURATED_CATEGORY_LABELS.popular],
  ["top-rated", CURATED_CATEGORY_LABELS["top-rated"]],
]);

export function ListScreen({ category }: { category: string }) {
  return (
    <View style={styles.screen}>
      {category === "latest" ? (
        <LatestList />
      ) : category === "airing" ? (
        <AiringList />
      ) : (
        <GridList category={category} />
      )}
      <NavBar title={TITLES.get(category) ?? category} />
    </View>
  );
}

function useListPadding() {
  return { paddingTop: useNavHeight(), paddingBottom: useBottomSpace() };
}

/** The server has no list of latest episodes; the home feed holds all of them. */
function LatestList() {
  const { data: feed, error, retry } = useHome();
  const now = useNow();
  const padding = useListPadding();
  return (
    <FlatList
      data={feed?.latest ?? []}
      keyExtractor={(anime) => String(anime.id)}
      renderItem={({ item, index }) => (
        <AnimeRow
          anime={item}
          first={index === 0}
          meta={`Episode ${item.latestEpisode.episode} · ${formatTimeAgo(item.latestEpisode.airedAt, now)}`}
          action={
            <PlayEnd
              slug={item.slug}
              episode={item.latestEpisode.episode}
              title={item.title}
            />
          }
        />
      )}
      ListEmptyComponent={
        feed ? (
          <Message title="Nothing here yet" text="No episode aired in the last days." />
        ) : error ? (
          <LoadError what="this list" onRetry={retry} />
        ) : (
          <Loading />
        )
      }
      contentContainerStyle={[styles.rows, padding]}
    />
  );
}

function AiringList() {
  const pages = usePages({ kind: "list", value: "airing" });
  const now = useNow();
  const padding = useListPadding();
  return (
    <FlatList
      data={pages.items}
      keyExtractor={(anime) => String(anime.id)}
      renderItem={({ item, index }) => {
        const next = item.nextAiringEpisode;
        return (
          <AnimeRow
            anime={item}
            first={index === 0}
            meta={next ? `Episode ${next.episode}` : ""}
            end={
              next && (
                <EndText>
                  {next.airingAt > now ? formatAiringCountdown(next.airingAt, now) : "Aired"}
                </EndText>
              )
            }
          />
        );
      }}
      onEndReached={pages.loadMore}
      onEndReachedThreshold={1}
      ListFooterComponent={<PagesFooter pages={pages} />}
      contentContainerStyle={[styles.rows, padding]}
    />
  );
}

function GridList({ category }: { category: string }) {
  const pages = usePages({ kind: "list", value: category });
  const columns = columnsFor(useStableWidth(), 102, 10);
  const padding = useListPadding();
  return (
    <FlatList
      data={chunk(pages.items, columns)}
      keyExtractor={(row) => String(row[0]?.id)}
      renderItem={({ item }) => <PosterRow items={item} columns={columns} />}
      onEndReached={pages.loadMore}
      onEndReachedThreshold={1}
      ListHeaderComponent={<View style={styles.gridTop} />}
      ListFooterComponent={<PagesFooter pages={pages} />}
      contentContainerStyle={padding}
    />
  );
}

/** Loading, error and empty states of an endless list, for the first page and for the next ones. */
export function PagesFooter({ pages }: { pages: ReturnType<typeof usePages> }) {
  if (pages.status === "loading") return <Loading />;
  if (pages.status === "error") {
    return (
      <LoadError what={pages.items.length > 0 ? "more" : "this list"} onRetry={pages.retry} />
    );
  }
  if (pages.items.length > 0) return null;
  return <Message title="Nothing here yet" text="There is no anime in this list right now." />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  rows: { paddingHorizontal: 16 },
  gridTop: { height: 14 },
});
