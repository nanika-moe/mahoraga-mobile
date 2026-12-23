import type { AudioTrack } from "./history";

const LANGUAGES: Record<AudioTrack, RegExp> = {
  sub: /^(?:ja|jpn|japanese)(?:[-_\s(]|$)/i,
  dub: /^(?:en|eng|english)(?:[-_\s(]|$)/i,
};

/** True for a language code ("jpn") or name ("Japanese") that fits the wanted audio. */
export function isAudioLanguage(value: string | null | undefined, audio: AudioTrack): boolean {
  return !!value && LANGUAGES[audio].test(value);
}
