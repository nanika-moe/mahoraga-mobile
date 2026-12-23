import { useSyncExternalStore } from "react";
import type { AnimeDetail } from "./anime";
import {
  confirmHistory,
  fetchRemoteHistory,
  finishEpisode,
  historyChange,
  loadHistory,
  mergeHistory,
  pushHistory,
  recordEpisode,
  removeHistoryItem,
  replaceHistory,
  saveResumeSeconds,
  setHistorySync,
  type WatchHistoryItem,
} from "./history";

const appStartedAt = Date.now();
const listeners = new Set<() => void>();
let snapshot: WatchHistoryItem[] | null = null;

function getSnapshot(): WatchHistoryItem[] {
  snapshot ??= loadHistory();
  return snapshot;
}

function refresh(): void {
  snapshot = loadHistory();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The local watch history, newest first. Every change below updates it. */
export function useHistory(): WatchHistoryItem[] {
  return useSyncExternalStore(subscribe, getSnapshot);
}

export function markEpisodeStarted(anime: AnimeDetail, episode: number): void {
  recordEpisode(anime, episode);
  refresh();
}

export function saveProgress(
  animeId: number,
  episode: number,
  seconds: number,
  duration: number,
  syncNow: boolean,
): void {
  saveResumeSeconds(animeId, episode, seconds, duration, syncNow);
  refresh();
}

export function markEpisodeFinished(animeId: number, episode: number): void {
  finishEpisode(animeId, episode);
  refresh();
}

/** Moves an anime from the history to the archive. The archive itself lives on the server. */
export function archiveAnime(slug: string): void {
  removeHistoryItem(slug);
  refresh();
}

/** Call after sign-in and at start: merges this device with the server copy. */
export async function startHistorySync(): Promise<void> {
  const fetchedAt = Date.now();
  setHistorySync((confirmed) => {
    confirmHistory(confirmed);
    refresh();
  });
  const remote = await fetchRemoteHistory();
  const { merged, upload } = mergeHistory(loadHistory(), remote, appStartedAt, fetchedAt);
  replaceHistory(merged);
  refresh();
  if (upload.length > 0) pushHistory(upload.map((item) => historyChange(item)));
}

export function stopHistorySync(): void {
  setHistorySync(null);
}
