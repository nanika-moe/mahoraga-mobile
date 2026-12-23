import { z } from "zod";
import { apiFetch, timeoutSignal } from "./api";

export type SkipSegmentType = "intro" | "outro" | "recap" | "preview";
export type SkipSegmentSource = "provider" | "aniskip" | "introhater";

export type RawSkipBounds = { start: number; end: number } | null | undefined;

export type ProviderSkipInput =
  | {
      intro?: RawSkipBounds;
      outro?: RawSkipBounds;
    }
  | null
  | undefined;

export type SkipSegment = {
  type: SkipSegmentType;
  start: number;
  end: number;
  source: SkipSegmentSource;
  // The video length (s) an AniSkip submission was timed on.
  episodeLength?: number | null;
  // The submission was timed on a different cut, so the range is shown but never auto-skipped.
  unverifiedCut?: boolean;
};

export type ApiSkipResponse = {
  segments: SkipSegment[];
  introhaterVideoId: string | null;
  // False when an upstream lookup failed, so the answer must not be kept.
  cacheable?: boolean;
};

const MIN_SEGMENT_SECONDS = 3;
const OVERLAP_TOLERANCE_SECONDS = 2;
// AniSkip cuts whose lengths differ by this little from the video's count as the same fit.
const CUT_TIE_SECONDS = 5;
// A cut further than this from the video length is probably a different release.
const CUT_MATCH_SECONDS = 35;
const SKIP_TIMEOUT_MS = 4500;
const MEMORY_CACHE_LIMIT = 100;
const INTROHATER_BASE = "https://introhater.com/api/v1/segments/";

const SOURCE_PRIORITY = new Map<SkipSegmentSource, number>([
  ["provider", 0],
  ["aniskip", 1],
  ["introhater", 2],
]);

// Upstream players send garbage such as `{ start: 0, end: 0 }` or strings, which must never
// break stream parsing: anything unusable becomes null.
export const skipBoundsSchema = z
  .object({ start: z.number().min(0), end: z.number() })
  .refine((bounds) => bounds.end > bounds.start)
  .nullish()
  .catch(null);

export const skipSegmentSchema = z.object({
  type: z.enum(["intro", "outro", "recap", "preview"]),
  start: z.number(),
  end: z.number(),
  source: z.enum(["provider", "aniskip", "introhater"]),
  episodeLength: z.number().positive().nullish().catch(null),
  unverifiedCut: z.boolean().optional().catch(undefined),
});

const apiSkipResponseSchema = z.object({
  segments: z.array(skipSegmentSchema.nullable().catch(null)).catch([]),
  introhaterVideoId: z.string().min(1).nullable().catch(null),
  cacheable: z.boolean().optional().catch(undefined),
});

const introHaterEntrySchema = z.object({
  start: z.number(),
  end: z.number(),
  label: z.string(),
  votes: z.number().nullish(),
  verified: z.boolean().nullish(),
  reportCount: z.number().nullish(),
  seriesSkip: z.boolean().nullish(),
});

const introHaterEntriesSchema = z.array(introHaterEntrySchema.nullable().catch(null));

// GET introhater.com/api/v1/segments/{videoId} answers a bare array; a wrapped list is accepted too.
const introHaterResponseSchema = z.union([
  introHaterEntriesSchema,
  z.object({ segments: introHaterEntriesSchema }).transform((body) => body.segments),
]);

export type IntroHaterResponse = z.input<typeof introHaterResponseSchema>;
type IntroHaterEntry = z.output<typeof introHaterEntrySchema>;

function positiveDuration(duration: number | null | undefined): number | null {
  return duration != null && duration > 0 && Number.isFinite(duration) ? duration : null;
}

/**
 * Returns the segment trimmed to the episode, or null when it cannot be a real skip range.
 * A cold-open intro starting at 0 is valid; ranges shorter than 3 s, or longer than half the
 * episode (and over 5 min), are placeholders or bad submissions.
 */
export function normalizeSkipSegment(
  segment: SkipSegment,
  duration?: number | null,
): SkipSegment | null {
  const { start } = segment;
  let { end } = segment;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start) return null;
  const length = positiveDuration(duration);
  if (length !== null) {
    if (start >= length - 1) return null;
    end = Math.min(end, length);
    if (end - start > Math.max(300, length * 0.5)) return null;
  }
  if (end - start < MIN_SEGMENT_SECONDS) return null;
  return { ...segment, end };
}

export function extractProviderSegments(input: ProviderSkipInput): SkipSegment[] {
  if (!input) return [];
  const out: SkipSegment[] = [];
  for (const type of ["intro", "outro"] as const) {
    const bounds = input[type];
    if (!bounds) continue;
    const segment = normalizeSkipSegment({
      type,
      start: bounds.start,
      end: bounds.end,
      source: "provider",
    });
    if (segment) out.push(segment);
  }
  return out;
}

const INTROHATER_LABELS = new Map<string, SkipSegmentType>([
  ["intro", "intro"],
  ["op", "intro"],
  ["opening", "intro"],
  ["outro", "outro"],
  ["credits", "outro"],
  ["ed", "outro"],
  ["ending", "outro"],
  ["closing", "outro"],
  ["recap", "recap"],
  ["preview", "preview"],
]);

function introHaterType(label: string): SkipSegmentType | null {
  for (const word of label.toLowerCase().split(/[^a-z]+/)) {
    const type = INTROHATER_LABELS.get(word);
    if (type) return type;
  }
  return null;
}

function rankIntroHaterSegments(
  entries: readonly (IntroHaterEntry | null)[],
  duration: number | null,
): SkipSegment[] {
  const best = new Map<SkipSegmentType, { segment: SkipSegment; score: number }>();

  for (const entry of entries) {
    if (!entry || entry.seriesSkip === true) continue;
    const type = introHaterType(entry.label);
    if (!type) continue;

    const verified = entry.verified === true;
    const votes = entry.votes ?? 0;
    const reports = entry.reportCount ?? 0;
    if (reports > 0 && (!verified || reports >= Math.max(1, votes))) continue;

    const segment = normalizeSkipSegment(
      { type, start: entry.start, end: entry.end, source: "introhater" },
      duration,
    );
    if (!segment) continue;

    const score = (verified ? 100 : 0) + votes - reports * 5;
    const current = best.get(type);
    // On a tie the intro side keeps the earliest range and the outro side the latest.
    const wins =
      !current ||
      score > current.score ||
      (score === current.score &&
        (type === "outro" || type === "preview"
          ? segment.start > current.segment.start
          : segment.start < current.segment.start));
    if (wins) best.set(type, { segment, score });
  }

  return [...best.values()].map((entry) => entry.segment).sort((a, b) => a.start - b.start);
}

export function parseIntroHaterSegments(
  raw: IntroHaterResponse,
  duration?: number | null,
): SkipSegment[] {
  const parsed = introHaterResponseSchema.safeParse(raw);
  if (!parsed.success) return [];
  return rankIntroHaterSegments(parsed.data, positiveDuration(duration));
}

function overlapSeconds(a: SkipSegment, b: SkipSegment): number {
  return Math.min(a.end, b.end) - Math.max(a.start, b.start);
}

function sourcePriority(segment: SkipSegment): number {
  return SOURCE_PRIORITY.get(segment.source) ?? SOURCE_PRIORITY.size;
}

function cutDelta(segment: SkipSegment, length: number | null): number {
  const cut = segment.episodeLength;
  if (length === null || cut == null || !(cut > 0) || !Number.isFinite(cut)) return Infinity;
  return Math.abs(cut - length);
}

// Each group of same-source, same-type candidates is ordered by how close its cut is to the
// video, inside the slots the group already holds, so other candidates keep their places.
function orderByCutFit(candidates: SkipSegment[], length: number | null): SkipSegment[] {
  if (length === null) return candidates;
  const groups = new Map<string, number[]>();
  candidates.forEach((candidate, index) => {
    const key = `${candidate.source}:${candidate.type}`;
    const indices = groups.get(key);
    if (indices) indices.push(index);
    else groups.set(key, [index]);
  });

  const ordered = [...candidates];
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const members = indices.map((index) => candidates[index]);
    const best = Math.min(...members.map((member) => cutDelta(member, length)));
    if (!Number.isFinite(best)) continue;
    // Near-equal fits rank the same, so the stable sort keeps "op" ahead of "mixed-op".
    const rank = (segment: SkipSegment) => {
      const delta = cutDelta(segment, length);
      return delta - best <= CUT_TIE_SECONDS ? best : delta;
    };
    members.sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      return ra === rb ? 0 : ra < rb ? -1 : 1;
    });
    indices.forEach((index, i) => {
      ordered[index] = members[i];
    });
  }
  return ordered;
}

function checkCut(segment: SkipSegment, length: number | null): SkipSegment {
  if (segment.source !== "aniskip") return segment;
  const delta = cutDelta(segment, length);
  if (!Number.isFinite(delta)) return segment;
  const { unverifiedCut: _previousCheck, ...checked } = segment;
  return delta > CUT_MATCH_SECONDS ? { ...checked, unverifiedCut: true } : checked;
}

export function combineSkipSegments(opts: {
  provider: SkipSegment[];
  external: SkipSegment[];
  duration?: number | null;
}): SkipSegment[] {
  const length = positiveDuration(opts.duration);
  const candidates = orderByCutFit(
    [...opts.provider, ...opts.external]
      .flatMap((segment) => normalizeSkipSegment(segment, length) ?? [])
      // Array.prototype.sort is stable, so equal-priority candidates keep their input order.
      .sort((a, b) => sourcePriority(a) - sourcePriority(b)),
    length,
  ).map((candidate) => checkCut(candidate, length));

  const accepted: SkipSegment[] = [];
  for (const candidate of candidates) {
    if (accepted.some((segment) => segment.type === candidate.type)) continue;
    if (
      accepted.some((segment) => overlapSeconds(segment, candidate) > OVERLAP_TOLERANCE_SECONDS)
    ) {
      continue;
    }
    accepted.push(candidate);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

const SKIP_LABELS = new Map<SkipSegmentType, string>([
  ["intro", "Skip Intro"],
  ["outro", "Skip Outro"],
  ["recap", "Skip Recap"],
  ["preview", "Skip Preview"],
]);

const MARKER_NAMES = new Map<SkipSegmentType, string>([
  ["intro", "Intro"],
  ["outro", "Outro"],
  ["recap", "Recap"],
  ["preview", "Preview"],
]);

export function getSkipSegmentLabel(type: SkipSegmentType): string {
  return SKIP_LABELS.get(type) ?? "Skip";
}

export function getSkipMarkerName(type: SkipSegmentType): string {
  return MARKER_NAMES.get(type) ?? "";
}

// Shared lookups run on their own timeout, not the caller's signal, so one aborted caller
// never cancels (or caches) a lookup another caller still waits for. Failures (null), and answers
// the server marks as not cacheable, serve the callers that waited for them and are then dropped.
const apiLookups = new Map<string, Promise<ApiSkipResponse | null>>();
const introHaterLookups = new Map<string, Promise<IntroHaterEntry[] | null>>();

export function resetSkipClientCache(): void {
  apiLookups.clear();
  introHaterLookups.clear();
}

function remember<T>(
  cache: Map<string, Promise<T | null>>,
  key: string,
  load: () => Promise<T | null>,
  keep: (value: T) => boolean = () => true,
): Promise<T | null> {
  const existing = cache.get(key);
  if (existing) return existing;
  const promise = load().catch(() => null);
  cache.set(key, promise);
  while (cache.size > MEMORY_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  void promise.then((value) => {
    if ((value === null || !keep(value)) && cache.get(key) === promise) cache.delete(key);
  });
  return promise;
}

async function fetchParsed<T>(url: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const res = await (url.startsWith("/api/") ? apiFetch : fetch)(url, {
      signal: timeoutSignal(SKIP_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const parsed = schema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function loadApiSkip(url: string): Promise<ApiSkipResponse | null> {
  const data = await fetchParsed(url, apiSkipResponseSchema);
  if (!data) return null;
  return {
    segments: data.segments.flatMap((segment) => segment ?? []),
    introhaterVideoId: data.introhaterVideoId,
    cacheable: data.cacheable !== false,
  };
}

async function loadIntroHater(videoId: string): Promise<IntroHaterEntry[] | null> {
  const entries = await fetchParsed(
    `${INTROHATER_BASE}${encodeURIComponent(videoId)}`,
    introHaterResponseSchema,
  );
  return entries?.flatMap((entry) => entry ?? []) ?? null;
}

function untilAborted<T>(
  promise: Promise<T | null>,
  signal: AbortSignal | undefined,
): Promise<T | null> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    void promise.then((value) => {
      signal.removeEventListener("abort", onAbort);
      resolve(value);
    });
  });
}

/**
 * Finds AniSkip and IntroHater segments for an episode. Provider segments are not included:
 * pass `hasProviderIntro`/`hasProviderOutro` so IntroHater is asked only for what is still
 * missing, then merge with `combineSkipSegments`. Never rejects; an aborted call resolves to [].
 */
export async function resolveEpisodeSkipSegments(opts: {
  anilistId: number;
  malId: number | null;
  episode: number;
  episodeLength?: number | null;
  hasProviderIntro?: boolean;
  hasProviderOutro?: boolean;
  signal?: AbortSignal;
}): Promise<SkipSegment[]> {
  const { anilistId, malId, episode, signal } = opts;
  const duration = positiveDuration(opts.episodeLength);

  const query = new URLSearchParams();
  if (malId && malId > 0) query.set("malId", String(malId));
  if (duration !== null) query.set("episodeLength", String(Math.round(duration)));
  const search = query.size > 0 ? `?${query}` : "";
  const apiUrl = `/api/skip/${anilistId}/${episode}${search}`;

  const api = await untilAborted(
    remember(
      apiLookups,
      `${anilistId}:${malId ?? 0}:${episode}`,
      () => loadApiSkip(apiUrl),
      (response) => response.cacheable !== false,
    ),
    signal,
  );
  if (signal?.aborted) return [];

  const aniskip = (api?.segments ?? []).filter((segment) => segment.source === "aniskip");
  const hasIntro = opts.hasProviderIntro === true || aniskip.some((s) => s.type === "intro");
  const hasOutro = opts.hasProviderOutro === true || aniskip.some((s) => s.type === "outro");

  let introHater: SkipSegment[] = [];
  const videoId = api?.introhaterVideoId ?? null;
  if (videoId && (!hasIntro || !hasOutro)) {
    const entries = await untilAborted(
      remember(introHaterLookups, videoId, () => loadIntroHater(videoId)),
      signal,
    );
    if (signal?.aborted) return [];
    introHater = rankIntroHaterSegments(entries ?? [], duration);
  }

  const external = [...aniskip, ...introHater];
  // Without a length every AniSkip cut is still a candidate; the player picks one against the
  // real video in combineSkipSegments.
  if (duration === null) return external.flatMap((segment) => normalizeSkipSegment(segment) ?? []);
  return combineSkipSegments({ provider: [], external, duration });
}
