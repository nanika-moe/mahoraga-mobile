# Mahoraga mobile

An Expo (SDK 58) app for iOS and Android. The design is the "Screening Room" prototype.

![The player, anime pages, diary and settings](docs/app.png)

## Install

- **Android:** [Mahoraga.apk](https://github.com/nanika-moe/mahoraga-mobile/releases/latest/download/Mahoraga.apk)
- **iPhone:** [ipa.kapadiya.net](https://ipa.kapadiya.net), for registered devices only.

## Release

1. Increase `version` in `app.json` and push it to `main`.
2. Push the tag: `git tag v0.2.0 && git push origin v0.2.0`. It must match `version`.

GitHub Actions (`.github/workflows/release.yml`) builds both apps and publishes the release. A manual
run of the workflow is a test and publishes nothing.

- The APK is signed with the secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.
  Android accepts an update only with the same key.
- The IPA is unsigned. [ipa-signer](https://github.com/vikas5914/ipa-signer) checks the latest release
  every 6 hours, signs the IPA and offers it on ipa.kapadiya.net. Do not attach a signed IPA here: it
  contains the certificate name and the device ids. `scripts/build-ipa.sh` also builds it on a Mac.

## Updates without a new install

A push to `main` that changes the app sends an over-the-air update to the installed apps of the same
`version` (`.github/workflows/update.yml`, EAS Update, channel `production`, secret `EXPO_TOKEN`).
The app downloads it at the start and shows "Update ready". It uses the update after a restart.

- An update holds only JavaScript and pictures. If the native code changed since the release of this
  version, `scripts/same-native-code.sh` stops the workflow. Then make a new release.
- A manual run of the workflow sends the newest code on `main` again.
- To undo a bad update: `bunx eas-cli update:rollback`.
- Expo Go and development builds do not use these updates.

## Run it

1. Start a Mahoraga server on port 5173. Google accepts only this local port for sign-in.
   In the `mahoraga` repo: `PORT=5173 SITE_URL=http://localhost:5173 bun server/index.ts`
2. Set the server in `.env.local`: `EXPO_PUBLIC_API_URL=http://localhost:5173`.
   A real phone needs the address of the Mac on the network, not `localhost`.
3. `bun run ios` builds the app and opens it. After that, `bun start` is enough.

## Sign-in

The app and the website use the same account. The `expo()` plugin in `mahoraga/server/auth.ts` gives
the session to the app through `mahoraga://`. Keep `better-auth` at the same version in both repos.

## Structure

- `src/lib`: types, API, history and subtitles. Most files are copies from `mahoraga/lib`.
- `src/player`: the player. `use-playback.ts` finds a source, changes source and saves the position.
- `src/lib/megaplay.ts`, `src/lib/sora.ts`: find the video links on the phone. The player sends the
  `Referer` header itself, so no video goes through `proxy.nanika.moe`. They are ports of the files
  with the same names in `mahoraga/server`. When a site changes, change both copies.
- `src/lib/settings.ts`: the settings that the player and the You page share.
- `src/screens/anime-text.ts`: `playState` decides which episode every Play button starts.
- `src/ui/palette.tsx`: the colours for each anime. `src/lib/poster-hue.ts` finds the main colour of a poster.
- `src/ui/Splash.tsx`: the animated splash. Its background, picture and size must match `expo-splash-screen` in `app.json`.
- `src/screens`, `src/ui`, `src/app`: the browse screens, shared parts and routes.
