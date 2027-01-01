#!/usr/bin/env bash
# File-only macOS checks. Do not start services or change system preferences.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export HOME="$sandbox/home with spaces"
mkdir -p "$HOME/.local/bin"
export PATH="$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
printf '#!/bin/sh\nexit 1\n' > "$HOME/.local/bin/fish"
chmod +x "$HOME/.local/bin/fish"

./scripts/install-dotfiles.sh macos
[[ -f "$HOME/.aerospace.toml" ]] || { echo 'Missing AeroSpace desktop' >&2; exit 1; }
[[ ! -e dotfiles/macos-v2 && ! -e scripts/macos-v2 ]]
[[ -x scripts/macos/install-desktop.sh && -x scripts/macos/bootstrap-tools.sh ]]
for f in .aerospace.toml .yabairc .config/fish/config.fish .config/yazi/init.lua \
  .config/linearmouse/linearmouse.json .config/btop/btop.conf \
  'Library/Application Support/Code/User/settings.json' \
  'Library/Application Support/Code/User/keybindings.json' \
  Library/LaunchAgents/com.macbook-rice-v2.{sketchybar,borders}.plist; do
  cmp "dotfiles/macos/$f" "$HOME/$f"
done
for f in .skhdrc .config/sketchybar/sketchybarrc .config/ghostty/config.in \
  .config/karabiner/karabiner.json .local/bin/rice-yabai-space bin/copilot \
  Library/LaunchAgents/com.macbook-linux-rice.borders.plist; do
  [[ ! -e "$HOME/$f" ]] || { echo "Unexpected legacy file: $f" >&2; exit 1; }
done
grep -Fxq "command = '$HOME/.local/bin/fish' -l -i" "$HOME/.config/ghostty/config"
[[ -f "$HOME/.config/yazi/plugins/video-info.yazi/main.lua" ]]
[[ -f "$HOME/.pi/agent/themes/eva-01.json" ]]
[[ -f "$HOME/.local/share/macbook-rice-v2/wallpapers/09.jpg" ]]
for f in "$HOME"/.local/bin/{az,rice-v2-*} "$HOME"/.config/macbook-rice-v2/sketchybar/{sketchybarrc,plugins/*.sh}; do
  [[ -x "$f" ]] || { echo "Not executable: $f" >&2; exit 1; }
done

printf 'old desktop\n' > "$HOME/.yabairc"
printf 'old terminal\n' > "$HOME/.config/ghostty/config"
printf 'local shortcuts\n' > "$HOME/.skhdrc"
printf 'local shell\n' > "$HOME/.zshrc"
printf '{"profiles":[{"name":"Local","selected":true,"devices":[{}]}]}\n' > "$HOME/.config/karabiner/karabiner.json"
./scripts/install-dotfiles.sh macos
cmp dotfiles/macos/.yabairc "$HOME/.yabairc"
grep -Fxq 'local shortcuts' "$HOME/.skhdrc"
grep -Fxq 'local shell' "$HOME/.zshrc"
grep -q '"Local"' "$HOME/.config/karabiner/karabiner.json"
grep -Fxq 'old desktop' "$HOME"/.macbook-linux-rice-backup/macos/*/.yabairc
grep -Fxq 'old terminal' "$HOME"/.macbook-linux-rice-backup/macos/*/.config/ghostty/config
python3 scripts/macos/configure-karabiner-shortcut.py
python3 scripts/macos/configure-karabiner-shortcut.py
python3 - <<'PY'
import json, pathlib
p=json.loads((pathlib.Path.home()/'.config/karabiner/karabiner.json').read_text())['profiles'][0]
assert p['name']=='Local' and p['devices']==[{}]
rules=p['complex_modifications']['rules']
assert len(rules)==1 and 'Command+Space' in rules[0]['description']
PY
echo 'PASS single macOS layer, generated Ghostty config, upgrade backups and Karabiner merge'
