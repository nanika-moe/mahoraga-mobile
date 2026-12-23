import { router, useIsFocused, useScrollToTop } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { type FlatList, RefreshControl, StyleSheet, View } from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type AnimeDetail, formatAiringCountdown } from "@/lib/anime";
import { type ArchivedHistoryItem, fetchArchive, type WatchHistoryItem } from "@/lib/history";
import { startHistorySync, useHistory } from "@/lib/history-store";
import { formatTime } from "@/player/format";
import { Art } from "@/ui/Art";
import { Icon } from "@/ui/icons";
import { useBottomSpace } from "@/ui/metrics";
import { LARGE_TITLE_CONTROL, LARGE_TITLE_ESTIMATE, LargeTitle } from "@/ui/NavBar";
import { IconButton, Press, ROW_SCALE, Segments } from "@/ui/Press";
import { LoadError, Loading, Message } from "@/ui/States";
import { colors } from "@/ui/theme";
import { Txt, type } from "@/ui/Txt";
import { useActions } from "./actions-context";
import { join, playState, positionOf } from "./anime-text";
import { useKnownAnime, useNow, useUser } from "./data";
import { SignInButton } from "./SignInButton";

type Filter = "all" | "archive";

type Entry = { time: number } & (
  | { archived: false; item: WatchHistoryItem }
  | { archived: true; item: ArchivedHistoryItem }
);

type Archive = { userId: string; items: ArchivedHistoryItem[] | null; error: Error | null };

/** Reads the archive each time the screen opens. A 401 means that the session has ended. */
function useArchive(userId: string | null) {
  const { archivedNow } = useActions();
  const [state, setState] = useState<Archive | null>(null);
  const run = useRef(0);
  const load = async (id: string) => {
    const request = ++run.current;
    try {
      const items = await fetchArchive();
      if (request === run.current) setState({ userId: id, items, error: null });
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      if (request === run.current) {
        setState((prev) => ({ userId: id, items: prev?.userId === id ? prev.items : null, error }));
      }
    }
  };
  const loadForUser = useEffectEvent((id: string) => void load(id));
  const focused = useIsFocused();
  useEffect(() => {
    if (userId && focused) loadForUser(userId);
  }, [userId, focused]);

  const current = userId && state?.userId === userId ? state : null;
  const saved = current?.items ?? [];
  const known = new Set(saved.map((item) => item.slug));
  return {
    items: [...archivedNow.filter((item) => !known.has(item.slug)), ...saved],
    loaded: current?.items != null,
    error: current?.error ?? null,
    retry: () => {
      setState(null);
      if (userId) void load(userId);
    },
    reload: async () => {
      if (userId) await load(userId);
    },
  };
}

export function DiaryScreen() {
  const history = useHistory();
  const knownAnime = useKnownAnime();
  const now = useNow();
  const { userId, pending } = useUser();
  const archive = useArchive(userId);
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [titleHeight, setTitleHeight] = useState(LARGE_TITLE_ESTIMATE);
  const { top } = useSafeAreaInsets();
  const bottom = useBottomSpace();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const list = useRef<FlatList<Entry>>(null);
  useScrollToTop(list);

  const signedOut = (!userId && !pending) || archive.error?.message.startsWith("401") === true;
  const active = new Set(history.map((item) => item.slug));
  const archived: Entry[] = signedOut
    ? []
    : archive.items
        .filter((item) => !active.has(item.slug))
        .map((item) => ({ archived: true, item, time: item.archivedAt }));
  const all: Entry[] = [
    ...history.map((item): Entry => ({ archived: false, item, time: item.updatedAt })),
    ...archived,
  ];
  const entries = [...(filter === "all" ? all : archived)].sort((a, b) => b.time - a.time);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([archive.reload(), startHistorySync().catch(() => {})]);
    setRefreshing(false);
  };

  const empty = () => {
    if (filter === "all") {
      return <Message title="Your diary is empty" text="Episodes you watch show up here." />;
    }
    if (signedOut) {
      return (
        <View style={styles.signIn}>
          <Message
            title="Sign in to see your archive"
            text="Anime you remove from Up Next are kept here and synced across your devices."
          />
          <SignInButton />
        </View>
      );
    }
    if (archive.error) return <LoadError what="your archive" onRetry={archive.retry} />;
    if (!archive.loaded) return <Loading />;
    return (
      <Message
        title="Nothing in your archive yet"
        text="Anime you remove from Up Next show up here."
      />
    );
  };

  const note = signedOut
    ? { text: "Saved on this phone.", action: "Sign in to sync", run: () => router.navigate("/you") }
    : archive.error && entries.length > 0
      ? { text: "Could not load your archive.", action: "Try again", run: archive.retry }
      : null;
  const topSpace = top + titleHeight + LARGE_TITLE_CONTROL;

  return (
    <View style={styles.screen}>
      <Animated.FlatList
        ref={list}
        data={entries}
        keyExtractor={(entry) => `${entry.archived ? "a" : "h"}-${entry.item.slug}`}
        renderItem={({ item: entry, index }) => (
          <DiaryRow
            entry={entry}
            previous={entries[index - 1]}
            showArchived={filter === "all"}
            known={knownAnime.get(entry.item.slug)}
            now={now}
          />
        )}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        ListHeaderComponent={
          note && (filter === "all" || !signedOut) ? (
            <Press style={styles.note} onPress={note.run}>
              <Txt style={type.meta}>{note.text}</Txt>
              <Txt style={styles.noteAction}>{note.action}</Txt>
            </Press>
          ) : undefined
        }
        ListEmptyComponent={empty()}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          userId ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.text}
              colors={[colors.bg]}
              progressViewOffset={topSpace}
            />
          ) : undefined
        }
        contentContainerStyle={{ paddingTop: topSpace, paddingBottom: bottom }}
      />
      <LargeTitle
        title="Diary"
        scrollY={scrollY}
        titleHeight={titleHeight}
        onTitleHeight={setTitleHeight}
      >
        <Segments
          value={filter}
          onChange={(next) => {
            setFilter(next);
            list.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          options={[
            { value: "all", label: `All (${all.length})` },
            {
              value: "archive",
              label: archive.loaded && !signedOut ? `Archive (${archived.length})` : "Archive",
            },
          ]}
        />
      </LargeTitle>
    </View>
  );
}

const monthOf = (time: number) =>
  new Date(time).toLocaleDateString("en", { month: "long", year: "numeric" });
const dayOf = (time: number) => new Date(time).toDateString();

function DiaryRow({
  entry,
  previous,
  showArchived,
  known,
  now,
}: {
  entry: Entry;
  previous: Entry | undefined;
  showArchived: boolean;
  known: AnimeDetail | undefined;
  now: number;
}) {
  const { openSeries, play, showQuick, archive } = useActions();
  const { userId } = useUser();
  const swipe = useRef<SwipeableMethods>(null);
  const { item, time } = entry;
  const month = monthOf(time);
  const date = new Date(time);
  const newMonth = !previous || monthOf(previous.time) !== month;
  const newDay = !previous || dayOf(previous.time) !== dayOf(time);
  const count = Math.max(item.episodesCount, known?.episodesCount ?? 0);
  const state = entry.archived
    ? null
    : playState({ format: known?.format, status: known?.status, episodesCount: count }, entry.item);
  const done = entry.archived
    ? count > 0 && item.episodeNumber >= count
    : state?.kind === "again";
  const caughtUp = state?.kind === "caughtUp";
  const finished = done || caughtUp;
  const nextAiring = known?.nextAiringEpisode;
  const airingText =
    nextAiring && nextAiring.airingAt > now ? formatAiringCountdown(nextAiring.airingAt, now) : "";
  const line = entry.archived
    ? done
      ? count === 1
        ? "Watched"
        : `All ${count} episodes`
      : `Episode ${item.episodeNumber}`
    : done
      ? count === 1
        ? "Watched"
        : `All ${count} episodes`
      : caughtUp
        ? join("Caught up", airingText && `Next in ${airingText}`)
        : state?.kind === "next"
          ? `Episode ${state.episode} next`
          : state
            ? join(
                `Episode ${state.episode}`,
                positionOf(entry.item, state.episode) > 0 &&
                  formatTime(positionOf(entry.item, state.episode)),
              )
            : "";

  const row = (
    <View style={styles.row}>
      <Press
        scale={ROW_SCALE}
        style={styles.open}
        onPress={() => openSeries(item.slug)}
        onLongPress={() => showQuick(item)}
        accessibilityLabel={join(
          item.title,
          line,
          entry.archived && "Archived",
          date.toLocaleDateString("en", { month: "long", day: "numeric" }),
        )}
      >
        <View style={styles.day}>
          {newDay && (
            <>
              <Txt style={styles.dayNumber} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                {date.getDate()}
              </Txt>
              <Txt style={styles.dayName} maxFontSizeMultiplier={1.2}>
                {date.toLocaleDateString("en", { weekday: "short" })}
              </Txt>
            </>
          )}
        </View>
        <Art uri={item.poster} style={styles.poster} />
        <View style={styles.text}>
          <Txt style={styles.title} numberOfLines={2}>
            {item.title}
          </Txt>
          <View style={styles.line}>
            {finished ? (
              <View style={styles.check}>
                <Icon name="check" size={14} color={colors.watched} />
              </View>
            ) : (
              <View style={[styles.dot, { backgroundColor: colors.progress }]} />
            )}
            <Txt style={[type.meta, type.num, styles.lineText]} numberOfLines={2}>
              {line}
            </Txt>
          </View>
          {entry.archived && showArchived && (
            <Txt style={[type.meta, styles.archived]}>Archived</Txt>
          )}
        </View>
      </Press>
      {!entry.archived && (
        <>
          {state && state.kind !== "none" && (
            <IconButton
              icon="play"
              label={`${item.title}, ${state.label}`}
              onPress={() => play(item.slug)}
            />
          )}
          <IconButton
            icon="more"
            label={`More for ${item.title}`}
            color={colors.text2}
            onPress={() => showQuick(item)}
            style={styles.more}
          />
        </>
      )}
    </View>
  );

  return (
    <>
      {newMonth && (
        <Txt style={styles.month} accessibilityRole="header">
          {month}
        </Txt>
      )}
      {entry.archived ? (
        <View style={styles.border}>{row}</View>
      ) : (
        <ReanimatedSwipeable
          ref={swipe}
          containerStyle={[styles.border, styles.behind]}
          rightThreshold={90}
          overshootFriction={2}
          renderRightActions={() => (
            <View style={styles.action}>
              <Icon name="archive" />
              <Txt style={styles.actionText} maxFontSizeMultiplier={1.2}>
                {userId ? "Archive" : "Remove"}
              </Txt>
            </View>
          )}
          onSwipeableOpen={() => archive(entry.item, () => swipe.current?.close())}
        >
          {row}
        </ReanimatedSwipeable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  signIn: { paddingHorizontal: 16 },
  note: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    columnGap: 5,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  noteAction: { fontSize: 13, textDecorationLine: "underline" },
  month: { fontWeight: "600", paddingTop: 12, paddingBottom: 6, paddingHorizontal: 16 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line2 },
  behind: { backgroundColor: colors.raised },
  action: {
    width: 130,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    paddingRight: 22,
  },
  actionText: { fontSize: 14, fontWeight: "600" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 6,
    backgroundColor: colors.bg,
  },
  open: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingVertical: 9,
    paddingLeft: 16,
  },
  day: { width: 34, alignItems: "center" },
  dayNumber: {
    fontSize: 25,
    lineHeight: 27,
    fontWeight: "600",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  dayName: { fontSize: 12, color: colors.text3 },
  poster: { width: 48, height: 70, borderRadius: 6 },
  text: { flex: 1, minWidth: 0 },
  title: { fontWeight: "600", lineHeight: 19 },
  line: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  lineText: { flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 7 },
  check: { marginRight: 5 },
  archived: { marginTop: 4 },
  more: { marginLeft: -8 },
});
