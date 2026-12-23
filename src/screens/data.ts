import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
  type AnimeCard,
  type AnimeDetail,
  type AnimeListResult,
  hasOutdatedEpisodes,
  type HomeFeed,
} from "@/lib/anime";
import { auth } from "@/lib/auth";
import { fetchWithCache } from "@/lib/client-cache";

const HOME_TTL_MS = 30 * 60 * 1000;
const LIST_TTL_MS = 30 * 60 * 1000;
const SEARCH_TTL_MS = 60 * 60 * 1000;
const ANIME_TTL_MS = 60 * 60 * 1000;

/** The server counts the planned episodes of an anime that is not out yet as available. */
function onlyAired<T extends AnimeCard>(anime: T): T {
  return anime.status === "NOT_YET_RELEASED" ? { ...anime, episodesCount: 0 } : anime;
}

function onlyAiredDetail(anime: AnimeDetail): AnimeDetail {
  return {
    ...onlyAired(anime),
    relations: anime.relations.map(onlyAired),
    recommendations: anime.recommendations.map(onlyAired),
  };
}

/** Loads by one string key. An answer for an old key, or an old request, is ignored. */
function useResource<T>(load: (key: string, refresh: boolean) => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data: T | null; error: Error | null }>({
    key,
    data: null,
    error: null,
  });
  const run = useRef(0);

  const request = (refresh: boolean): Promise<boolean> => {
    const id = ++run.current;
    return load(key, refresh).then(
      (data) => {
        if (id === run.current) setState({ key, data, error: null });
        return true;
      },
      (error: Error) => {
        if (id === run.current) {
          setState((prev) => ({ key, data: prev.key === key ? prev.data : null, error }));
        }
        return false;
      },
    );
  };
  const requestForKey = useEffectEvent(() => void request(false));

  useEffect(() => {
    requestForKey();
    return () => {
      run.current++;
    };
  }, [key]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    /** Resolves to false when the request fails. The old data stays. */
    reload: request,
    retry: () => {
      setState({ key, data: null, error: null });
      void request(false);
    },
  };
}

async function loadHome(_key: string, refresh: boolean): Promise<HomeFeed> {
  const { data } = await fetchWithCache<HomeFeed>("/api/home", "home:v2", HOME_TTL_MS, { refresh });
  return {
    ...data,
    featured: data.featured && onlyAired(data.featured),
    trending: data.trending.map(onlyAired),
    latest: data.latest?.map(onlyAired),
    season: data.season.map(onlyAired),
    airing: data.airing.map(onlyAired),
    popular: data.popular.map(onlyAired),
    topRated: data.topRated.map(onlyAired),
  };
}

export function useHome() {
  const home = useResource(loadHome, "home");
  useAppActive(() => void home.reload(false));
  return home;
}

let knownAnime: ReadonlyMap<string, AnimeDetail> = new Map();
const knownListeners = new Set<() => void>();

function recordKnownAnime(detail: AnimeDetail): void {
  const prev = knownAnime.get(detail.slug);
  if (
    prev &&
    prev.episodesCount === detail.episodesCount &&
    prev.status === detail.status &&
    prev.nextAiringEpisode?.episode === detail.nextAiringEpisode?.episode &&
    prev.nextAiringEpisode?.airingAt === detail.nextAiringEpisode?.airingAt
  ) {
    return;
  }
  const next = new Map(knownAnime);
  next.set(detail.slug, detail);
  knownAnime = next;
  for (const listener of knownListeners) listener();
}

function subscribeKnownAnime(listener: () => void): () => void {
  knownListeners.add(listener);
  return () => knownListeners.delete(listener);
}

/** Anime details already loaded during this visit, keyed by slug. */
export function useKnownAnime(): ReadonlyMap<string, AnimeDetail> {
  return useSyncExternalStore(subscribeKnownAnime, () => knownAnime);
}

/** Reads the details again when an episode has aired since they were stored. */
export async function loadAnime(slug: string, refresh = false): Promise<AnimeDetail> {
  const get = (force: boolean) =>
    fetchWithCache<AnimeDetail>(
      `/api/anime/${encodeURIComponent(slug)}`,
      `anime:${slug}`,
      ANIME_TTL_MS,
      { refresh: force },
    );
  const { data } = await get(refresh);
  if (refresh || !hasOutdatedEpisodes(data)) {
    const detail = onlyAiredDetail(data);
    recordKnownAnime(detail);
    return detail;
  }
  return get(true).then(
    (fresh) => {
      const detail = onlyAiredDetail(fresh.data);
      recordKnownAnime(detail);
      return detail;
    },
    () => {
      const detail = onlyAiredDetail(data);
      recordKnownAnime(detail);
      return detail;
    },
  );
}

export function useAnime(slug: string) {
  return useResource(loadAnime, slug);
}

export type PageSource = { kind: "list" | "search"; value: string };

async function loadPage({ kind, value }: PageSource, page: number): Promise<AnimeListResult> {
  const query = encodeURIComponent(value);
  const result =
    kind === "list"
      ? await fetchWithCache<AnimeListResult>(
          `/api/list?category=${query}&page=${page}`,
          `list:${value.toLowerCase()}:p${page}`,
          LIST_TTL_MS,
        )
      : await fetchWithCache<AnimeListResult>(
          `/api/search?q=${query}&page=${page}`,
          `search:${value.toLowerCase()}:p${page}`,
          SEARCH_TTL_MS,
        );
  return { ...result.data, results: result.data.results.map(onlyAired) };
}

type Pages = {
  key: string;
  items: AnimeCard[];
  page: number;
  hasNextPage: boolean;
  status: "loading" | "ready" | "error";
};

const emptyPages = (key: string): Pages => ({
  key,
  items: [],
  page: 0,
  hasNextPage: true,
  status: "loading",
});

/** An endless list. An empty `value` loads nothing. */
export function usePages(source: PageSource) {
  const key = `${source.kind}:${source.value}`;
  const [state, setState] = useState(() => emptyPages(key));
  const run = useRef(0);

  const request = (from: Pages) => {
    const id = ++run.current;
    const page = from.page + 1;
    setState({ ...from, status: "loading" });
    loadPage(source, page).then(
      (result) => {
        if (id !== run.current) return;
        // The order can move between two requests, so a page can repeat an anime.
        const known = new Set(from.items.map((item) => item.id));
        setState({
          key,
          items: [...from.items, ...result.results.filter((item) => !known.has(item.id))],
          page,
          hasNextPage: result.hasNextPage && result.results.length > 0,
          status: "ready",
        });
      },
      () => {
        if (id === run.current) setState({ ...from, status: "error" });
      },
    );
  };
  const requestFirst = useEffectEvent(() => {
    if (source.value) request(emptyPages(key));
  });

  useEffect(() => {
    requestFirst();
    return () => {
      run.current++;
    };
  }, [key]);

  const pages = state.key === key ? state : emptyPages(key);
  return {
    ...pages,
    loadMore: () => {
      if (pages.status === "ready" && pages.hasNextPage) request(pages);
    },
    retry: () => request(pages),
  };
}

export function useAppActive(onActive: () => void): void {
  const run = useEffectEvent(onActive);
  useEffect(() => {
    let last = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && last === "background") run();
      if (next !== "inactive") last = next;
    });
    return () => subscription.remove();
  }, []);
}

const readClock = () => Math.floor(Date.now() / 1000);
let clock = readClock();
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | undefined;

function tick(): void {
  clock = readClock();
  for (const listener of clockListeners) listener();
}

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (clockListeners.size === 1) {
    clockTimer = setInterval(tick, 30_000);
    tick();
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0) clearInterval(clockTimer);
  };
}

/** The time in seconds, for countdowns. It moves every 30 seconds. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, () => clock);
}

/** `pending` is true only before the first answer. */
export function useUser(): { userId: string | null; profile: Profile | null; pending: boolean } {
  const { data, isPending } = auth.useSession();
  return {
    userId: data?.user.id ?? null,
    profile: data?.user ?? null,
    pending: isPending && !data,
  };
}

export type Profile = { name: string; email: string; image?: string | null };
