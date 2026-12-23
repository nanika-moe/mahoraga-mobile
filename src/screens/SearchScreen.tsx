import { LinearGradient } from "expo-linear-gradient";
import { useScrollToTop } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { type FlatList, type ScrollViewInstance, StyleSheet, TextInput, type TextInputInstance, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ANIME_GENRES, type AnimeCard } from "@/lib/anime";
import { Art } from "@/ui/Art";
import { AnimeRow, Rating } from "@/ui/cards";
import { Icon } from "@/ui/icons";
import { chunk, isAndroid, useBottomSpace } from "@/ui/metrics";
import { LARGE_TITLE_CONTROL, LARGE_TITLE_ESTIMATE, LargeTitle } from "@/ui/NavBar";
import { IconButton, Press } from "@/ui/Press";
import { Loading, Message } from "@/ui/States";
import { colors } from "@/ui/theme";
import { Txt } from "@/ui/Txt";
import { episodesText, formatAndYear, join } from "./anime-text";
import { useHome, usePages } from "./data";
import { PagesFooter } from "./ListScreen";
import { useOpenList } from "./routes";

const DEBOUNCE_MS = 320;

export function SearchScreen() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [titleHeight, setTitleHeight] = useState(LARGE_TITLE_ESTIMATE);
  const { top } = useSafeAreaInsets();
  const bottom = useBottomSpace();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const input = useRef<TextInputInstance>(null);
  const genres = useRef<ScrollViewInstance>(null);
  const results = useRef<FlatList<AnimeCard>>(null);
  const wanted = text.trim();
  const pages = usePages({ kind: "search", value: wanted ? query : "" });

  useEffect(() => {
    const timer = setTimeout(() => setQuery(wanted), wanted ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [wanted]);

  // A new list starts at the top, so the title must come back too.
  const listKey = wanted ? query : "";
  useEffect(() => {
    scrollY.set(0);
  }, [listKey, scrollY]);

  useScrollToTop(
    useRef({
      scrollToTop: () => {
        genres.current?.scrollTo({ y: 0, animated: true });
        results.current?.scrollToOffset({ offset: 0, animated: true });
        input.current?.focus();
      },
    }),
  );

  const clear = () => {
    setText("");
    input.current?.focus();
  };
  const content = {
    paddingTop: top + titleHeight + LARGE_TITLE_CONTROL,
    paddingBottom: bottom,
  };

  return (
    <View style={styles.screen}>
      {!wanted ? (
        <Animated.ScrollView
          ref={genres}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={content}
        >
          <Genres />
        </Animated.ScrollView>
      ) : !query ? (
        <View style={content}>
          <Loading />
        </View>
      ) : (
        <Animated.FlatList
          key={query}
          ref={results}
          data={pages.items}
          keyExtractor={(anime) => String(anime.id)}
          renderItem={({ item, index }) => (
            <AnimeRow
              anime={item}
              first={index === 0}
              meta={join(formatAndYear(item), episodesText(item))}
              end={item.averageScore ? <Rating score={item.averageScore} /> : undefined}
            />
          )}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onEndReached={pages.loadMore}
          onEndReachedThreshold={1}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListFooterComponent={
            pages.status === "ready" && pages.items.length === 0 ? (
              <Message
                title={`No results for “${query}”`}
                text="Check the spelling, or browse by genre."
                action={{ label: "Browse genres", onPress: () => setText("") }}
              />
            ) : (
              <PagesFooter pages={pages} />
            )
          }
          contentContainerStyle={[styles.rows, content]}
        />
      )}
      <LargeTitle
        title="Search"
        scrollY={scrollY}
        titleHeight={titleHeight}
        onTitleHeight={setTitleHeight}
      >
        <View style={styles.field}>
          <Icon name="search" color={colors.text2} />
          <TextInput
            ref={input}
            testID="search-input"
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => setQuery(wanted)}
            placeholder="Anime title"
            placeholderTextColor={colors.text2}
            accessibilityLabel="Search by title"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            selectionColor={colors.airing}
            keyboardAppearance="dark"
            maxFontSizeMultiplier={1.3}
            style={styles.input}
          />
          {text !== "" && <IconButton icon="close" label="Clear" onPress={clear} />}
        </View>
      </LargeTitle>
    </View>
  );
}

/** Each tile shows the best rated anime of its genre from the home feed. */
function Genres() {
  const openList = useOpenList();
  const { data: feed } = useHome();
  const pool = feed
    ? [feed.trending, feed.latest ?? [], feed.season, feed.airing, feed.popular, feed.topRated]
        .flat()
        .sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0))
    : [];
  const used = new Set<number>();
  const tiles = ANIME_GENRES.map((genre) => {
    const anime = pool.find((card) => card.genres.includes(genre) && !used.has(card.id));
    if (anime) used.add(anime.id);
    return { genre, poster: anime?.poster };
  });
  return (
    <View style={styles.genres}>
      {chunk(tiles, 2).map((row) => (
        <View key={row[0]?.genre} style={styles.genreRow}>
          {row.map(({ genre, poster }) => (
            <Press key={genre} style={styles.genre} onPress={() => openList(genre)}>
              {poster && (
                <View style={styles.genreArt}>
                  <Art uri={poster} style={StyleSheet.absoluteFill} />
                  <LinearGradient
                    colors={[colors.bg3, "rgba(31,36,44,0)"]}
                    locations={[0, 0.62]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                </View>
              )}
              <Txt style={styles.genreText} maxFontSizeMultiplier={1.3}>
                {genre}
              </Txt>
            </Press>
          ))}
          {row.length === 1 && <View style={styles.genreGap} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  rows: { paddingHorizontal: 16 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: isAndroid ? 52 : 48,
    paddingLeft: isAndroid ? 18 : 13,
    paddingRight: 2,
    borderRadius: isAndroid ? 26 : 10,
    backgroundColor: colors.bg3,
  },
  input: { flex: 1, minWidth: 0, height: "100%", padding: 0, fontSize: 16, color: colors.text },
  genres: { gap: 8, paddingHorizontal: 16, paddingTop: 2 },
  genreRow: { flexDirection: "row", gap: 8 },
  genre: {
    flex: 1,
    height: 74,
    borderRadius: 6,
    overflow: "hidden",
    paddingHorizontal: 12,
    justifyContent: "center",
    backgroundColor: colors.bg3,
  },
  genreGap: { flex: 1 },
  genreArt: { position: "absolute", right: 0, top: 0, bottom: 0, width: "58%" },
  genreText: {
    fontWeight: "600",
    textShadowColor: colors.bg3,
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
});
