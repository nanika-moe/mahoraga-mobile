import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { MINI_PLAYER_HEIGHT } from "@/ui/metrics";
import { useAnimePalette } from "@/ui/palette";
import { ROW_SCALE } from "@/ui/Press";
import { colors } from "@/ui/theme";
import { Icon } from "./icons";
import { usePlaybackContext, usePlayer } from "./player-context";
import { SwapIcon, Tap } from "./Tap";
import { usePlayerTime } from "./use-player-time";

export function MiniPlayer() {
  const { current, expanded, expand, close } = usePlayer();
  const palette = useAnimePalette(current?.anime.poster);
  const { player, status, retry, pause } = usePlaybackContext();
  const { time, duration, playing } = usePlayerTime(player);
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-12, 12],
    onDeactivate: (e) => {
      if (e.translationY < -24) expand();
      else if (e.translationY > 36) close();
    },
  });
  if (!current || expanded) return null;

  const { anime, episode } = current;
  const label = anime.format === "MOVIE" ? "Movie" : `Episode ${episode}`;
  return (
    <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOutDown.duration(180)}>
      <GestureDetector gesture={pan}>
        <View style={[styles.bar, { backgroundColor: palette.raised }]}>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width: `${duration > 0 ? (time / duration) * 100 : 0}%`,
                  backgroundColor: palette.progress,
                },
              ]}
            />
          </View>
          <Tap
            scale={ROW_SCALE}
            style={styles.open}
            testID="mini-open"
            onPress={expand}
            accessibilityLabel={`Open player. ${anime.title}, ${label}`}
          >
            <Image source={anime.banner ?? anime.poster} style={styles.art} contentFit="cover" />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {anime.title}
              </Text>
              <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {status === "loading" ? "Loading…" : status === "error" ? "Did not load" : label}
              </Text>
            </View>
          </Tap>
          {status === "error" ? (
            <Tap
              style={styles.button}
              testID="mini-retry"
              onPress={retry}
              accessibilityLabel="Try again"
            >
              <Icon name="replay" />
            </Tap>
          ) : (
            <Tap
              style={styles.button}
              onPress={() => (playing ? pause() : player.play())}
              accessibilityLabel={playing ? "Pause" : "Play"}
            >
              <SwapIcon name={playing ? "pause" : "play"} />
            </Tap>
          )}
          <Tap
            style={styles.button}
            testID="mini-close"
            onPress={close}
            accessibilityLabel="Close player"
          >
            <Icon name="close" />
          </Tap>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: MINI_PLAYER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
  },
  track: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: colors.line2,
  },
  fill: { height: 3 },
  open: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  art: { width: 98, minHeight: 57, alignSelf: "stretch", marginTop: 3, backgroundColor: colors.bg3 },
  text: { flex: 1, minWidth: 0, paddingVertical: 6 },
  title: { color: colors.text, fontSize: 14, fontWeight: "600" },
  meta: { color: colors.text2, fontSize: 13 },
  button: {
    width: 48,
    minHeight: 57,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
});
