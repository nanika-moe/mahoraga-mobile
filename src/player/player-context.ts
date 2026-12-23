import { createContext, useContext } from "react";
import type { AnimeDetail } from "@/lib/anime";
import type { Playback } from "./use-playback";

export type PlayerState = {
  /** Null while nothing is loaded. */
  current: { anime: AnimeDetail; episode: number } | null;
  /** True while the full player covers the app; false while only the mini player shows. */
  expanded: boolean;
  /** Opens the full player and starts at the saved position. */
  play: (anime: AnimeDetail, episode: number) => void;
  expand: () => void;
  collapse: () => void;
  close: () => void;
};

export const PlayerContext = createContext<PlayerState | null>(null);
/** Separate from PlayerContext, because it changes much more often. */
export const PlaybackContext = createContext<Playback | null>(null);

export function usePlayer(): PlayerState {
  const value = useContext(PlayerContext);
  if (!value) throw new Error("usePlayer needs PlayerProvider");
  return value;
}

export function usePlaybackContext(): Playback {
  const value = useContext(PlaybackContext);
  if (!value) throw new Error("usePlaybackContext needs PlayerProvider");
  return value;
}
