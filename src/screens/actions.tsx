import * as Haptics from "expo-haptics";
import { usePathname } from "expo-router";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import { AccessibilityInfo, Alert, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { buildAnimePath } from "@/lib/anime";
import type { ArchivedHistoryItem } from "@/lib/history";
import { archiveAnime, saveProgress, useHistory } from "@/lib/history-store";
import { usePlayer } from "@/player/player-context";
import { DOCK_HEIGHT, TAB_BAR_HEIGHT, useBottomSpace } from "@/ui/metrics";
import { AnimeTheme } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { Txt } from "@/ui/Txt";
import { type Actions, ActionsContext, type QuickTarget } from "./actions-context";
import { playState } from "./anime-text";
import { loadAnime, useUser } from "./data";
import { QuickSheet } from "./QuickSheet";
import { useIsSeries, useOpenSeries } from "./routes";

export function ActionsProvider({ children }: { children: ReactNode }) {
  const player = usePlayer();
  const history = useHistory();
  const pathname = usePathname();
  const { userId } = useUser();
  const [openingSlug, setOpeningSlug] = useState<string | null>(null);
  const [quick, setQuick] = useState<QuickTarget | null>(null);
  const [archived, setArchived] = useState<{ userId: string; items: ArchivedHistoryItem[] }>();
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const openSeries = useOpenSeries();

  const toast = (text: string) => {
    setMessage((prev) => ({ text, id: (prev?.id ?? 0) + 1 }));
    AccessibilityInfo.announceForAccessibility(text);
  };

  // The answer comes later, so these read the newest player and history.
  const start = useEffectEvent((detail: Awaited<ReturnType<typeof loadAnime>>, episode?: number) => {
    setOpeningSlug(null);
    if (detail.episodesCount <= 0) {
      openSeries(detail.slug);
      return;
    }
    const item = history.find((entry) => entry.id === detail.id);
    const wanted = episode ?? playState(detail, item).episode;
    player.play(detail, Math.min(Math.max(1, wanted), detail.episodesCount));
  });
  const [request, setRequest] = useState<{ slug: string; episode?: number } | null>(null);
  const fail = useEffectEvent(() => {
    setOpeningSlug(null);
    toast("Could not open this anime. Try again.");
  });
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    loadAnime(request.slug).then(
      (detail) => {
        if (!cancelled) start(detail, request.episode);
      },
      () => {
        if (!cancelled) fail();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [request]);

  const value: Actions = {
    openSeries,
    play: (slug, episode) => {
      setOpeningSlug(slug);
      setRequest({ slug, episode });
    },
    openingSlug,
    showQuick: (target) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setQuick(target);
    },
    archive: (item, onCancel) => {
      const remove = () => {
        if (player.current?.anime.id === item.id) player.close();
        archiveAnime(item.slug);
        if (!userId) return;
        const { slug, id, title, poster, episodeNumber, episodesCount } = item;
        const entry = { slug, id, title, poster, episodeNumber, episodesCount, archivedAt: Date.now() };
        setArchived((prev) => ({
          userId,
          items: [entry, ...(prev?.userId === userId ? prev.items : [])],
        }));
        toast("Moved to Archive");
      };
      if (userId) {
        remove();
        return;
      }
      Alert.alert(
        "Remove from your diary?",
        "You are signed out, so your progress for this anime is not kept in an archive.",
        [
          { text: "Cancel", style: "cancel", onPress: onCancel },
          { text: "Remove", style: "destructive", onPress: remove },
        ],
        { cancelable: true, onDismiss: onCancel },
      );
    },
    archivedNow: archived && archived.userId === userId ? archived.items : [],
    toast,
  };

  const quickItem = quick ? history.find((item) => item.id === quick.id) : undefined;
  return (
    <ActionsContext value={value}>
      {children}
      {message && (
        <Toast key={message.id} text={message.text} onDone={() => setMessage(null)} />
      )}
      {quick && (
        <AnimeTheme poster={quick.poster}>
          <QuickSheet
            target={quick}
            item={quickItem}
            inSeries={pathname === buildAnimePath(quick.slug)}
            canRestart={player.current?.anime.id !== quick.id}
            onRestart={(episode) => {
              if (!quickItem) return;
              saveProgress(quickItem.id, episode, 0, 0, true);
              value.play(quickItem.slug, episode);
            }}
            onClosed={() => setQuick(null)}
          />
        </AnimeTheme>
      )}
    </ActionsContext>
  );
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const space = useBottomSpace(useIsSeries() ? DOCK_HEIGHT : TAB_BAR_HEIGHT);
  const done = useEffectEvent(onDone);
  useEffect(() => {
    const timer = setTimeout(() => done(), 2600);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOut.duration(160)}
      style={[styles.toast, { bottom: space - 12 }]}
      pointerEvents="none"
    >
      <View style={styles.toastBox}>
        <Txt style={styles.toastText}>{text}</Txt>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { position: "absolute", left: 16, right: 16 },
  toastBox: {
    minHeight: 48,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: "center",
    backgroundColor: colors.text,
  },
  toastText: { fontSize: 14, fontWeight: "500", color: colors.bg },
});
