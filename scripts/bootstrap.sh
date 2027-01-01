#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
platform="${1:-}"
if [[ -n "$platform" ]]; then
  shift
else
  case "$(uname -s)" in
    Darwin) platform=macos ;;
    Linux) platform=linux ;;
    *) echo "Unsupported operating system: $(uname -s)" >&2; exit 1 ;;
  esac
fi

case "$platform" in
  linux) exec "$ROOT_DIR/scripts/bootstrap-linux.sh" "$@" ;;
  macos) exec "$ROOT_DIR/scripts/macos/bootstrap-tools.sh" "$@" ;;
  *) echo "Usage: $0 [macos|linux]" >&2; exit 2 ;;
esac
