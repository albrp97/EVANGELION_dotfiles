#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT_DIR/dotfiles/linux/.config/noctalia/config.toml"
MANIFEST="$ROOT_DIR/dotfiles/linux/.local/share/noctalia/plugins/eva-control-center/plugin.toml"
WIDGET="$ROOT_DIR/dotfiles/linux/.local/share/noctalia/plugins/eva-control-center/widget.luau"

python3 - "$CONFIG" "$MANIFEST" <<'PY'
import sys
import tomllib

config_path, manifest_path = sys.argv[1:3]
with open(config_path, "rb") as file:
    config = tomllib.load(file)
with open(manifest_path, "rb") as file:
    manifest = tomllib.load(file)

members = config["bar"]["default"]["capsule_group"][2]["members"]
if members != ["eva_cpu", "eva_ram", "eva_gpu", "eva_ssd"]:
    raise SystemExit(f"Unexpected system capsule members: {members!r}")

ssd_widget = config["widget"]["eva_ssd"]
if ssd_widget["type"] != "evangelion/control-center:ssd":
    raise SystemExit("The Linux bar does not register the SSD widget.")

widget_ids = {widget["id"] for widget in manifest["widget"]}
if "ssd" not in widget_ids:
    raise SystemExit("The control-center plugin manifest does not register ssd.")
PY

if ! grep -Fq 'ssd = 40' "$WIDGET" ||
  ! grep -Fq 'elseif kind == "ssd"' "$WIDGET" ||
  ! grep -Fq 'df -P /' "$WIDGET"; then
  echo "The SSD widget does not contain its fixed-width df-backed metric path." >&2
  exit 1
fi

ssd_percent="$(
  LC_ALL=C df -P / |
    awk 'NR == 2 { gsub("%", "", $5); print $5 }'
)"
if [[ ! "$ssd_percent" =~ ^[0-9]+$ ]] || ((ssd_percent < 0 || ssd_percent > 100)); then
  echo "The root filesystem returned an invalid SSD usage percentage: $ssd_percent" >&2
  exit 1
fi

printf 'Linux Noctalia SSD metric functionality passed: %s%% used.\n' "$ssd_percent"
