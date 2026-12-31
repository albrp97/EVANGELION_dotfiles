#!/usr/bin/env bash
# macOS takes notification branding from the signed app, not the command line.
# Build a private copy without modifying Homebrew's app or the user's settings.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || exit 0
root="$(cd "$(dirname "$0")/.." && pwd)"
icon="$root/dotfiles/common/.pi/agent/assets/pi.png"
if ! command -v brew >/dev/null || ! prefix=$(brew --prefix terminal-notifier 2>/dev/null) || [[ ! -d "$prefix/terminal-notifier.app" ]]; then
  echo 'Pi notifications: run brew install terminal-notifier, then scripts/install-pi-notifier.sh.' >&2
  exit 0
fi
base="$HOME/.local/share/eva/notifications"
mkdir -p "$base"
stage="$(mktemp -d "$base/.build.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
app="$stage/Pi.app"
/usr/bin/ditto "$prefix/terminal-notifier.app" "$app"
plist="$app/Contents/Info.plist"
/usr/bin/plutil -replace CFBundleIdentifier -string 'local.eva.pi.notifications' "$plist"
/usr/bin/plutil -replace CFBundleName -string Pi "$plist"
/usr/bin/plutil -replace CFBundleDisplayName -string Pi "$plist"
/usr/bin/plutil -replace CFBundleIconFile -string Pi "$plist"
mkdir "$stage/Pi.iconset"
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    suffix=''
    if [[ $scale == 2 ]]; then suffix='@2x'; fi
    /usr/bin/sips -Z "$((size * scale))" "$icon" --out "$stage/Pi.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
/usr/bin/iconutil -c icns "$stage/Pi.iconset" -o "$app/Contents/Resources/Pi.icns"
/usr/bin/codesign --force --sign - "$app"
/usr/bin/codesign --verify --strict "$app"
if [[ -d "$base/Pi.app" ]]; then mv "$base/Pi.app" "$stage/previous.app"; fi
mv "$app" "$base/Pi.app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$base/Pi.app"
