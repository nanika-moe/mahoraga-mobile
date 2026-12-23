import { apiFetch } from "./api";

const CACHE_PREFIX = "mahoraga_cache:";

type CacheEnvelope<T> = {
  value: T;
  storedAt: number;
};

export type CachedResult<T> = {
  data: T;
  cached: boolean;
};

function storageKey(key: string): string {
  return CACHE_PREFIX + key;
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isFresh(envelope: CacheEnvelope<unknown>, ttlMs: number): boolean {
  return Date.now() - envelope.storedAt < ttlMs;
}

/** The stored value, also when it is too old. Data that is broken is removed. */
function readStored<T>(key: string): CacheEnvelope<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(storageKey(key));
    if (!raw) return null;
    // SAFETY: only writeCache writes under CACHE_PREFIX with { value: T, storedAt: number }.
    const envelope = JSON.parse(raw) as CacheEnvelope<T>;
    if (envelope && Number.isFinite(envelope.storedAt)) return envelope;
    store.removeItem(storageKey(key));
  } catch {
    // Data that cannot be read is not used.
  }
  return null;
}

export function readCache<T>(key: string, ttlMs: number): T | null {
  const envelope = readStored<T>(key);
  return envelope && isFresh(envelope, ttlMs) ? envelope.value : null;
}

export function writeCache<T>(key: string, value: T): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(storageKey(key), JSON.stringify({ value, storedAt: Date.now() }));
  } catch {
    // Quota exceeded or storage disabled — caching stays best effort.
  }
}

export async function fetchWithCache<T>(
  path: string,
  key: string,
  ttlMs: number,
  options?: {
    refresh?: boolean;
  },
): Promise<CachedResult<T>> {
  const refresh = options?.refresh === true;

  let expired: { value: T } | null = null;
  if (!refresh) {
    const stored = readStored<T>(key);
    if (stored) {
      if (isFresh(stored, ttlMs)) return { data: stored.value, cached: true };
      expired = { value: stored.value };
    }
  }

  const requestPath = refresh ? `${path}${path.includes("?") ? "&" : "?"}refresh=1` : path;
  let res: Response;
  try {
    res = await apiFetch(requestPath);
  } catch (error) {
    // Only a failed connection uses old data. A refresh must report that it failed.
    if (expired) return { data: expired.value, cached: true };
    throw error;
  }
  if (!res.ok) throw new Error(`${res.status} for ${path}`);

  // SAFETY: every internal /api route returns JSON matching the caller's response contract.
  const data = (await res.json()) as T;
  writeCache(key, data);
  return { data, cached: false };
}
