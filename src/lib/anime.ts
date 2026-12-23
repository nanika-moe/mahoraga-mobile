export type AnimeSeason = "WINTER" | "SPRING" | "SUMMER" | "FALL";

export type NextAiringInfo = {
  episode: number;
  airingAt: number;
  timeUntilAiring: number;
};

export type AnimeCard = {
  id: number;
  idMal: number | null;
  slug: string;
  title: string;
  poster: string;
  banner: string | null;
  description: string;
  format: string | null;
  status: string | null;
  season: string | null;
  seasonYear: number | null;
  averageScore: number | null;
  episodesCount: number;
  totalEpisodes: number | null;
  genres: string[];
  studio: string | null;
  nextAiringEpisode: NextAiringInfo | null;
};

export type AnimeRelationCard = AnimeCard & {
  relationType: string;
};

export type AnimeDetail = AnimeCard & {
  romajiTitle: string | null;
  nativeTitle: string | null;
  duration: number | null;
  relations: AnimeRelationCard[];
  recommendations: AnimeCard[];
};

export type LatestEpisodeCard = AnimeCard & {
  latestEpisode: { episode: number; airedAt: number };
};

export type HomeFeed = {
  seasonLabel: string;
  featured: AnimeCard | null;
  trending: AnimeCard[];
  // A browser can hold an /api/home response from before this field existed.
  latest?: LatestEpisodeCard[];
  season: AnimeCard[];
  airing: AnimeCard[];
  popular: AnimeCard[];
  topRated: AnimeCard[];
};

export type AnimeListResult = {
  results: AnimeCard[];
  page: number;
  hasNextPage: boolean;
};

export type ParsedRoute =
  | { view: "series"; slug: string }
  | { view: "watch"; slug: string; episodeNumber: number };

export const ANIME_GENRES = [
  "Action",
  "Romance",
  "Comedy",
  "Fantasy",
  "Drama",
  "Slice of Life",
  "Sci-Fi",
  "Mystery",
  "Sports",
  "Horror",
  "Adventure",
  "Supernatural",
  "Psychological",
  "Thriller",
  "Mecha",
] as const;

export type CuratedCategoryId = "trending" | "season" | "airing" | "popular" | "top-rated";

export const CURATED_CATEGORY_LABELS: Record<CuratedCategoryId, string> = {
  trending: "Trending Now",
  season: "Popular This Season",
  airing: "Currently Airing",
  popular: "All-Time Popular",
  "top-rated": "Top Rated",
};

export function toKebabSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export function buildAnimeSlug(id: number, title: string): string {
  const kebab = toKebabSlug(title);
  return kebab ? `${id}-${kebab}` : String(id);
}

export function parseAnimeId(slug: string): number | null {
  const match = /^(\d+)(?:-|$)/.exec(slug.trim());
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function buildAnimePath(slug: string): string {
  return `/anime/${slug}`;
}

export function buildEpisodePath(slug: string, episodeNumber: number): string {
  return `/anime/${slug}/episode-${Math.max(1, Math.floor(episodeNumber))}`;
}

export function parseRoutePath(pathname: string): ParsedRoute | null {
  const match = /^\/anime\/([^/]+?)(?:\/episode-(\d+))?\/?$/i.exec(pathname);
  if (!match) return null;
  const slug = decodeURIComponent(match[1]);
  if (parseAnimeId(slug) === null) return null;
  if (match[2]) {
    const ep = Math.max(1, Number.parseInt(match[2], 10) || 1);
    return { view: "watch", slug, episodeNumber: ep };
  }
  return { view: "series", slug };
}

export function availableEpisodesCount(
  status: string | null,
  episodes: number | null,
  nextAiringEpisode: NextAiringInfo | null,
): number {
  if (status === "FINISHED") return episodes ?? 0;
  if (status === "RELEASING" && nextAiringEpisode) {
    // AniList can still name an episode as the next one just after it airs.
    const aired = nextAiringEpisode.airingAt * 1000 <= Date.now();
    return Math.max(0, aired ? nextAiringEpisode.episode : nextAiringEpisode.episode - 1);
  }
  return episodes ?? 0;
}

const FORMAT_LABELS = new Map<string, string>([
  ["TV", "TV"],
  ["TV_SHORT", "TV Short"],
  ["MOVIE", "Movie"],
  ["SPECIAL", "Special"],
  ["OVA", "OVA"],
  ["ONA", "ONA"],
  ["MUSIC", "Music"],
]);

export function formatAnimeFormat(format: string | null): string | null {
  if (!format) return null;
  return FORMAT_LABELS.get(format) ?? format;
}

const STATUS_LABELS = new Map<string, string>([
  ["FINISHED", "Finished"],
  ["RELEASING", "Airing"],
  ["NOT_YET_RELEASED", "Upcoming"],
  ["CANCELLED", "Cancelled"],
  ["HIATUS", "Hiatus"],
]);

export function formatAnimeStatus(status: string | null): string | null {
  if (!status) return null;
  return STATUS_LABELS.get(status) ?? status;
}

const SEASON_LABELS = new Map<string, string>([
  ["WINTER", "Winter"],
  ["SPRING", "Spring"],
  ["SUMMER", "Summer"],
  ["FALL", "Fall"],
]);

export function formatSeason(season: string | null, year: number | null): string | null {
  const seasonName = season ? (SEASON_LABELS.get(season) ?? season) : null;
  if (seasonName && year) return `${seasonName} ${year}`;
  if (year) return String(year);
  return seasonName;
}

const RELATION_LABELS = new Map<string, string>([
  ["PREQUEL", "Prequel"],
  ["SEQUEL", "Sequel"],
  ["SIDE_STORY", "Side Story"],
  ["SPIN_OFF", "Spin-Off"],
  ["ALTERNATIVE", "Alternative"],
  ["SUMMARY", "Summary"],
  ["PARENT", "Parent"],
  ["CHARACTER", "Character"],
  ["COMPILATION", "Compilation"],
  ["CONTAINS", "Contains"],
  ["OTHER", "Related"],
]);

export function formatRelationType(relationType: string): string {
  return RELATION_LABELS.get(relationType) ?? relationType.replace(/_/g, " ");
}

export function formatAiringCountdown(airingAt: number, nowSeconds?: number): string {
  const current = nowSeconds ?? Math.floor(Date.now() / 1000);
  const diff = airingAt - current;
  if (diff <= 0) return "Airing now";
  const days = Math.floor(diff / 86_400);
  const hours = Math.floor((diff % 86_400) / 3_600);
  const minutes = Math.floor((diff % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

export function formatTimeAgo(timestamp: number, nowSeconds?: number): string {
  const diff = (nowSeconds ?? Math.floor(Date.now() / 1000)) - timestamp;
  if (diff < 60) return "just now";
  if (diff < 3_600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3_600)}h ago`;
  return `${Math.floor(diff / 86_400)}d ago`;
}

export function formatAirDate(airingAt: number): string {
  return new Date(airingAt * 1000).toLocaleDateString("en", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** AniList ends some synopses with a line such as "(Source: Crunchyroll)". */
export function withoutSource(description: string): string {
  return description.replace(/\s*\(Source:[^)]*\)\s*$/, "").trim();
}

// The next episode has aired since this data was read, so episodesCount is too low.
export function hasOutdatedEpisodes(anime: AnimeCard): boolean {
  return (
    anime.status === "RELEASING" &&
    anime.nextAiringEpisode !== null &&
    anime.nextAiringEpisode.airingAt * 1000 <= Date.now()
  );
}

export type CurrentAnimeSeason = {
  season: AnimeSeason;
  year: number;
  label: string;
};

export function currentAnimeSeason(now = new Date()): CurrentAnimeSeason {
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear();
  const season: AnimeSeason =
    month <= 2 ? "WINTER" : month <= 5 ? "SPRING" : month <= 8 ? "SUMMER" : "FALL";
  const seasonName = SEASON_LABELS.get(season) ?? season;
  return { season, year, label: `${seasonName} ${year}` };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\u00a0/g, " ");
}

export function cleanAniListDescription(raw: string | null | undefined): string {
  if (!raw) return "";
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(withBreaks)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
