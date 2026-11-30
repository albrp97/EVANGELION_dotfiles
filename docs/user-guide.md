# EVA-01 rice user guide

## Core idea

This setup keeps the same Pastel EVA-01 terminal and application language on
macOS and Linux while allowing each operating system to use its native window
manager and service model. Shared files live in `dotfiles/common`; macOS and
Linux files live in their respective platform directories.

Install the current platform with:

```sh
scripts/bootstrap.sh
scripts/install-dotfiles.sh
```

Zen styling is applied to detected profiles. Linux Code OSS transparency is
generated separately with `scripts/linux/apply-code-transparency.sh` because
the patched bundle is machine-generated and should not be committed.

## Shared workflow

- **Ghostty**, **Kitty**, **Yazi**, **Starship**, **btop**, **Fastfetch**, **VS Code**, **Zen**, and **Copilot** use the same EVA palette.
- **Yazi** uses the shared EVA theme, plugins, archive helpers, Starship header, and Git metadata on both systems.
- **Copilot** inherits the terminal ANSI palette through `~/bin/copilot`, so its `default` theme remains intentionally terminal-driven.
- **VS Code** uses the local `EVA-01 Pastel` theme and icon extension.
- On Linux, `update` shows pacman/AUR/Flatpak packages split into ready and staged sections before asking for confirmation. Pacman may include a staged package only when it is required, or is a direct dependency of a required package, to complete a safe dependency transition.
- SMPlayer uses the system mpv through a small compatibility wrapper so current mpv releases do not reject SMPlayer's obsolete X11 keyboard option.

## Linux

The complete Linux behavior inventory, including every Hyprland shortcut,
wallpaper/service rule, application integration, config owner, and recovery
command, is maintained in [linux-features.md](linux-features.md).

The Linux layer targets CachyOS/Arch with Hyprland under UWSM and Noctalia.
Super-arrow focus uses the EVA geometry-aware grid, while Super+Shift moves
windows. Kitty and Ghostty share the EVA terminal palette; Fish initializes
Starship and the staged updater; Solaar, Satty, wl-clipboard, grim, and slurp
provide the hardware, screenshot, and clipboard helpers.

Dolphin's main window is tiled by the EVA grid rather than being forced to
float, so you can keep Dolphin and LosslessCut visible together and drag media
files between them. Only matching utility and dialog windows are floated.
For video details, Dolphin's **Height**, **Width**, and **Frame Rate** columns
use Baloo's FFmpeg metadata extractor; if they are blank, follow the
[Dolphin metadata recovery steps](manual-config.md#dolphin-video-metadata-columns).
Right-click any folder in Dolphin and choose **Open in Yazi** to launch Kitty
with Yazi at that folder.

Common Linux shortcuts:

| Action | Shortcut |
| --- | --- |
| Focus left/down/up/right | Super+Arrow |
| Move window left/down/up/right | Super+Shift+Arrow |
| Close focused window | Super+Q |
| Toggle floating | Super+Alt+Space |
| Fullscreen | Super+D |
| Workspace 1-9 | Super+1..9 |
| Move window to workspace 1-9 | Super+Shift+1..9 |
| Open default file explorer | Super+Shift+E |
| Open Yazi | Super+E |
| Open Yazi at the focused Dolphin folder | Super+Shift+Y |
| Save in the focused application | Super+S |
| Toggle the special workspace | Super+Alt+S |
| Region screenshot to clipboard | Super+P |
| Clipboard panel | Super+Shift+V |
| Wallpaper panel | Super+Shift+W |

Within Code OSS, `Super+,` toggles the primary side bar, `Super+/` toggles the
secondary/auxiliary side bar, and `Super+.` toggles the Status Bar. The Linux
keybindings file uses `meta` with literal punctuation (`meta+,`, `meta+/`, and
`meta+.`) for these shortcuts.

Linux-specific details and reload commands are in
[docs/manual-config.md](manual-config.md). The Linux Code OSS wrapper is
`~/bin/code`. It launches normal GUI commands such as `code .` as a detached
UWSM service, so the terminal remains usable; use `code --wait` when you
intentionally want the command to stay in the foreground. Run the transparency
setup again after a Code OSS package upgrade.

Run `notes` from any terminal directory to open
`~/code/notes/txt/Todo.md` in Code OSS. The launcher uses the same transparent
Code OSS wrapper as `code`; set `RICE_NOTES_FILE=/path/to/file` to open a
different notes file.

Hyprland terminal swallowing is intentionally disabled, so opening SMPlayer,
Code OSS, or another GUI application from Kitty or Yazi does not hide the
terminal until the application closes. If that behavior returns, follow the
recovery steps in [docs/manual-config.md](manual-config.md#terminal-windows-disappearing-after-launching-gui-apps).

### LosslessCut

Linux bootstrap installs the official `losslesscut-bin` AUR package. After
installing it during an existing session, run
`noctalia msg config-reload` so its launcher refreshes the desktop application
list. Open it with `Super+Space`, type `LosslessCut`, and press Enter. If it
appears in search but does not launch, follow the desktop-entry recovery steps
in [docs/manual-config.md](manual-config.md#losslesscut-eva-theme-recovery).

Typical lossless cutting workflow:

1. Drag a video or audio file into the window, or press `Ctrl+O`.
2. Move the playhead to the desired start and press `I`; move it to the end
   and press `O`.
3. Press `+` to create another segment, `B` to split at the playhead, and
   `Backspace` to remove a segment or cutpoint.
4. Leave **Export mode** on **Separate files** for individual clips, or choose
   **Merge cuts** to join the selected segments in their timeline order.
5. Press `E` or click **Export**, review the options, then confirm the export.

Normal exports copy the existing audio/video streams instead of re-encoding
them, so they are fast and preserve quality; the original file is not
modified. Changing the output format performs a lossless remux when the
container supports the existing codecs. Use **Smart Cut** only when a cut must
land between keyframes; it is experimental, while ordinary keyframe cutting is
usually more reliable. If a merge fails, the source files generally need
matching codec parameters. The camera button or `C` saves a full-resolution
snapshot, and `Shift+/` opens the complete shortcut editor.

LosslessCut uses the Pastel EVA-01 overlay generated by
`scripts/linux/apply-losslesscut-theme.sh`: dark violet surfaces match
qBittorrent, green actions mark successful/export operations, orange marks
warnings, and rose marks destructive states. Re-run that script after a
`losslesscut-bin` update, then restart the app.

### DaVinci Resolve

DaVinci Resolve Free 21.0.4 is installed from the CachyOS repository. Its
system desktop entry is indexed by Noctalia automatically. If it was installed
while Noctalia was already running, refresh the list with:

```sh
update-desktop-database ~/.local/share/applications
noctalia msg config-reload
```

Open `Super+Space`, search for **DaVinci Resolve**, and press Enter. Resolve
uses XWayland on this Wayland session, so its XWayland window is normal. Verify
the installed edition and launcher with:

```sh
pacman -Q davinci-resolve
gtk-launch DaVinciResolve
```

To reinstall or repair the Free package:

```sh
sudo pacman -S davinci-resolve
```

Linux Resolve Free still needs the media-preparation TUI for some H.264/H.265
video and AAC audio combinations.

### Preparing media for Resolve

Linux Resolve Free does not decode every common camera or LosslessCut format.
Run the EVA media-preparation TUI before importing files:

```sh
resolve-media --dry-run --root ~/Documents/edit
resolve-media
```

It converts only files that need preparation to verified DNxHR SQ/PCM MXF
outputs. Ten-bit sources use DNxHR HQX. This is the fastest
Resolve-compatible path on this machine: FFmpeg has no GPU DNxHR encoder, and
the tested GPU ProRes path is slower. Navigate with
`Right`/`l` to enter folders, `Left`/`h`/`Backspace` to go up, `Space` to
select, and `Enter` to convert the selection or the current folder recursively.

Fast mode uses bounded parallel conversion automatically. Use
`resolve-media --jobs 1` to force sequential processing, or `--jobs N` to set
the worker count explicitly. Performance mode defaults to `auto`: while a
batch is running, the system temporarily switches to `performance` through
`powerprofilesctl` and restores the profile that was active before the batch.
Disable this with `--performance-mode off`; the TUI `p` key cycles the mode.

Use `resolve-media --profile lossless` when mathematical losslessness is
required; that profile uses FFV1/PCM Matroska and retains the CUDA/Vulkan path
with CPU fallback. The old `--profile dnxhr` option remains an alias for the
fast profile.

Generated `.mxf` files are Resolve intermediates. Audio-only conversions use
`.mkv`, with the same SMPlayer association as `.mp4` files, including the
common Matroska MIME aliases.

Original deletion is enabled by default for completed, verified conversions,
but the TUI asks for confirmation and moves each original to Trash immediately
after its own output is verified, rather than deleting files irreversibly. Use
`resolve-media --keep-originals` when you want to retain every source. The repair and test commands are documented in
[manual-config.md](manual-config.md#resolve-media-preparation-tui-recovery).

### Fast video concatenation

To join the videos in `~/Documents/edit/copy` in filename order:

```sh
resolve-concat
```

The command chooses the most common resolution and lowest frame rate. It uses
universal MP4 output: H.264 High 8-bit `yuv420p`, BT.709, and AAC-LC stereo at
48 kHz/192 kb/s. The default GPU path is NVENC for speed; use `--gpu off` for
`libx264` slow/CRF 20. Mixed parameters such as 30 fps and 29.97 fps trigger
per-file H.264/AAC normalization with three bounded workers, followed by a
fast stream-copy join. Use `--jobs N` to change the worker count or
`--strategy single` to use the older single filter graph. The output is
`~/Documents/edit/copy-concatenated-<detected-rate>fps.mp4` (29.97 fps for the
current folder), and originals are preserved.

Audio is measured per source and gain-balanced toward mean RMS `-35 dBFS` and
median absolute sample level `-50 dBFS`, with an estimated `-1 dBFS` peak cap.
These are approximate targets: one gain cannot independently force both
statistics without changing the source dynamics. Use
`--audio-normalization off` to retain original gain. LosslessCut remains useful
for manual cuts, but it cannot apply this per-file audio tuning.
The measured speed comparison and implemented parallel design are documented in
`~/code/resolve-media-tui/FAST-CONCAT-RESEARCH.md`.

## macOS

The legacy macOS layer uses yabai/skhd for tiling and bindings. MacBook Rice v2
uses AeroSpace for tiling and virtual workspaces, float-only Yabai for hover
focus, Karabiner for right-Command HyprMod and the `Command+Space` launcher,
SketchyBar for the top bar, JankyBorders for focus borders, LinearMouse for
external mouse tuning, and Ghostty for the terminal. It also applies the
closest supported dark, purple, and wallpaper-tinted macOS system settings.

## HyprMod

HyprMod is right Command mapped through Karabiner to:

```text
Command + Option + Control
```

Shift is not part of the base chord, so `HyprMod+Shift` remains available for moving windows.

## Main shortcuts

| Action | Shortcut |
| --- | --- |
| Open Ghostty | HyprMod+T |
| Open Ghostty | Command+Space, then T or Enter |
| Open pinned fastfetch console | Command+Space, then Y |
| Open Zen | HyprMod+Z |
| Open Zen | Command+Space, then Z |
| Open VS Code | HyprMod+V |
| Open VS Code | Command+Space, then V |
| Open Yazi in Ghostty | HyprMod+E |
| Open Yazi in Ghostty | Command+Space, then E |
| Close focused window | HyprMod+Q or Command+Q |
| Focus left/down/up/right | Command+Arrow |
| Move/swap window left/down/up/right | Command+Shift+Arrow |
| Grow focused window width | Command+= |
| Shrink focused window width | Command+- |
| Toggle floating/tiled | HyprMod+F |
| Focus left/down/up/right | HyprMod+H/J/K/L |
| Swap window left/down/up/right | HyprMod+Shift+H/J/K/L |
| Workspace 1-9 | Command+1..9 |
| Move window to workspace 1-9 | Command+Shift+1..9 |
| Toggle fullscreen | HyprMod+Shift+F |
| Balance layout | HyprMod+B |
| Search apps/files with Raycast | Command+Space, then Space |
| Region screenshot to clipboard | Command+Space, then S |

## macOS bars

The setup auto-hides the native Dock and menu bar. SketchyBar stays at the top edge with a transparent bar background and solid EVA widget bubbles at the `window` layer: above app windows, but not above macOS system UI. This lets the native menu bar reveal and receive clicks when the pointer reaches the screen edge without obscuring the custom bar. yabai reserves exact external bar space plus a very small top padding so tiled windows sit close to the bar without colliding with it. The bar follows the reference rice layout: power, compact date/time, and workspace circles on the left, with a roomy fixed-width CPU/RAM/SSD capsule followed by weather and battery. Workspace circles are purple except the active one, which is green. Brightness, Wi-Fi, network traffic, and volume remain hidden. CPU, RAM, and SSD usage refresh every two seconds and use equal 56-column metric cells. The outer capsule margins are equal, and the visible CPU/RAM/SSD separators are now approximately four pixels wide. Values are zero-padded below 10% so their labels do not jump. Any system metric at 80% or higher turns its icon and percentage orange. All pills use the same six-pixel visual gap. Battery text is green at 70% or higher, orange while charging below 95% or below 30%, and purple otherwise. Plug/unplug changes update through SketchyBar's power-source event instead of waiting for polling.

Click the power bubble to open the EVA power dashboard in Ghostty. It animates out from the power-button area into a terminal-style grid and collapses back toward the button when closed. It is not an Apple dialog and not a SketchyBar list. It shows live battery/display/session status, can lock the screen, turn the display off, sleep, toggle a 30-minute caffeinate session, restart the rice services, or arm logout/restart/shutdown confirmations. Click a command tile or press its letter; press Escape/Q, click the power bubble again, or click/focus outside the dashboard to close it.

Desktop icons are hidden. Screenshot shortcuts are disabled so `Command+Shift+1..9` can be used for moving windows without creating screenshots. `Command+Space` is the rice launcher on built-in and the current Flow2/Lofree Bluetooth keyboard; native Spotlight's own shortcut is disabled so it cannot steal the chord. Press Space again to open Raycast as the Spotlight replacement. Launcher keys also work if Command is still held, so `Command+Space`, then `Command+T`, opens Ghostty.

LinearMouse owns mouse scroll behavior and starts at login through the rice LaunchAgent. It reverses vertical wheel scrolling for mouse-category devices while leaving the MacBook trackpad alone, and the tracked per-device profiles add a smoothed scroll curve where needed so the wheel feels less jumpy than stock macOS. If macOS prompts for permissions, grant LinearMouse Accessibility access.

With yabai, workspaces are native macOS Desktops. `Command+2..9` works only after those Desktops exist. Either create them manually in Mission Control or enable the yabai scripting addition so the helper scripts can create missing spaces.

The SketchyBar workspace dots are intentionally conservative: the bar only draws dots up to the highest primary-display workspace that is currently in use. A space counts as "in use" when it is visible, focused, or contains at least one window. That keeps the bar compact when only workspace 1 is active, while still expanding naturally as you start using workspaces 2, 3, and beyond.

## External monitor and lid close

When a dock or external display is connected, `rice-display-route` prefers the external display, moves normal windows there, and keeps focus on it. The MacBook panel is no longer force-disabled in software, because that path proved unreliable on this macOS/display stack and could leave the laptop screen unavailable after undocking. For true single-screen behavior, use normal macOS clamshell mode by closing the lid while power, dock, keyboard, and mouse stay connected.

## Terminal workflow

- `ls`, `ll`, and `la` use `eza`.
- `cat` uses `bat`.
- `grep` uses `ripgrep`.
- `top` uses `btop`, and `btop` inherits the tracked `eva01-pastel` theme with transparent Ghostty background, lavender structure, green live metrics, orange warning ramps, and rose high-usage peaks.
- `lg` opens Lazygit.
- `y` opens Yazi and changes the shell directory to the directory where Yazi exits. `Command+Space`, then `E`, opens Yazi directly in Ghostty. `Command+Space`, then `Y`, opens a dedicated Ghostty/tmux console with fastfetch pinned in a top pane and an interactive shell below it. Yazi uses transparent normal surfaces so the terminal wallpaper and Hyprland blur remain visible, while full separator borders, Starship in the header, and Git status keep the EVA styling.
- zsh uses ghost-text autosuggestions, live completion menus, syntax highlighting, and Carapace command completions. Completion UI colors are forced through the EVA palette: purple/lavender for values, green for valid commands/highlights, orange for warnings, rose for errors, and muted lavender for descriptions. `Right Arrow` moves the cursor normally, `Command+Right` accepts the full ghost suggestion, `Option+Right` accepts/moves by the next word, `Tab` inserts/enters the best completion, and `Down` opens or moves through the completion menu.
- New interactive terminal sessions show a fastfetch splash once, using the ArtZen-style `#` HANKA ROBOTICS logo recolored through the EVA palette, with a two-column essentials panel underneath. It hides the username/host title, removes GPU/usage clutter, shows total RAM and simple battery percent, and adds concise weather. Run `FASTFETCH_DISABLE=1 exec zsh` to suppress it for that session.
- Ghostty, VS Code, and SketchyBar use `Liga SFMono Nerd Font`, a Nerd-patched SF Mono variant close to Apple's default terminal font. Ligatures are disabled where supported so it stays squared and terminal-like; Ghostty uses macOS font thickening and VS Code uses weight `500` at size `14.7` for a slightly heavier, larger read.
- New terminal windows suppress the macOS `Last login` banner through `~/.hushlogin`.
- `copilot` starts with `--allow-all` automatically in interactive zsh sessions; `COPILOT_ALLOW_ALL=true` is also exported for tool approvals.
- Starship uses a green user segment, a lavender current-directory segment, an orange Git branch/status segment, an orange final cap, and a green `❯` prompt. Runtime segments are not forced into the main bar, so empty powerline blocks do not appear.

### Yazi keys

Yazi probes local video files with `ffprobe` in the background. The file list
shows dimensions, frame rate, and duration beside detected videos, and the
file spot/details view includes the same values plus stream information. Probe
results are cached by file size and modification time, including failed
probes, so broken or incomplete videos do not repeatedly launch `ffprobe`.
On Linux, the movie indexer scans only `~/Videos` through a user systemd timer
and persists technical and movie metadata under
`~/.cache/yazi/video-info/movie-cache.json`. Previewing a video reads that
cache and never waits for Wikidata or FilmAffinity network requests.

| Key | Action |
| --- | --- |
| `'e` | Mount and open the 4.5 TB Elements external HDD |
| `'w` | Mount and open the Windows files partition |
| `'h` / `'c` / `'d` / `'D` / `'.` | Jump to Home, `~/Documents/code`, Downloads, Documents, or `~/.config` |
| `l`, Right, Enter | Smart enter: enter folders, or open selected files with their associated application |
| `;c` / `;t` / `;f` | Open current folder in VS Code, open Kitty here, reveal hovered file in Dolphin |
| `;r` | Run the hovered file with Python 3 |
| `;x` / `;z` / `;Z` | Extract hovered archive into a same-named folder, zip selected files/folders, or zip hovered item |
| `;v` / `;V` | Toggle the preview pane, or maximize/restore preview |
| `;/` / `;p` / `;m` | Smart filter, smart paste into hovered folder, chmod selected files |
| `;lg` / `;ls` / `;lm` / `;ln` | Switch line mode to Git, size, modified time, or none |
| `,l` / `,L` | Sort by video length ascending, or reverse |

### Yazi movie-aware video preview

For recognizable movie filenames, the shared `video-info.yazi` previewer keeps
Yazi's native video frame at the top of the preview column and places a
scrollable metadata panel below it. Ordinary videos and extras such as trailers,
featurettes, interviews, commentaries, and deleted scenes keep the technical
preview without an online movie match.

The panel can include:

- Technical fields: resolution, frame rate, duration, codec, profile, pixel
  format, container, and every detected audio track.
- Audio layout: mono, stereo, 5.1, 7.1, or the reported channel count, plus
  language and track title when embedded.
- Movie fields: title, original title, year, FilmAffinity score, runtime,
  director, genre, cast, composer, cinematography, writer, producer, country,
  synopsis, IMDb ID, and source identifiers when available.

Movie recognition uses common release names such as `Title (Year)` and
`Title.Year`; a generic file inside a `Movie (Year)` directory can inherit the
directory title. The background indexer sends only the normalized title and
year. The media file, its contents, and its path are never uploaded.

Wikidata supplies the identity and credits. FilmAffinity supplies the score
and additional page details through the `r.jina.ai` text proxy because direct
FilmAffinity requests are Cloudflare-protected. FilmAffinity is best effort:
the preview still works with technical metadata and Wikidata if the proxy is
unavailable or the page format changes.

Use `J` and `K` in the normal Yazi preview to scroll the metadata panel down
and up. The displayed frame stays fixed while the text moves. To disable all
online enrichment for a session, start Yazi with:

```sh
YAZI_VIDEO_INFO_OFFLINE=1 yazi
```

Restart Yazi after changing this environment variable or the plugin. Technical
metadata is cached by file URL, size, and modification time. On Linux, matching
movie entries survive Yazi restarts. The timer reprocesses changed files and
removes entries for deleted files. Run a full refresh manually after changing
the lookup code or when you want to retry failed network lookups:

```sh
systemctl --user start --no-block eva-video-movie-indexer.service
~/.local/bin/rice-yazi-video-indexer --refresh
```

The normal timer runs every 10 minutes after login, and opening Yazi also
kicks the service without blocking the file manager. Files outside `~/Videos`
still receive technical metadata, but are never sent to online movie lookup.

## Theme and wallpapers

The active theme is **Pastel EVA-01**: Rosé Pine/Nord softness with EVA-01 identity. The palette reference lives at `docs/eva01-palette.png` and `docs/eva01-palette.svg`.

Color importance:

| Family | Use |
| --- | --- |
| Purple 38% | Identity, focused UI, active workspaces, keywords/headings |
| Green 20% | Active window border, success/live indicators, functions, links |
| Dark surfaces 22% | Wallpaper-compatible backgrounds, panels, terminals |
| Lavender 8% | Wallpaper highlight, strings, types/classes |
| Orange 5% | Numbers, warnings, rare attention |
| Rose/magenta 4% | Errors and rare secondary neon |
| Text/muted lavender 3% | Foreground and muted labels |

`wallpapers/` contains the selected wallpaper set. On macOS,
`rice-random-wallpaper` chooses one randomly on demand, and
`scripts/start-services.sh` applies one immediately at startup. The
display-route helper reapplies the cached wallpaper when monitors change so
plugged-in screens repaint correctly. Automatic rotation runs every 30 minutes
through a hidden SketchyBar timer item, not a LaunchAgent, so macOS does not add
a separate “background activity” notification for it. On Linux, the same helper
uses Noctalia and `eva-wallpaper-rotation.timer` to select a different image
from `~/Pictures/Wallpapers/EVANGELION` every 30 minutes. Linux wallpaper
changes use Noctalia's fade transition only.

## Screenshots

`Command+Space`, then `S`, starts macOS region selection and copies the selected image directly to the clipboard. Drag the region, release, then paste with `Command+V`.

## Trusted downloads blocked by Gatekeeper

For a trusted installer that macOS blocks with “Apple could not verify this is free of malware”, run:

```sh
rice-open-trusted-download ~/Downloads/file-name
```

This bypasses quarantine for that one file only. Gatekeeper stays enabled globally.

## VS Code

VS Code uses the local **EVA-01 Pastel** theme extension from
`~/.vscode/extensions/macbook-linux-rice-eva01-pastel-0.1.0`; Linux Code OSS
also receives it under `~/.vscode-oss/extensions/`. The token colors are tuned
for Markdown, JSON, and Python:

- Markdown headings/JSON keys/keywords use pastel purple for identity.
- The main terminal/Copilot foreground is warm white, matching the VS Code editor text. Purple is reserved for structure, secondary text, borders, and selected surfaces.
- Functions, Markdown links, list markers, Copilot status dots, and selected chat accents use EVA green.
- Strings use a deeper pastel purple `#B48DDB` so Python, JSON, and Markdown string values are visibly violet without becoming neon.
- Markdown bold text, numbers/constants, warnings, the Ghostty/VS Code cursors, primary buttons, progress bars, active controls, menu selections, and small hover/focus outlines use soft orange because they are important but should stay rare.
- Comments and quotes use muted lavender with italics.
- Errors use rose/magenta sparingly.
- Copilot chat, inline chat, ghost text, quick input, panels, sidebar, and editor surfaces share the same translucent `#0F1020` base so the file tree and code area look uniform. Copilot surfaces favor purple borders/backgrounds, green avatars/inline accents, and only small orange details.
- Brackets use a high-contrast EVA sequence instead of the default rainbow: orange, green, pink, lavender, purple, deep purple. The file explorer uses the local **EVA-01 Pastel Icons** theme with green folders plus purple/lavender file icons.
- Git/SCM visuals are forced into the EVA palette too: graph lanes start orange/green/pink/purple, branch/reference pills avoid VS Code blue, added diffs use EVA green, deleted diffs use rose, and title/tab/toolbar surfaces stay on the dark purple-tinted base.

VS Code fake transparency is applied by `scripts/apply-vscode-background.sh`; the MacBook Rice v2 installer runs it automatically. It generates a blurred/dimmed background from `wallpapers/09.jpg`, injects CSS into the VS Code app bundle, ad-hoc re-signs the modified app, and clears quarantine so the editor surface reveals the wallpaper. Because this edits VS Code's app bundle, its built-in installation-integrity check displays a warning; re-run `scripts/macos-v2/install-desktop.sh` after VS Code updates. Pass a different wallpaper path to the script to change the image.

On Linux, Code OSS also installs the `tomoki1207.pdf` PDF viewer from Open
VSX. Open a `.pdf` file from the Explorer or with `code file.pdf`; the
extension renders it in an editor tab instead of opening an external viewer.
`scripts/install-dotfiles.sh linux` reinstalls or updates the extension through
`scripts/install-code-extensions.sh` when the dotfiles are applied again.

Ghostty uses the same `#0F1020` base with `background-opacity = 0.70`, `background-opacity-cells = true`, `background-blur = 76`, an orange block cursor, and a subtle purple/orange cursor-trail shader at `~/.config/ghostty/shaders/eva-cursor-trail.glsl`. The close confirmation is disabled so `Command+Q` exits without an extra dialog. The shell integration cursor feature is disabled so zsh/apps do not turn the prompt cursor back into a bar. On macOS, opacity, cursor-shape, and shader changes require a full Ghostty restart, not just a config reload. VS Code uses the same orange block cursor in the editor and integrated terminal.

Finder and System Settings cannot be fully recolored through supported macOS APIs, so they keep Apple’s dark surfaces while using the rice’s purple accent and selection highlight.

## Zen

Zen uses the shared EVA CSS for browser chrome and selected web surfaces,
including GitHub, Gmail, YouTube, and Reddit.
`scripts/configure-zen.sh` locates macOS and Linux profiles, backs up existing
CSS/preferences, and installs `userChrome.css`, `userContent.css`, and the
stylesheet preference. Restart Zen after applying changes.

For the website selectors, supported GitHub/Gmail/YouTube rules, and
troubleshooting, see [guides/web-styling.md](guides/web-styling.md). For
palette roles and cross-platform theme ownership, see
[guides/theme-system.md](guides/theme-system.md).

## Trackpad and focus

Tap-to-click is enabled, physical clicking remains enabled, and pointer speed is set about 10% faster than the default target. yabai is configured with mouse-follows-focus and focus-follows-mouse. The macOS pointer is intentionally left stock after Mousecape and overlay approaches proved unreliable or visually poor on this setup.

## Manual configuration

See `docs/manual-config.md` for each configurable tool, its config path, and reload command.

## Manual activation

- Install packages first with `scripts/bootstrap.sh`. If standard Homebrew cannot install without administrator authentication, the script uses user-local Homebrew under `~/.homebrew`.
- For MacBook Rice v2, use `scripts/macos-v2/bootstrap-tools.sh` followed by `scripts/macos-v2/install-desktop.sh`. The v2 installer removes the legacy `skhd` service and backs up any removed LaunchAgent under `~/.macbook-rice-v2-backup/`.
- Run `scripts/install-dotfiles.sh` after package installation if configs need to be refreshed.
- Run `scripts/apply-macos-defaults.sh` after changing macOS UI defaults.
- Run `scripts/start-services.sh` only for the legacy macOS layer. It starts SketchyBar, borders, yabai, and skhd. The v2 installer manages AeroSpace, float-only Yabai, SketchyBar, and borders separately.
- Zen is installed by `scripts/bootstrap.sh`; the rice only maps `HyprMod+Z` and `Command+Space`, then `Z`, to open `/Applications/Zen.app`.
- Karabiner is preconfigured with the `MacBook Linux Rice` profile and `Right Command to HyprMod`.
- Grant Accessibility permissions to AeroSpace, Yabai, Karabiner-Elements, SketchyBar, and borders for v2. Grant skhd only when using the legacy macOS layer.
- Grant Input Monitoring to Karabiner-Elements.
- See `docs/yabai-migration.md` for the yabai Accessibility and partial-SIP animation steps.

## Current status

The legacy dotfiles, Homebrew packages, app installs, macOS defaults,
Karabiner profile, SketchyBar, borders, and yabai/skhd configs are retained as
a fallback. The active MacBook Rice v2 profile uses AeroSpace and float-only
Yabai, and removes the legacy skhd service so AeroSpace owns
`Command+1..9`.
