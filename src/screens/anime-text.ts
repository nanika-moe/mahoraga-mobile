import type { AnimeCard } from "@/lib/anime";
import { formatAnimeFormat } from "@/lib/anime";
import type { WatchHistoryItem } from "@/lib/history";
import { formatTime } from "@/player/format";

/** What the labels need. The history does not store the format. */
export type Playable = { format?: string | null; status?: string | null; episodesCount: number };

export function join(...parts: (string | number | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

export function episodeName(anime: Playable, episode: number): string {
  return anime.format === "MOVIE" && anime.episodesCount <= 1 ? "Movie" : `Episode ${episode}`;
}

export function episodesText(anime: AnimeCard): string {
  const count = anime.episodesCount || anime.totalEpisodes;
  if (!count) return "";
  if (anime.format === "MOVIE" && count <= 1) return "";
  return count === 1 ? "1 episode" : `${count} episodes`;
}

export function formatAndYear(anime: AnimeCard): string {
  return join(formatAnimeFormat(anime.format), anime.seasonYear);
}

export function rating(score: number): string {
  return (score / 20).toFixed(1);
}

/** The saved position in an episode, in seconds. */
export function positionOf(item: WatchHistoryItem | undefined, episode: number): number {
  if (!item) return 0;
  if (item.episodeNumber === episode && item.resumeSeconds > 0) return item.resumeSeconds;
  return item.positions?.[episode] ?? 0;
}

/** The website adds an episode to `watched` when it starts, so a saved position means "not done yet". */
export function isWatched(item: WatchHistoryItem | undefined, episode: number): boolean {
  return !!item && item.watched.includes(episode) && positionOf(item, episode) === 0;
}

/** True when the user finished the newest episode. */
export function isDone(item: WatchHistoryItem, episodesCount: number): boolean {
  return (
    episodesCount > 0 && item.episodeNumber >= episodesCount && isWatched(item, item.episodeNumber)
  );
}

/** The one answer to "what does Play do", for every screen. */
export type PlayState = {
  kind: "none" | "start" | "resume" | "next" | "caughtUp" | "again";
  episode: number;
  label: string;
};

export function playState(anime: Playable, item: WatchHistoryItem | undefined): PlayState {
  const count = anime.episodesCount;
  if (count <= 0) return { kind: "none", episode: 0, label: "No episodes yet" };
  if (!item) return { kind: "start", episode: 1, label: `Play ${playName(anime, 1)}` };
  if (isDone(item, count)) {
    return anime.status === "RELEASING"
      ? { kind: "caughtUp", episode: count, label: `Watch Episode ${count} again` }
      : { kind: "again", episode: 1, label: "Watch again" };
  }
  const last = Math.min(item.episodeNumber, count);
  const next = isWatched(item, last);
  const episode = next ? last + 1 : last;
  const at = positionOf(item, episode);
  const label =
    next && at === 0
      ? `Play ${playName(anime, episode)}`
      : join(`Continue ${playName(anime, episode)}`, at > 0 && formatTime(at));
  return { kind: next && at === 0 ? "next" : "resume", episode, label };
}

function playName(anime: Playable, episode: number): string {
  const name = episodeName(anime, episode);
  return name === "Movie" ? "movie" : name;
}

export function minutesLeft(resumeSeconds: number, durationMinutes: number): string {
  return `${Math.max(1, Math.ceil(durationMinutes - resumeSeconds / 60))} min left`;
}
