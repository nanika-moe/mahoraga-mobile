import "expo-sqlite/localStorage/install";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PlayerProvider } from "@/player/PlayerProvider";
import { Splash } from "@/ui/Splash";
import { colors } from "@/ui/theme";

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, text: colors.text },
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <PlayerProvider>
            <Stack screenOptions={{ headerShown: false }} />
            <StatusBar style="light" />
          </PlayerProvider>
        </ThemeProvider>
        <Splash />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
