import { type AudioTrack as PlayerAudioTrack, useVideoPlayer, type VideoPlayer } from "expo-video";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { AnimeDetail } from "@/lib/anime";
import { isAudioLanguage } from "@/lib/audio-language";
import {
  type AudioTrack,
  readResumeSeconds,
  readSubtitlePref,
  type SubtitlePref,
  writeSubtitlePref,
} from "@/lib/history";
import { markEpisodeFinished, markEpisodeStarted, saveProgress } from "@/lib/history-store";
import { updateSettings, useSettings } from "@/lib/settings";
import {
  combineSkipSegments,
  extractProviderSegments,
  resolveEpisodeSkipSegments,
  type SkipSegment,
} from "@/lib/skip";
import {
  fetchCues,
  fetchStream,
  pickSubtitleTrack,
  SOURCE_ORDER,
  type SourceId,
  type Stream,
} from "@/lib/streams";
import type { VttCue } from "@/lib/vtt";

export const PLAYBACK_RATES: readonly number[] = [1, 1.25, 1.5, 2];

// A source that shows no picture in this time is stuck, and the next one takes over.
const STARTUP_TIMEOUT_MS = 15_000;
const SLOW_SOURCE_MS = 5_000;
const BUFFER_SPINNER_DELAY_MS = 400;
const SAVE_EVERY_SECONDS = 5;

export type Episode = { anime: AnimeDetail; episode: number };

export type Playback = {
  player: VideoPlayer;
  status: "loading" | "ready" | "error";
  buffering: boolean;
  error: string | null;
  /** The source that plays or is being tried now. */
  source: SourceId;
  /** 1-based position of the current source in this attempt. */
  sourceIndex: number;
  /** Total sources in this attempt (4 in Auto, 1 when chosen). */
  sourceTotal: number;
  /** True after 5 s on one source when another source is still available. */
  slowSource: boolean;
  tryNextSource: () => void;
  /** Null is Auto. */
  pickedSource: SourceId | null;
  pickSource: (source: SourceId | null) => void;
  audio: AudioTrack;
  setAudio: (audio: AudioTrack) => void;
  /** Heights the stream offers, best first. */
  qualities: number[];
  quality: number | null;
  setQuality: (height: number | null) => void;
  rate: number;
  setRate: (rate: number) => void;
  subtitles: Stream["subtitles"];
  subtitleId: string | null;
  setSubtitle: (id: string | null) => void;
  cues: VttCue[];
  subtitlesFailed: boolean;
  retrySubtitles: () => void;
  segments: SkipSegment[];
  seek: (seconds: number) => void;
  /** Pauses for the user, so that a new source or audio does not start by itself. */
  pause: () => void;
  finish: () => void;
  retry: () => void;
  saveNow: () => void;
};

type Loaded = { key: string; stream: Stream };

function setPlayerTime(player: VideoPlayer, seconds: number): void {
  player.currentTime = seconds;
}

/** On iOS a new rate also starts the player, so a paused video needs a second pause. */
function setPlayerRate(player: VideoPlayer, rate: number): void {
  if (player.playbackRate === rate) return;
  const paused = !player.playing;
  player.playbackRate = rate;
  if (paused) player.pause();
}

/** A playlist can hold many languages, and the system would pick the language of the phone. */
function setPlayerAudio(player: VideoPlayer, audio: AudioTrack): void {
  const fits = ({ language, label, name }: PlayerAudioTrack) =>
    [language, name, label].some((value) => isAudioLanguage(value, audio));
  if (player.audioTrack && fits(player.audioTrack)) return;
  const track = player.availableAudioTracks.find(fits);
  if (track) player.audioTrack = track;
}

function setPlayerMaxResolution(player: VideoPlayer, height: number | null): void {
  player.maxResolution = height === null ? null : { width: height * 4, height };
}

export function usePlayback(current: Episode | null, onEnded: () => boolean): Playback {
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.25;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
    p.audioMixingMode = "doNotMix";
    p.preservesPitch = true;
    p.keepScreenOnWhilePlaying = false;
  });

  const { audio } = useSettings();
  const [status, setStatus] = useState<Playback["status"]>("loading");
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<SourceId>(SOURCE_ORDER[0]);
  const [sourceIndex, setSourceIndex] = useState(1);
  const [slowSource, setSlowSource] = useState(false);
  const [picked, setPicked] = useState<{ animeId: number | null; source: SourceId | null }>();
  const [attempt, setAttempt] = useState(0);
  const [subtitleAttempt, setSubtitleAttempt] = useState(0);
  const [qualities, setQualities] = useState<number[]>([]);
  const [quality, setQualityState] = useState<number | null>(null);
  const [rate, setRateState] = useState(1);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [subtitlePrefs, setSubtitlePrefs] = useState<{ audio: AudioTrack; pref: SubtitlePref }>(
    () => ({ audio, pref: readSubtitlePref(audio) }),
  );
  const [cueState, setCueState] = useState<{
    url: string;
    attempt: number;
    cues: VttCue[];
    failed: boolean;
  }>();
  const [external, setExternal] = useState<{ key: string; segments: SkipSegment[] }>();
  const [duration, setDuration] = useState(0);

  const animeId = current?.anime.id ?? null;
  const idMal = current?.anime.idMal ?? null;
  const episode = current?.episode ?? 0;
  // A choice for one anime says nothing about the next one.
  const pickedSource = picked?.animeId === animeId ? picked.source : null;
  const sourceTotal = pickedSource === null ? SOURCE_ORDER.length : 1;
  const episodeKey = `${animeId}:${episode}`;
  const streamKey = `${episodeKey}:${audio}`;
  const subtitlePref =
    subtitlePrefs.audio === audio ? subtitlePrefs.pref : readSubtitlePref(audio);

  // The position to start from: a saved one, or the present one after a change of source or audio.
  const startAt = useRef({ key: "", seconds: 0 });
  const lastSaved = useRef(0);
  // The episode that the player holds now. Between two episodes it still reports the old position.
  const heldKey = useRef<string | null>(null);
  const startedKey = useRef<string | null>(null);
  const finishedKey = useRef<string | null>(null);
  const wantPlay = useRef(true);
  const pausedAt = useRef(0);
  const skipSourceRef = useRef<(() => void) | null>(null);

  const readPosition = () => {
    if (startAt.current.key !== episodeKey && animeId !== null) {
      startAt.current = { key: episodeKey, seconds: readResumeSeconds(animeId, episode) };
    }
    return startAt.current.seconds;
  };

  const markStarted = () => {
    if (!current || startedKey.current === episodeKey) return;
    startedKey.current = episodeKey;
    markEpisodeStarted(current.anime, current.episode);
  };

  const saveCurrent = (syncNow: boolean) => {
    if (
      animeId === null ||
      heldKey.current !== episodeKey ||
      startedKey.current !== episodeKey ||
      finishedKey.current === episodeKey ||
      player.duration <= 0
    ) {
      return;
    }
    lastSaved.current = player.currentTime;
    saveProgress(animeId, episode, player.currentTime, player.duration, syncNow);
  };

  const finishCurrent = () => {
    if (animeId === null || heldKey.current !== episodeKey || finishedKey.current === episodeKey) {
      return;
    }
    markStarted();
    finishedKey.current = episodeKey;
    markEpisodeFinished(animeId, episode);
    const advanced = onEnded();
    if (!advanced) {
      player.pause();
      if (player.duration > 0) setPlayerTime(player, player.duration);
    }
  };

  const onReady = useEffectEvent(() => {
    const seconds = startAt.current.seconds;
    if (seconds > 0) setPlayerTime(player, seconds);
    lastSaved.current = seconds;
    setPlayerRate(player, rate);
    setPlayerMaxResolution(player, quality);
    setPlayerAudio(player, audio);
    heldKey.current = episodeKey;
    setDuration(player.duration);
    setBuffering(false);
    setStatus("ready");
    if (wantPlay.current) {
      markStarted();
      player.play();
    }
  });

  const onPlayToEnd = useEffectEvent(() => finishCurrent());

  const nowPlaying = useEffectEvent(() => ({
    title: current ? `Episode ${current.episode}` : "",
    artist: current?.anime.title ?? "",
    artwork: current?.anime.poster,
  }));
  const startPosition = useEffectEvent(readPosition);

  useEffect(() => {
    startedKey.current = null;
    finishedKey.current = null;
    wantPlay.current = true;
    if (animeId === null) {
      heldKey.current = null;
      void player.replaceAsync(null);
    }
  }, [animeId, episode, player]);

  useEffect(() => {
    if (animeId === null) return;
    const abort = new AbortController();
    const { signal } = abort;
    const order = pickedSource === null ? SOURCE_ORDER : [pickedSource];
    let index = -1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    let bufferTimer: ReturnType<typeof setTimeout> | undefined;
    let attemptAbort: AbortController | null = null;
    let playing = false;
    let attached = false;

    if (heldKey.current === episodeKey) {
      startAt.current = { key: episodeKey, seconds: player.currentTime };
    }
    startPosition();
    heldKey.current = null;
    player.pause();
    setStatus("loading");
    setBuffering(false);
    setSlowSource(false);
    setError(null);
    setQualities([]);
    setDuration(0);

    const clearTimers = () => {
      clearTimeout(timer);
      clearTimeout(slowTimer);
      clearTimeout(bufferTimer);
    };

    const fail = () => {
      clearTimers();
      attemptAbort?.abort();
      attemptAbort = null;
      attached = false;
      heldKey.current = null;
      setBuffering(false);
      setSlowSource(false);
      if (playing) {
        startAt.current.seconds = Math.max(startAt.current.seconds, player.currentTime);
      }
      playing = false;
      void next();
    };

    skipSourceRef.current = () => {
      if (signal.aborted || playing || index + 1 >= order.length) return;
      fail();
    };

    const next = async (): Promise<void> => {
      index += 1;
      const candidate = order[index];
      if (candidate === undefined) {
        setStatus("error");
        setSlowSource(false);
        setError(
          pickedSource === null
            ? `Episode ${episode} did not load from any source.`
            : "This source did not load. Choose another source.",
        );
        return;
      }
      setStatus("loading");
      setSource(candidate);
      setSourceIndex(index + 1);
      setSlowSource(false);
      const turn = index;
      const currentAbort = new AbortController();
      attemptAbort = currentAbort;
      const onOuterAbort = () => currentAbort.abort();
      signal.addEventListener("abort", onOuterAbort, { once: true });

      if (index + 1 < order.length) {
        slowTimer = setTimeout(() => {
          if (!currentAbort.signal.aborted && turn === index && !playing) {
            setSlowSource(true);
          }
        }, SLOW_SOURCE_MS);
      }

      try {
        const stream = await fetchStream(candidate, {
          anilistId: animeId,
          idMal,
          episode,
          audio,
          signal: currentAbort.signal,
        });
        if (currentAbort.signal.aborted || signal.aborted || turn !== index) return;
        setLoaded({ key: `${animeId}:${episode}:${audio}`, stream });
        timer = setTimeout(fail, STARTUP_TIMEOUT_MS);
        await player.replaceAsync({
          uri: stream.playlistUrl,
          headers: stream.headers,
          contentType: "hls",
          metadata: nowPlaying(),
        });
        if (currentAbort.signal.aborted || signal.aborted || turn !== index) return;
        attached = true;
        if (player.status === "readyToPlay") ready();
        else if (player.status === "error") fail();
      } catch {
        if (!currentAbort.signal.aborted && !signal.aborted && turn === index) fail();
      } finally {
        signal.removeEventListener("abort", onOuterAbort);
      }
    };

    const ready = () => {
      if (playing || !attached) return;
      playing = true;
      clearTimers();
      setSlowSource(false);
      onReady();
    };

    const subscriptions = [
      player.addListener("statusChange", ({ status: state }) => {
        if (!attached) return;
        if (!playing) {
          if (state === "readyToPlay") ready();
          else if (state === "error") fail();
          return;
        }
        if (state === "loading") {
          clearTimeout(bufferTimer);
          bufferTimer = setTimeout(() => {
            if (!signal.aborted && attached && playing) setBuffering(true);
          }, BUFFER_SPINNER_DELAY_MS);
        } else if (state === "readyToPlay") {
          clearTimeout(bufferTimer);
          setBuffering(false);
        } else if (state === "error") {
          // The player can report the stop just before the error that caused it.
          if (Date.now() - pausedAt.current < 500) wantPlay.current = true;
          fail();
        }
      }),
      player.addListener("sourceLoad", ({ availableVideoTracks, duration: seconds }) => {
        const heights = availableVideoTracks.map((track) => track.size.height);
        setQualities([...new Set(heights)].filter((h) => h > 0).sort((a, b) => b - a));
        if (seconds > 0) setDuration(seconds);
      }),
      // The track list can arrive after "readyToPlay".
      player.addListener("availableAudioTracksChange", () => {
        if (attached) setPlayerAudio(player, audio);
      }),
    ];

    void next();
    return () => {
      skipSourceRef.current = null;
      abort.abort();
      attemptAbort?.abort();
      clearTimers();
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [animeId, idMal, episode, episodeKey, audio, pickedSource, attempt, player]);

  const onTimeUpdate = useEffectEvent((currentTime: number) => {
    if (heldKey.current !== episodeKey) return;
    if (player.playing && player.duration > 0 && currentTime < player.duration - 2) {
      finishedKey.current = null;
    }
    if (Math.abs(currentTime - lastSaved.current) >= SAVE_EVERY_SECONDS) saveCurrent(false);
  });

  const onPlayingChange = useEffectEvent((isPlaying: boolean) => {
    if (heldKey.current !== episodeKey) return;
    if (isPlaying) {
      wantPlay.current = true;
      markStarted();
      return;
    }
    // A stall or a broken source also stops the picture. This is a pause from the lock screen.
    if (player.status === "readyToPlay") {
      wantPlay.current = false;
      pausedAt.current = Date.now();
    }
    saveCurrent(true);
  });

  useEffect(() => {
    const subscriptions = [
      player.addListener("timeUpdate", ({ currentTime }) => onTimeUpdate(currentTime)),
      player.addListener("playingChange", ({ isPlaying }) => onPlayingChange(isPlaying)),
      player.addListener("playToEnd", () => onPlayToEnd()),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player]);

  const stream = loaded?.key === streamKey ? loaded.stream : null;
  const subtitles = stream?.subtitles ?? [];
  const track = subtitlePref.enabled ? pickSubtitleTrack(subtitles, subtitlePref.trackId) : null;

  const trackUrl = track?.url ?? null;
  const loadCues = useEffectEvent((signal: AbortSignal) => (track ? fetchCues(track, signal) : null));
  useEffect(() => {
    if (!trackUrl) return;
    const abort = new AbortController();
    loadCues(abort.signal)
      ?.then((cues) => {
        if (!abort.signal.aborted) {
          setCueState({ url: trackUrl, attempt: subtitleAttempt, cues, failed: false });
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setCueState({ url: trackUrl, attempt: subtitleAttempt, cues: [], failed: true });
        }
      });
    return () => abort.abort();
  }, [trackUrl, subtitleAttempt]);
  const cues =
    cueState && cueState.url === trackUrl && cueState.attempt === subtitleAttempt ? cueState : null;

  const provider = extractProviderSegments(stream ?? undefined);
  const hasProviderIntro = provider.some((s) => s.type === "intro");
  const hasProviderOutro = provider.some((s) => s.type === "outro");
  useEffect(() => {
    if (animeId === null || duration <= 0) return;
    const abort = new AbortController();
    void resolveEpisodeSkipSegments({
      anilistId: animeId,
      malId: idMal,
      episode,
      episodeLength: duration,
      hasProviderIntro,
      hasProviderOutro,
      signal: abort.signal,
    }).then((segments) => {
      if (!abort.signal.aborted) setExternal({ key: `${animeId}:${episode}`, segments });
    });
    return () => abort.abort();
  }, [animeId, idMal, episode, duration, hasProviderIntro, hasProviderOutro]);

  const segments =
    duration > 0
      ? combineSkipSegments({
          provider,
          external: external?.key === episodeKey ? external.segments : [],
          duration,
        })
      : [];

  const keepPosition = () => {
    if (status === "ready") startAt.current = { key: episodeKey, seconds: player.currentTime };
  };

  return {
    player,
    status,
    buffering,
    error,
    source,
    sourceIndex,
    sourceTotal,
    slowSource,
    tryNextSource: () => skipSourceRef.current?.(),
    pickedSource,
    pickSource: (next) => {
      keepPosition();
      setPicked({ animeId, source: next });
    },
    audio,
    setAudio: (next) => {
      if (next === audio) return;
      keepPosition();
      updateSettings({ audio: next });
    },
    qualities,
    quality,
    setQuality: (height) => {
      setQualityState(height);
      setPlayerMaxResolution(player, height);
    },
    rate,
    setRate: (next) => {
      setRateState(next);
      setPlayerRate(player, next);
    },
    subtitles,
    subtitleId: track?.id ?? null,
    setSubtitle: (id) => {
      const pref = { enabled: id !== null, trackId: id ?? subtitlePref.trackId };
      writeSubtitlePref(audio, pref);
      setSubtitlePrefs({ audio, pref });
    },
    cues: cues?.cues ?? [],
    subtitlesFailed: cues?.failed ?? false,
    retrySubtitles: () => setSubtitleAttempt((n) => n + 1),
    segments,
    seek: (seconds) => {
      const end = player.duration > 0 ? player.duration - 1 : seconds;
      const clamped = Math.min(end, Math.max(0, seconds));
      if (player.duration > 0 && clamped < player.duration - 2) {
        finishedKey.current = null;
      }
      setPlayerTime(player, clamped);
    },
    pause: () => {
      wantPlay.current = false;
      player.pause();
    },
    finish: finishCurrent,
    retry: () => {
      keepPosition();
      setAttempt((n) => n + 1);
    },
    saveNow: () => saveCurrent(true),
  };
}
