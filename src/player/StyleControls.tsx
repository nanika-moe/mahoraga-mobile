import { StyleSheet, Text, View } from "react-native";
import { SUBTITLE_STYLE_OPTIONS, type SubtitleStyle } from "@/lib/subtitle-style";
import { usePalette } from "@/ui/palette";
import { Press, SegmentThumb } from "@/ui/Press";
import { colors } from "@/ui/theme";

export function StyleControls({
  look,
  small = false,
  onChange,
}: {
  look: SubtitleStyle;
  small?: boolean;
  onChange: (look: SubtitleStyle) => void;
}) {
  const palette = usePalette();
  return SUBTITLE_STYLE_OPTIONS.map((option) => (
    <View key={option.key} style={[styles.group, small && styles.groupSmall]}>
      <Text
        style={[styles.label, small && styles.labelSmall]}
        maxFontSizeMultiplier={small ? 1.3 : undefined}
      >
        {option.title}
      </Text>
      <View
        style={[
          styles.segments,
          small && styles.segmentsSmall,
          { backgroundColor: palette.bg },
        ]}
        accessibilityRole="radiogroup"
      >
        <SegmentThumb
          count={option.choices.length}
          index={option.choices.findIndex((choice) => choice.value === look[option.key])}
          style={{ borderRadius: 7, backgroundColor: palette.accent }}
        />
        {option.choices.map((choice) => {
          const on = look[option.key] === choice.value;
          return (
            <Press
              key={choice.value}
              ripple={false}
              style={styles.segment}
              onPress={() => onChange({ ...look, [option.key]: choice.value })}
              accessibilityRole="radio"
              accessibilityLabel={`${option.title}: ${choice.label}`}
              accessibilityState={{ checked: on }}
            >
              <Text
                style={[styles.text, on && [styles.textOn, { color: palette.onAccent }]]}
                maxFontSizeMultiplier={1.3}
              >
                {choice.label}
              </Text>
            </Press>
          );
        })}
      </View>
    </View>
  ));
}

const styles = StyleSheet.create({
  group: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  label: { color: colors.text2, fontSize: 13, marginBottom: 5 },
  segments: { flexDirection: "row", minHeight: 48, padding: 2, borderRadius: 9 },
  groupSmall: { paddingHorizontal: 16, paddingTop: 4 },
  labelSmall: { fontSize: 12, marginBottom: 4 },
  segmentsSmall: { minHeight: 44 },
  segment: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 7,
  },
  text: { color: colors.text2, fontSize: 14, fontWeight: "500" },
  textOn: { fontWeight: "600" },
});
