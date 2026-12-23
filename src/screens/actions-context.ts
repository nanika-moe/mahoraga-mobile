import { createContext, useContext } from "react";
import type { AnimeCard } from "@/lib/anime";
import type { ArchivedHistoryItem, WatchHistoryItem } from "@/lib/history";

/** An anime from a list, the history or the archive. */
export type QuickTarget = Pick<AnimeCard, "id" | "slug" | "title" | "poster" | "episodesCount"> &
  Partial<AnimeCard>;

export type Actions = {
  openSeries: (slug: string) => void;
  /** Without `episode` it continues from the history, or starts at the first episode. */
  play: (slug: string, episode?: number) => void;
  /** The anime whose details load now, before the player opens. */
  openingSlug: string | null;
  showQuick: (target: QuickTarget) => void;
  /** Signed out there is no archive, so this asks first and then removes the anime. */
  archive: (item: WatchHistoryItem, onCancel?: () => void) => void;
  /** Removed on this visit. The server list can still lack them. */
  archivedNow: readonly ArchivedHistoryItem[];
  toast: (message: string) => void;
};

export const ActionsContext = createContext<Actions | null>(null);

export function useActions(): Actions {
  const value = useContext(ActionsContext);
  if (!value) throw new Error("useActions needs ActionsProvider");
  return value;
}
