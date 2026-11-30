#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
wrapper="$root_dir/dotfiles/linux/.local/bin/rice-smplayer-mpv"
playlist="$root_dir/dotfiles/linux/.config/smplayer/playlist.ini"
active_playlist="${XDG_CONFIG_HOME:-$HOME/.config}/smplayer/playlist.ini"
work_dir="$(mktemp -d /tmp/eva-smplayer-playback-test.XXXXXX)"

cleanup() {
    rm -rf "$work_dir"
}
trap cleanup EXIT

test -x "$wrapper"
command -v ffmpeg >/dev/null

for config in "$playlist" "$active_playlist"; do
    grep -Fxq 'repeat=true' "$config"
    grep -Fxq 'shuffle=true' "$config"
    grep -Fxq 'automatically_play_next=true' "$config"
done

grep -Fq -- '--loop-file=no' "$wrapper"
if grep -Fq -- '--loop-file=inf' "$wrapper"; then
    echo "wrapper still forces mpv looping" >&2
    exit 1
fi

ffmpeg -loglevel error -f lavfi -i testsrc=duration=1:size=64x64:rate=10 \
    -f lavfi -i sine=duration=1 -shortest -y "$work_dir/clip.mkv"

# mpv must reach end-of-file and exit on its own; a looping file would hit the timeout (exit 124).
timeout 20s "$wrapper" --vo=null --ao=null "$work_dir/clip.mkv" >/dev/null 2>&1

echo "Linux SMPlayer playback functionality passed."
