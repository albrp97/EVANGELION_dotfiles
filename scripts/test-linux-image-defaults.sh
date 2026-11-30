#!/usr/bin/env bash
set -euo pipefail

expected="com.interversehq.qView.desktop"
mimes=(image/png image/jpeg image/webp image/gif image/bmp image/svg+xml image/tiff)

for mime in "${mimes[@]}"; do
    actual="$(xdg-mime query default "$mime")"
    if [[ "$actual" != "$expected" ]]; then
        echo "$mime opens with '$actual', expected '$expected'" >&2
        exit 1
    fi
done

command -v qview >/dev/null
echo "Linux image viewer defaults functionality passed."
