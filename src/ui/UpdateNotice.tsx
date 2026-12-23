import * as Updates from "expo-updates";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { usePlayer } from "@/player/player-context";
import { useAppActive } from "@/screens/data";
import { IconButton, Press } from "./Press";
import { colors } from "./theme";
import { Txt } from "./Txt";

const CHECK_EVERY = 60 * 60 * 1000;

/**
 * Tells that a new version of the JavaScript is on the phone. Without a tap on Restart, the app
 * uses it at its next start. expo-updates itself checks at each start.
 */
export function UpdateNotice() {
  const { isUpdatePending } = Updates.useUpdates();
  const { close } = usePlayer();
  const [hidden, setHidden] = useState(false);
  const checkedAt = useRef(0);

  useAppActive(() => {
    if (!Updates.isEnabled || isUpdatePending) return;
    if (Date.now() - checkedAt.current < CHECK_EVERY) return;
    checkedAt.current = Date.now();
    void download().catch(() => {});
  });

  if (!isUpdatePending || hidden) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(260)}
      exiting={FadeOutDown.duration(180)}
      style={styles.place}
    >
      <View style={styles.card} accessibilityLiveRegion="polite">
        <Txt style={styles.text} maxFontSizeMultiplier={1.3}>
          Update ready
        </Txt>
        <Press
          style={styles.restart}
          testID="update-restart"
          onPress={() => {
            // Saves the position in the episode.
            close();
            void Updates.reloadAsync({
              reloadScreenOptions: { backgroundColor: colors.bg, spinner: { enabled: false } },
            }).catch(() => setHidden(true));
          }}
        >
          <Txt style={styles.restartText} maxFontSizeMultiplier={1.3}>
            Restart
          </Txt>
        </Press>
        <IconButton icon="close" label="Later" size={18} onPress={() => setHidden(true)} />
      </View>
    </Animated.View>
  );
}

async function download(): Promise<void> {
  const result = await Updates.checkForUpdateAsync();
  if (result.isAvailable || result.isRollBackToEmbedded) await Updates.fetchUpdateAsync();
}

const styles = StyleSheet.create({
  place: { paddingHorizontal: 12, paddingBottom: 12 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingLeft: 16,
    paddingRight: 2,
    borderRadius: 12,
    backgroundColor: colors.raised,
    boxShadow: "0 6px 20px rgba(0,0,0,0.4)",
  },
  text: { flex: 1, fontSize: 14, fontWeight: "500" },
  restart: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "center",
  },
  restartText: { fontSize: 14, fontWeight: "600", color: "#fff" },
});
