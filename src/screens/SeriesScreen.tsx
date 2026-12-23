import { LinearGradient } from "expo-linear-gradient";
import { useRef, useState } from "react";
import { type FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  type CSSTransitionProperties,
  cubicBezier,
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import {
  type AnimeCard,
  type AnimeDetail,
  type AnimeRelationCard,
  formatAirDate,
  formatAiringCountdown,
  formatAnimeFormat,
  formatAnimeStatus,
  formatRelationType,
  formatSeason,
  withoutSource,
} from "@/lib/anime";
import type { WatchHistoryItem } from "@/lib/history";
import { useHistory } from "@/lib/history-store";
import { Art } from "@/ui/Art";
import { AnimeRow, PosterRow } from "@/ui/cards";
import { Stars } from "@/ui/icons";
import {
  chunk,
  columnsFor,
  DOCK_HEIGHT,
  useBottomSpace,
  useNavHeight,
  useStableWidth,
} from "@/ui/metrics";
import { NavBar, OVER_ART } from "@/ui/NavBar";
import { Button, Chip, IconButton, Press } from "@/ui/Press";
import { LoadError, Loading, Message } from "@/ui/States";
import { AnimeTheme, type Palette, TINT, TINT_MS, usePalette } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { Txt, type } from "@/ui/Txt";
import { useActions } from "./actions-context";
import { formatAndYear, join, playState, rating } from "./anime-text";
import { useAnime, useNow } from "./data";
import { EpisodeBar, EpisodeRow, EpisodeTiles, RangeSheet, useEpisodes } from "./episodes";
import { useGoBackOrHome, useOpenList } from "./routes";

type Tab = "episodes" | "related" | "about";

const TAB_LABELS: Record<Tab, string> = { episodes: "Episodes", related: "Related", about: "About" };

type Item =
  | { kind: "episode"; key: string; episode: number }
  | { kind: "tiles"; key: string; episodes: number[] }
  | { kind: "none"; key: string }
  | { kind: "head"; key: string; title: string }
  | { kind: "relation"; key: string; anime: AnimeRelationCard; first: boolean }
  | { kind: "posters"; key: string; items: AnimeCard[] }
  | { kind: "about"; key: string };

export function SeriesScreen({ slug }: { slug: string }) {
  const { data: anime, error, retry } = useAnime(slug);
  const history = useHistory();
  const navHeight = useNavHeight();
  const leave = useGoBackOrHome();
  const missing = error?.message.startsWith("404");
  // A page with saved data is there at once. Only a page that had to load fades in.
  return (
    <LayoutAnimationConfig skipEntering>
      {anime ? (
        <Animated.View key="series" entering={FadeIn.duration(240)} style={styles.screen}>
          <AnimeTheme poster={anime.poster}>
            <Series anime={anime} item={history.find((entry) => entry.id === anime.id)} />
          </AnimeTheme>
        </Animated.View>
      ) : (
        <View key="state" style={styles.screen}>
          <View style={{ height: navHeight }} />
          {!error ? (
            <Loading />
          ) : missing ? (
            <Message
              title="Anime not found"
              text="This anime does not exist, or it was removed."
              action={{ label: leave.label, onPress: leave.run }}
            />
          ) : (
            <LoadError
              what="this anime"
              onRetry={retry}
              secondary={{ label: leave.label, onPress: leave.run }}
            />
          )}
          <NavBar title="" />
        </View>
      )}
    </LayoutAnimationConfig>
  );
}

function Series({ anime, item }: { anime: AnimeDetail; item: WatchHistoryItem | undefined }) {
  const { play, showQuick, openingSlug } = useActions();
  const palette = usePalette();
  const episodes = useEpisodes(anime, item);
  // A movie, or an anime with one episode, has no list to show. The Play button is enough.
  const hasList = anime.episodesCount > 1;
  const hasRelated = anime.relations.length > 0 || anime.recommendations.length > 0;
  const tabs: readonly Tab[] = [
    ...(hasList ? (["episodes"] as const) : []),
    ...(hasRelated ? (["related"] as const) : []),
    "about",
  ];
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [picking, setPicking] = useState(false);
  // True while the fixed copy of the tabs is on screen. The screen reader must reach only that copy.
  const [fixed, setFixed] = useState(false);
  const now = useNow();
  const width = useStableWidth();
  const window = useWindowDimensions();
  const navHeight = useNavHeight();
  const bottom = useBottomSpace(DOCK_HEIGHT);
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Item>>(null);
  const scrollY = useSharedValue(0);
  const tabsFixed = useSharedValue(false);

  // The offset at which the tabs reach the top bar and stay there.
  const pinAt = Math.max(0, headerHeight - navHeight);
  const measured = headerHeight > 0;
  const pinned = useAnimatedStyle(() => {
    const on = measured && scrollY.get() >= pinAt;
    return { opacity: on ? 1 : 0, transform: [{ translateY: on ? 0 : -2000 }] };
  });
  const onScroll = useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    scrollY.set(y);
    const on = measured && y >= pinAt;
    if (on !== tabsFixed.get()) {
      tabsFixed.set(on);
      scheduleOnRN(setFixed, on);
    }
  });

  // The rows go out at once, and come in after React has put the new ones in place.
  const shown = useSharedValue(1);
  const rowFade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const fadeRows = () =>
    shown.set(
      withSequence(
        withTiming(0, { duration: 0 }),
        withDelay(60, withTiming(1, { duration: 240 })),
      ),
    );

  const showTab = (next: Tab) => {
    if (next !== tab) fadeRows();
    setTab(next);
    // The new tab starts below the top bar, so the end of the header does not stay above it.
    const y = scrollY.get();
    if (y !== pinAt) list.current?.scrollToOffset({ offset: pinAt, animated: y < pinAt });
  };

  const next = anime.nextAiringEpisode;
  const upcoming = !!next && next.airingAt > now;
  const airing = upcoming
    ? `Episode ${next.episode} airs in ${formatAiringCountdown(next.airingAt, now)}`
    : null;
  const season = formatSeason(anime.season, anime.seasonYear);
  const noEpisodes = upcoming
    ? `Episode ${next.episode} airs on ${formatAirDate(next.airingAt)}.`
    : season
      ? `Expected in ${season}.`
      : anime.status === "NOT_YET_RELEASED"
        ? "This anime is not out yet."
        : "Check back later.";
  const state = playState(anime, item);
  const busy = openingSlug === anime.slug;
  const more = state.kind !== "none" || !!item;
  const synopsis = withoutSource(anime.description);

  const items = (): Item[] => {
    const none: Item[] = anime.episodesCount > 0 ? [] : [{ kind: "none", key: "none" }];
    if (tab === "about") return [...none, { kind: "about", key: "about" }];
    if (tab === "related") {
      const posters = chunk(anime.recommendations, columnsFor(width, 102, 10));
      return [
        ...none,
        ...(anime.relations.length > 0
          ? [{ kind: "head" as const, key: "relations", title: "From the same series" }]
          : []),
        ...anime.relations.map((relation, i) => ({
          kind: "relation" as const,
          key: `relation-${relation.id}`,
          anime: relation,
          first: i === 0,
        })),
        ...(posters.length > 0
          ? [{ kind: "head" as const, key: "more", title: "More like this" }]
          : []),
        ...posters.map((row) => ({
          kind: "posters" as const,
          key: `posters-${row[0]?.id}`,
          items: row,
        })),
      ];
    }
    if (episodes.mode === "list") {
      return episodes.numbers.map((episode) => ({
        kind: "episode" as const,
        key: `episode-${episode}`,
        episode,
      }));
    }
    return chunk(episodes.numbers, columnsFor(width, 58, 6)).map((numbers) => ({
      kind: "tiles" as const,
      key: `tiles-${numbers[0]}`,
      episodes: numbers,
    }));
  };

  const renderItem = (entry: Item) => {
    switch (entry.kind) {
      case "episode":
        return (
          <EpisodeRow
            episode={entry.episode}
            episodes={episodes}
            onPress={() => play(anime.slug, entry.episode)}
          />
        );
      case "tiles":
        return (
          <EpisodeTiles
            numbers={entry.episodes}
            columns={columnsFor(width, 58, 6)}
            episodes={episodes}
            onPress={(episode) => play(anime.slug, episode)}
          />
        );
      case "none":
        return <Message title="No episodes yet" text={noEpisodes} />;
      case "head":
        return (
          <View style={styles.head}>
            <Txt style={type.section} accessibilityRole="header">
              {entry.title}
            </Txt>
          </View>
        );
      case "relation":
        return (
          <View style={styles.pad}>
            <AnimeRow
              anime={entry.anime}
              first={entry.first}
              meta={join(formatRelationType(entry.anime.relationType), formatAndYear(entry.anime))}
            />
          </View>
        );
      case "posters":
        return <PosterRow items={entry.items} columns={columnsFor(width, 102, 10)} />;
      case "about":
        return <About anime={anime} synopsis={synopsis} />;
    }
  };

  const controls = (
    <>
      {tabs.length > 1 && (
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((name) => (
            <TabButton
              key={name}
              label={TAB_LABELS[name]}
              on={tab === name}
              onPress={() => showTab(name)}
            />
          ))}
        </View>
      )}
      {tab === "episodes" && (
        <EpisodeBar
          episodes={episodes}
          onPickRange={() => setPicking(true)}
          onToggleMode={() => {
            fadeRows();
            episodes.toggleMode();
          }}
        />
      )}
    </>
  );

  return (
    <Animated.View style={[styles.screen, TINT, { backgroundColor: palette.bg }]}>
      <Animated.FlatList
        ref={list}
        data={items()}
        keyExtractor={(entry) => entry.key}
        renderItem={({ item: entry }) => (
          <Animated.View style={rowFade}>{renderItem(entry)}</Animated.View>
        )}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        ListHeaderComponent={
          <>
            <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
              <Header anime={anime} synopsis={synopsis} airing={airing} onReadMore={() => showTab("about")} />
            </View>
            <View
              accessibilityElementsHidden={fixed}
              importantForAccessibility={fixed ? "no-hide-descendants" : "auto"}
            >
              {controls}
            </View>
          </>
        }
        contentContainerStyle={{ paddingBottom: bottom, minHeight: pinAt + window.height }}
      />
      {/* The list holds the real controls. This copy shows only while they are above the screen. */}
      <Animated.View
        style={[styles.pinned, { top: navHeight, backgroundColor: palette.bg }, pinned]}
        accessibilityElementsHidden={!fixed}
        importantForAccessibility={fixed ? "auto" : "no-hide-descendants"}
      >
        {controls}
      </Animated.View>
      <NavBar
        title={anime.title}
        fade={{ scrollY, from: 100, to: 170 }}
        right={
          more ? (
            <IconButton
              icon="more"
              label="More"
              onPress={() => showQuick(anime)}
              style={OVER_ART}
            />
          ) : undefined
        }
      />
      {state.kind !== "none" && (
        <Animated.View
          style={[
            styles.dock,
            TINT,
            { height: DOCK_HEIGHT + insets.bottom, backgroundColor: palette.bg2 },
          ]}
        >
          <Button
            icon="play"
            label={busy ? "Opening…" : state.label}
            busy={busy}
            onPress={() => play(anime.slug, state.episode)}
          />
        </Animated.View>
      )}
      {picking && (
        <RangeSheet
          episodes={episodes}
          onPlay={(episode) => play(anime.slug, episode)}
          onClosed={() => setPicking(false)}
        />
      )}
    </Animated.View>
  );
}

/** The art fades into the wash, and the wash fades into the page above the tabs. */
function HeaderShade({ palette, bannerHeight }: { palette: Palette; bannerHeight: number }) {
  return (
    <>
      <LinearGradient
        colors={[`${palette.bg}8c`, `${palette.wash}00`, `${palette.wash}73`, palette.wash]}
        locations={[0, 0.45, 0.72, 1]}
        style={[styles.shade, { height: bannerHeight }]}
      />
      <LinearGradient
        colors={[palette.wash, palette.bg]}
        style={[styles.shade, { top: bannerHeight, bottom: 0 }]}
      />
    </>
  );
}

function Header({
  anime,
  synopsis,
  airing,
  onReadMore,
}: {
  anime: AnimeDetail;
  synopsis: string;
  airing: string | null;
  onReadMore: () => void;
}) {
  const { top } = useSafeAreaInsets();
  const palette = usePalette();
  const bannerHeight = top + 158;
  const other = [anime.romajiTitle, anime.nativeTitle].find(
    (title) => title && title.toLowerCase() !== anime.title.toLowerCase(),
  );
  const single = anime.episodesCount <= 1;
  return (
    <>
      <Art
        uri={anime.banner ?? anime.poster}
        blur={anime.banner ? undefined : 18}
        style={{ height: bannerHeight }}
      />
      <LayoutAnimationConfig skipEntering>
        <Animated.View
          key={palette.wash}
          entering={FadeIn.duration(TINT_MS)}
          exiting={FadeOut.duration(TINT_MS)}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <HeaderShade palette={palette} bannerHeight={bannerHeight} />
        </Animated.View>
      </LayoutAnimationConfig>
      <View style={styles.info}>
        <View style={styles.posterShadow}>
          <Art uri={anime.poster} style={styles.poster} />
        </View>
        <View style={styles.infoText}>
          <Txt
            style={[styles.title, anime.title.length > 44 && styles.longTitle]}
            numberOfLines={5}
            maxFontSizeMultiplier={1.2}
            accessibilityRole="header"
          >
            {anime.title}
          </Txt>
          {other && (
            <Txt style={[type.meta, styles.infoMeta]} numberOfLines={1}>
              {other}
            </Txt>
          )}
          <Txt style={[type.meta, styles.infoMeta]}>
            {join(
              formatAnimeFormat(anime.format),
              formatSeason(anime.season, anime.seasonYear),
              // Without an episode list, the header is the only place for the length of a movie.
              single && anime.duration && `${anime.duration} min`,
            )}
          </Txt>
        </View>
      </View>
      <View style={styles.facts}>
        {anime.averageScore ? (
          <View
            style={styles.score}
            accessible
            accessibilityLabel={`${rating(anime.averageScore)} out of 5`}
          >
            <Stars score={anime.averageScore} color={palette.accent} />
            <Txt style={[type.meta, type.num, styles.scoreText]}>{rating(anime.averageScore)}</Txt>
          </View>
        ) : null}
        <Txt style={type.meta}>{join(anime.studio, formatAnimeStatus(anime.status))}</Txt>
      </View>
      {airing && (
        <View style={styles.airing}>
          <View style={styles.airingDot} />
          <Txt style={[type.num, styles.airingText]}>{airing}</Txt>
        </View>
      )}
      {synopsis ? (
        <Press style={styles.synopsis} onPress={onReadMore}>
          <Txt style={styles.synopsisText} numberOfLines={3}>
            {synopsis}
          </Txt>
          <Txt style={styles.readMore}>Read more</Txt>
        </Press>
      ) : (
        <View style={styles.noSynopsis} />
      )}
    </>
  );
}

const LINE: CSSTransitionProperties = {
  transitionProperty: ["opacity", "transform"],
  transitionDuration: "240ms",
  transitionTimingFunction: cubicBezier(0.22, 1, 0.36, 1),
};

function TabButton({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const palette = usePalette();
  const still = useReducedMotion();
  return (
    <Press
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={styles.tab}
    >
      <Txt style={[styles.tabText, on && styles.tabTextOn]} maxFontSizeMultiplier={1.3}>
        {label}
      </Txt>
      <Animated.View
        style={[
          styles.tabLine,
          LINE,
          {
            backgroundColor: palette.accent,
            opacity: on ? 1 : 0,
            transform: [{ scaleX: on || still ? 1 : 0.3 }],
          },
        ]}
      />
    </Press>
  );
}

function About({ anime, synopsis }: { anime: AnimeDetail; synopsis: string }) {
  const openList = useOpenList();
  const facts: [string, string | number | null][] = [
    ["Romaji", anime.romajiTitle],
    ["Native", anime.nativeTitle],
    ["Format", formatAnimeFormat(anime.format)],
    ["Season", formatSeason(anime.season, anime.seasonYear)],
    ["Status", formatAnimeStatus(anime.status)],
    ["Studio", anime.studio],
    ["Episodes", anime.episodesCount || anime.totalEpisodes],
    ["Length", anime.duration && `${anime.duration} min`],
  ];
  return (
    <View style={styles.about}>
      {(synopsis || "No synopsis yet.").split(/\n{2,}/).map((paragraph, i) => (
        <Txt key={i} style={styles.paragraph} selectable>
          {paragraph}
        </Txt>
      ))}
      {anime.genres.length > 0 && (
        <View style={styles.genres}>
          {anime.genres.map((genre) => (
            <Chip key={genre} label={genre} onPress={() => openList(genre)} />
          ))}
        </View>
      )}
      <View style={styles.factList}>
        {facts.map(
          ([name, value]) =>
            value && (
              <View key={name} style={styles.fact}>
                <Txt style={styles.factName}>{name}</Txt>
                <Txt style={styles.factValue} selectable>
                  {value}
                </Txt>
              </View>
            ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingHorizontal: 16 },
  shade: { position: "absolute", left: 0, right: 0 },
  info: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 14,
    marginTop: -52,
    paddingHorizontal: 16,
  },
  posterShadow: {
    borderRadius: 6,
    backgroundColor: colors.bg3,
    boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
  },
  poster: { width: 112, height: 164, borderRadius: 6 },
  infoText: { flex: 1, minWidth: 0 },
  title: { fontSize: 22, lineHeight: 25.5, fontWeight: "700", letterSpacing: -0.55 },
  longTitle: { fontSize: 19, lineHeight: 22 },
  infoMeta: { marginTop: 5 },
  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 10,
    rowGap: 4,
    paddingTop: 14,
    paddingHorizontal: 16,
  },
  score: { flexDirection: "row", alignItems: "center", gap: 1 },
  scoreText: { marginLeft: 9 },
  airing: { flexDirection: "row", alignItems: "center", marginTop: 6, paddingHorizontal: 16 },
  airingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 7,
    backgroundColor: colors.airing,
  },
  airingText: { flex: 1, fontSize: 14, color: colors.airing },
  synopsis: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 16 },
  synopsisText: { fontSize: 14, lineHeight: 21, color: colors.text2 },
  readMore: { fontSize: 14, lineHeight: 21, fontWeight: "500", paddingTop: 3 },
  noSynopsis: { height: 10 },
  pinned: { position: "absolute", zIndex: 3, left: 0, right: 0 },
  tabs: {
    flexDirection: "row",
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line2,
  },
  tab: { minHeight: 46, paddingHorizontal: 12, justifyContent: "center" },
  tabText: { fontSize: 14.5, fontWeight: "500", color: colors.text2 },
  tabTextOn: { color: colors.text },
  tabLine: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 0,
    height: 2,
  },
  head: { minHeight: 44, marginTop: 18, paddingHorizontal: 16, justifyContent: "center" },
  dock: {
    position: "absolute",
    zIndex: 6,
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 10,
    paddingHorizontal: 16,
    backgroundColor: colors.bg2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  about: { paddingVertical: 14, paddingHorizontal: 16 },
  paragraph: { fontSize: 14.5, lineHeight: 22.5, color: "#c9d0d9", marginBottom: 12 },
  genres: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  factList: { marginTop: 18 },
  fact: {
    flexDirection: "row",
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  factName: { width: 92, fontSize: 14.5, color: colors.text3 },
  factValue: { flex: 1, fontSize: 14.5 },
});
