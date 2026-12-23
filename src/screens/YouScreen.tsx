import { useScrollToTop } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { Linking, ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "@/lib/auth";
import { type AudioTrack } from "@/lib/history";
import { startHistorySync, stopHistorySync, useHistory } from "@/lib/history-store";
import { updateSettings, useSettings } from "@/lib/settings";
import { SUBTITLE_STYLE_OPTIONS, type SubtitleStyle } from "@/lib/subtitle-style";
import { StyleControls } from "@/player/StyleControls";
import { Art } from "@/ui/Art";
import { Icon, type IconName, Wheel } from "@/ui/icons";
import { useBottomSpace, useStableWidth } from "@/ui/metrics";
import { StatusBarCover, Title } from "@/ui/NavBar";
import { Button, Press, ROW_SCALE } from "@/ui/Press";
import { type CloseSheet, Sheet, SheetRow } from "@/ui/Sheet";
import { setAdaptiveColors, useAdaptiveColors } from "@/ui/palette";
import { colors } from "@/ui/theme";
import { ToggleTrack } from "@/ui/ToggleTrack";
import { turnWheel } from "@/ui/turns";
import { Txt } from "@/ui/Txt";
import { useActions } from "./actions-context";
import { useUser } from "./data";
import { ProfileRow } from "./ProfileRow";
import { SignInButton } from "./SignInButton";

const DISCORD_URL = "https://discord.gg/R5xtRUZyK7";

const AUDIO_LABELS: Record<AudioTrack, string> = { sub: "Sub", dub: "Dub" };
const AUDIO_TRACKS: readonly AudioTrack[] = ["sub", "dub"];

function styleSummary(look: SubtitleStyle): string {
  return SUBTITLE_STYLE_OPTIONS.filter((option) => option.key === "size" || option.key === "color")
    .map((option) => option.choices.find((choice) => choice.value === look[option.key])?.label)
    .join(", ");
}

export function YouScreen() {
  const settings = useSettings();
  const [sheet, setSheet] = useState<"audio" | "style" | "signout" | null>(null);
  const adaptive = useAdaptiveColors();
  const { toast } = useActions();
  const { profile, pending } = useUser();
  const { top } = useSafeAreaInsets();
  const bottom = useBottomSpace();
  const scroller = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroller);

  const closed = () => setSheet(null);
  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroller}
        contentContainerStyle={{ paddingTop: top, paddingBottom: bottom }}
      >
        <Title>You</Title>
        <View style={styles.account}>
          {profile ? (
            <ProfileRow profile={profile} />
          ) : (
            <Txt style={styles.accountTitle}>
              {pending ? "Checking your account" : "You are signed out"}
            </Txt>
          )}
          <Txt style={[styles.accountText, profile && styles.belowProfile]}>
            {profile
              ? "Your diary and archive sync across your devices."
              : "Your diary is saved on this phone. Sign in to sync it, and to use the archive."}
          </Txt>
          {profile ? (
            <Button
              kind="secondary"
              label="Sign out"
              color={colors.danger}
              onPress={() => setSheet("signout")}
            />
          ) : (
            !pending && <SignInButton />
          )}
        </View>

        <SectionTitle>Playback</SectionTitle>
        <SettingRow
          label="Audio"
          value={AUDIO_LABELS[settings.audio]}
          icon="chevron"
          onPress={() => setSheet("audio")}
        />
        <SettingRow
          label="Subtitle style"
          value={styleSummary(settings.subtitleStyle)}
          icon="chevron"
          onPress={() => setSheet("style")}
        />
        <SwitchRow
          label="Skip intros and outros automatically"
          on={settings.autoSkip}
          onChange={(autoSkip) => updateSettings({ autoSkip })}
        />
        <SwitchRow
          label="Autoplay next episode"
          on={settings.autoNext}
          onChange={(autoNext) => updateSettings({ autoNext })}
        />

        <SectionTitle>Appearance</SectionTitle>
        <SwitchRow
          testID="adaptive-colors"
          label="Match colors to each anime"
          hint="Anime pages and the player use the main color of the poster."
          on={adaptive}
          onChange={setAdaptiveColors}
        />

        <SectionTitle>Community</SectionTitle>
        <SettingRow
          label="Join our Discord"
          icon="out"
          role="link"
          onPress={() => {
            Linking.openURL(DISCORD_URL).catch(() => toast("Could not open Discord."));
          }}
        />
        <Press style={styles.foot} onPress={() => turnWheel()} accessibilityLabel="Mahoraga">
          <Wheel size={52} stroke={3} color={colors.text2} />
          <Txt style={styles.footText}>魔虚羅 · Ad-free anime streaming</Txt>
        </Press>
      </ScrollView>
      <StatusBarCover />

      {sheet === "audio" && (
        <Sheet title="Audio" onClosed={closed}>
          {(close) =>
            AUDIO_TRACKS.map((audio) => (
              <SheetRow
                key={audio}
                label={AUDIO_LABELS[audio]}
                checked={audio === settings.audio}
                onPress={() => {
                  updateSettings({ audio });
                  close();
                }}
              />
            ))
          }
        </Sheet>
      )}
      {sheet === "style" && (
        <Sheet title="Subtitle style" onClosed={closed}>
          {() => (
            <>
              <StylePreview look={settings.subtitleStyle} />
              <StyleControls
                look={settings.subtitleStyle}
                onChange={(subtitleStyle) => updateSettings({ subtitleStyle })}
              />
            </>
          )}
        </Sheet>
      )}
      {sheet === "signout" && (
        <Sheet title="Sign out?" onClosed={closed}>
          {(close) => <SignOutBody close={close} />}
        </Sheet>
      )}
    </View>
  );
}

function SignOutBody({ close }: { close: CloseSheet }) {
  const { toast } = useActions();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    stopHistorySync();
    const failed = await auth.signOut().then(
      ({ error }) => error !== null,
      () => true,
    );
    if (failed) void startHistorySync().catch(() => {});
    close(failed ? () => toast("Could not sign out. Try again.") : undefined);
  };
  return (
    <>
      <Txt style={styles.sheetText}>Your diary stays on this phone. It stops syncing.</Txt>
      <View style={styles.sheetButtons}>
        <Button kind="secondary" label="Cancel" onPress={() => close()} style={styles.grow} />
        <Button label="Sign out" busy={busy} onPress={() => void signOut()} style={styles.grow} />
      </View>
    </>
  );
}

// The same values as the subtitles in the player.
const SIZE = { small: 0.044, normal: 0.056, large: 0.07, huge: 0.088 } as const;
const PLACE = {
  bottom: { bottom: "11%" },
  raised: { bottom: "30%" },
  high: { bottom: "56%" },
  top: { top: "8%" },
} as const;
const BACKGROUND = { none: "transparent", soft: "rgba(0,0,0,0.5)", solid: "#000" } as const;

function StylePreview({ look }: { look: SubtitleStyle }) {
  const latest = useHistory()[0];
  const videoHeight = (useStableWidth() * 9) / 16;
  const fontSize = Math.max(12, videoHeight * SIZE[look.size] * 1.15);
  return (
    <View style={styles.preview}>
      <Art uri={latest?.poster} style={StyleSheet.absoluteFill} />
      <View style={[styles.caption, PLACE[look.position]]}>
        <Txt
          allowFontScaling={false}
          style={[
            styles.captionText,
            {
              fontSize,
              color: look.color === "yellow" ? "#ffe14a" : "#fff",
              backgroundColor: BACKGROUND[look.background],
            },
          ]}
        >
          Subtitles look like this
        </Txt>
      </View>
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Txt style={styles.section} accessibilityRole="header">
      {children}
    </Txt>
  );
}

function SettingRow({
  label,
  value,
  icon,
  role = "button",
  onPress,
}: {
  label: string;
  value?: string;
  icon: IconName;
  role?: "button" | "link";
  onPress: () => void;
}): ReactNode {
  return (
    <Press
      scale={ROW_SCALE}
      style={styles.setting}
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={value ? `${label}, ${value}` : label}
    >
      <Txt style={styles.settingLabel}>{label}</Txt>
      {value && <Txt style={styles.settingValue}>{value}</Txt>}
      <Icon name={icon} size={17} color={colors.text3} />
    </Press>
  );
}

function SwitchRow({
  label,
  hint,
  on,
  onChange,
  testID,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  testID?: string;
}) {
  return (
    <Press
      testID={testID}
      scale={ROW_SCALE}
      style={styles.setting}
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: on }}
    >
      <View style={styles.settingLabel}>
        <Txt>{label}</Txt>
        {hint && <Txt style={styles.settingHint}>{hint}</Txt>}
      </View>
      <View style={styles.toggle}>
        <ToggleTrack on={on} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  grow: { flex: 1 },
  account: { paddingTop: 18, paddingBottom: 20, paddingHorizontal: 16 },
  accountTitle: { fontSize: 17, fontWeight: "600" },
  accountText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text2,
    marginTop: 4,
    marginBottom: 14,
  },
  belowProfile: { marginTop: 12 },
  section: { fontWeight: "600", paddingTop: 20, paddingBottom: 6, paddingHorizontal: 16 },
  setting: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line2,
  },
  settingLabel: { flex: 1 },
  settingHint: { fontSize: 13, lineHeight: 18, color: colors.text2, marginTop: 2 },
  settingValue: { fontSize: 14, color: colors.text2 },
  toggle: { marginLeft: 12 },
  foot: { alignItems: "center", gap: 12, paddingTop: 36, paddingBottom: 12 },
  footText: { fontSize: 13, color: colors.text3 },
  sheetText: { fontSize: 14, color: colors.text2, paddingHorizontal: 20, paddingBottom: 14 },
  sheetButtons: { flexDirection: "row", gap: 10, paddingHorizontal: 20 },
  preview: {
    height: 150,
    marginTop: 4,
    marginBottom: 6,
    marginHorizontal: 20,
    borderRadius: 8,
    overflow: "hidden",
  },
  caption: { position: "absolute", left: "6%", right: "6%", alignItems: "center" },
  captionText: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: "hidden",
    fontWeight: "600",
    textShadowColor: "#000",
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
});
