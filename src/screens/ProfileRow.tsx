import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { colors } from "@/ui/theme";
import { Txt } from "@/ui/Txt";
import type { Profile } from "./data";

const SIZE = 56;

/** The Google picture, name and email. The first letter shows while there is no picture. */
export function ProfileRow({ profile }: { profile: Profile }) {
  const name = profile.name.trim() || profile.email;
  // Google sends a link to a 96 px picture, which is not sharp on a phone.
  const image = profile.image?.replace(/=s96-c$/, "=s192-c");
  return (
    <View style={styles.row} accessible accessibilityLabel={`${name}, ${profile.email}`}>
      <View style={styles.avatar}>
        <Txt style={styles.letter} allowFontScaling={false}>
          {Array.from(name)[0]?.toUpperCase()}
        </Txt>
        {image && (
          <Image
            source={image}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={220}
            accessible={false}
          />
        )}
      </View>
      <View style={styles.text}>
        <Txt style={styles.name} numberOfLines={1}>
          {name}
        </Txt>
        {name !== profile.email && (
          <Txt style={styles.email} numberOfLines={1} ellipsizeMode="middle">
            {profile.email}
          </Txt>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.raised,
  },
  letter: { fontSize: 24, fontWeight: "600" },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 18, fontWeight: "600" },
  email: { fontSize: 14, color: colors.text2 },
});
