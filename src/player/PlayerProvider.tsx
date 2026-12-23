import * as ScreenOrientation from "expo-screen-orientation";
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { getSettings } from "@/lib/settings";
import { AnimeTheme } from "@/ui/palette";
import { FullPlayer } from "./FullPlayer";
import { PlaybackContext, PlayerContext, type PlayerState } from "./player-context";
import { usePlayback } from "./use-playback";

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<PlayerState["current"]>(null);
  const [expanded, setExpanded] = useState(false);

  const playback = usePlayback(current, () => {
    if (!current || !getSettings().autoNext || current.episode >= current.anime.episodesCount) {
      return false;
    }
    setCurrent({ anime: current.anime, episode: current.episode + 1 });
    return true;
  });
  const { saveNow, player } = playback;

  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, []);

  const value: PlayerState = {
    current,
    expanded,
    play: (anime, episode) => {
      setExpanded(true);
      if (current?.anime.id === anime.id && current.episode === episode) {
        player.play();
        return;
      }
      saveNow();
      setCurrent({ anime, episode });
    },
    expand: () => setExpanded(true),
    collapse: () => {
      saveNow();
      setExpanded(false);
    },
    close: () => {
      saveNow();
      setExpanded(false);
      setCurrent(null);
    },
  };

  return (
    <PlayerContext value={value}>
      <PlaybackContext value={playback}>
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={expanded}
          importantForAccessibility={expanded ? "no-hide-descendants" : "auto"}
        >
          {children}
        </View>
        {current && (
          <AnimeTheme poster={current.anime.poster}>
            <FullPlayer anime={current.anime} episode={current.episode} />
          </AnimeTheme>
        )}
      </PlaybackContext>
    </PlayerContext>
  );
}
