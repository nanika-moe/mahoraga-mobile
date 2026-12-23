import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { usePalette } from "@/ui/palette";
import { Press } from "@/ui/Press";
import { colors } from "@/ui/theme";
import { Icon } from "./icons";
import { Tap } from "./Tap";

export type Option = {
  key: string;
  label: string;
  selected: boolean;
  role?: "radio" | "button";
  /** The present choice, for a row that opens another menu. */
  value?: string;
  onSelect: () => void;
};

const CARD_WIDTH = 300;
const CARD_MARGIN = 12;
/** The width that the card uses at the right side, without the safe area. */
export const CARD_SPACE = CARD_WIDTH + CARD_MARGIN * 2;

/** A sheet inside the player. In full screen it is a floating card at the right side. */
export function OptionSheet({
  title,
  hint,
  banner,
  options = [],
  children,
  side,
  insetBottom,
  insetRight,
  onBack,
  onClose,
}: {
  title: string;
  hint?: string;
  banner?: ReactNode;
  options?: readonly Option[];
  children?: ReactNode;
  side: boolean;
  insetBottom: number;
  insetRight: number;
  /** Goes to the menu that opened this one. */
  onBack?: () => void;
  onClose: () => void;
}) {
  const palette = usePalette();
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal
      onAccessibilityEscape={() => {
        onClose();
        return true;
      }}
    >
      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(160)}
        style={[styles.back, side && styles.backClear]}
      >
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        entering={side ? FadeIn.duration(180) : SlideInDown.duration(280)}
        exiting={side ? FadeOut.duration(160) : SlideOutDown.duration(220)}
        style={[
          styles.box,
          { backgroundColor: palette.bg3 },
          side ? [styles.card, { right: insetRight + CARD_MARGIN }] : styles.bottom,
        ]}
      >
        <View style={[styles.head, side && styles.cardHead]}>
          {onBack && (
            <Tap
              style={styles.goBack}
              testID="option-back"
              onPress={onBack}
              accessibilityLabel="Back"
            >
              <Icon name="back" size={20} />
            </Tap>
          )}
          <Text
            style={[styles.title, side && styles.cardTitle]}
            maxFontSizeMultiplier={side ? 1.3 : undefined}
          >
            {title}
          </Text>
          <Tap style={styles.close} onPress={onClose} accessibilityLabel="Close">
            <Icon name="close" size={side ? 18 : 22} />
          </Tap>
        </View>
        <ScrollView
          key={title}
          style={styles.list}
          contentContainerStyle={{ paddingBottom: side ? 8 : insetBottom + 12 }}
        >
          {hint && <Text style={[styles.hint, side && styles.cardHint]}>{hint}</Text>}
          {banner}
          {options.map((option) => {
            const isButton = option.role === "button";
            return (
              <Press
                key={option.key}
                scale={1}
                style={[styles.row, side && styles.cardRow]}
                pressedStyle={{ backgroundColor: palette.raised }}
                android_ripple={{ color: colors.line2 }}
                testID={`option-${option.key}`}
                onPress={option.onSelect}
                accessibilityRole={isButton ? "button" : "radio"}
                accessibilityState={isButton ? undefined : { checked: option.selected }}
              >
                <Text
                  style={[styles.label, side && styles.cardLabel]}
                  maxFontSizeMultiplier={side ? 1.3 : undefined}
                >
                  {option.label}
                </Text>
                {option.value !== undefined && (
                  <Text style={styles.value} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {option.value}
                  </Text>
                )}
                {isButton ? (
                  <Icon name="right" size={18} color={colors.text3} />
                ) : (
                  option.selected && (
                    <Icon name="check" size={side ? 18 : 21} color={palette.accent} />
                  )
                )}
              </Press>
            );
          })}
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.2)" },
  backClear: { backgroundColor: "transparent" },
  cardHint: { paddingHorizontal: 16, fontSize: 12 },
  box: { position: "absolute" },
  bottom: {
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "62%",
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: "hidden",
  },
  card: {
    bottom: 16,
    width: CARD_WIDTH,
    maxHeight: "88%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    overflow: "hidden",
  },
  cardHead: { minHeight: 48, paddingLeft: 16, paddingRight: 2, paddingVertical: 0 },
  cardTitle: { fontSize: 15 },
  cardRow: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8 },
  cardLabel: { fontSize: 14 },
  goBack: {
    width: 40,
    minHeight: 48,
    marginLeft: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { flexShrink: 1 },
  value: { flexShrink: 1, color: colors.text2, fontSize: 13.5 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 20,
    paddingRight: 6,
    paddingVertical: 8,
    minHeight: 58,
  },
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "600" },
  close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  hint: { color: colors.text2, fontSize: 13, paddingHorizontal: 20, paddingBottom: 10 },
  row: {
    minHeight: 52,
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  label: { flex: 1, color: colors.text, fontSize: 15 },
});
