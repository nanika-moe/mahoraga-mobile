import { z } from "zod";
import { API_URL, apiFetch, timeoutSignal } from "./api";
import { assToVtt, isAssContent } from "./ass";
import type { AudioTrack } from "./history";
import { resolveMegaplay } from "./megaplay";
import { skipBoundsSchema } from "./skip";
import { resolveSora } from "./sora";
import { parseVtt, type VttCue } from "./vtt";

const REANIME_BASE = "https://reanime.sharky.systems";

const httpUrlSchema = z.url({ protocol: /^https?$/ });
const headersSchema = z.record(z.string(), z.string()).optional();

const subtitleTrackSchema = z.object({
  id: z.string().min(1),
  url: httpUrlSchema,
  language: z.string().min(1),
  isDefault: z.boolean().default(false),
  assUrl: httpUrlSchema.optional(),
  headers: headersSchema,
});

export type SubtitleTrack = z.infer<typeof subtitleTrackSchema>;

const streamSchema = z.object({
  playlistUrl: z.string().min(1),
  /** Sent by the native player with every playlist and segment request. */
  headers: headersSchema,
  subtitles: z.array(subtitleTrackSchema),
  intro: skipBoundsSchema,
  outro: skipBoundsSchema,
});

export type Stream = z.infer<typeof streamSchema>;

const reanimeSchema = z.object({
  ok: z.literal(true),
  subtitles: z.array(subtitleTrackSchema).default([]),
  intro: skipBoundsSchema,
  outro: skipBoundsSchema,
});

export type SourceId = "megaplay" | "sora" | "reanime" | "uniquestream";

/** The order the web player tries them. The app shows only "Source 1" to "Source 4". */
export const SOURCE_ORDER: readonly SourceId[] = ["megaplay", "sora", "reanime", "uniquestream"];

export function sourceName(source: SourceId): string {
  return `Source ${SOURCE_ORDER.indexOf(source) + 1}`;
}

export type StreamRequest = {
  anilistId: number;
  idMal: number | null;
  episode: number;
  audio: AudioTrack;
  signal: AbortSignal;
};

async function fetchServerStream(path: string, signal: AbortSignal, ms: number): Promise<Stream> {
  const res = await apiFetch(path, { signal: timeoutSignal(ms, signal) });
  if (!res.ok) throw new Error(res.status === 404 ? "Episode not found" : "Stream unavailable");
  const stream = streamSchema.parse(await res.json());
  // Our own server sends some playlists, so their links have no host.
  const playlistUrl = stream.playlistUrl.startsWith("/")
    ? API_URL + stream.playlistUrl
    : stream.playlistUrl;
  return { ...stream, playlistUrl };
}

async function fetchReanime({ anilistId, episode, audio, signal }: StreamRequest): Promise<Stream> {
  const res = await fetch(`${REANIME_BASE}/api/resolve/ani/${anilistId}/${episode}/${audio}`, {
    signal: timeoutSignal(10_000, signal),
  });
  if (!res.ok) throw new Error("Stream unavailable");
  const { subtitles, intro, outro } = reanimeSchema.parse(await res.json());
  return {
    playlistUrl: `${REANIME_BASE}/s/ani/${anilistId}/${episode}/${audio}.m3u8`,
    subtitles,
    intro,
    outro,
  };
}

export function fetchStream(source: SourceId, request: StreamRequest): Promise<Stream> {
  const { anilistId, episode, audio, signal } = request;
  switch (source) {
    case "megaplay":
      return resolveMegaplay({ ...request, signal: timeoutSignal(10_000, signal) });
    case "sora":
      return resolveSora({ ...request, signal: timeoutSignal(10_000, signal) });
    case "uniquestream":
      return fetchServerStream(
        `/api/uniquestream/${anilistId}/${episode}/${audio}`,
        signal,
        10_000,
      );
    case "reanime":
      return fetchReanime(request);
  }
}

async function fetchText(
  url: string,
  headers: Record<string, string> | undefined,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch(url, {
    headers,
    signal: timeoutSignal(10_000, signal),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchCues(track: SubtitleTrack, signal: AbortSignal): Promise<VttCue[]> {
  if (track.assUrl) {
    const ass = await fetchText(track.assUrl, track.headers, signal).catch(() => "");
    const cues = isAssContent(ass) ? parseVtt(assToVtt(ass)) : [];
    if (cues.length > 0) return cues;
  }
  const text = await fetchText(track.url, track.headers, signal);
  return parseVtt(isAssContent(text) ? assToVtt(text) : text);
}

function startsWithWord(text: string, prefix: string): boolean {
  const lowerText = text.toLowerCase();
  const lowerPrefix = prefix.toLowerCase();
  if (!lowerText.startsWith(lowerPrefix)) return false;
  const next = lowerText[lowerPrefix.length];
  return next === undefined || /[\s(\-–—,]/.test(next);
}

/** Cleans noisy upstream subtitle labels for display, leaving saved track ids untouched. */
export function cleanSubtitleName(raw: string): string {
  let name = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)/g, ")")
    .trim();

  const dashParen = /^(.+?)\s*\(\s*[-–—]\s*(.+)\)$/.exec(name);
  if (dashParen) {
    const base = dashParen[1].trim();
    const inner = dashParen[2].trim();
    name = startsWithWord(inner, base) ? inner : `${base} (${inner})`;
  }

  const dashRepeat = /^([^-–—(]+?)\s*[-–—]\s*(.+)$/.exec(name);
  if (dashRepeat) {
    const base = dashRepeat[1].trim();
    const rest = dashRepeat[2].trim();
    if (startsWithWord(rest, base)) name = rest;
  }

  const parenRepeat = /^(.+?)\s*\((.+)\)$/.exec(name);
  if (parenRepeat) {
    const base = parenRepeat[1].trim();
    const inner = parenRepeat[2].trim();
    if (
      inner.toLowerCase() === base.toLowerCase() ||
      (startsWithWord(inner, base) && inner.includes("("))
    ) {
      name = inner;
    }
  }

  name = name.replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();
  return name || raw.trim() || "Subtitles";
}

/** Maps each track id to a clean display label, numbering any tracks that collapse to the same name. */
export function formatSubtitleNames(tracks: readonly SubtitleTrack[]): Map<string, string> {
  const cleaned = tracks.map((track) => ({ id: track.id, name: cleanSubtitleName(track.language) }));
  const counts = new Map<string, number>();
  for (const entry of cleaned) {
    const key = entry.name.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const taken = new Set(
    cleaned.filter((entry) => (counts.get(entry.name.toLowerCase()) ?? 0) === 1).map((e) => e.name.toLowerCase()),
  );
  const seen = new Map<string, number>();
  const labels = new Map<string, string>();
  for (const entry of cleaned) {
    const key = entry.name.toLowerCase();
    if ((counts.get(key) ?? 0) <= 1) {
      labels.set(entry.id, entry.name);
      continue;
    }
    let n = (seen.get(key) ?? 0) + 1;
    let candidate = `${entry.name} ${n}`;
    while (taken.has(candidate.toLowerCase())) {
      n += 1;
      candidate = `${entry.name} ${n}`;
    }
    seen.set(key, n);
    taken.add(candidate.toLowerCase());
    labels.set(entry.id, candidate);
  }
  return labels;
}

export function pickSubtitleTrack(
  tracks: readonly SubtitleTrack[],
  rememberedId: string | null,
): SubtitleTrack | null {
  return (
    tracks.find((t) => t.id === rememberedId) ?? tracks.find((t) => t.isDefault) ?? tracks[0] ?? null
  );
}
