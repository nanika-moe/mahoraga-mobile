import { z } from "zod";
import type { AnimeDetail } from "./anime";
import { apiFetch } from "./api";

export type AudioTrack = "sub" | "dub";

export type WatchHistoryItem = {
  slug: string;
  id: number;
  title: string;
  poster: string;
  episodeNumber: number;
  episodesCount: number;
  watched: number[];
  resumeSeconds: number;
  // Positions of unfinished episodes, by episode number. Only this device has them.
  positions?: Record<string, number>;
  // This device's clock. It only identifies a local version; the server never compares it.
  updatedAt: number;
  // Server time of the server copy this entry was last confirmed against.
  serverAt?: number;
  // True while the server holds this exact version.
  synced?: boolean;
  // This device's clock when the server confirmed the entry.
  confirmedAt?: number;
};

// The server copy of an entry. `updatedAt` is server time. A removed anime stays as `deleted`
// so other devices drop it too.
export type SyncedHistoryItem = Required<
  Omit<WatchHistoryItem, "positions" | "serverAt" | "synced" | "confirmedAt">
> & {
  deleted: boolean;
};

// What a device sends; the server stamps the time itself.
export type HistoryUpload = Omit<SyncedHistoryItem, "updatedAt">;

export type HistoryChange = {
  upload: HistoryUpload;
  // The local `updatedAt` this change was made from.
  version: number;
};

export type HistoryConfirmation = {
  slug: string;
  version: number;
  serverAt: number;
};

// A removed entry, as GET /api/history/archive lists it. `archivedAt` is server time.
export type ArchivedHistoryItem = Pick<
  SyncedHistoryItem,
  "slug" | "id" | "title" | "poster" | "episodeNumber" | "episodesCount"
> & { archivedAt: number };

export async function fetchArchive(): Promise<ArchivedHistoryItem[]> {
  const res = await apiFetch("/api/history/archive", { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} for /api/history/archive`);
  // SAFETY: GET /api/history/archive returns { items: ArchivedHistoryItem[] }.
  const data = (await res.json()) as { items: ArchivedHistoryItem[] };
  return data.items;
}

export type HistoryMerge = {
  merged: WatchHistoryItem[];
  upload: WatchHistoryItem[];
};

export const HISTORY_LIMIT = 500;
export const UP_NEXT_LIMIT = 16;
export const SERVER_HISTORY_LIMIT = 100;
const HISTORY_UPLOAD_BATCH_SIZE = 50;
export const WATCHED_FRACTION = 0.95;

const HISTORY_KEY = "mahoraga_history";
const AUDIO_KEY = "mahoraga:audio";
const THEATER_KEY = "mahoraga:theater";
const AUTO_SKIP_KEY = "mahoraga:autoskip";
const SUB_SUBTITLE_KEY = "mahoraga:subtitles:sub";
const DUB_SUBTITLE_KEY = "mahoraga:subtitles:dub";

export type SubtitlePref = {
  enabled: boolean;
  trackId: string | null;
};

const subtitlePrefSchema = z.object({
  enabled: z.boolean(),
  trackId: z.string().nullable(),
});

// Positions this early are not worth resuming; this close to the end counts as finished.
export const RESUME_MIN_SECONDS = 5;
export const RESUME_END_MARGIN_SECONDS = 8;

const historyItemSchema = z.object({
  slug: z.string(),
  id: z.number().int(),
  title: z.string(),
  poster: z.string(),
  episodeNumber: z.number().int().min(1),
  episodesCount: z.number().int().min(0),
  watched: z.array(z.number().int().min(1)).default([]),
  resumeSeconds: z.number().min(0).default(0),
  positions: z.record(z.string(), z.number().finite().min(0)).optional(),
  updatedAt: z.number().default(0),
  serverAt: z.number().optional(),
  synced: z.boolean().optional(),
  confirmedAt: z.number().optional(),
});

const historyListSchema = z.array(historyItemSchema);

export function historyChange(item: WatchHistoryItem, deleted = false): HistoryChange {
  return {
    upload: {
      slug: item.slug,
      id: item.id,
      title: item.title,
      poster: item.poster,
      episodeNumber: item.episodeNumber,
      episodesCount: item.episodesCount,
      watched: item.watched ?? [],
      resumeSeconds: Math.max(0, Math.floor(item.resumeSeconds ?? 0)),
      deleted,
    },
    version: item.updatedAt ?? 0,
  };
}

function episodeKey(animeId: number, episodeNumber: number): string {
  return `${animeId}:${episodeNumber}`;
}

function cleanPositions(
  positions: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!positions) return undefined;
  const next: Record<string, number> = {};
  let hasAny = false;
  for (const [key, value] of Object.entries(positions)) {
    if (Number.isFinite(value) && value > 0) {
      next[key] = value;
      hasAny = true;
    }
  }
  return hasAny ? next : undefined;
}

function mergePositions(
  local: WatchHistoryItem | undefined,
  server: SyncedHistoryItem,
): Record<string, number> | undefined {
  if (!local) return undefined;
  const serverIsNewer = server.updatedAt > (local.serverAt ?? 0);
  const serverWatched = serverIsNewer ? new Set(server.watched) : null;
  const next: Record<string, number> = {};
  if (local.positions) {
    for (const [epKey, seconds] of Object.entries(local.positions)) {
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      if (serverWatched?.has(Number(epKey))) continue;
      next[epKey] = seconds;
    }
  }
  if (
    local.episodeNumber !== server.episodeNumber &&
    local.resumeSeconds > 0 &&
    !serverWatched?.has(local.episodeNumber)
  ) {
    next[String(local.episodeNumber)] = local.resumeSeconds;
  }
  return cleanPositions(next);
}

// Tracks episodes finished during the current play so a late pause save does not restore their position.
// Maps `${animeId}:${episode}` to the last known position before finishing, or null if none was saved.
const finishedInPlay = new Map<string, number | null>();

/**
 * Local changes the server has not confirmed go up when they were made at or after `liveSince`
 * (this page visit). Older ones, such as a save whose reply never arrived, go up only if the
 * server copy is still the one they started from, or the server copy is a removal. Otherwise
 * the server copy wins.
 *
 * A synced entry the server confirmed after `fetchedAt` (when the remote list was requested)
 * stays even if the list lacks it: the save landed after the server built that list.
 *
 * The server returns at most `SERVER_HISTORY_LIMIT` entries. When the list is full, a synced
 * entry absent from it whose `serverAt` is older than the oldest `updatedAt` in the list stays
 * on this device instead of being treated as removed.
 */
export function mergeHistory(
  local: WatchHistoryItem[],
  remote: SyncedHistoryItem[],
  liveSince: number,
  fetchedAt: number,
): HistoryMerge {
  const remoteBySlug = new Map(remote.map((item) => [item.slug, item]));
  const localBySlug = new Map(local.map((item) => [item.slug, item]));
  const serverFull = remote.length >= SERVER_HISTORY_LIMIT;
  let oldestServerAt = Infinity;
  if (serverFull) {
    for (const item of remote) {
      if (item.updatedAt < oldestServerAt) oldestServerAt = item.updatedAt;
    }
  }

  const upload: WatchHistoryItem[] = [];
  const confirmedLater: WatchHistoryItem[] = [];
  const keptOlder: WatchHistoryItem[] = [];
  const kept = new Set<string>();

  for (const item of local) {
    if (item.synced) {
      const server = remoteBySlug.get(item.slug);
      if (
        (item.confirmedAt ?? 0) >= fetchedAt &&
        (item.serverAt ?? 0) > (server?.updatedAt ?? 0)
      ) {
        confirmedLater.push(item);
        kept.add(item.slug);
      } else if (
        server === undefined &&
        serverFull &&
        item.serverAt !== undefined &&
        item.serverAt < oldestServerAt
      ) {
        keptOlder.push(item);
        kept.add(item.slug);
      }
      continue;
    }
    const server = remoteBySlug.get(item.slug);
    const stale =
      item.updatedAt < liveSince &&
      server !== undefined &&
      !server.deleted &&
      server.updatedAt !== item.serverAt;
    if (stale) continue;
    upload.push(item);
    kept.add(item.slug);
  }

  const fromServer: WatchHistoryItem[] = [];
  for (const item of [...remote].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (item.deleted || kept.has(item.slug)) continue;
    const { deleted: _deleted, ...entry } = item;
    const positions = mergePositions(localBySlug.get(item.slug), item);
    fromServer.push({
      ...entry,
      ...(positions ? { positions } : {}),
      serverAt: item.updatedAt,
      synced: true,
    });
  }

  keptOlder.sort((a, b) => (b.serverAt ?? 0) - (a.serverAt ?? 0));

  // Uploads come first: the server stamps them as the newest.
  return {
    merged: [...upload, ...confirmedLater, ...fromServer, ...keptOlder].slice(0, HISTORY_LIMIT),
    upload,
  };
}

// Set while a user is signed in; local history changes are then copied to the server, and the
// handler records which versions the server confirmed.
let onConfirmed: ((confirmed: HistoryConfirmation[]) => void) | null = null;
// Playback position saves wait here so a playing video writes to the server at most this often.
const DEFERRED_PUSH_MS = 30_000;
const deferred = new Map<string, HistoryChange>();
let lastPushAt = 0;

export function setHistorySync(handler: ((confirmed: HistoryConfirmation[]) => void) | null): void {
  onConfirmed = handler;
  if (!handler) deferred.clear();
}

export async function fetchRemoteHistory(): Promise<SyncedHistoryItem[]> {
  const res = await apiFetch("/api/history", { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} for /api/history`);
  // SAFETY: GET /api/history returns { items: SyncedHistoryItem[] }.
  const data = (await res.json()) as { items: SyncedHistoryItem[] };
  return data.items;
}

async function sendHistoryBatches(
  all: HistoryChange[],
  confirm: (confirmed: HistoryConfirmation[]) => void,
): Promise<void> {
  for (let i = 0; i < all.length; i += HISTORY_UPLOAD_BATCH_SIZE) {
    if (onConfirmed !== confirm) return;
    const batch = all.slice(i, i + HISTORY_UPLOAD_BATCH_SIZE);
    try {
      const res = await apiFetch("/api/history", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: batch.map((change) => change.upload) }),
      });
      if (!res.ok) continue;
      // SAFETY: PUT /api/history returns { items: { slug, updatedAt }[] } for the saved items.
      const data = (await res.json()) as { items: { slug: string; updatedAt: number }[] };
      const stamps = new Map(data.items.map((item) => [item.slug, item.updatedAt]));
      const confirmed: HistoryConfirmation[] = [];
      for (const change of batch) {
        const serverAt = stamps.get(change.upload.slug);
        if (serverAt !== undefined) {
          confirmed.push({ slug: change.upload.slug, version: change.version, serverAt });
        }
      }
      if (confirmed.length > 0 && onConfirmed === confirm) confirm(confirmed);
    } catch {
      // Offline or signed out elsewhere; this part stays unconfirmed for the next merge.
    }
  }
}

/** Sends the changes now, together with any deferred position saves. */
export function pushHistory(changes: HistoryChange[]): void {
  const confirm = onConfirmed;
  if (!confirm) return;
  for (const change of changes) {
    const waiting = deferred.get(change.upload.slug);
    if (!waiting || waiting.version <= change.version) deferred.set(change.upload.slug, change);
  }
  if (deferred.size === 0) return;
  const all = [...deferred.values()];
  deferred.clear();
  lastPushAt = Date.now();
  void sendHistoryBatches(all, confirm);
}

/** Holds the change until the next push, or sends it if the last push is old enough. */
export function deferHistoryPush(change: HistoryChange): void {
  if (!onConfirmed) return;
  deferred.set(change.upload.slug, change);
  if (Date.now() - lastPushAt >= DEFERRED_PUSH_MS) pushHistory([]);
}

export function loadHistory(): WatchHistoryItem[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = historyListSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function replaceHistory(items: WatchHistoryItem[]): WatchHistoryItem[] {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    }
  } catch {
    // Storage disabled or full — the list still shows for this visit.
  }
  return items;
}

// Marks entries the server now holds. An entry changed again since that save stays unsynced.
export function confirmHistory(confirmed: HistoryConfirmation[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    const history = loadHistory();
    let changed = false;
    for (const { slug, version, serverAt } of confirmed) {
      const item = history.find((x) => x.slug === slug);
      if (!item) continue;
      item.serverAt = serverAt;
      item.confirmedAt = Date.now();
      if (item.updatedAt === version) item.synced = true;
      changed = true;
    }
    if (changed) localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Storage disabled or full — the next merge sorts it out.
  }
}

export function recordEpisode(anime: AnimeDetail, episodeNumber: number): WatchHistoryItem[] {
  finishedInPlay.delete(episodeKey(anime.id, episodeNumber));
  try {
    if (typeof localStorage === "undefined") return [];
    const prev = loadHistory();
    const existing = prev.find((x) => x.id === anime.id || x.slug === anime.slug);
    const epKey = String(episodeNumber);
    const top = prev[0];
    if (
      top &&
      top === existing &&
      top.slug === anime.slug &&
      top.episodeNumber === episodeNumber &&
      top.title === anime.title &&
      top.poster === anime.poster &&
      top.episodesCount === anime.episodesCount &&
      !top.positions?.[epKey]
    ) {
      return prev;
    }

    const positions: Record<string, number> = { ...(existing?.positions ?? {}) };
    let resumeSeconds = 0;
    if (existing) {
      if (existing.episodeNumber === episodeNumber) {
        resumeSeconds = existing.resumeSeconds > 0 ? existing.resumeSeconds : (positions[epKey] ?? 0);
      } else {
        const prevKey = String(existing.episodeNumber);
        if (existing.resumeSeconds > 0) positions[prevKey] = existing.resumeSeconds;
        else delete positions[prevKey];
        resumeSeconds = positions[epKey] ?? 0;
      }
    }
    delete positions[epKey];
    const nextPositions = cleanPositions(positions);

    const now = Date.now();
    const sameSlug = existing?.slug === anime.slug;
    const item: WatchHistoryItem = {
      slug: anime.slug,
      id: anime.id,
      title: anime.title,
      poster: anime.poster,
      episodeNumber,
      episodesCount: anime.episodesCount,
      watched: existing?.watched ?? [],
      resumeSeconds,
      ...(nextPositions ? { positions: nextPositions } : {}),
      updatedAt: now,
      serverAt: sameSlug ? existing.serverAt : undefined,
      synced: false,
    };

    const next = [item, ...prev.filter((x) => x.id !== anime.id && x.slug !== anime.slug)].slice(
      0,
      HISTORY_LIMIT,
    );
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    const changes =
      existing && !sameSlug
        ? [historyChange({ ...existing, updatedAt: now }, true), historyChange(item)]
        : [historyChange(item)];
    pushHistory(changes);
    return next;
  } catch {
    return [];
  }
}

export function readResumeSeconds(animeId: number, episodeNumber: number): number {
  const item = loadHistory().find((x) => x.id === animeId);
  if (!item) return 0;
  if (item.episodeNumber === episodeNumber && item.resumeSeconds > 0) return item.resumeSeconds;
  return item.positions?.[String(episodeNumber)] ?? 0;
}

function isStaleAfterFinish(key: string, seconds: number, duration: number): boolean {
  if (!finishedInPlay.has(key)) return false;
  const prev = finishedInPlay.get(key) ?? null;
  if (prev !== null) return seconds >= prev - 15;
  return duration > 0 && seconds >= duration * 0.85;
}

export function finishEpisode(animeId: number, episodeNumber: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    const history = loadHistory();
    const item = history.find((x) => x.id === animeId);
    const key = episodeKey(animeId, episodeNumber);
    const epKey = String(episodeNumber);
    const existingMark = finishedInPlay.get(key);
    const storedResume = item
      ? item.episodeNumber === episodeNumber
        ? item.resumeSeconds
        : (item.positions?.[epKey] ?? 0)
      : 0;
    const mark =
      existingMark !== undefined && existingMark !== null
        ? Math.max(existingMark, storedResume)
        : storedResume > 0
          ? storedResume
          : null;
    finishedInPlay.set(key, mark);

    if (!item) return;
    let changed = false;
    if (!item.watched.includes(episodeNumber)) {
      item.watched = [...item.watched, episodeNumber];
      changed = true;
    }
    if (item.episodeNumber === episodeNumber && item.resumeSeconds !== 0) {
      item.resumeSeconds = 0;
      changed = true;
    }
    if (item.positions?.[epKey] !== undefined) {
      const next = { ...item.positions };
      delete next[epKey];
      item.positions = cleanPositions(next);
      changed = true;
    }
    if (!changed) return;
    item.updatedAt = Date.now();
    item.synced = false;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    pushHistory([historyChange(item)]);
  } catch {
    // Storage disabled or full — finish stays best effort.
  }
}

export function saveResumeSeconds(
  animeId: number,
  episodeNumber: number,
  seconds: number,
  duration: number,
  syncNow = true,
): void {
  try {
    if (typeof localStorage === "undefined") return;
    const history = loadHistory();
    const item = history.find((x) => x.id === animeId);
    if (!item) {
      if (syncNow) pushHistory([]);
      return;
    }
    const key = episodeKey(animeId, episodeNumber);
    const epKey = String(episodeNumber);
    const isRestart = seconds === 0 && duration === 0;
    const finished =
      duration > 0 &&
      (seconds >= duration * WATCHED_FRACTION || duration - seconds < RESUME_END_MARGIN_SECONDS);
    const isCurrent = item.episodeNumber === episodeNumber;

    if (finished) {
      const existingMark = finishedInPlay.get(key) ?? 0;
      const storedResume = isCurrent ? item.resumeSeconds : (item.positions?.[epKey] ?? 0);
      finishedInPlay.set(key, Math.max(seconds, storedResume, existingMark));
    } else if (isRestart) {
      finishedInPlay.delete(key);
    } else if (isStaleAfterFinish(key, seconds, duration)) {
      if (syncNow) pushHistory([]);
      return;
    } else {
      finishedInPlay.delete(key);
    }

    const resumeSeconds = finished || seconds < RESUME_MIN_SECONDS ? 0 : Math.floor(seconds);
    let serverChanged = false;
    let localChanged = false;

    if (isCurrent) {
      if (item.resumeSeconds !== resumeSeconds) {
        item.resumeSeconds = resumeSeconds;
        serverChanged = true;
      }
      if (item.positions?.[epKey] !== undefined) {
        const next = { ...item.positions };
        delete next[epKey];
        item.positions = cleanPositions(next);
        localChanged = true;
      }
    } else {
      const prevPos = item.positions?.[epKey];
      if (resumeSeconds > 0 && prevPos !== resumeSeconds) {
        item.positions = { ...item.positions, [epKey]: resumeSeconds };
        localChanged = true;
      } else if (resumeSeconds === 0 && prevPos !== undefined) {
        const next = { ...item.positions };
        delete next[epKey];
        item.positions = cleanPositions(next);
        localChanged = true;
      }
    }

    let newlyWatched = false;
    if (finished && !item.watched.includes(episodeNumber)) {
      item.watched = [...item.watched, episodeNumber];
      serverChanged = true;
      newlyWatched = true;
    }

    if (serverChanged || localChanged) {
      if (serverChanged) {
        item.updatedAt = Date.now();
        item.synced = false;
      }
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    }

    if (serverChanged) {
      if (!syncNow && !newlyWatched) {
        deferHistoryPush(historyChange(item));
        return;
      }
      pushHistory([historyChange(item)]);
    } else if (syncNow) {
      // Nothing new, but a deferred save may still be waiting to go out.
      pushHistory([]);
    }
  } catch {
    // Storage disabled or full — resume stays best effort.
  }
}

export function removeHistoryItem(slug: string): WatchHistoryItem[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const prev = loadHistory();
    const removed = prev.find((x) => x.slug === slug);
    const next = prev.filter((x) => x.slug !== slug);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    if (removed) pushHistory([historyChange({ ...removed, updatedAt: Date.now() }, true)]);
    return next;
  } catch {
    return [];
  }
}

export function readAudioPref(): AudioTrack {
  try {
    if (typeof localStorage === "undefined") return "sub";
    return localStorage.getItem(AUDIO_KEY) === "dub" ? "dub" : "sub";
  } catch {
    return "sub";
  }
}

export function writeAudioPref(audio: AudioTrack): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(AUDIO_KEY, audio);
  } catch {
    // storage blocked
  }
}

export function readTheaterPref(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(THEATER_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeTheaterPref(on: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (on) localStorage.setItem(THEATER_KEY, "1");
    else localStorage.removeItem(THEATER_KEY);
  } catch {
    // storage blocked
  }
}

export function readAutoSkipPreference(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(AUTO_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAutoSkipPreference(enabled: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (enabled) localStorage.setItem(AUTO_SKIP_KEY, "1");
    else localStorage.removeItem(AUTO_SKIP_KEY);
  } catch {
    // storage blocked
  }
}

function subtitlePrefKey(audio: AudioTrack): string {
  return audio === "dub" ? DUB_SUBTITLE_KEY : SUB_SUBTITLE_KEY;
}

export function defaultSubtitlePref(audio: AudioTrack): SubtitlePref {
  return { enabled: audio === "sub", trackId: null };
}

export function readSubtitlePref(audio: AudioTrack): SubtitlePref {
  const fallback = defaultSubtitlePref(audio);
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(subtitlePrefKey(audio));
    if (!raw) return fallback;
    const parsed = subtitlePrefSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

export function writeSubtitlePref(audio: AudioTrack, pref: SubtitlePref): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(subtitlePrefKey(audio), JSON.stringify(pref));
  } catch {
    // storage blocked
  }
}
