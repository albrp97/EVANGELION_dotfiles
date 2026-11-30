#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "Linux image defaults require Linux." >&2
  exit 1
fi

if ! command -v xdg-mime >/dev/null 2>&1; then
  echo "xdg-mime is required to configure image defaults." >&2
  exit 1
fi

desktop_id="com.interversehq.qView.desktop"
if [[ ! -f "/usr/share/applications/$desktop_id" ]]; then
  echo "qView desktop entry not found: /usr/share/applications/$desktop_id" >&2
  exit 1
fi

image_mimes=(
  image/bmp
  image/gif
  image/jpeg
  image/jpg
  image/png
  image/webp
  image/tiff
  image/avif
  image/heif
  image/heic
  image/jxl
  image/svg+xml
  image/x-icon
  image/x-xcf
  image/x-portable-pixmap
  image/x-tga
)

for mime in "${image_mimes[@]}"; do
  xdg-mime default "$desktop_id" "$mime"
done

echo "qView is now the default application for common image MIME types."
