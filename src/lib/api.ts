import { authCookie } from "./auth";

/** The Mahoraga server. Set EXPO_PUBLIC_API_URL to a local server or to the live site. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://mahoraga.nanika.moe").replace(
  /\/+$/,
  "",
);

/** A signal that aborts after `ms`, or when `parent` aborts. */
export function timeoutSignal(ms: number, parent?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, ms);
  if (parent?.aborted) abort();
  parent?.addEventListener("abort", abort, { once: true });
  controller.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  return controller.signal;
}

/** `path` starts with "/api/". The session cookie goes only to our own server. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const cookie = await authCookie();
  if (cookie) headers.set("cookie", cookie);
  return fetch(API_URL + path, { ...init, headers, credentials: "omit" });
}
