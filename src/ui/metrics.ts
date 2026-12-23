import { useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePlayer } from "@/player/player-context";

/** Height of the mini player. It draws nothing while no episode is loaded. */
export const MINI_PLAYER_HEIGHT = 60;
export const isAndroid = Platform.OS === "android";
export const NAV_HEIGHT = isAndroid ? 56 : 48;
export const TAB_BAR_HEIGHT = isAndroid ? 64 : 50;
/** The bar with the Play button, which replaces the tab bar on a series. */
export const DOCK_HEIGHT = 68;

export function useNavHeight(): number {
  return useSafeAreaInsets().top + NAV_HEIGHT;
}

/** Space below scroll content, so that the bottom bar and the mini player never cover it. */
export function useBottomSpace(bar = TAB_BAR_HEIGHT): number {
  const { bottom } = useSafeAreaInsets();
  const { current } = usePlayer();
  return bottom + bar + (current ? MINI_PLAYER_HEIGHT : 0) + 24;
}

/** The window width, held while the player covers the app, because its full screen rotates it. */
export function useStableWidth(): number {
  const { width } = useWindowDimensions();
  const { expanded } = usePlayer();
  const [stable, setStable] = useState(width);
  if (!expanded && stable !== width) setStable(width);
  return stable;
}

/** The number of equal columns, as CSS `repeat(auto-fill, minmax(min, 1fr))` counts them. */
export function columnsFor(width: number, min: number, gap: number): number {
  return Math.max(1, Math.floor((width - 32 + gap) / (min + gap)));
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size),
  );
}
