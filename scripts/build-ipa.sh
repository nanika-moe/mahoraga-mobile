#!/usr/bin/env bash
# Builds dist/Mahoraga-unsigned.ipa for a GitHub release. The ipa-signer project signs it.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$(mktemp -d)"
trap 'rm -rf "$BUILD_DIR"' EXIT
IPA_PATH="$ROOT_DIR/dist/Mahoraga-unsigned.ipa"
DERIVED_DATA="${DERIVED_DATA:-$BUILD_DIR/DerivedData}"

# This wins over .env.local, which can point to a server on this computer.
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://mahoraga.nanika.moe}"

cd "$ROOT_DIR"
bunx expo prebuild --platform ios

xcodebuild \
  -workspace ios/Mahoraga.xcworkspace \
  -scheme Mahoraga \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -derivedDataPath "$DERIVED_DATA" \
  -quiet \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build

mkdir -p "$BUILD_DIR/Payload" "$ROOT_DIR/dist"
ditto "$DERIVED_DATA/Build/Products/Release-iphoneos/Mahoraga.app" "$BUILD_DIR/Payload/Mahoraga.app"
rm -f "$IPA_PATH"
(cd "$BUILD_DIR" && zip -qry "$IPA_PATH" Payload)
ls -lh "$IPA_PATH"
