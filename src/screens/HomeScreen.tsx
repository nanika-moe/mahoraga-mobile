import { LinearGradient } from "expo-linear-gradient";
import { useScrollToTop } from "expo-router";
import { type ReactElement, useEffect, useEffectEvent, useRef, useState } from "react";
import { FlatList, RefreshControl, type ScrollViewInstance, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ANIME_GENRES,
  type AnimeCard,
  type CuratedCategoryId,
  CURATED_CATEGORY_LABELS,
  formatAiringCountdown,
  formatAnimeFormat,
  formatTimeAgo,
  type HomeFeed,
} from "@/lib/anime";
import { UP_NEXT_LIMIT, type WatchHistoryItem } from "@/lib/history";
import { useHistory } from "@/lib/history-store";
import { formatTime } from "@/player/format";
import { Art } from "@/ui/Art";
import { AnimeRow, EndText, PlayEnd, PosterCard, Rating } from "@/ui/cards";
import { Icon, SpinningWheel, Wheel } from "@/ui/icons";
import { chunk, useBottomSpace, useNavHeight, useStableWidth } from "@/ui/metrics";
import { NavBar } from "@/ui/NavBar";
import { Button, Chip, IconButton, Press } from "@/ui/Press";
import { LoadError, Loading } from "@/ui/States";
import { colors } from "@/ui/theme";
import { turnWheel } from "@/ui/turns";
import { Txt, type } from "@/ui/Txt";
import { useActions } from "./actions-context";
import {
  episodeName,
  episodesText,
  formatAndYear,
  isDone,
  join,
  minutesLeft,
  playState,
  positionOf,
} from "./anime-text";
import { loadAnime, useAnime, useAppActive, useHome, useKnownAnime, useNow } from "./data";
import { useOpenList } from "./routes";

const CAUGHT_UP_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const CAUGHT_UP_CHECK_LIMIT = 10;

export function HomeScreen() {
  const { data: feed, error, reload, retry } = useHome();
  const { toast } = useActions();
  const [refreshing, setRefreshing] = useState(false);
  const history = useHistory();
  const knownAnime = useKnownAnime();
  const navHeight = useNavHeight();
  const bottom = useBottomSpace();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const scroller = useRef<ScrollViewInstance>(null);
  const checkedSlugs = useRef(new Set<string>());
  useScrollToTop(scroller);

  const cards = new Map<number, AnimeCard>();
  if (feed) {
    const all = [feed.trending, feed.latest ?? [], feed.season, feed.airing, feed.popular, feed.topRated];
    for (const card of all.flat()) cards.set(card.id, card);
  }

  const checkCaughtUp = (force: boolean, resetSeen = force) => {
    if (resetSeen) checkedSlugs.current.clear();
    const cutoff = Date.now() - CAUGHT_UP_MAX_AGE_MS;
    const slugs: string[] = [];
    for (const item of history) {
      if (slugs.length >= CAUGHT_UP_CHECK_LIMIT) break;
      if (item.updatedAt < cutoff) continue;
      const card = cards.get(item.id);
      const known = knownAnime.get(item.slug);
      const count = Math.max(item.episodesCount, known?.episodesCount ?? 0, card?.episodesCount ?? 0);
      if (!isDone(item, count)) continue;
      const status = known?.status ?? card?.status;
      if (status && status !== "RELEASING") continue;
      if (!force && checkedSlugs.current.has(item.slug)) continue;
      slugs.push(item.slug);
    }
    for (const slug of slugs) checkedSlugs.current.add(slug);
    for (const slug of slugs) void loadAnime(slug, force).catch(() => {});
  };
  const runCaughtUpCheck = useEffectEvent((force: boolean, resetSeen: boolean) =>
    checkCaughtUp(force, resetSeen),
  );
  const feedSettled = feed !== null || error !== null;
  useEffect(() => {
    if (feedSettled) runCaughtUpCheck(false, false);
  }, [feedSettled, history]);
  useAppActive(() => checkCaughtUp(false, true));

  const refresh = async () => {
    setRefreshing(true);
    turnWheel(8);
    checkCaughtUp(true, true);
    const ok = await reload(true);
    setRefreshing(false);
    toast(ok ? "Up to date" : "Could not refresh. Try again.");
  };

  const upNext = history
    .filter((item) => {
      const card = cards.get(item.id);
      const known = knownAnime.get(item.slug);
      const count = Math.max(item.episodesCount, known?.episodesCount ?? 0, card?.episodesCount ?? 0);
      const state = playState({ status: known?.status ?? card?.status, episodesCount: count }, item);
      return state.kind !== "none" && state.kind !== "again" && state.kind !== "caughtUp";
    })
    .slice(0, UP_NEXT_LIMIT);

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.text}
            colors={[colors.bg]}
            progressViewOffset={navHeight}
          />
        }
      >
        {feed?.featured ? (
          <Animated.View entering={FadeIn.duration(260)}>
            <Hero
              anime={feed.featured}
              item={history.find((entry) => entry.id === feed.featured?.id)}
            />
          </Animated.View>
        ) : (
          <View style={{ height: navHeight }} />
        )}
        {!feed && error && <LoadError what="the home page" onRetry={retry} />}
        {upNext.length > 0 && <UpNext items={upNext} />}
        {feed ? (
          <Animated.View entering={FadeIn.duration(260)}>
            <Rails feed={feed} />
          </Animated.View>
        ) : (
          !error && <Loading />
        )}
      </Animated.ScrollView>
      <NavBar
        fade={{ scrollY, from: 90, to: 170 }}
        left={
          <View style={styles.brand} accessible accessibilityRole="header">
            <Wheel size={24} />
            <Txt style={styles.brandText} maxFontSizeMultiplier={1.3}>
              Mahoraga
            </Txt>
          </View>
        }
      />
    </View>
  );
}

function Hero({ anime, item }: { anime: AnimeCard; item: WatchHistoryItem | undefined }) {
  const { top } = useSafeAreaInsets();
  const { openSeries, play, openingSlug } = useActions();
  const count = anime.episodesCount;
  const busy = openingSlug === anime.slug;
  const state = playState(anime, item);
  const label = state.kind === "start" ? "Play" : state.label;
  return (
    <View>
      <Press scale={1} onPress={() => openSeries(anime.slug)} accessibilityLabel={anime.title}>
        <Art uri={anime.banner ?? anime.poster} style={{ height: top + 236 }} />
        <LinearGradient
          colors={[
            "rgba(17,20,24,0.78)",
            "rgba(17,20,24,0.1)",
            "rgba(17,20,24,0.12)",
            "rgba(17,20,24,0.8)",
            colors.bg,
          ]}
          locations={[0, 0.38, 0.5, 0.8, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      </Press>
      <View style={styles.heroText} pointerEvents="box-none">
        <Txt style={styles.heroTitle} numberOfLines={3} accessibilityRole="header">
          {anime.title}
        </Txt>
        <Txt style={[type.meta, styles.heroMeta]}>
          {join(
            formatAnimeFormat(anime.format),
            episodesText(anime),
            anime.genres.slice(0, 3).join(", "),
          )}
        </Txt>
        <View style={styles.heroActions}>
          {count > 0 && (
            <Button
              icon="play"
              label={busy ? "Opening…" : label}
              busy={busy}
              onPress={() => play(anime.slug)}
              style={styles.grow}
            />
          )}
          <Button
            kind="secondary"
            label="Details"
            onPress={() => openSeries(anime.slug)}
            style={count > 0 ? undefined : styles.grow}
          />
        </View>
      </View>
    </View>
  );
}

function SectionHead({ title, category }: { title: string; category?: string }) {
  const openList = useOpenList();
  if (!category) {
    return (
      <View style={styles.head}>
        <Txt style={type.section} accessibilityRole="header">
          {title}
        </Txt>
      </View>
    );
  }
  return (
    <Press
      style={styles.head}
      onPress={() => openList(category)}
      accessibilityLabel={`${title}, see all`}
    >
      <Txt style={type.section}>{title}</Txt>
      <Icon name="chevron" size={18} color={colors.text3} />
    </Press>
  );
}

function UpNext({ items }: { items: readonly WatchHistoryItem[] }) {
  return (
    <View>
      <SectionHead title="Up Next" />
      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <UpNextCard item={item} />}
        initialNumToRender={2}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
      />
    </View>
  );
}

/** The history has no banner and no length, so each visible card reads the anime details. */
function UpNextCard({ item }: { item: WatchHistoryItem }) {
  const { play, openSeries, showQuick, openingSlug } = useActions();
  const { data: anime } = useAnime(item.slug);
  const now = useNow();
  const count = Math.max(item.episodesCount, anime?.episodesCount ?? 0);
  const playable = { format: anime?.format, status: anime?.status, episodesCount: count };
  const state = playState(playable, item);
  const episode = state.episode || item.episodeNumber;
  const name = episodeName(playable, episode);
  const minutes = anime?.duration ?? null;
  const resume = positionOf(item, episode);
  const nextAiring = anime?.nextAiringEpisode;
  const airingText =
    nextAiring && nextAiring.airingAt > now ? formatAiringCountdown(nextAiring.airingAt, now) : "";
  const label =
    state.kind === "caughtUp"
      ? join("Caught up", airingText && `Next in ${airingText}`)
      : state.kind === "next" || resume <= 0
        ? "Start"
        : minutes
          ? minutesLeft(resume, minutes)
          : `Resume at ${formatTime(resume)}`;
  const quick = () => showQuick(anime ?? item);
  return (
    <View style={styles.next}>
      <Press
        style={styles.nextArt}
        onPress={() => play(item.slug)}
        onLongPress={quick}
        accessibilityLabel={join(
          state.kind === "caughtUp" ? item.title : `Continue ${item.title}`,
          name,
          label,
        )}
      >
        <Art uri={anime?.banner ?? item.poster} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={["rgba(8,10,13,0)", "rgba(8,10,13,0.88)"]}
          style={styles.nextShade}
          pointerEvents="none"
        />
        <View style={styles.nextLabel}>
          {openingSlug === item.slug ? (
            <SpinningWheel size={17} color={colors.text} />
          ) : (
            <Icon name="play" size={17} />
          )}
          <Txt style={styles.nextLabelText} maxFontSizeMultiplier={1.3}>
            {label}
          </Txt>
        </View>
        {state.kind !== "caughtUp" && resume > 0 && minutes !== null && (
          <View style={styles.track}>
            <View
              style={[styles.fill, { width: `${Math.min(100, (resume / (minutes * 60)) * 100)}%` }]}
            />
          </View>
        )}
      </Press>
      <View style={styles.nextFoot}>
        <Press style={styles.nextText} onPress={() => openSeries(item.slug)}>
          <Txt style={styles.nextTitle} numberOfLines={1}>
            {item.title}
          </Txt>
          <Txt style={type.meta} numberOfLines={1}>
            {name === "Movie" || count <= 0 ? name : `${name} of ${count}`}
          </Txt>
        </Press>
        <IconButton
          icon="more"
          label={`More for ${item.title}`}
          color={colors.text2}
          onPress={quick}
          style={styles.nextMore}
        />
      </View>
    </View>
  );
}

function Rails({ feed }: { feed: HomeFeed }) {
  const now = useNow();
  const openList = useOpenList();
  const airing = feed.airing
    .flatMap((anime) => (anime.nextAiringEpisode ? [{ anime, next: anime.nextAiringEpisode }] : []))
    .sort(
      (a, b) =>
        Number(a.next.airingAt <= now) - Number(b.next.airingAt <= now) ||
        a.next.airingAt - b.next.airingAt,
    );
  return (
    <>
      <PosterRail category="trending" items={feed.trending} />
      <RowRail
        title="Latest Episodes"
        category="latest"
        items={feed.latest ?? []}
        render={(anime, first) => (
          <AnimeRow
            key={anime.id}
            first={first}
            anime={anime}
            meta={`Episode ${anime.latestEpisode.episode} · ${formatTimeAgo(anime.latestEpisode.airedAt, now)}`}
            action={
              <PlayEnd
                slug={anime.slug}
                episode={anime.latestEpisode.episode}
                title={anime.title}
              />
            }
          />
        )}
      />
      <PosterRail category="season" items={feed.season} />
      <SectionHead title="Genres" />
      <FlatList
        horizontal
        data={ANIME_GENRES}
        keyExtractor={(genre) => genre}
        renderItem={({ item }) => <Chip label={item} onPress={() => openList(item)} />}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.rail, styles.chips]}
      />
      <RowRail
        title={CURATED_CATEGORY_LABELS.airing}
        category="airing"
        items={airing}
        render={({ anime, next }, first) => (
          <AnimeRow
            key={anime.id}
            first={first}
            anime={anime}
            meta={`Episode ${next.episode}`}
            end={
              <EndText>
                {next.airingAt > now ? formatAiringCountdown(next.airingAt, now) : "Aired"}
              </EndText>
            }
          />
        )}
      />
      <PosterRail category="popular" items={feed.popular} />
      <RowRail
        title={CURATED_CATEGORY_LABELS["top-rated"]}
        category="top-rated"
        items={feed.topRated}
        render={(anime, first) => (
          <AnimeRow
            key={anime.id}
            first={first}
            anime={anime}
            meta={formatAndYear(anime)}
            end={anime.averageScore ? <Rating score={anime.averageScore} /> : undefined}
          />
        )}
      />
    </>
  );
}

function PosterRail({ category, items }: { category: CuratedCategoryId; items: AnimeCard[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <SectionHead title={CURATED_CATEGORY_LABELS[category]} category={category} />
      <FlatList
        horizontal
        data={items}
        keyExtractor={(anime) => String(anime.id)}
        renderItem={({ item }) => <PosterCard anime={item} style={styles.card} />}
        initialNumToRender={4}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
      />
    </>
  );
}

/** Columns of three rows, side by side. */
function RowRail<T>({
  title,
  category,
  items,
  render,
}: {
  title: string;
  category: string;
  items: readonly T[];
  render: (item: T, first: boolean) => ReactElement;
}) {
  const width = Math.min(useStableWidth() * 0.86, 350);
  if (items.length === 0) return null;
  return (
    <>
      <SectionHead title={title} category={category} />
      <FlatList
        horizontal
        data={chunk(items, 3)}
        keyExtractor={(_, index) => String(index)}
        renderItem={({ item: column }) => (
          <View style={{ width }}>{column.map((item, i) => render(item, i === 0))}</View>
        )}
        initialNumToRender={2}
        snapToInterval={width + 10}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  grow: { flex: 1 },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, height: 44, paddingHorizontal: 12 },
  brandText: { fontSize: 18, fontWeight: "600", letterSpacing: -0.36 },
  heroText: { marginTop: -78, paddingHorizontal: 16 },
  heroTitle: { fontSize: 26, lineHeight: 29.5, fontWeight: "700", letterSpacing: -0.78 },
  heroMeta: { marginTop: 7, marginBottom: 14 },
  heroActions: { flexDirection: "row", gap: 10 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    minHeight: 44,
    marginTop: 18,
    paddingHorizontal: 16,
  },
  rail: { gap: 10, paddingHorizontal: 16 },
  chips: { gap: 8 },
  card: { width: 114 },
  next: { width: 244 },
  nextArt: { height: 137, borderRadius: 8, overflow: "hidden" },
  nextShade: { position: "absolute", left: 0, right: 0, bottom: 0, top: "40%" },
  nextLabel: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  nextLabelText: { fontSize: 13, fontWeight: "600" },
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: "rgba(255,255,255,0.26)",
  },
  fill: { height: 4, backgroundColor: colors.progress },
  nextFoot: { flexDirection: "row", alignItems: "center", minHeight: 50 },
  nextText: { flex: 1, minWidth: 0, minHeight: 50, justifyContent: "center" },
  nextTitle: { fontSize: 14, fontWeight: "600" },
  nextMore: { marginRight: -12 },
});
