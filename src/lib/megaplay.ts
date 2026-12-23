import { cbc } from "@noble/ciphers/aes.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { z } from "zod";
import type { AudioTrack } from "./history";
import { skipBoundsSchema } from "./skip";
import type { Stream, StreamRequest, SubtitleTrack } from "./streams";

// A port of mahoraga/server/megaplay.ts. The web app needs a proxy because a browser cannot send
// MegaPlay's Referer. The phone can, so it talks to MegaPlay and its CDN directly.
//
// The three secrets come from megaplay.buzz/lib/e1-player.min.js (SOURCE_ENC_KEY, SOURCE_ENC_IV,
// CDN_TOKEN_SECRET). When MegaPlay rotates them, this source fails and the next one takes over.
const MEGAPLAY = "https://megaplay.buzz";
const SOURCE_KEY = "i?LMTAx0Q6,:}50U";
const SOURCE_IV = "W0;27ToaUpl_P%'c";
const CDN_TOKEN_SECRET = "MpCdnT0k3n!9f2K#xQ7vL5mR8wN1pY4s";
const CDN_TOKEN_TTL_SECONDS = 90;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CDN_HEADERS = { Referer: `${MEGAPLAY}/` };

const sourcesSchema = z.object({
  enc: z.string().min(1),
  tracks: z
    .array(
      z.object({
        file: z.url(),
        label: z.string().optional(),
        kind: z.string().optional(),
        default: z.boolean().optional(),
      }),
    )
    .default([]),
  intro: skipBoundsSchema,
  outro: skipBoundsSchema,
});

const decryptedSchema = z.object({ file: z.url() });

const utf8 = (text: string) => new TextEncoder().encode(text);

function padBytes(value: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  out.set(utf8(value).subarray(0, length));
  return out;
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, ""));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decryptSources(enc: string): string {
  const bytes = cbc(padBytes(SOURCE_KEY, 32), padBytes(SOURCE_IV, 16)).decrypt(fromBase64Url(enc));
  return decryptedSchema.parse(JSON.parse(new TextDecoder().decode(bytes))).file;
}

function withCdnToken(fileUrl: string, audio: AudioTrack): string {
  let url = fileUrl;
  if (!/[?&]t=/.test(url)) url += `${url.includes("?") ? "&" : "?"}t=${audio}`;
  if (/[?&]token=/.test(url)) return url;
  const pathKey = /\/([a-f0-9]{32})\/([a-f0-9]{32})\//i.exec(url);
  if (!pathKey) return url;
  const expires = Math.floor(Date.now() / 1000) + CDN_TOKEN_TTL_SECONDS;
  const payload = utf8(`${expires}|${pathKey[1].toLowerCase()}/${pathKey[2].toLowerCase()}`);
  const signature = hmac(sha256, utf8(CDN_TOKEN_SECRET), payload);
  return `${url}&token=${encodeURIComponent(`${toBase64Url(payload)}.${toBase64Url(signature)}`)}`;
}

async function get(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Response> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, ...headers }, signal });
  if (!res.ok) throw new Error(`MegaPlay answered HTTP ${res.status}`);
  return res;
}

async function findEpisodeId(embedUrl: string, signal: AbortSignal): Promise<string | null> {
  const html = await (await get(embedUrl, { Referer: "https://kotoplay.to/" }, signal)).text();
  return /data-id="(\d+)"/.exec(html)?.[1] ?? null;
}

type Track = z.infer<typeof sourcesSchema>["tracks"][number];

const isAss = (track: Track) => /\.(?:ass|ssa)(?:[?#]|$)/i.test(track.file);
const fileStem = (track: Track) => track.file.replace(/\.\w+(?:[?#].*)?$/, "");
const isForced = (track: Track) => /\bforced\b/i.test(track.label ?? "");
const isSdh = (track: Track) => /\b(?:CC|SDH)\b/.test(track.label ?? "");
const firstWord = (track: Track) => track.label?.split(/\W/)[0];

// Crunchyroll rips list every styled track twice, as .ass and as a .vtt with the same name, and
// put the default flag on the .ass, so the flag moves to the twin. Some rips flag the forced track
// (signs only), which leaves sub viewers without dialogue.
function playableCaptions(tracks: Track[], audio: AudioTrack): Track[] {
  const captions = tracks.filter((t) => t.kind === "captions" || t.kind === "subtitles");
  const playable = captions.filter((t) => !isAss(t));
  const flagged = captions.find((t) => t.default);
  if (!flagged) return playable;

  let chosen = playable.find((t) => fileStem(t) === fileStem(flagged));
  if (audio === "sub" && isForced(flagged)) {
    const dialogue = playable.filter((t) => firstWord(t) === firstWord(flagged) && !isForced(t));
    chosen = dialogue.find((t) => !isSdh(t)) ?? dialogue[0] ?? chosen;
  }
  return playable.map((t) => ({ ...t, default: t === chosen }));
}

export async function resolveMegaplay(request: StreamRequest): Promise<Stream> {
  const { anilistId, idMal, episode, audio, signal } = request;
  let embedUrl = `${MEGAPLAY}/stream/ani/${anilistId}/${episode}/${audio}`;
  let episodeId = await findEpisodeId(embedUrl, signal);
  if (!episodeId && idMal) {
    embedUrl = `${MEGAPLAY}/stream/mal/${idMal}/${episode}/${audio}`;
    episodeId = await findEpisodeId(embedUrl, signal);
  }
  if (!episodeId) throw new Error("Episode not found");

  const res = await get(
    `${MEGAPLAY}/stream/getSources?id=${episodeId}&platform=OTHER&st=other`,
    { Referer: embedUrl, "X-Requested-With": "XMLHttpRequest" },
    signal,
  );
  const sources = sourcesSchema.parse(await res.json());
  const fileUrl = decryptSources(sources.enc);

  const assByStem = new Map(sources.tracks.filter(isAss).map((t) => [fileStem(t), t.file]));
  const subtitles: SubtitleTrack[] = playableCaptions(sources.tracks, audio).map(
    (track, index) => ({
      id: `megaplay:${track.label ?? index}`,
      url: track.file,
      language: track.label ?? `Track ${index + 1}`,
      isDefault: track.default ?? false,
      assUrl: assByStem.get(fileStem(track)),
      headers: CDN_HEADERS,
    }),
  );

  return {
    playlistUrl: withCdnToken(fileUrl, audio),
    headers: CDN_HEADERS,
    subtitles,
    intro: sources.intro,
    outro: sources.outro,
  };
}
