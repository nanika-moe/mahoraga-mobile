import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { SpinningWheel } from "./icons";
import { Button } from "./Press";
import { colors } from "./theme";
import { Txt } from "./Txt";

/** The wheel starts late, so a fast answer shows no flash. */
export function Loading() {
  return (
    <Animated.View
      entering={FadeIn.delay(120).duration(200)}
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      <SpinningWheel size={44} />
    </Animated.View>
  );
}

export function Message({
  title,
  text,
  action,
  secondary,
}: {
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
  /** A second way out, below the action. */
  secondary?: { label: string; onPress: () => void };
}) {
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.message}>
      <Txt style={styles.title}>{title}</Txt>
      <Txt style={styles.text}>{text}</Txt>
      {(action || secondary) && (
        <View style={styles.actions}>
          {action && (
            <Button kind="secondary" label={action.label} onPress={action.onPress} />
          )}
          {secondary && (
            <Button kind="secondary" label={secondary.label} onPress={secondary.onPress} />
          )}
        </View>
      )}
    </Animated.View>
  );
}

export function LoadError({
  what,
  onRetry,
  secondary,
}: {
  what: string;
  onRetry: () => void;
  secondary?: { label: string; onPress: () => void };
}) {
  return (
    <Message
      title={`Could not load ${what}`}
      text="Check your connection, then try again."
      action={{ label: "Try again", onPress: onRetry }}
      secondary={secondary}
    />
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 72, alignItems: "center" },
  message: { paddingVertical: 48, paddingHorizontal: 28, alignItems: "center" },
  title: { fontSize: 17, fontWeight: "600", marginBottom: 6, textAlign: "center" },
  text: { color: colors.text2, textAlign: "center", lineHeight: 21 },
  actions: { marginTop: 18, gap: 10 },
});
