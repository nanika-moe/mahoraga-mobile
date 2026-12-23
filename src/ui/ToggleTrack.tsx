import { StyleSheet } from "react-native";
import Animated from "react-native-reanimated";
import { usePalette } from "./palette";
import { colors } from "./theme";

const PAD = 2;

/** The picture of a switch. The row around it is the control: give it the role "switch". */
export function ToggleTrack({ on, small = false }: { on: boolean; small?: boolean }) {
  const palette = usePalette();
  const width = small ? 38 : 50;
  const thumb = small ? 18 : 26;
  // The thumb is white, so a white track needs a different colour.
  const onColor = palette.accent === "#fff" ? colors.watched : palette.accent;
  return (
    <Animated.View
      style={[
        styles.track,
        styles.motion,
        { width, height: thumb + PAD * 2, backgroundColor: on ? onColor : palette.raised },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          styles.motion,
          {
            width: thumb,
            height: thumb,
            transform: [{ translateX: on ? width - thumb - PAD * 2 : 0 }],
          },
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: 26, padding: PAD },
  thumb: {
    borderRadius: 13,
    backgroundColor: "#fff",
    boxShadow: "0 1px 3px rgba(0,0,0,0.4)",
  },
  motion: {
    transitionProperty: ["backgroundColor", "transform"],
    transitionDuration: "160ms",
  },
});
