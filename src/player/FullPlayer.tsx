import * as Haptics from "expo-haptics";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { LinearGradient } from "expo-linear-gradient";
import * as ScreenOrientation from "expo-screen-orientation";
import { VideoView } from "expo-video";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AnimeDetail } from "@/lib/anime";
import { getSettings, updateSettings, useSettings } from "@/lib/settings";
import { getSkipSegmentLabel, type SkipSegment } from "@/lib/skip";
import { formatSubtitleNames, SOURCE_ORDER, sourceName } from "@/lib/streams";
import { useOpenSeries } from "@/screens/routes";
import { usePalette } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { EpisodeList } from "./EpisodeList";
import { formatTime } from "./format";
import { Icon } from "./icons";
import { CARD_SPACE, type Option, OptionSheet } from "./OptionSheet";
import { usePlaybackContext, usePlayer } from "./player-context";
import { SeekBar } from "./SeekBar";
import { StyleControls } from "./StyleControls";
import { Subtitles } from "./Subtitles";
import { SwapIcon, Tap } from "./Tap";
import { PLAYBACK_RATES } from "./use-playback";
import { usePlayerTime } from "./use-player-time";

type Menu = "settings" | "audio" | "source" | "quality" | "speed" | "subtitles" | "style";

const KEEP_AWAKE_TAG = "mahoraga-player";
const HUD_HIDE_MS = 2600;
const DOUBLE_TAP_MS = 300;
const SEEK_CHAIN_MS = 750;
const SEEK_STEP = 10;

export function FullPlayer({ anime, episode }: { anime: AnimeDetail; episode: number }) {
  const { expanded, play, collapse } = usePlayer();
  const openSeries = useOpenSeries();
  const palette = usePalette();
  const pressedFill = { backgroundColor: palette.bg3 };
  const playback = usePlaybackContext();
  const { player, status, segments } = playback;
  const { time, duration, playing } = usePlayerTime(player);
  const { autoSkip: autoSkipEnabled, autoNext, fill, subtitleStyle: look } = useSettings();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [fullScreen, setFullScreen] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [hud, setHud] = useState(true);
  const [hudTouch, setHudTouch] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const [seekHint, setSeekHint] = useState<{ side: -1 | 1; seconds: number } | null>(null);

  const keepAwake = expanded && status === "ready" && playing;
  useEffect(() => {
    if (!keepAwake) return;
    let active = true;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG)
      .then(() => {
        if (!active) return deactivateKeepAwake(KEEP_AWAKE_TAG);
      })
      .catch(() => {});
    return () => {
      active = false;
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwake]);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (alive) setScreenReader(on);
    });
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  // iOS 27 can ignore an orientation lock. Then the picture turns inside the portrait window.
  const portrait = window.height >= window.width;
  const turned = fullScreen && portrait;
  const stage = fullScreen
    ? turned
      ? { width: window.height, height: window.width }
      : { width: window.width, height: window.height }
    : { width: window.width, height: (window.width * 9) / 16 };
  const left = fullScreen ? (turned ? insets.top : insets.left) : 0;
  const right = fullScreen ? (turned ? insets.bottom : insets.right) : 0;

  const [aspect, setAspect] = useState(16 / 9);
  useEffect(() => {
    const sync = () => {
      const size = player.videoTrack?.size;
      if (size && size.width > 0 && size.height > 0) setAspect(size.width / size.height);
    };
    sync();
    const subscriptions = [
      player.addListener("videoTrackChange", sync),
      player.addListener("sourceLoad", sync),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player]);

  // The zoom at which the picture has no black bars.
  const stageAspect = stage.width / stage.height;
  const fillZoom = Math.max(stageAspect / aspect, aspect / stageAspect);
  const restZoom = fullScreen && fill ? fillZoom : 1;
  const zoom = useSharedValue(1);
  useEffect(() => {
    zoom.set(withTiming(restZoom, { duration: 220 }));
  }, [restZoom, zoom]);
  const zoomed = useAnimatedStyle(() => ({ transform: [{ scale: zoom.get() }] }));

  const [fillHint, setFillHint] = useState(false);
  useEffect(() => {
    if (!fillHint) return;
    const timer = setTimeout(() => setFillHint(false), 1100);
    return () => clearTimeout(timer);
  }, [fillHint, fill]);
  const setFill = (on: boolean) => {
    if (on === fill) return;
    updateSettings({ fill: on });
    setFillHint(true);
    void Haptics.selectionAsync().catch(() => {});
  };

  const offset = useSharedValue(window.height);
  const drag = useSharedValue(0);
  useEffect(() => {
    offset.value = withTiming(expanded ? 0 : window.height, { duration: expanded ? 340 : 260 });
    drag.value = withTiming(0, { duration: 200 });
  }, [expanded, window.height, offset, drag]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value + drag.value }],
  }));

  const setFull = (on: boolean) => {
    setFullScreen(on);
    setMenu(null);
    const { OrientationLock } = ScreenOrientation;
    void ScreenOrientation.lockAsync(
      on ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP,
    ).catch(() => {});
  };

  const minimise = () => {
    if (fullScreen) setFull(false);
    setMenu(null);
    collapse();
  };

  const onBack = useEffectEvent(() => {
    if (!expanded) return false;
    if (menu) setMenu(null);
    else if (fullScreen) setFull(false);
    else minimise();
    return true;
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => onBack());
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const subscription = player.addListener("playingChange", ({ isPlaying }) => {
      if (!isPlaying) setHud(true);
    });
    return () => subscription.remove();
  }, [player]);

  useEffect(() => {
    if (!hud || !playing || menu || scrubbing || screenReader) return;
    const timer = setTimeout(() => setHud(false), HUD_HIDE_MS);
    return () => clearTimeout(timer);
  }, [hud, hudTouch, playing, menu, scrubbing, screenReader]);

  const episodeAudioKey = `${anime.id}:${episode}:${playback.audio}`;
  const autoSkipped = useRef(new Set<string>());
  const lastPlaybackTime = useRef<number | null>(null);
  const seekTarget = useRef<number | null>(null);

  useEffect(() => {
    autoSkipped.current.clear();
    lastPlaybackTime.current = null;
    seekTarget.current = null;
  }, [episodeAudioKey]);

  const seekTo = (seconds: number) => {
    const end = duration > 0 ? duration - 1 : seconds;
    const clamped = Math.min(end, Math.max(0, seconds));
    seekTarget.current = clamped;
    lastPlaybackTime.current = null;
    playback.seek(clamped);
  };

  const skipSegment = (seg: SkipSegment) => {
    autoSkipped.current.add(`${episodeAudioKey}:${seg.type}`);
    if (seg.type === "outro" && duration > 0 && seg.end >= duration - 2) {
      playback.finish();
      return;
    }
    seekTo(seg.end);
  };

  const segment = segments.find((s) => time >= s.start && time < s.end - 1) ?? null;
  const runSkipSegment = useEffectEvent((seg: SkipSegment) => skipSegment(seg));

  useEffect(() => {
    if (scrubbing) return;
    const target = seekTarget.current;
    if (target !== null) {
      for (const seg of segments) {
        if (
          (seg.type === "intro" || seg.type === "outro") &&
          target >= seg.start + 2 &&
          target < seg.end
        ) {
          autoSkipped.current.add(`${episodeAudioKey}:${seg.type}`);
        }
      }
    }

    const prevTime = lastPlaybackTime.current;
    if (status === "ready") lastPlaybackTime.current = time;

    if (
      !autoSkipEnabled ||
      !segment ||
      (segment.type !== "intro" && segment.type !== "outro") ||
      segment.unverifiedCut ||
      status !== "ready" ||
      duration <= 0 ||
      time >= segment.end - 1
    ) {
      return;
    }
    const crossedStart =
      prevTime !== null && prevTime <= segment.start + 1.5 && time - prevTime < 3;
    if (time > segment.start + 2.5 && !crossedStart) return;
    const key = `${episodeAudioKey}:${segment.type}`;
    if (autoSkipped.current.has(key)) return;
    runSkipSegment(segment);
  }, [autoSkipEnabled, segments, segment, status, scrubbing, duration, time, episodeAudioKey]);

  const tap = useRef({
    at: 0,
    side: 0,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  const chain = useRef<{
    side: -1 | 0 | 1;
    target: number;
    seconds: number;
    timer?: ReturnType<typeof setTimeout>;
  }>({
    side: 0,
    target: 0,
    seconds: 0,
  });

  useEffect(
    () => () => {
      clearTimeout(tap.current.timer);
      clearTimeout(chain.current.timer);
    },
    [],
  );

  const stepSeek = (side: -1 | 1, keepHud = false) => {
    clearTimeout(chain.current.timer);
    const active = chain.current.seconds > 0;
    if (!active) {
      chain.current.target = player.currentTime;
      chain.current.side = side;
      chain.current.seconds = SEEK_STEP;
    } else if (chain.current.side === side) {
      chain.current.seconds += SEEK_STEP;
    } else {
      chain.current.side = side;
      chain.current.seconds = SEEK_STEP;
    }
    const end = duration > 0 ? duration - 1 : chain.current.target + side * SEEK_STEP;
    chain.current.target = Math.min(end, Math.max(0, chain.current.target + side * SEEK_STEP));
    seekTo(chain.current.target);
    setSeekHint({ side, seconds: chain.current.seconds });
    if (keepHud) setHudTouch((n) => n + 1);
    void Haptics.selectionAsync().catch(() => {});
    chain.current.timer = setTimeout(() => {
      chain.current.side = 0;
      chain.current.seconds = 0;
      setSeekHint(null);
    }, SEEK_CHAIN_MS);
  };

  const onTap = (x: number) => {
    const side = x < stage.width * 0.35 ? -1 : x > stage.width * 0.65 ? 1 : 0;
    const now = Date.now();
    const chained = chain.current.seconds > 0;
    const again =
      side !== 0 &&
      tap.current.side === side &&
      now - tap.current.at < (chained ? SEEK_CHAIN_MS : DOUBLE_TAP_MS);
    clearTimeout(tap.current.timer);
    tap.current.at = now;
    tap.current.side = side;
    if (!again) {
      tap.current.timer = setTimeout(
        () => setHud((on) => (screenReader ? true : !on)),
        side === 0 ? 0 : DOUBLE_TAP_MS,
      );
      return;
    }
    stepSeek(side);
  };

  const tapGesture = useTapGesture({
    runOnJS: true,
    maxDistance: 16,
    onActivate: (e) => onTap(e.x),
  });
  const panGesture = usePanGesture({
    runOnJS: true,
    // Two fingers are a pinch, and must not close full screen.
    maxPointers: 1,
    activeOffsetY: [-14, 14],
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      if (!fullScreen) drag.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      if (fullScreen) {
        if (e.translationY > 70) setFull(false);
      } else if (e.translationY > 110 || e.velocityY > 900) {
        minimise();
        return;
      } else if (e.translationY < -50) {
        setFull(true);
      }
      drag.value = withTiming(0, { duration: 200 });
    },
  });

  const pinchGesture = usePinchGesture({
    runOnJS: true,
    enabled: fullScreen && status === "ready",
    onUpdate: (e) => {
      zoom.set(Math.min(fillZoom * 1.06, Math.max(0.96, restZoom * e.scale)));
    },
    onDeactivate: (e) => {
      if (e.scale > 1.05) setFill(true);
      else if (e.scale < 0.95) setFill(false);
    },
    onFinalize: () => {
      zoom.set(withTiming(fullScreen && getSettings().fill ? fillZoom : 1, { duration: 220 }));
    },
  });
  const stageGesture = useSimultaneousGestures(panGesture, pinchGesture);

  const step = (by: number) => play(anime, episode + by);
  const hasEpisodes = anime.format !== "MOVIE" && anime.episodesCount > 1;
  const label = anime.format === "MOVIE" ? "Movie" : `Episode ${episode}`;
  const subtitleNames = formatSubtitleNames(playback.subtitles);
  const track = playback.subtitles.find((t) => t.id === playback.subtitleId);
  const trackName = track ? (subtitleNames.get(track.id) ?? track.language) : null;
  const card = fullScreen && menu !== null;
  const showHud = !card && (hud || screenReader || status !== "ready");
  const ended = status === "ready" && duration > 0 && !playing && time >= duration - 0.5;
  const hasSkip = status === "ready" && segment !== null && !scrubbing && !card && menu !== "style";
  // The home indicator is at the bottom only when the window itself is in landscape.
  const barBottom = turned ? 8 : Math.max(8, insets.bottom - 8);
  const barTop = barBottom + 62;
  const subtitleBottom = showHud ? (fullScreen ? barTop + 8 : 64) : fullScreen ? 0 : 12;
  const subtitleTop = showHud || (hasSkip && !fullScreen) ? 52 : 0;
  // The small portrait picture has no space for the skip button beside the subtitles.
  const skipPlace = fullScreen ? { bottom: showHud ? barTop + 8 : 28 } : { top: 6 };
  const subtitleSides = card
    ? { left: left + 16, right: right + CARD_SPACE }
    : hasSkip && fullScreen
      ? { left: right + 140, right: right + 140 }
      : undefined;

  const buttons: { menu: Menu; name: string; value: string }[] = [
    { menu: "audio", name: "Audio", value: playback.audio === "dub" ? "Dub" : "Sub" },
    {
      menu: "source",
      name: "Source",
      value: playback.pickedSource ? sourceName(playback.pickedSource) : "Auto",
    },
    {
      menu: "quality",
      name: "Quality",
      value: playback.quality === null ? "Auto" : `${playback.quality}p`,
    },
    { menu: "speed", name: "Speed", value: `${playback.rate}×` },
    { menu: "subtitles", name: "Subtitles", value: trackName ?? "Off" },
  ];

  const choose = (action: () => void) => () => {
    action();
    setMenu(null);
  };
  const options = (): Option[] => {
    switch (menu) {
      case "settings":
        return buttons.map((button) => ({
          key: button.menu,
          label: button.name,
          value: button.value,
          selected: false,
          role: "button",
          onSelect: () => setMenu(button.menu),
        }));
      case "audio":
        return (["sub", "dub"] as const).map((audio) => ({
          key: audio,
          label: audio === "sub" ? "Sub (Japanese audio)" : "Dub",
          selected: playback.audio === audio,
          onSelect: choose(() => playback.setAudio(audio)),
        }));
      case "source":
        return [null, ...SOURCE_ORDER].map((source) => ({
          key: source ?? "auto",
          label: source
            ? sourceName(source)
            : status === "ready" && playback.pickedSource === null
              ? `Auto (${sourceName(playback.source)})`
              : "Auto",
          selected: playback.pickedSource === source,
          onSelect: choose(() => playback.pickSource(source)),
        }));
      case "quality":
        return [null, ...playback.qualities].map((height) => ({
          key: String(height),
          label: height === null ? "Auto" : `Up to ${height}p`,
          selected: playback.quality === height,
          onSelect: choose(() => playback.setQuality(height)),
        }));
      case "speed":
        return PLAYBACK_RATES.map((rate) => ({
          key: String(rate),
          label: rate === 1 ? "Normal" : `${rate}×`,
          selected: playback.rate === rate,
          onSelect: choose(() => playback.setRate(rate)),
        }));
      case "subtitles":
        return [
          {
            key: "off",
            label: "Off",
            selected: playback.subtitleId === null,
            onSelect: choose(() => playback.setSubtitle(null)),
          },
          {
            key: "style",
            label: "Subtitle style…",
            selected: false,
            role: "button",
            onSelect: () => setMenu("style"),
          },
          ...playback.subtitles.map((t) => ({
            key: t.id,
            label: subtitleNames.get(t.id) ?? t.language,
            selected: playback.subtitleId === t.id,
            onSelect: choose(() => playback.setSubtitle(t.id)),
          })),
        ];
      default:
        return [];
    }
  };

  const titles: Record<Menu, string> = {
    settings: "Settings",
    audio: "Audio",
    source: "Source",
    quality: "Quality",
    speed: "Speed",
    subtitles: "Subtitles",
    style: "Subtitle style",
  };
  const subtitleSheetBanner =
    menu === "subtitles" && playback.subtitlesFailed && trackName ? (
      <View style={styles.sheetNotice}>
        <Text style={styles.sheetNoticeText}>{trackName} subtitles did not load</Text>
        <Tap
          style={styles.sheetRetry}
          onPress={playback.retrySubtitles}
          accessibilityRole="button"
        >
          <Text style={[styles.sheetRetryText, { color: palette.accent }]}>Try again</Text>
        </Tap>
      </View>
    ) : undefined;
  const parent: Menu | null =
    menu === "style" ? "subtitles" : fullScreen && menu !== "settings" ? "settings" : null;
  const sheet = menu && (
    <OptionSheet
      // In full screen the card stays and only its content changes.
      key={fullScreen ? "card" : menu}
      title={titles[menu]}
      hint={
        menu === "source" && playback.pickedSource === null
          ? "If a source fails, the next one starts by itself."
          : undefined
      }
      banner={subtitleSheetBanner}
      options={options()}
      side={fullScreen}
      insetBottom={fullScreen ? 0 : insets.bottom}
      insetRight={right}
      onBack={parent ? () => setMenu(parent) : undefined}
      onClose={() => setMenu(null)}
    >
      {menu === "style" && (
        <StyleControls
          look={look}
          small={fullScreen}
          onChange={(next) => updateSettings({ subtitleStyle: next })}
        />
      )}
    </OptionSheet>
  );

  const loadingText =
    playback.pickedSource === null
      ? `Connecting to source ${playback.sourceIndex} of ${playback.sourceTotal}`
      : `Connecting to ${sourceName(playback.source)}`;

  return (
    <Animated.View
      style={[styles.root, { backgroundColor: palette.bg }, slide]}
      pointerEvents={expanded ? "auto" : "none"}
      accessibilityViewIsModal={expanded}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
      onAccessibilityEscape={() => {
        if (menu) setMenu(null);
        else minimise();
        return true;
      }}
    >
      <View style={{ height: insets.top, backgroundColor: "#000" }} />
      <View style={{ height: (window.width * 9) / 16, backgroundColor: "#000" }} />

      <View style={styles.body}>
        <LinearGradient colors={[palette.wash, palette.bg]} style={styles.wash} />
        <Tap
          scale={1}
          style={styles.heading}
          pressedStyle={pressedFill}
          onPress={() => {
            minimise();
            openSeries(anime.slug);
          }}
          accessibilityRole="button"
          accessibilityHint="Opens the series page"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.4}>
              {anime.title}
            </Text>
            <Text style={styles.meta} maxFontSizeMultiplier={1.4}>
              {anime.format === "MOVIE" ? label : `${label} of ${anime.episodesCount}`}
            </Text>
          </View>
          <Icon name="right" color={colors.text3} />
        </Tap>
        <View style={styles.options}>
          {buttons.map((button, i) => (
            <Tap
              key={button.menu}
              scale={1}
              style={[styles.option, i > 0 && styles.optionLine]}
              pressedStyle={pressedFill}
              testID={`player-${button.menu}`}
              onPress={() => setMenu(button.menu)}
              accessibilityRole="button"
              accessibilityLabel={`${button.name}: ${button.value}`}
            >
              <Text style={styles.optionValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {button.value}
              </Text>
              <Text style={styles.optionName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {button.name}
              </Text>
            </Tap>
          ))}
        </View>
        <EpisodeList
          anime={anime}
          episode={episode}
          autoNext={autoNext}
          onAutoNext={(on) => updateSettings({ autoNext: on })}
          onPick={(n) => play(anime, n)}
          insetBottom={insets.bottom}
        />
      </View>

      <View
        style={[
          styles.stage,
          stage,
          fullScreen ? { top: 0 } : { top: insets.top },
          turned && {
            left: (window.width - stage.width) / 2,
            top: (window.height - stage.height) / 2,
            transform: [{ rotate: "90deg" }],
          },
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, zoomed]}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            nativeControls={false}
            contentFit="contain"
            allowsPictureInPicture
            startsPictureInPictureAutomatically
            allowsVideoFrameAnalysis={false}
          />
        </Animated.View>
        <GestureDetector gesture={stageGesture}>
          <View style={StyleSheet.absoluteFill}>
            <GestureDetector gesture={tapGesture}>
              <View
                style={StyleSheet.absoluteFill}
                accessible
                accessibilityLabel={`Video. ${anime.title}, ${label}`}
                accessibilityActions={[
                  { name: "activate", label: "Show controls" },
                  ...(fullScreen
                    ? [{ name: "fill", label: fill ? "Show the full picture" : "Fill the screen" }]
                    : []),
                ]}
                onAccessibilityAction={(e) => {
                  if (e.nativeEvent.actionName === "activate") setHud(true);
                  else if (e.nativeEvent.actionName === "fill") setFill(!fill);
                }}
              />
            </GestureDetector>

            {fullScreen && fillHint && (
              <Animated.View
                entering={FadeIn.duration(100)}
                exiting={FadeOut.duration(200)}
                pointerEvents="none"
                style={styles.fillHint}
              >
                <Text style={styles.fillHintText} maxFontSizeMultiplier={1.3}>
                  {fill ? "Fills the screen" : "Full picture"}
                </Text>
              </Animated.View>
            )}

            {seekHint && (
              <Animated.View
                entering={FadeIn.duration(80)}
                exiting={FadeOut.duration(200)}
                pointerEvents="none"
                style={[styles.seekHint, seekHint.side < 0 ? styles.seekLeft : styles.seekRight]}
              >
                <Text style={styles.seekText} maxFontSizeMultiplier={1.3}>
                  {seekHint.side < 0 ? "−" : "+"}
                  {seekHint.seconds} s
                </Text>
              </Animated.View>
            )}

            {status === "loading" && (
              <View style={styles.message} pointerEvents="box-none">
                <ActivityIndicator color="#fff" size="large" />
                <Text style={styles.messageText} maxFontSizeMultiplier={1.3}>
                  {loadingText}
                </Text>
                {playback.slowSource && (
                  <Tap
                    style={styles.secondaryAction}
                    testID="player-next-source"
                    onPress={playback.tryNextSource}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryActionText} maxFontSizeMultiplier={1.3}>
                      Try next source
                    </Text>
                  </Tap>
                )}
              </View>
            )}
            {status === "error" && (
              <View style={styles.message} pointerEvents="box-none">
                <Text style={styles.messageText} maxFontSizeMultiplier={1.3}>
                  {playback.error}
                </Text>
                <View style={styles.messageActions}>
                  <Tap
                    style={styles.retry}
                    onPress={playback.retry}
                    accessibilityRole="button"
                  >
                    <Text style={styles.retryText} maxFontSizeMultiplier={1.3}>
                      Try again
                    </Text>
                  </Tap>
                  <Tap
                    style={styles.secondaryAction}
                    testID="player-choose-source"
                    onPress={() => setMenu("source")}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryActionText} maxFontSizeMultiplier={1.3}>
                      Choose source
                    </Text>
                  </Tap>
                </View>
              </View>
            )}

            {showHud && (
              <Animated.View
                entering={FadeIn.duration(140)}
                exiting={FadeOut.duration(180)}
                style={[StyleSheet.absoluteFill, status === "ready" && styles.hud]}
                pointerEvents="box-none"
              >
                {status === "ready" && (
                  <>
                    <LinearGradient
                      colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0)"]}
                      style={[styles.shadeTop, { height: fullScreen ? 96 : 60 }]}
                      pointerEvents="none"
                    />
                    <LinearGradient
                      colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0.85)"]}
                      style={[styles.shadeBottom, { height: fullScreen ? 170 : 90 }]}
                      pointerEvents="none"
                    />
                  </>
                )}
                <View
                  style={[
                    styles.top,
                    { left: left + 2, right: right + 2 },
                    fullScreen && styles.topFull,
                  ]}
                  pointerEvents="box-none"
                >
                  <Tap
                    style={styles.button}
                    testID="player-down"
                    onPress={() => (fullScreen ? setFull(false) : minimise())}
                    accessibilityRole="button"
                    accessibilityLabel={fullScreen ? "Exit full screen" : "Minimise player"}
                  >
                    <Icon name="down" />
                  </Tap>
                  {fullScreen && (
                    <View style={styles.stageHeading}>
                      <Text
                        style={styles.stageTitle}
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.3}
                      >
                        {anime.title}
                      </Text>
                      <Text style={styles.stageMeta} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        {label} · {playback.audio === "dub" ? "Dub" : "Sub"}
                      </Text>
                    </View>
                  )}
                </View>

                {status === "ready" && !scrubbing && menu !== "style" && (
                  <View
                    style={[styles.center, fullScreen && styles.centerFull]}
                    pointerEvents="box-none"
                  >
                    {hasEpisodes && (
                      <Tap
                        style={[styles.smallRound, episode <= 1 && styles.off]}
                        disabled={episode <= 1}
                        testID="player-previous"
                        onPress={() => step(-1)}
                        accessibilityRole="button"
                        accessibilityLabel="Previous episode"
                      >
                        <Icon name="previous" size={22} />
                      </Tap>
                    )}
                    <Tap
                      style={styles.seekRound}
                      testID="player-back10"
                      onPress={() => stepSeek(-1, true)}
                      accessibilityRole="button"
                      accessibilityLabel="Back 10 seconds"
                    >
                      <Icon name="back10" size={28} />
                    </Tap>
                    <Tap
                      scale={0.92}
                      style={[styles.playRound, fullScreen && styles.playRoundFull]}
                      pressedStyle={styles.playPressed}
                      testID="player-toggle"
                      onPress={() => {
                        setHudTouch((n) => n + 1);
                        if (ended) {
                          seekTarget.current = 0;
                          lastPlaybackTime.current = null;
                          player.replay();
                        } else if (playing) {
                          playback.pause();
                        } else {
                          player.play();
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={ended ? "Play again" : playing ? "Pause" : "Play"}
                    >
                      {playback.buffering && !ended ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <SwapIcon
                          name={ended ? "replay" : playing ? "pause" : "play"}
                          size={fullScreen ? 32 : 28}
                        />
                      )}
                    </Tap>
                    <Tap
                      style={styles.seekRound}
                      testID="player-forward10"
                      onPress={() => stepSeek(1, true)}
                      accessibilityRole="button"
                      accessibilityLabel="Forward 10 seconds"
                    >
                      <Icon name="forward10" size={28} />
                    </Tap>
                    {hasEpisodes && (
                      <Tap
                        style={[styles.smallRound, episode >= anime.episodesCount && styles.off]}
                        disabled={episode >= anime.episodesCount}
                        testID="player-next"
                        onPress={() => step(1)}
                        accessibilityRole="button"
                        accessibilityLabel="Next episode"
                      >
                        <Icon name="next" size={22} />
                      </Tap>
                    )}
                  </View>
                )}

                {status === "ready" && !scrubbing && (
                  <View
                    style={[
                      styles.bottom,
                      { left: left + 14, right: right + 3, bottom: fullScreen ? barBottom : 32 },
                    ]}
                    pointerEvents="box-none"
                  >
                    <Text style={styles.clock} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      {formatTime(time)} / {formatTime(duration)}
                    </Text>
                    <View style={styles.spacer} />
                    {fullScreen && (
                      <>
                        <Tap
                          style={styles.button}
                          testID="player-cc"
                          onPress={() => setMenu("subtitles")}
                          accessibilityRole="button"
                          accessibilityLabel={`Subtitles: ${trackName ?? "Off"}`}
                        >
                          <View style={[styles.cc, track && styles.ccOn]}>
                            <Text
                              style={[styles.ccText, track && styles.ccTextOn]}
                              allowFontScaling={false}
                            >
                              CC
                            </Text>
                          </View>
                        </Tap>
                        <Tap
                          style={styles.button}
                          testID="player-settings"
                          onPress={() => setMenu("settings")}
                          accessibilityRole="button"
                          accessibilityLabel="Playback settings"
                        >
                          <Icon name="settings" size={22} />
                        </Tap>
                      </>
                    )}
                    <Tap
                      style={styles.button}
                      testID="player-full"
                      onPress={() => setFull(!fullScreen)}
                      accessibilityRole="button"
                      accessibilityLabel={fullScreen ? "Exit full screen" : "Full screen"}
                    >
                      <Icon name={fullScreen ? "unfull" : "full"} size={22} />
                    </Tap>
                  </View>
                )}
              </Animated.View>
            )}

            {status === "ready" &&
              playback.buffering &&
              !ended &&
              !scrubbing &&
              (!showHud || menu === "style") && (
                <View style={styles.bufferOverlay} pointerEvents="none">
                  <View style={styles.bufferBadge}>
                    <ActivityIndicator color="#fff" size="large" />
                  </View>
                </View>
              )}

            {status === "ready" && (
              <Subtitles
                player={player}
                cues={playback.cues}
                look={look}
                height={stage.height}
                preview={menu === "style"}
                controls={subtitleBottom}
                topControls={subtitleTop}
                sides={subtitleSides}
              />
            )}

            {status === "ready" &&
              playback.subtitlesFailed &&
              trackName &&
              !scrubbing &&
              !card &&
              menu !== "style" && (
                <View
                  style={[styles.subErrorWrap, { bottom: subtitleBottom }]}
                  pointerEvents="box-none"
                >
                  <View style={styles.subError}>
                    <Text
                      style={styles.subErrorText}
                      numberOfLines={2}
                      maxFontSizeMultiplier={1.3}
                    >
                      {trackName} subtitles did not load
                    </Text>
                    <Tap
                      style={styles.subErrorButton}
                      testID="player-subtitle-retry"
                      onPress={playback.retrySubtitles}
                      accessibilityRole="button"
                    >
                      <Text style={styles.subErrorButtonText} maxFontSizeMultiplier={1.3}>
                        Try again
                      </Text>
                    </Tap>
                  </View>
                </View>
              )}

            {hasSkip && segment && (
              <Animated.View
                entering={FadeIn.duration(220)}
                exiting={FadeOut.duration(160)}
                style={[styles.skipPlace, { right: right + 14 }, skipPlace]}
              >
                <Tap
                  scale={0.96}
                  style={styles.skip}
                  pressedStyle={styles.playPressed}
                  testID="player-skip"
                  onPress={() => skipSegment(segment)}
                >
                  <Text style={styles.skipText} maxFontSizeMultiplier={1.3}>
                    {getSkipSegmentLabel(segment.type)}
                  </Text>
                </Tap>
              </Animated.View>
            )}
          </View>
        </GestureDetector>

        {fullScreen && status === "ready" && showHud && (
          <View style={[styles.seek, { left: left + 14, right: right + 14, bottom: barBottom + 42 }]}>
            <SeekBar
              time={time}
              duration={duration}
              segments={segments}
              showKnob={showHud}
              trackBottom={8}
              rounded
              onScrub={(active) => {
                setScrubbing(active);
                if (active) setHud(true);
              }}
              onSeek={seekTo}
            />
          </View>
        )}
        {fullScreen && sheet}
      </View>

      {!fullScreen && status === "ready" && (
        <View style={[styles.seek, { top: insets.top + stage.height - 32, bottom: undefined }]}>
          <SeekBar
            time={time}
            duration={duration}
            segments={segments}
            showKnob={showHud}
            trackBottom={12}
            onScrub={(active) => {
              setScrubbing(active);
              if (active) setHud(true);
            }}
            onSeek={seekTo}
          />
        </View>
      )}
      {!fullScreen && sheet}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill },
  body: { flex: 1 },
  wash: { position: "absolute", top: 0, left: 0, right: 0, height: 180 },
  stage: { position: "absolute", left: 0, backgroundColor: "#000", overflow: "hidden" },
  hud: { backgroundColor: "rgba(0,0,0,0.2)" },
  shadeTop: { position: "absolute", top: 0, left: 0, right: 0 },
  shadeBottom: { position: "absolute", bottom: 0, left: 0, right: 0 },
  topFull: { top: 10 },
  stageHeading: { flex: 1, minWidth: 0 },
  stageMeta: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 1 },
  cc: {
    height: 24,
    paddingHorizontal: 7,
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.6)",
  },
  ccOn: { borderColor: "#fff", backgroundColor: "#fff" },
  ccText: { color: "#fff", fontSize: 11.5, fontWeight: "700", letterSpacing: 0.4 },
  ccTextOn: { color: colors.bg },
  top: { position: "absolute", top: 2, flexDirection: "row", alignItems: "center" },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stageTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  center: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    // Leaves space for two lines of subtitles above the clock.
    paddingBottom: 36,
  },
  centerFull: { gap: 32, paddingBottom: 0 },
  smallRound: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  seekRound: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  playRound: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 34,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(8,10,13,0.62)",
  },
  playRoundFull: { width: 68, height: 68 },
  playPressed: { backgroundColor: "rgba(31,36,44,0.96)" },
  off: { opacity: 0.3 },
  bottom: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 4 },
  spacer: { flex: 1, minWidth: 4 },
  clock: { color: "#fff", fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"] },
  seek: { position: "absolute", left: 0, right: 0, bottom: 0 },
  fillHint: {
    position: "absolute",
    top: 64,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: "rgba(8,10,13,0.78)",
  },
  fillHintText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  seekHint: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: "35%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  seekLeft: { left: 0, borderTopRightRadius: 200, borderBottomRightRadius: 200 },
  seekRight: { right: 0, borderTopLeftRadius: 200, borderBottomLeftRadius: 200 },
  seekText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  bufferOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  bufferBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 24,
  },
  messageText: { color: "#fff", fontSize: 14, textAlign: "center" },
  messageActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
  },
  retry: {
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 8,
    justifyContent: "center",
    borderRadius: 7,
    backgroundColor: "#fff",
  },
  retryText: { color: colors.bg, fontSize: 14, fontWeight: "600" },
  secondaryAction: {
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 8,
    justifyContent: "center",
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  secondaryActionText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  subErrorWrap: {
    position: "absolute",
    left: 12,
    right: 12,
    alignItems: "center",
  },
  subError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.8)",
  },
  subErrorText: { color: "#fff", fontSize: 13, flexShrink: 1, paddingVertical: 8 },
  subErrorButton: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  subErrorButtonText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  sheetNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 20,
    paddingRight: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  sheetNoticeText: { flex: 1, color: colors.text2, fontSize: 13 },
  sheetRetry: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  sheetRetryText: { fontSize: 14, fontWeight: "600" },
  skipPlace: { position: "absolute" },
  skip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.36)",
    backgroundColor: "rgba(8,10,13,0.78)",
  },
  skipText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 16,
    paddingRight: 14,
    paddingVertical: 9,
  },
  title: { color: colors.text, fontSize: 16, lineHeight: 20, fontWeight: "600" },
  meta: { color: colors.text2, fontSize: 12, marginTop: 1 },
  options: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line2,
  },
  option: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  optionLine: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line2 },
  optionValue: { color: colors.text, fontSize: 12.5, fontWeight: "600" },
  optionName: { color: colors.text3, fontSize: 11 },
});
