#!/usr/bin/env bash
# Usage: scripts/same-native-code.sh v0.2.0
# Fails if the native code of this checkout differs from the released version. An over-the-air update
# holds only JavaScript and pictures, so it could stop the app if it needs other native code.
set -euo pipefail

TAG="$1"
cd "$(dirname "$0")/.."
RELEASED="$(mktemp -d)/app"
trap 'git worktree remove --force "$RELEASED"' EXIT
git worktree add --quiet --detach "$RELEASED" "$TAG"
(cd "$RELEASED" && bun install --frozen-lockfile --silent)

fingerprint() {
  (cd "$1" && bunx fingerprint fingerprint:generate --platform "$2" | jq -er .hash)
}

for platform in android ios; do
  before="$(fingerprint "$RELEASED" "$platform")"
  now="$(fingerprint . "$platform")"
  echo "$platform: $TAG $before, now $now"
  if [ "$before" != "$now" ]; then
    echo "::error::The native code for $platform is not the same as in $TAG. Increase version in app.json and push a new tag."
    exit 1
  fi
done
