#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
pi_only=false
if [[ "${1:-}" == "--pi-only" ]]; then
  pi_only=true
  shift
fi
requested_platform="${1:-}"
if [[ "$requested_platform" == "macos" || "$requested_platform" == "linux" ]]; then
  shift
elif [[ -n "$requested_platform" ]]; then
  echo "Usage: $0 [--pi-only] [macos|linux]" >&2
  exit 2
fi

if [[ $# -gt 0 ]]; then
  echo "Usage: $0 [--pi-only] [macos|linux]" >&2
  exit 2
fi

platform="$requested_platform"
if [[ -z "$platform" ]]; then
  case "$(uname -s)" in
    Darwin) platform="macos" ;;
    Linux) platform="linux" ;;
    *)
      echo "Unsupported operating system: $(uname -s)" >&2
      exit 1
      ;;
  esac
fi

COMMON_DIR="$ROOT_DIR/dotfiles/common"
PLATFORM_DIR="$ROOT_DIR/dotfiles/$platform"
BACKUP_DIR="$HOME/.macbook-linux-rice-backup/$platform/$(date +%Y%m%d-%H%M%S)"
BACKUP_MARKER_DIR="$BACKUP_DIR/.backed-up"

for source_dir in "$COMMON_DIR" "$PLATFORM_DIR"; do
  if [[ ! -d "$source_dir" ]]; then
    echo "Missing dotfiles source directory: $source_dir" >&2
    exit 1
  fi
done

mkdir -p "$BACKUP_MARKER_DIR"

backup_target() {
  local relative_path="$1"
  local target_path="$2"
  local marker_path="$BACKUP_MARKER_DIR/$relative_path"
  local backup_path="$BACKUP_DIR/$relative_path"

  if [[ -e "$marker_path" || -L "$marker_path" ]]; then
    return
  fi

  mkdir -p "$(dirname "$marker_path")"
  : > "$marker_path"

  if [[ ! -e "$target_path" && ! -L "$target_path" ]]; then
    return
  fi

  mkdir -p "$(dirname "$backup_path")"
  if [[ -d "$target_path" && ! -L "$target_path" ]]; then
    cp -R -p "$target_path" "$backup_path"
  elif [[ -L "$target_path" ]]; then
    cp -P "$target_path" "$backup_path"
  else
    cp -p "$target_path" "$backup_path"
  fi
}

install_file() {
  local source_path="$1"
  local relative_path="$2"
  local target_root="${3:-$HOME}"
  local target_path="$target_root/$relative_path"
  local backup_relative="$relative_path"
  if [[ "$target_root" != "$HOME" ]]; then
    backup_relative="${target_path#"$HOME"/}"
  fi

  if [[ "$platform" == macos && -f "$target_path" && ! -L "$target_path" && ! -L "$source_path" ]] &&
    cmp -s "$source_path" "$target_path" && [[ ! -x "$source_path" || -x "$target_path" ]]; then
    return
  fi
  backup_target "$backup_relative" "$target_path"

  if [[ -d "$target_path" && ! -L "$target_path" ]]; then
    echo "Cannot replace directory with a file: $target_path" >&2
    exit 1
  fi

  mkdir -p "$(dirname "$target_path")"
  local temp_path
  temp_path="$(mktemp "${target_path}.tmp.XXXXXX")"
  rm -f "$temp_path"
  if [[ -L "$source_path" ]]; then
    cp -P "$source_path" "$temp_path"
  else
    cp -p "$source_path" "$temp_path"
  fi
  mv -f "$temp_path" "$target_path"
}

preserve_agy_cli() {
  local target="$HOME/.local/bin/agy"
  local classic="$HOME/.local/bin/agy-classic"

  if [[ -L "$target" && "$(readlink "$target")" == "agy-eva" && -x "$classic" ]]; then
    return 0
  fi
  if [[ -f "$target" && -x "$target" && ! "$target" -ef "$HOME/.local/bin/agy-eva" ]]; then
    if [[ "$target" -ef "$classic" ]]; then
      return 0
    fi
    if [[ -e "$classic" || -L "$classic" ]]; then
      echo "Keeping the existing AGY launchers because $classic already exists." >&2
      return 1
    fi
    if [[ -L "$target" ]]; then
      cp -P "$target" "$classic"
    else
      ln "$target" "$classic"
    fi
  elif [[ ! -e "$target" && ! -L "$target" ]]; then
    if [[ -x "$classic" ]]; then
      return 0
    fi
    local upstream
    upstream="$(type -P agy)" || return 1
    ln -s "$upstream" "$classic"
  else
    return 1
  fi
}

install_layer() {
  local source_dir="$1"
  local skip_zen="$2"

  while IFS= read -r -d '' source_path; do
    local relative_path="${source_path#"$source_dir"/}"
    if [[ "$skip_zen" == "yes" && ( "$relative_path" == "zen" || "$relative_path" == zen/* ) ]]; then
      continue
    fi
    if [[ "$platform" == macos ]]; then
      # Fish supplies the macOS Copilot wrapper. Never install the Linux --allow-all launcher.
      if [[ "$relative_path" == bin/copilot || "$relative_path" == .config/ghostty/config.in ]]; then
        continue
      fi
      if [[ "$source_dir" == "$COMMON_DIR" && -f "$PLATFORM_DIR/$relative_path" ]]; then
        continue
      fi
    fi
    if [[ "$relative_path" == ".local/bin/agy" ]] && ! preserve_agy_cli; then
      continue
    fi
    install_file "$source_path" "$relative_path"
  done < <(find "$source_dir" \( -type f -o -type l \) -print0)
}

install_pi_preferences() {
  local settings_path=".pi/agent/settings.json"
  local merged_settings
  merged_settings="$(mktemp)"
  if ! python3 - "$HOME/$settings_path" > "$merged_settings" <<'PY'
import json
import sys
from pathlib import Path

path = Path(sys.argv[1])
settings = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
if not isinstance(settings, dict):
    raise SystemExit(f"Pi settings must be a JSON object in {path}")
settings.update(
    theme="eva-01",
    quietStartup=True,
    showHardwareCursor=True,
    hideThinkingBlock=True,
)
settings.setdefault("fullscreenWheelScrollLines", "auto")
# Fullscreen Pi handles link clicks even before tmux has an attached client.
settings.setdefault("terminal", {}).setdefault("hyperlinks", True)
print(json.dumps(settings, indent=2, ensure_ascii=False))
PY
  then
    rm -f "$merged_settings"
    return 1
  fi

  if ! cmp -s "$merged_settings" "$HOME/$settings_path"; then
    install_file "$merged_settings" "$settings_path"
  fi
  rm -f "$merged_settings"
}

install_codex_shell_integration() {
  local startup_file
  local source_line='. "$HOME/.config/eva/codex-shell.sh"'
  for startup_file in .bashrc .zshrc; do
    if [[ -f "$HOME/$startup_file" ]] && ! grep -Fxq "$source_line" "$HOME/$startup_file"; then
      backup_target "$startup_file" "$HOME/$startup_file"
      printf '\n%s\n' "$source_line" >> "$HOME/$startup_file"
    fi
  done

  local native_codex="$HOME/.codex/packages/standalone/current/bin/codex"
  local codex_link="$HOME/.local/bin/codex"
  if [[ -L "$codex_link" && "$(readlink "$codex_link")" == codex-eva && -x "$native_codex" ]]; then
    backup_target .local/bin/codex "$codex_link"
    ln -sfn "$native_codex" "$codex_link"
  fi
}

install_tree_to_root() {
  local source_dir="$1"
  local target_root="$2"

  while IFS= read -r -d '' source_path; do
    local relative_path="${source_path#"$source_dir"/}"
    install_file "$source_path" "$relative_path" "$target_root"
  done < <(find "$source_dir" \( -type f -o -type l \) -print0)
}

install_eva_virtual_click() {
  local protocol="$ROOT_DIR/scripts/protocols/wlr-virtual-pointer-unstable-v1.xml"
  local source="$ROOT_DIR/scripts/eva-vclick.c"
  local wrapper="$ROOT_DIR/scripts/eva-vclick-current.sh"
  local build_dir
  build_dir="$(mktemp -d)"

  if ! command -v wayland-scanner >/dev/null 2>&1 \
    || ! command -v "${CC:-cc}" >/dev/null 2>&1 \
    || ! pkg-config --exists wayland-client; then
    rm -rf "$build_dir"
    echo "Missing Wayland build dependencies for the Noctalia hover anchor." >&2
    echo "Install wayland-scanner, a C compiler, and wayland-client development files." >&2
    exit 1
  fi

  if ! wayland-scanner client-header "$protocol" \
      "$build_dir/wlr-virtual-pointer-unstable-v1-client-protocol.h" \
    || ! wayland-scanner private-code "$protocol" \
      "$build_dir/wlr-virtual-pointer-unstable-v1-client-protocol.c" \
    || ! "${CC:-cc}" -O2 -Wall -Wextra -I"$build_dir" "$source" \
      "$build_dir/wlr-virtual-pointer-unstable-v1-client-protocol.c" \
      -o "$build_dir/eva-vclick" $(pkg-config --cflags --libs wayland-client); then
    rm -rf "$build_dir"
    echo "Failed to build the Noctalia hover anchor helper." >&2
    exit 1
  fi

  install_file "$build_dir/eva-vclick" ".local/bin/eva-vclick"
  install_file "$wrapper" ".local/bin/eva-vclick-current"
  rm -rf "$build_dir"
}

if "$pi_only"; then
  while IFS= read -r -d '' source_path; do
    install_file "$source_path" "${source_path#"$COMMON_DIR"/}"
  done < <(find "$COMMON_DIR/.pi" \( -type f -o -type l \) -print0)
  install_pi_preferences
  exit
fi

if [[ "$platform" == "linux" && -f "$HOME/.local/bin/noctalia" \
  && ! -e "$HOME/.local/libexec/noctalia-eva" ]] \
  && [[ "$(head -c 4 "$HOME/.local/bin/noctalia" | od -An -tx1 | tr -d ' \n')" == "7f454c46" ]]; then
  mkdir -p "$HOME/.local/libexec"
  cp -p "$HOME/.local/bin/noctalia" "$HOME/.local/libexec/noctalia-eva"
fi

if [[ "$platform" == macos ]]; then
  fish_binary="$(type -P fish || true)"
  if [[ -z "$fish_binary" ]]; then
    echo 'Fish is required for Ghostty. Run scripts/bootstrap.sh macos first.' >&2
    exit 1
  fi
  ghostty_config="$(mktemp)"
  trap 'rm -f "$ghostty_config"' EXIT
  python3 - "$PLATFORM_DIR/.config/ghostty/config.in" "$fish_binary" > "$ghostty_config" <<'PY'
from pathlib import Path
import shlex, sys

template = Path(sys.argv[1]).read_text()
if template.count('@RICE_V2_FISH_BINARY@') != 1:
    raise SystemExit('Invalid Fish command placeholder in Ghostty template')
print(template.replace('@RICE_V2_FISH_BINARY@', shlex.quote(sys.argv[2])), end='')
PY
  install_file "$ghostty_config" .config/ghostty/config
fi

install_layer "$COMMON_DIR" yes
install_layer "$PLATFORM_DIR" no
install_codex_shell_integration
install_pi_preferences

if [[ "$platform" == "linux" ]]; then
  "$ROOT_DIR/scripts/configure-sudo-session.sh"
  "$ROOT_DIR/scripts/configure-linux-greetd.sh"
  install_eva_virtual_click
  if command -v balooctl6 >/dev/null 2>&1 \
    && systemctl --user daemon-reload \
    && systemctl --user enable kde-baloo.service \
    && systemctl --user restart kde-baloo.service \
    && balooctl6 enable >/dev/null; then
    :
  else
    echo "Could not enable Baloo video metadata indexing; install the baloo package and run balooctl6 enable." >&2
  fi

  if [[ -f /usr/share/applications/smplayer.desktop ]]; then
    "$ROOT_DIR/scripts/configure-linux-video-defaults.sh"
  else
    echo "SMPlayer is not installed; video MIME defaults were not changed." >&2
  fi

  if command -v systemctl >/dev/null 2>&1 \
    && systemctl --user daemon-reload \
    && systemctl --user enable --now eva-wallpaper-rotation.timer; then
    :
  else
    echo "Could not enable the EVA wallpaper rotation timer; run systemctl --user enable --now eva-wallpaper-rotation.timer." >&2
  fi

  if command -v systemctl >/dev/null 2>&1 \
    && systemctl --user daemon-reload \
    && systemctl --user enable --now eva-video-movie-indexer.timer \
    && systemctl --user start --no-block eva-video-movie-indexer.service; then
    :
  else
    echo "Could not enable the Yazi video indexer timer; run systemctl --user enable --now eva-video-movie-indexer.timer." >&2
  fi

  if [[ -x /usr/share/losslesscut/losslesscut ]]; then
    if ! "$ROOT_DIR/scripts/linux/apply-losslesscut-theme.sh"; then
      echo "LosslessCut is installed, but its EVA theme could not be prepared." >&2
      echo "Run scripts/linux/apply-losslesscut-theme.sh after installing the ASAR tool." >&2
    fi
  fi
fi

if [[ -d "$ROOT_DIR/wallpapers" ]]; then
  if [[ "$platform" == "macos" ]]; then
    install_tree_to_root "$ROOT_DIR/wallpapers" "$HOME/.local/share/macbook-rice-v2/wallpapers"
  elif [[ "$platform" == "linux" ]]; then
    install_tree_to_root "$ROOT_DIR/wallpapers" "$HOME/Pictures/Wallpapers/EVANGELION"
  fi
fi

if [[ "$platform" == "linux" && -d "$COMMON_DIR/.vscode/extensions" ]]; then
  install_tree_to_root "$COMMON_DIR/.vscode/extensions" "$HOME/.vscode-oss/extensions"
fi

if [[ "$platform" == "linux" ]]; then
  "$ROOT_DIR/scripts/install-code-extensions.sh"
fi

if [[ -d "$COMMON_DIR/zen" ]]; then
  "$ROOT_DIR/scripts/configure-zen.sh" "$COMMON_DIR/zen" "$BACKUP_DIR/zen"
fi

if [[ "$platform" == linux ]]; then
  chmod u+x "$HOME/bin/copilot" "$HOME/bin/code" "$HOME/bin/losslesscut" "$HOME/bin/notes" "$HOME/bin/update" 2>/dev/null || true
  find "$HOME/.local/bin" -type f -name 'rice-*' -exec chmod u+x {} + 2>/dev/null || true
  find "$HOME/.local/bin" -type f \( -name 'screenshot-*' -o -name 'paste-*' \) -exec chmod u+x {} + 2>/dev/null || true
fi
rm -rf "$BACKUP_MARKER_DIR"

echo "Installed common EVA-01 configuration and the $platform platform layer."
echo "Backups, if any, are in:"
echo "  $BACKUP_DIR"
if [[ "$platform" == "macos" ]]; then
  echo
  echo 'For full desktop setup, run scripts/macos/install-desktop.sh.'
fi
