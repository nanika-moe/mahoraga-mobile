import { Image } from "expo-image";
import { createContext, type ReactNode, useContext, useEffect, useSyncExternalStore } from "react";
import type { CSSTransitionProperties } from "react-native-reanimated";
import { hueFromBlurhash, oklch, type PosterHue } from "@/lib/poster-hue";
import { colors } from "./theme";

export type Palette = {
  bg: string;
  bg2: string;
  bg3: string;
  raised: string;
  /** The colour behind the title of an anime. It fades into `bg`. */
  wash: string;
  accent: string;
  onAccent: string;
  /** For the position in a video. */
  progress: string;
};

const BASE: Palette = {
  bg: colors.bg,
  bg2: colors.bg2,
  bg3: colors.bg3,
  raised: colors.raised,
  wash: colors.bg,
  accent: "#fff",
  onAccent: colors.bg,
  progress: colors.progress,
};

/** Each step keeps the lightness of the base colour, so text stays as easy to read. */
function paletteFor({ hue, chroma }: PosterHue): Palette {
  const strength = Math.min(1, Math.max(0.55, chroma / 0.12));
  const accent = oklch(0.76, 0.16 * strength, hue);
  return {
    bg: oklch(0.19, 0.026 * strength, hue),
    bg2: oklch(0.222, 0.032 * strength, hue),
    bg3: oklch(0.258, 0.038 * strength, hue),
    raised: oklch(0.298, 0.044 * strength, hue),
    wash: oklch(0.3, 0.085 * strength, hue),
    accent,
    onAccent: oklch(0.2, 0.03, hue),
    progress: accent,
  };
}

const ENABLED_KEY = "mahoraga:adaptive-colors";
const HUES_KEY = "mahoraga:poster-hues";
const MAX_HUES = 300;

const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

let enabled = localStorage.getItem(ENABLED_KEY) !== "0";

export function setAdaptiveColors(on: boolean): void {
  enabled = on;
  localStorage.setItem(ENABLED_KEY, on ? "1" : "0");
  notify();
}

export function useAdaptiveColors(): boolean {
  return useSyncExternalStore(subscribe, () => enabled);
}

function readHues(): Map<string, PosterHue | null> {
  try {
    return new Map(JSON.parse(localStorage.getItem(HUES_KEY) ?? "[]"));
  } catch {
    return new Map();
  }
}

// Saved, so that a page opens in its own colour the next time.
const hues = readHues();
const palettes = new Map<string, Palette>();
const loading = new Set<string>();

async function loadHue(poster: string): Promise<void> {
  if (hues.has(poster) || loading.has(poster)) return;
  loading.add(poster);
  try {
    const image = await Image.loadAsync(poster, { maxWidth: 64 });
    const hash = await Image.generateBlurhashAsync(image, [9, 9]);
    if (!hash) return;
    hues.set(poster, hueFromBlurhash(hash));
    for (const oldest of hues.keys()) {
      if (hues.size <= MAX_HUES) break;
      hues.delete(oldest);
    }
    localStorage.setItem(HUES_KEY, JSON.stringify([...hues]));
    notify();
  } catch {
    // The page keeps the normal colours. The next visit tries again.
  } finally {
    loading.delete(poster);
  }
}

function paletteOf(poster: string): Palette {
  const hue = hues.get(poster);
  if (!hue) return BASE;
  const known = palettes.get(poster) ?? paletteFor(hue);
  palettes.set(poster, known);
  return known;
}

/** The colours for one anime. They are the normal colours until its poster is known. */
export function useAnimePalette(poster: string | undefined): Palette {
  const on = useAdaptiveColors();
  useEffect(() => {
    if (on && poster) void loadHue(poster);
  }, [on, poster]);
  return useSyncExternalStore(subscribe, () => (enabled && poster ? paletteOf(poster) : BASE));
}

const PaletteContext = createContext<Palette>(BASE);

export function usePalette(): Palette {
  return useContext(PaletteContext);
}

/** Gives everything inside it the colours of one anime. */
export function AnimeTheme({ poster, children }: { poster: string; children: ReactNode }) {
  return <PaletteContext value={useAnimePalette(poster)}>{children}</PaletteContext>;
}

export const TINT_MS = 420;

/** For large surfaces, so that a new colour does not flash. */
export const TINT: CSSTransitionProperties = {
  transitionProperty: "backgroundColor",
  transitionDuration: `${TINT_MS}ms`,
  transitionTimingFunction: "linear",
};
