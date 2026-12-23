import type { VideoPlayer } from "expo-video";
import { useEffect, useState } from "react";

export type PlayerTime = { time: number; duration: number; playing: boolean };

export function usePlayerTime(player: VideoPlayer): PlayerTime {
  const [state, setState] = useState<PlayerTime>({ time: 0, duration: 0, playing: false });
  useEffect(() => {
    const sync = () =>
      setState({ time: player.currentTime, duration: player.duration, playing: player.playing });
    sync();
    const subscriptions = [
      player.addListener("timeUpdate", sync),
      player.addListener("playingChange", sync),
      player.addListener("statusChange", sync),
      player.addListener("sourceLoad", sync),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player]);
  return state;
}
