import { Image } from "expo-image";
import type { ImageStyle, StyleProp } from "react-native";
import { colors } from "./theme";

/** A cover or a banner. The title beside it is what a screen reader reads. */
export function Art({
  uri,
  style,
  blur,
}: {
  uri: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  blur?: number;
}) {
  return (
    <Image
      source={uri || null}
      recyclingKey={uri || null}
      contentFit="cover"
      transition={220}
      blurRadius={blur}
      accessible={false}
      style={[{ backgroundColor: colors.bg3 }, style]}
    />
  );
}
