import { useSyncExternalStore } from "react";
import {
  type AudioTrack,
  readAudioPref,
  readAutoSkipPreference,
  writeAudioPref,
  writeAutoSkipPreference,
} from "./history";
import { readSubtitleStyle, type SubtitleStyle, writeSubtitleStyle } from "./subtitle-style";

const AUTO_NEXT_KEY = "mahoraga:autonext";
const FILL_KEY = "mahoraga:fill";

export type Settings = {
  audio: AudioTrack;
  /** Skips intros and outros automatically. */
  autoSkip: boolean;
  /** Plays the next episode automatically. */
  autoNext: boolean;
  /** Fills the screen in full screen, and cuts the edges of the picture. */
  fill: boolean;
  subtitleStyle: SubtitleStyle;
};

const listeners = new Set<() => void>();
let settings: Settings | null = null;

export function getSettings(): Settings {
  settings ??= {
    audio: readAudioPref(),
    autoSkip: readAutoSkipPreference(),
    autoNext: localStorage.getItem(AUTO_NEXT_KEY) !== "0",
    fill: localStorage.getItem(FILL_KEY) === "1",
    subtitleStyle: readSubtitleStyle(),
  };
  return settings;
}

/** Saves the change. The player and the You screen both see it immediately. */
export function updateSettings(change: Partial<Settings>): void {
  settings = { ...getSettings(), ...change };
  if (change.audio) writeAudioPref(change.audio);
  if (change.autoSkip !== undefined) writeAutoSkipPreference(change.autoSkip);
  if (change.autoNext !== undefined) {
    localStorage.setItem(AUTO_NEXT_KEY, change.autoNext ? "1" : "0");
  }
  if (change.fill !== undefined) localStorage.setItem(FILL_KEY, change.fill ? "1" : "0");
  if (change.subtitleStyle) writeSubtitleStyle(change.subtitleStyle);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}
