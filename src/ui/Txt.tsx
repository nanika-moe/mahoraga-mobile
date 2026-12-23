import { StyleSheet, Text, type TextProps } from "react-native";
import { colors } from "./theme";

/** Text with the app defaults. The scale limit keeps large system fonts inside the layout. */
export function Txt({ style, ...props }: TextProps) {
  return <Text maxFontSizeMultiplier={2} {...props} style={[styles.base, style]} />;
}

export const type = StyleSheet.create({
  meta: { fontSize: 13, color: colors.text2 },
  section: { fontSize: 18, fontWeight: "600", letterSpacing: -0.36 },
  num: { fontVariant: ["tabular-nums"] },
});

const styles = StyleSheet.create({
  base: { color: colors.text, fontSize: 15, includeFontPadding: false },
});
