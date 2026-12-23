import { Stack } from "expo-router";
import { colors } from "@/ui/theme";

export const unstable_settings = {
  anchor: "index",
  search: { anchor: "search" },
  diary: { anchor: "diary" },
  you: { anchor: "you" },
};

export default function TabStack() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
