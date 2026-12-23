import { z } from "zod";
import { isAudioLanguage } from "./audio-language";
import type { AudioTrack } from "./history";
import type { Stream, StreamRequest } from "./streams";

// A port of mahoraga/server/sora.ts. Sora is AnimeX's name for KickAssAnime's player
// (krussdomi.com). The web server cuts the playlist down to one language. Here the native player
// gets the full playlist, and use-playback.ts picks the audio track.
const SITE = "https://animex.one";
const API = "https://pp.animex.one/rest/api";
const CDN_HEADERS = { Referer: "https://krussdomi.com/", Origin: "https://krussdomi.com" };
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MANIFEST_URL = /^https:\/\/hls\.krussdomi\.com\/manifest\/([a-f0-9]{24})\/master\.m3u8$/;

const sourcesSchema = z.object({
  sources: z.array(z.object({ url: z.string() })),
  tracks: z
    .array(
      z.object({
        url: z.url(),
        label: z.string().catch(""),
        kind: z.string().catch(""),
        default: z.boolean().catch(false),
      }),
    )
    .nullish()
    .catch([]),
});

const slugs = new Map<number, string>();

async function get(
  url: string,
  signal: AbortSignal,
  headers: Record<string, string> = {},
): Promise<Response> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, ...headers }, signal });
  if (!res.ok) throw new Error(`Sora answered HTTP ${res.status}`);
  return res;
}

async function findSlug(anilistId: number, signal: AbortSignal): Promise<string> {
  const known = slugs.get(anilistId);
  if (known) return known;
  // AnimeX reads only the id, so any title works in the link.
  const html = await (await get(`${SITE}/watch/x-${anilistId}-episode-1`, signal)).text();
  const slug = /\bslug:"([a-z0-9-]+)",idMal:/.exec(html)?.[1];
  if (!slug || !html.includes(`{id:"${anilistId}",anilistId:${anilistId},`)) {
    throw new Error("Could not read the AnimeX page");
  }
  slugs.set(anilistId, slug);
  return slug;
}

function hasAudio(master: string, audio: AudioTrack): boolean {
  const lines = master.split(/\r?\n/).filter((l) => /^#EXT-X-MEDIA:.*\bTYPE=AUDIO\b/.test(l));
  // Audio without a label is the original one.
  if (lines.length === 0) return audio === "sub";
  return lines.some((line) =>
    ["LANGUAGE", "NAME"].some((name) =>
      isAudioLanguage(new RegExp(`[:,]${name}="([^"]*)"`).exec(line)?.[1], audio),
    ),
  );
}

export async function resolveSora(request: StreamRequest): Promise<Stream> {
  const { anilistId, episode, audio, signal } = request;
  const slug = await findSlug(anilistId, signal);
  const query = `id=${encodeURIComponent(slug)}&epNum=${episode}&type=${audio}&providerId=sora`;
  const parsed = sourcesSchema.parse(await (await get(`${API}/sources?${query}`, signal)).json());
  const playlistUrl = parsed.sources[0]?.url ?? "";
  const manifestId = MANIFEST_URL.exec(playlistUrl)?.[1];
  if (!manifestId) throw new Error("AnimeX named an unknown manifest");

  const master = await (await get(playlistUrl, signal, CDN_HEADERS)).text();
  if (!master.startsWith("#EXTM3U")) throw new Error("Sora sent no playlist");
  if (!hasAudio(master, audio)) throw new Error(`Sora has no ${audio} for this episode`);

  // AnimeX mixes in other providers' subtitles, whose timing can differ from this video.
  const prefix = `https://subst.krussdomi.com/${manifestId}/`;
  const tracks = (parsed.tracks ?? []).filter(
    ({ url, kind }) =>
      url.startsWith(prefix) &&
      /\.vtt(?:[?#]|$)/.test(url) &&
      /^(?:captions|subtitles)$/.test(kind),
  );
  const english = tracks.find((track) => /^english/i.test(track.label));
  return {
    playlistUrl,
    headers: CDN_HEADERS,
    subtitles: tracks.map((track, index) => ({
      // The player remembers this id across episodes, so it must not depend on the track order.
      id: `sora:${track.label}${tracks.findIndex((t) => t.label === track.label) === index ? "" : `:${index}`}`,
      url: track.url,
      language: track.label || `Track ${index + 1}`,
      isDefault: english ? track === english : track.default,
      headers: CDN_HEADERS,
    })),
    intro: null,
    outro: null,
  };
}
