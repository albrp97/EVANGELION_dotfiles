# Manual configuration map

The repository is split into shared, macOS, and Linux layers. Run
`scripts/install-dotfiles.sh macos` or `scripts/install-dotfiles.sh linux` to
install the matching layer after the shared files. The table below starts with
the macOS map; the Linux map follows it.

Use this as the quick map for what can be edited by hand and how to reload it.

| Tool | Config path | Reload/apply |
| --- | --- | --- |
| AeroSpace (v2) | `~/.aerospace.toml` | `aerospace reload-config` |
| Yabai hover focus (v2) | `~/.yabairc` | `yabai --restart-service` or `scripts/macos-v2/install-desktop.sh` |
| Dock/external display routing | `~/.local/bin/rice-display-route` | Prefers the external display, moves normal windows there, and keeps focus there on display changes without disabling the laptop panel |
| Legacy yabai/skhd | `~/.yabairc`, `~/.skhdrc` | Use only with the legacy `dotfiles/macos` layer; never start it alongside v2 |
| SketchyBar | `~/.config/sketchybar/sketchybarrc`, `~/.config/sketchybar/plugins/` | `sketchybar --reload` or `scripts/start-services.sh`; workspace dots only draw up to the highest in-use space on the primary display |
| Borders | `~/Library/LaunchAgents/com.macbook-linux-rice.borders.plist` | `scripts/start-services.sh` |
| Karabiner | `~/.config/karabiner/karabiner.json` | Karabiner reloads automatically; otherwise restart Karabiner-Elements |
| Ghostty | `~/.config/ghostty/config` | Open a new Ghostty window |
| MacBook Rice v2 power commands | `dotfiles/macos-v2/.config/fish/config.fish`, `rice-v2-power-menu` | `shutdown` and `reboot` use the confirmed macOS power actions without sudo; bare `sleep` sleeps the Mac, while `sleep <seconds>` retains the normal delay command |
| btop | `~/.config/btop/btop.conf`, `~/.config/btop/themes/eva01-pastel.theme` | Restart btop or open a new `top`/`btop` session |
| fastfetch splash | `~/.config/fastfetch/config.jsonc`, `~/.config/fastfetch/eva01-logo.txt`, `~/.local/bin/rice-fastfetch-info` | Open a new terminal or run `unset RICE_FASTFETCH_SHOWN; fastfetch --config ~/.config/fastfetch/config.jsonc` |
| Starship | `~/.config/starship.toml` | Open a new shell or run `exec zsh` |
| zsh + completions | `~/.zshrc`, `~/.zprofile` | `exec zsh` |
| Login banner | `~/.hushlogin` | Open a new terminal window |
| Region screenshot | `~/.local/bin/rice-region-screenshot` | `Command+Space`, then `S` |
| Trusted download opener | `~/.local/bin/rice-open-trusted-download` | `rice-open-trusted-download ~/Downloads/file` |
| Yazi | `~/.config/yazi/yazi.toml`, `~/.config/yazi/keymap.toml`, `~/.config/yazi/theme.toml`, `~/.config/yazi/init.lua`, `~/.config/yazi/package.toml`, `~/.config/yazi/plugins/video-info.yazi/` | Restart Yazi; requires `ffprobe` and `ffmpeg` for local video metadata/frame previews, plus `curl` for optional movie enrichment |
| MacBook Rice v2 Yazi | `dotfiles/macos-v2/.config/yazi/` plus shared `dotfiles/common/.config/yazi/` | Run `scripts/macos-v2/install-desktop.sh`; `scripts/macos-v2/test-terminal-setup.sh` verifies plugins, video bindings, and FFmpeg |
| MacBook Rice v2 screenshot/workspace shortcut | `dotfiles/macos-v2/.local/bin/rice-v2-region-screenshot`, Karabiner Command+Space and Command+Shift+3 remap | `Command+Space`, then `P` captures a region; `Command+Shift+3` moves the focused window to workspace 3 without triggering a screenshot |
| MacBook Rice v2 VS Code | Legacy Mac rice `settings.json` and `keybindings.json`, Fish/Starship integrated terminal, VS Code-only Fastfetch greeting suppression, EVA color/icon extension, and blurred wallpaper-backed editor surface | Run `scripts/macos-v2/install-desktop.sh`; existing settings and keybindings are backed up before replacement; run `scripts/macos-v2/test-vscode-setup.sh` to verify |
| MacBook Rice v2 VS Code shortcuts | `dotfiles/macos-v2/.config/karabiner/assets/complex_modifications/command-space-region-screenshot.json`, `dotfiles/macos-v2/.aerospace.toml` | `Command+Space`, then `V`; or `HyprMod+V` / `HyprMod+Shift+T` |
| MacBook Rice v2 hover focus | `dotfiles/macos-v2/.yabairc`, `~/Library/LaunchAgents/com.asmvik.yabai.plist` | Yabai autoraises the hovered window at login; AeroSpace remains the tiling manager; `scripts/macos-v2/test-yabai-hover-focus.sh` checks persistent and live settings |
| MacBook Rice v2 Ghostty Secure Input | `dotfiles/macos-v2/.config/ghostty/config.in` -> `~/.config/ghostty/config` | Automatic Secure Input on terminal password prompts is disabled to keep AeroSpace shortcuts available; reload Ghostty configuration after installation. Manual Secure Keyboard Entry and other apps can still block AeroSpace shortcuts. |
| MacBook Rice v2 Zen | Installed to `~/Applications/Zen.app`; browser shortcuts are in the Karabiner launcher rule and AeroSpace config | Run `scripts/macos-v2/bootstrap-tools.sh` to install; `Command+Space`, then `Z`, or `HyprMod+Z` / `HyprMod+W` |
| MacBook Rice v2 Microsoft Teams | Installed to `/Applications/Microsoft Teams.app` | Run `scripts/macos-v2/bootstrap-tools.sh`; the bootstrap skips reinstalling Teams when the app is already present |
| MacBook Rice v2 Azure CLI | `~/.local/bin/az`, `~/.local/opt/azure-cli/current/`; Python 3.14 runtime | Run `scripts/macos-v2/bootstrap-tools.sh`, then sign in with `az login` |
| LinearMouse | `~/.config/linearmouse/linearmouse.json` | Restart LinearMouse or change settings in the LinearMouse app |
| LinearMouse login agent | `~/Library/LaunchAgents/com.macbook-linux-rice.linearmouse.plist` | `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.macbook-linux-rice.linearmouse.plist` |
| VS Code | `~/Library/Application Support/Code/User/settings.json` | VS Code reload window |
| VS Code fake transparency | `scripts/apply-vscode-background.sh`, default `wallpapers/09.jpg` | The v2 desktop installer applies it; restart VS Code after applying; this app-bundle patch triggers VS Code's built-in installation-integrity warning |
| Zen | `/Applications/Zen.app` or detected profile directories | `scripts/configure-zen.sh`; restart Zen |
| macOS defaults | `scripts/apply-macos-defaults.sh` | Run script; some menu/keyboard changes may need logout/login |
| Desktop cleanup | `scripts/clean-desktop.sh` | Run script |
| Packages | `Brewfile`, `scripts/bootstrap.sh` | Run `scripts/bootstrap.sh` |
| Wallpaper rotation | `~/.local/bin/rice-random-wallpaper`, `~/.config/sketchybar/plugins/wallpaper_rotation.sh`, `~/.local/share/macbook-linux-rice/wallpapers/` | `scripts/start-services.sh`, `sketchybar --reload`, or run `rice-random-wallpaper` manually; override with `RICE_WALLPAPER_DIR` |
| VS Code EVA theme | `~/.vscode/extensions/macbook-linux-rice-eva01-pastel-0.1.0/` | Reload VS Code window |
| VS Code EVA icons | same local extension, `icons/eva01-pastel-icon-theme.json` | Reload VS Code window |
| VS Code wallpaper background | app-bundle CSS and image generated by `scripts/apply-vscode-background.sh` | Re-run `scripts/macos-v2/install-desktop.sh` after VS Code updates |

VS Code uses fake transparency instead of Vibrancy Continued. The script injects `macbook-linux-rice-vscode-background.css` and `macbook-linux-rice-vscode-bg.png` into the installed app bundle (`~/Applications/Visual Studio Code.app` by default, or `VSCODE_APP`), then links the CSS from VS Code's workbench HTML. Re-run `scripts/macos-v2/install-desktop.sh` after VS Code updates because updates replace app-bundle files.

### Azure CLI sign-in (MacBook Rice v2)

Run `az login` to open the browser-based sign-in flow. For an organization
that requires a specific tenant, use `az login --tenant <tenant-id>`. After
sign-in, use `az account list --output table` to view available subscriptions
and `az account set --subscription "<name-or-id>"` to select one. Confirm the
active account with `az account show --output table`.

The bootstrap installs the verified Azure CLI release under `~/.local/opt`
and uses the signed Python 3.14 runtime from python.org. It requests macOS
administrator authorization only if that runtime is not already available.

## Linux configuration map

For the full behavior contract and complete shortcut list, see
[Linux Features and Behavior Reference](linux-features.md). This table remains
the quick edit and reload map.

| Tool | Config path | Reload/apply |
| --- | --- | --- |
| Hyprland | `~/.config/hypr/hyprland.lua` and `~/.config/hypr/config/` | `hyprctl reload`; `Super+S` sends Ctrl+S to the focused application and `Super+Alt+S` toggles the special workspace |
| Lofree Flow 2 | `scripts/lofree-flow2-fn.py` | `pkexec python3 scripts/lofree-flow2-fn.py --apply` over USB |
| Noctalia | `~/.config/noctalia/config.toml` | `~/.local/bin/noctalia msg config-reload` |
| Noctalia EVA palette/plugin | `~/.config/noctalia/palettes/eva01.json`, `~/.local/share/noctalia/plugins/eva-control-center/`, `~/.local/bin/eva-vclick*` | `~/.local/bin/noctalia msg config-reload`; restart Noctalia after manifest changes |
| Logitech mouse wheel | `~/.config/solaar/config.yaml`, `solaar` | `solaar config 'MX Master 3S' scroll-ratchet Ratcheted`; Solaar reapplies the saved mode when the mouse reconnects |
| Login session | `/etc/greetd/config.toml`, `scripts/configure-linux-greetd.sh` | `scripts/install-dotfiles.sh linux`; skips Noctalia Greeter and starts the UWSM-managed Hyprland session automatically after reboot |
| Fish | `~/.config/fish/config.fish` | `exec fish` |
| Kitty | `~/.config/kitty/kitty.conf`, shared `themes/eva01.conf` | Open a new Kitty window |
| Ghostty | `~/.config/ghostty/config` | Open a new Ghostty window |
| qBittorrent | `~/.config/qBittorrent/themes/eva01/config.json`, `stylesheet.qss` | Restart qBittorrent; enable the custom UI theme in Preferences if needed |
| SMPlayer | `~/.config/smplayer/smplayer.ini`, `~/.local/bin/rice-smplayer-mpv`, `playlist.ini`, `themes/eva01/` (stylesheet and custom playback icons) | Restart SMPlayer; `playlist.ini` sets `repeat=true`, `shuffle=true`, and `automatically_play_next=true`, so the current file loops and playlists are shuffled and advance (wrapping to the start after the last item). SMPlayer rewrites `playlist.ini` on exit, so re-check these values after changing them in its UI. `smplayer.ini` restores mpv's default keyboard bindings while retaining the custom `q` quit action, and the wrapper removes the obsolete mpv X11 keyboard flag; run `scripts/configure-linux-video-defaults.sh` to assign it to video MIME types, including Matroska aliases |
| Vivaldi | `~/.config/vivaldi/themes/eva01/eva01.zip` | Settings → Themes → Import Theme; install the preview, then select `EVA-01` |
| Fastfetch | `~/.config/fastfetch/config.jsonc`, `~/.local/bin/rice-fastfetch-info` | Open a new terminal or run the helper directly |
| Wallpaper rotation and transition | `~/.config/noctalia/config.toml`, `~/Pictures/Wallpapers/EVANGELION`, `~/.local/bin/rice-random-wallpaper`, `~/.config/systemd/user/eva-wallpaper-rotation.timer` | `noctalia msg config-reload`; uses a fade transition and rotates to a different random image every 30 minutes |
| HDMI/Bluetooth audio routing | `~/.local/bin/eva-hdmi-audio`, `~/.config/hypr/config/autostart.lua` | Runs with the graphical session; prefers high-quality Bluetooth A2DP playback and uses HSP/HFP only during active Bluetooth microphone capture, with HDMI as the fallback |
| btop | `~/.config/btop/btop.conf`, shared `themes/eva01-pastel.theme` | Restart btop |
| Starship | shared `~/.config/starship.toml` | Open a new Fish shell |
| Yazi | `~/.config/yazi/yazi.toml`, `keymap.toml`, shared theme/plugins | Restart Yazi |
| Code OSS | `~/bin/code`, `~/.config/Code - OSS/User/settings.json` and `keybindings.json` | `code .` launches without blocking the terminal; use `code --wait` when blocking is intentional |
| Notes launcher | `~/bin/notes` | Run `notes` from any terminal to open `~/code/notes/txt/Todo.md` in Code OSS; override with `RICE_NOTES_FILE=/path/to/file` |
| Code OSS EVA extension | `~/.vscode-oss/extensions/macbook-linux-rice-eva01-pastel-0.1.0/` | Reload the Code OSS window |
| Code OSS PDF viewer | Open VSX extension `tomoki1207.pdf` | `scripts/install-code-extensions.sh`; restart Code OSS after installation, then open a `.pdf` file |
| Code OSS transparency | `scripts/linux/apply-code-transparency.sh`, `~/.local/share/applications/code-oss.desktop` | Re-run after every Code OSS update; restart Code OSS |
| LosslessCut launcher and EVA theme | `~/.local/share/applications/losslesscut-bin.desktop`, `~/bin/losslesscut`, `scripts/linux/apply-losslesscut-theme.sh`, `~/.local/share/rice-losslesscut` | Re-run `scripts/install-dotfiles.sh linux` after launcher changes; run `noctalia msg config-reload`; rebuild the theme after every LosslessCut update |
| Sudo session | `scripts/configure-sudo-session.sh`, `/etc/sudoers.d/90-eva-sudo-session`, `~/.config/fish/config.fish` | Run `scripts/install-dotfiles.sh linux`; the first interactive Fish shell asks once and shares the ticket across terminals until reboot or `sudo -k` |
| Dolphin video metadata | `baloo`, `kfilemetadata`, `~/.config/systemd/user/kde-baloo.service.d/override.conf` | `balooctl6 enable`; index the media folder with `balooctl6 index "$HOME/Documents"` |
| DaVinci Resolve | CachyOS package `davinci-resolve`, `/usr/share/applications/DaVinciResolve.desktop` | Reinstall with `sudo pacman -S davinci-resolve`; run `update-desktop-database ~/.local/share/applications` and `noctalia msg config-reload` after package changes |
| Resolve media preparation TUI | `~/code/resolve-media-tui/resolve_media.py`, `~/bin/resolve-media` | Run `resolve-media`; reinstall the wrapper with `cd ~/code/resolve-media-tui && ./install.sh` |
| Resolve fast concatenation | `~/code/resolve-media-tui/resolve_concat.py`, `~/bin/resolve-concat` | Run `resolve-concat`; reinstall both wrappers with `cd ~/code/resolve-media-tui && ./install.sh` |
| Staged updates | `~/bin/update`, `~/.local/bin/rice-update-status` | Run `update` or `update --now` |
| Zen | detected profile `chrome/` and profile `user.js` | `scripts/configure-zen.sh`, then restart Zen |
| Clipboard/screenshot | `~/.local/bin/paste-clipboard-smart`, `screenshot-region-clipboard` | Used by Hyprland bindings |

### Sudo session authentication

The Linux setup keeps sudo authentication cached globally across terminals for
the current user and does not expire it automatically. The first interactive
Fish shell after a reboot asks for the password; later sudo commands do not.
`sudo -k` invalidates the ticket immediately. This is safer than granting
`NOPASSWD: ALL`, which would allow any process running as the user to become
root without an authentication boundary.

Apply the root-owned sudoers drop-in from a terminal:

```sh
cd ~/code/EVANGELION_dotfiles
./scripts/configure-sudo-session.sh
exec fish
```

The script validates the generated sudoers file before installing it as
`/etc/sudoers.d/90-eva-sudo-session`. The Fish startup hook then runs
`sudo -v` only when no valid global ticket exists.

### Automatic Hyprland login

This Linux setup uses `greetd` to start the graphical session. The default
CachyOS/Noctalia configuration launches Noctalia Greeter first, but the EVA
configuration replaces that screen with a direct automatic login for the
current user:

```text
/usr/bin/uwsm start -e -D Hyprland hyprland.desktop
```

The original `/etc/greetd/config.toml` is kept at
`/etc/greetd/config.toml.eva-noctalia-backup`. Run
`scripts/install-dotfiles.sh linux` after reinstalling the system, then reboot
to apply the automatic session. The `noctalia-greeter` package can remain
installed because it is no longer launched by greetd.

Dolphin's main window is intentionally not forced to float in
`config/windowrules.lua`, so it participates in the EVA grid alongside
LosslessCut and Yazi. This keeps both windows available for drag-and-drop. KDE
dialogs may still float through the common modal rules.

### Dolphin video metadata columns

Dolphin's **Height**, **Width**, and **Frame Rate** columns are populated by
Baloo through KDE's FFmpeg metadata extractor. The extractor can read MP4
metadata directly, but the columns remain blank when Baloo has not indexed the
file.

This Hyprland setup includes a user-service override because the packaged
`kde-baloo.service` references `kde-systemd-start-condition`, a KDE-only
helper that is not installed in this session. The override also sets Qt's
platform to `offscreen`: Baloo's metadata extractor creates a Qt application,
but the user service does not have a usable display environment. Without this,
content indexing fails even though `kfilemetadata_dump6` can read the same
video when run interactively. To repair the service after a reinstall or
package update:

```sh
cd ~/code/EVANGELION_dotfiles
scripts/install-dotfiles.sh linux
balooctl6 enable
systemctl --user daemon-reload
systemctl --user enable kde-baloo.service
systemctl --user restart kde-baloo.service
balooctl6 clear "$HOME/Documents/edit"
balooctl6 index "$HOME/Documents/edit"
balooctl6 check
```

`balooctl6 clear` removes only stale metadata entries, not the media files.
Wait for indexing to finish, then close and reopen Dolphin. Check a specific
file with:

```sh
balooctl6 status "$HOME/Documents/edit/file.mp4"
kfilemetadata_dump6 "$HOME/Documents/edit/file.mp4"
```

The second command should show `Width`, `Height`, and `Frame Rate`. If it does,
Dolphin will fill the corresponding details columns after its next directory
refresh.

Linux Code OSS transparency uses a user-owned runtime overlay rather than relying
on `--window-transparent` alone. The generator patches Electron's native
`BrowserWindow`, keeps theme background updates transparent, and changes the
workbench root from opaque `#252526` to the EVA `#141218CC` surface so Hyprland
can blur the wallpaper behind the application without fading the text or icons.
It also copies Code OSS's `node_modules.asar` into the overlay instead of
symlinking it; Electron uses that local archive for dependency resolution.

### Code OSS transparency recovery

This is a native-window fix, not only a theme or compositor-opacity change. The
layers are:

1. `~/.local/share/applications/code-oss.desktop` routes graphical launches to
   `~/bin/code` instead of `/usr/bin/code-oss`.
2. `dotfiles/linux/bin/code` starts the Electron binary with
   `VSCODE_TRANSPARENT=1`, Wayland, and the generated `code.mjs`. Normal GUI
   launches run as a detached UWSM user service, so `code .` returns the shell
   prompt immediately instead of hiding the terminal until Code OSS exits.
   `code --wait` (or `code -w`) intentionally stays in the foreground. The old
   `--window-transparent` flag is intentionally not required; Electron warns
   about it, while the patched main process controls transparency.
3. `scripts/linux/apply-code-transparency.sh` copies the installed Code OSS
   bundle into `~/.local/share/rice-code-transparent`. It patches the native
   `BrowserWindow` options to add `{ transparent: true }` when
   `VSCODE_TRANSPARENT=1`, and patches native background updates to use
   `#00000000`.
4. The generator copies `out/vs/workbench/workbench.desktop.main.js` and changes
   the hard-coded workbench root from `#252526` to `#141218CC`. This provides
   the dark EVA tint while leaving text and controls opaque and readable.
5. The generator copies `node_modules.asar` as a regular file at the overlay
   root. Do not change this to a symlink: Electron can then resolve dependencies
   from `/usr/lib/code/node_modules.asar` and produce `mkdirp` or `fs-extra`
   errors.
6. Hyprland supplies the visual blur in
   `dotfiles/linux/.config/hypr/config/decorations.lua`. Keep
   `active_opacity = 1.0`; lowering compositor opacity fades the entire
   application, including text and icons. The current blur is enabled with
   size `5` and `4` passes.

To recreate the fix after a Code OSS update:

```sh
cd ~/code/EVANGELION_dotfiles
scripts/install-dotfiles.sh linux
scripts/linux/apply-code-transparency.sh
```

Close existing Code OSS windows and launch it again through the desktop menu or:

```sh
~/bin/code ~/code/EVANGELION_dotfiles
```

The generated runtime is disposable and must not be edited by hand. If the
generator reports an unsupported bundle, inspect the new system strings before
changing the patch points:

```sh
grep -F 'invokeFunction(Rl,this.windowState' /usr/lib/code/out/main.js
grep -F 'setBackgroundColor' /usr/lib/code/out/main.js
grep -F '#252526' /usr/lib/code/out/vs/workbench/workbench.desktop.main.js
```

After a successful rebuild, these checks should pass:

```sh
test -f ~/.local/share/rice-code-transparent/node_modules.asar
test ! -L ~/.local/share/rice-code-transparent/node_modules.asar
grep -F 'VSCODE_TRANSPARENT==="1"?{transparent:!0}:void 0' \
  ~/.local/share/rice-code-transparent/out/main.js
grep -F '#141218CC' \
  ~/.local/share/rice-code-transparent/out/vs/workbench/workbench.desktop.main.js
```

If the window is still opaque, verify that all old Code OSS windows were closed
and that the desktop entry points to `~/bin/code`. If the window is transparent
but dependency errors appear, rebuild the overlay and confirm that
`node_modules.asar` is a regular local copy rather than a symlink. A wallpaper
visible through the window with readable text confirms that both the native
transparency patch and Hyprland blur are active.

Yazi launched through UWSM must also see `~/bin` before `/usr/bin`; otherwise
`code` resolves to the stock `/usr/bin/code-oss` launcher and bypasses the
transparent wrapper. The UWSM environment keeps that PATH ordering, and Yazi's
Code openers use `~/bin/code` explicitly as a second safeguard. Restart Yazi
after changing the environment. A command typed in Yazi's `:` prompt should
then resolve with:

```sh
command -v code
# /home/<user>/bin/code
```

### Terminal windows disappearing after launching GUI apps

Hyprland's terminal swallowing was disabled in
`dotfiles/linux/.config/hypr/config/misc.lua`. When it was enabled, Hyprland
matched Kitty as a terminal, hid it when a GUI child such as SMPlayer or Code
OSS opened, and restored it only after that child closed. This affected any
GUI application launched from a shell or from Yazi; Yazi's `orphan = true`
setting does not override compositor-level swallowing.

To recreate this fix after reinstalling or replacing the configuration:

```sh
cd ~/code/EVANGELION_dotfiles
scripts/install-dotfiles.sh linux
hyprctl reload
```

Confirm the installed setting with:

```sh
grep -n 'enable_swallow' ~/.config/hypr/config/misc.lua
```

It must report `enable_swallow = false`. If the terminal still disappears,
also check that no later Hyprland config fragment re-enables
`enable_swallow` or restores a terminal `swallow_regex`.

### LosslessCut EVA theme recovery

LosslessCut has no supported user stylesheet setting, so the Linux theme uses a
user-owned runtime overlay. `scripts/linux/apply-losslesscut-theme.sh` extracts
the package-managed `app.asar`, appends
`dotfiles/linux/.config/losslesscut/eva01.css` to the current renderer CSS,
patches the Electron window to use a transparent background, repacks the
archive, and copies only the executable and patched archive into
`~/.local/share/rice-losslesscut`. The remaining immutable LosslessCut files
are symlinked from `/usr/share/losslesscut`.

The desktop entry points to `~/bin/losslesscut`, which prefers that overlay and
falls back to the stock binary with a clear warning if the overlay is missing.
The theme intentionally reuses the qBittorrent EVA palette: `#0F1020` and
`#191724` surfaces, purple focus/borders, green primary actions, orange
warnings, and rose danger states. Hyprland supplies the compositor blur while
the app's CSS keeps controls and text opaque.

After a `losslesscut-bin` update, close LosslessCut and rebuild the overlay:

```sh
cd ~/code/EVANGELION_dotfiles
scripts/linux/apply-losslesscut-theme.sh
```

The script uses the `asar` command when available, otherwise
`npx --yes @electron/asar@latest`. It validates the renderer CSS link and main
process patch points before replacing the user-owned overlay.

If LosslessCut appears in Noctalia search but does not launch, inspect
`~/.local/share/applications/losslesscut-bin.desktop`. The shell wrapper must
use one escaped dollar before `HOME` and `@`:

```ini
Exec=/bin/sh -c "exec \"\$HOME/bin/losslesscut\" \"\$@\"" sh %F
```

Two backslashes leave the dollar escaped after desktop-entry parsing, producing
the invalid path `/home/<user>/$HOME/bin/losslesscut`. Reinstall the desktop
entry and refresh Noctalia with:

```sh
cd ~/code/EVANGELION_dotfiles
scripts/install-dotfiles.sh linux
update-desktop-database ~/.local/share/applications
noctalia msg config-reload
```

### DaVinci Resolve installation and launcher recovery

DaVinci Resolve Free 21.0.4 is installed from the CachyOS repository rather
than through a tracked custom desktop entry. The package installs
`/usr/share/applications/DaVinciResolve.desktop`, so Noctalia's normal desktop
application index finds it automatically. Refresh the launcher index with:

```sh
update-desktop-database ~/.local/share/applications
noctalia msg config-reload
```

Search for **DaVinci Resolve** with `Super+Space`. Verify the desktop entry and
launch path with:

```sh
desktop-file-validate /usr/share/applications/DaVinciResolve.desktop
gtk-launch DaVinciResolve
```

The package launches `/opt/resolve/bin/resolve` and uses XWayland on this
Wayland session; an XWayland Resolve window is expected. Confirm the installed
edition and binary with:

```sh
pacman -Q davinci-resolve
readlink -f /usr/bin/davinci-resolve
```

To install or repair the Free package after a system change:

```sh
sudo pacman -S davinci-resolve
update-desktop-database ~/.local/share/applications
noctalia msg config-reload
```

If the launcher appears in Noctalia but does not start, inspect the user logs:

```sh
journalctl --user -b --no-pager | grep -i resolve
```

Do not create a second user desktop entry unless the package's entry is missing;
duplicating it can produce duplicate Noctalia results.

### Resolve media preparation TUI recovery

`resolve-media` prepares files that Linux Resolve Free cannot decode, such as
H.264/H.265 video or AAC audio. It lives at
`~/code/resolve-media-tui/resolve_media.py`, with the global wrapper at
`~/bin/resolve-media`. The default fast output is verified DNxHR SQ video plus
PCM audio in MXF beside the source. Audio-only preparation uses Matroska,
because MXF requires a video stream:

All common Matroska MIME aliases, including `video/matroska`, `video/mkv`, and
`application/x-matroska`, are mapped to SMPlayer just like `video/mp4`. If a
generated MKV opens in another application, rerun the video-defaults script.

```sh
resolve-media --dry-run --root ~/Documents/edit
resolve-media --root ~/Documents/edit
```

The TUI starts in `~/Documents/edit`. `Right`/`l` enters a folder,
`Left`/`h`/`Backspace` goes up, `Space` selects, and `Enter` converts the
selection or the current folder recursively when nothing is selected. The
default fast profile uses CPU DNxHR because this system has no GPU DNxHR
encoder and the tested GPU ProRes path is slower. Ten-bit sources use DNxHR
HQX. `--profile lossless` remains available for mathematical losslessness;
there `gpu` mode defaults to `on`, and NVIDIA CUDA decoding plus Vulkan FFV1
retry with CPU FFV1 when needed. The legacy `--profile dnxhr` name is an alias
for `fast`.

Fast mode uses bounded parallel conversion automatically. Use
`--jobs 1` to force sequential processing or `--jobs N` to choose a fixed
worker count. Performance mode defaults to `auto`: the TUI temporarily selects
the system `performance` profile through `powerprofilesctl` for the batch, then
restores the profile that was active before it started. Use
`--performance-mode off` to leave the system profile unchanged; the TUI `p`
key cycles performance mode.

Original deletion is enabled by default but always requires confirmation. A
successful output is verified with `ffprobe`, then that source is immediately
moved to the desktop Trash with `gio trash` before the next file starts; it is
never directly unlinked. Use `--keep-originals` for a non-destructive run.

### Fast video concatenation

`resolve-concat` concatenates the videos in `~/Documents/edit/copy` in
filename order and writes
`~/Documents/edit/copy-concatenated-<detected-rate>fps.mp4` by default. For the
current folder this is `copy-concatenated-29.97fps.mp4`. It selects the most
common resolution and the lowest nominal frame rate. The default output is a
universal MP4: H.264 High, 8-bit `yuv420p`, BT.709, AAC-LC stereo at 48 kHz and
192 kb/s, with `faststart` enabled. The default GPU path uses NVENC for speed;
`--gpu off` selects `libx264 --preset slow --crf 20` for better compression
efficiency. When normalization is required, the default strategy processes
each file independently with three bounded workers and then joins the
identical parts with stream copy. This is faster than the single filter graph
on the current six-file batch; use `--strategy single` to reproduce that path.

Before encoding, each audio track is decoded and measured. The default
normalizer chooses one gain that balances mean RMS `-35 dBFS` and median
absolute sample level `-50 dBFS`, while capping the estimated peak at `-1
dBFS`. These targets are approximate because one gain cannot independently
change mean and median or preserve every recording's dynamics. Use
`--audio-normalization off` to keep source gain; with that option, stream copy
is allowed only when all video/audio parameters already match the universal
profile. Mixed parameters such as the current folder's 30 fps plus 29.97 fps
still require normalization.

```sh
resolve-concat --dry-run ~/Documents/edit/copy
resolve-concat ~/Documents/edit/copy
```

Use `--output /path/file.mp4` to choose a different destination, `--force` to
replace an existing output, `--mode copy` to require an eligible stream-copy
run, `--gpu off` to use CPU x264, `--jobs N` to choose the normalization worker
count, `--strategy single` to use the legacy one-process graph, and
`--performance-mode off` to leave the system power profile unchanged. The
original files are never deleted. Temporary normalized parts are removed after
both successful and failed runs, and the system performance profile is
restored automatically.

The detailed LosslessCut comparison, benchmark numbers, and measured parallel
versus single-process run are maintained in
`~/code/resolve-media-tui/FAST-CONCAT-RESEARCH.md`.

If the command or wrapper becomes stale after editing the project, reinstall it
and validate the environment:

```sh
cd ~/code/resolve-media-tui
./install.sh
python3 -m py_compile resolve_media.py
python3 -m unittest discover -s tests
nvidia-smi
ffmpeg -hide_banner -decoders | grep cuvid
ffmpeg -hide_banner -encoders | grep -E 'dnxhd|ffv1_vulkan'
powerprofilesctl get
powerprofilesctl list
```

SMPlayer now starts in a dark EVA-01 minimalist compact mode: the menu and
toolbars are hidden, and only a small fallback control set is retained if
compact mode is toggled off. Its stylesheet uses monospaced text, hard-edged
terminal/TUI panels, lavender and purple controls, and green playback accents
instead of Qt's blue defaults. Use
`F` or `Ctrl+T` for fullscreen, `Ctrl+C` to toggle compact mode, `Q` to close
the player, double-click the video for fullscreen, and right-click for the
context menu. Set `iconset=` in `smplayer.ini` to disable the EVA stylesheet.

SMPlayer's compact mode keeps the same window class, so `config/windowrules.lua`
floats and preserves the size of all SMPlayer windows. This lets compact mode
remain movable without tiling interference while leaving fullscreen
transitions to SMPlayer and Hyprland.

The SMPlayer wrapper removes saved volume and OSD arguments, hides mpv's
top-left pause/time overlay, and starts every standalone media file at 30%.
It adds `--loop-file=inf` only when the launch does not contain multiple media
files or a playlist file, so playlist playback can advance to the next item.
Restart SMPlayer after changing these files.

The Linux Code OSS transparency script copies only the system bundle's
immutable assets and patches a user-owned `out/main.js`. It does not track or
modify the generated bundle in the repository.

Noctalia's automatic greeter synchronization is disabled because it invokes
polkit to update the login greeter and would otherwise request the account
password after every wallpaper rotation. Wallpaper changes remain session-local.
If the greeter needs to be updated intentionally, run
`noctalia msg greeter-sync` manually and authenticate once for that operation.

The Flow 2 Fn-layer helper uses the keyboard's USB HID/VIA interface directly,
without a browser. It backs up the complete keymap with `--dump` and changes
only Fn-layer number-row columns 1-12, so `Fn+1..Fn+0`, `Fn+-`, and `Fn+=`
send `F1..F12` in both Mac and Windows layers.

The Noctalia EVA bar uses the `evangelion/control-center` plugin for separate
hover capsules: power, clock/date (`HH:MM DD Mon`), system (CPU, RAM, GPU, SSD),
network (download, upload), workspace dots, media (while a player is active),
volume, weather, and notifications. Noctalia is explicitly configured for
English UI and calendar names, with a transparent full-width bar background
and no bar shadow or contact-shadow haze. The
left metrics route to the native System, Calendar, and Network tabs; the
center dots open Home; and the right capsules route to Audio, Weather, and
Notifications. The active workspace dot is EVA green, inactive dots are
violet, and the widget always renders at least three dots. Every panel closes
after the pointer leaves both the capsule and the panel.

The rightmost power-profile pill cycles through `Performance`, `Balanced`, and
`Power-saver` on click. Its accent is orange for Performance, violet for
Balanced, and green for Power-saver.

The native Control Center sidebar, cards, and graphs remain intact; the EVA
palette, font, borders, surfaces, and spacing provide the restyling. Its
Noctalia error/graph accent is mapped to EVA orange so the native panel stays
within the violet, green, and orange accent set. The installer builds the
small Hyprland `wlr-virtual-pointer` helper used to route hover events through
Noctalia's normal anchored widget action. `Super+Shift+X` remains the keyboard
fallback.

The transparent EVA bar uses a tracked patch to prevent Noctalia from asking
Hyprland to blur the full bar while keeping compositor blur enabled for
Ghostty. The Hyprland startup path launches the patched user-local binary at
`~/.local/bin/noctalia`; rebuild it only after a Noctalia package update with:

```sh
scripts/build-noctalia-eva.sh
```

The Linux updater reports pacman, AUR, and Flatpak packages in `Ready now` and
`Waiting for 3 days` sections. A normal `update` selects only ready package
names. AUR and Flatpak waiting packages remain untouched; pacman holds its
waiting packages with `--ignore`, preflights the ready transaction, and
promotes only waiting packages that pacman reports as required, or that are
direct dependencies of those packages, to complete the transaction. This
allows ABI transitions such as `libbluray` plus `mpv` and `libcdio` to finish
together without updating unrelated waiting packages. Packages that remain
unsafe are deferred instead of being installed partially. Before the selected
pacman packages are installed, their repository databases are refreshed; this
is required because the report uses a temporary fresh database while pacman
otherwise reads its persistent sync database. Use `update --now` only when you
intentionally want to update every pending package.

Yazi customization knobs:

| Option | File | Notes |
| --- | --- | --- |
| Column scale | `~/.config/yazi/yazi.toml` | Change `[mgr].ratio`; current `1,4,3` means small parent, wide current pane, medium preview. |
| Separator borders | `~/.config/yazi/init.lua`, `theme.toml` | `full-border.yazi` draws rounded separators; border colors come from `[mgr].border_style`. |
| Header prompt | `~/.config/yazi/init.lua`, `~/.config/starship.toml` | `starship.yazi` reuses the rice Starship prompt in Yazi. |
| Git/file metadata | `yazi.toml`, `theme.toml` | `linemode = "git"` plus `[git]` styles show repo status; `m g`, `m s`, `m m`, `m n` switch modes live. |
| Video metadata and sorting | `plugins/video-info.yazi/`, `yazi.toml`, `keymap.toml` | `ffprobe` adds dimensions, frame rate, and duration to video lines and spot details; `,l` sorts by duration and `,L` reverses it. |
| Movie-aware video preview | `plugins/video-info.yazi/`, `yazi.toml` | Keeps the native frame preview and adds technical, audio, Wikidata, and FilmAffinity details below it when the filename identifies a movie. |
| Shortcuts/plugins | `keymap.toml`, `package.toml` | `ya pkg install` restores pinned plugins; edit `keymap.toml` for bookmark/action keys. |

Yazi's normal theme surfaces use `bg = "reset"` so Kitty's transparent
background and Hyprland blur remain visible. Selection and status accents keep
their colored backgrounds. Restart Yazi after changing `theme.toml` or a
plugin.

### Yazi video metadata and length sorting

The shared `video-info.yazi` plugin uses `ffprobe` to add dimensions, frame
rate, and duration to the selected video line while retaining the Git
linemode. The spot/details view also keeps Yazi's normal video and file
metadata and adds video stream details. Results are cached by URL, file size,
and modification time; failed probes are cached as well.

Use these comma-prefix bindings in either platform configuration:

```text
,l    Sort by video length, shortest first
,L    Sort by video length, longest first
```

Directories stay at the top. Videos with a readable duration follow, and
files without a readable video duration remain at the end in deterministic
name order. The custom sort applies to the current directory; choose another
native Yazi sort afterward when you want Yazi to resume its normal sorting
behavior.

If metadata does not appear, verify that `ffprobe` is installed and that the
file has a readable local path:

```sh
command -v ffprobe
ffprobe -v error -show_entries format=duration:stream=width,height,avg_frame_rate \
  -of json ~/Videos/example.mp4
```

### Yazi movie-aware video preview

The tracked `dotfiles/common/.config/yazi/plugins/video-info.yazi/main.lua`
extends the technical video preview without replacing Yazi's native frame
preloader. Linux and macOS register it in their platform
`[plugin].prepend_previewers` list for `video/*`; the shared
`dotfiles/common/.config/yazi/init.lua` registers its Linemode callback.

The local dependencies are:

```sh
command -v ffprobe
command -v ffmpeg
command -v python3
```

`ffprobe` reads the local container and stream metadata. Yazi's native video
preloader uses `ffmpeg` to generate the frame. The Linux background indexer
uses Python's standard library to query Wikidata and FilmAffinity and writes
`~/.cache/yazi/video-info/movie-cache.json`; no additional Yazi package is
required for the shared plugin itself.

Apply the tracked configuration with the normal installer:

```sh
scripts/install-dotfiles.sh linux
```

Then restart every Yazi process. If the plugin was edited manually, compare
the live file with
`dotfiles/common/.config/yazi/plugins/video-info.yazi/main.lua` before
reinstalling. Third-party pinned plugins remain managed by
`dotfiles/common/.config/yazi/package.toml`; use `ya pkg install` if a package
refresh has removed them.

The movie path recognizes `Title (Year)` and `Title.Year` release names and
can use a `Movie (Year)` parent directory for generic child names. It excludes
trailers, featurettes, interviews, commentaries, deleted scenes, and similar
extras from online lookup. Technical metadata and the native frame continue
to work for those files and for videos that do not match a movie.

On Linux, `eva-video-movie-indexer.timer` scans only `~/Videos` in the
background. It keeps entries keyed by absolute path plus file size and
modification time, reprocesses changed videos, caches unavailable results, and
prunes files that no longer exist. The service is enabled by
`scripts/install-dotfiles.sh linux`; inspect it with:

```sh
systemctl --user status eva-video-movie-indexer.timer
systemctl --user status eva-video-movie-indexer.service
```

Run a complete refresh when a network lookup previously failed or the
recognition rules change:

```sh
~/.local/bin/rice-yazi-video-indexer --refresh
```

To disable network enrichment for a session:

```sh
YAZI_VIDEO_INFO_OFFLINE=1 yazi
```

The timer runs every 10 minutes after login, and opening Yazi starts the
service non-blocking so newly added movies begin indexing immediately. Normal
service runs batch at most ten online movie lookups so the background task
does not monopolize the network; `--refresh` explicitly processes every
matching file.

Only a normalized title and year are sent to the public Wikidata API and the
FilmAffinity text proxy. The media file, its contents, and its local path are
not sent. Previewing an already indexed file performs no network request.
Wikidata provides identity and credits; FilmAffinity is best effort because
direct requests are Cloudflare-protected, so a proxy timeout or page change
does not prevent the local preview from rendering.

Use `J` and `K` through Yazi's normal preview seek actions to scroll the lower
metadata panel. The native frame is rendered with a fixed frame offset while
the text scrolls. Technical probe results are cached by URL, size, and
modification time, including failed probes. On Linux, movie lookup results are
persisted in the index and survive Yazi restarts. Files outside `~/Videos`
retain technical metadata but are excluded from online enrichment.

## Main live config choices

- `Command+Space` enters the Karabiner leader launcher.
- `Command+Space`, then `Space`, opens Raycast search.
- `Command+Space`, then `S`, starts region screenshot selection and copies to clipboard.
- When a dock or external display appears, yabai moves all spaces to the largest attached display so the docked monitor becomes the main work surface; closing the lid then uses normal macOS clamshell mode.
- The Flow2/Lofree Bluetooth keyboard is explicitly enabled in `~/.config/karabiner/karabiner.json` by `device_address` (`c2-01-ab-45-0e-2f`) because Karabiner saw it as a combined keyboard/pointing device. If this keyboard is replaced or re-paired and the launcher stops working, update that device entry from Karabiner's connected-devices/EventViewer output.
- The Logitech MX Master 3S is explicitly enabled in Karabiner by vendor/product ID (`1133`/`45108`) so Karabiner does not ignore it. Wheel direction is handled in LinearMouse with a generic `category: mouse` reverse-scroll rule so any external mouse, including the docked USB `2.4G Mouse`, gets the same direction while the MacBook trackpad is left alone. Device-specific LinearMouse entries still add smoothed `easeInOut` wheel tuning where needed. Keep the Karabiner wheel flip off so the direction does not invert twice. A rice LaunchAgent opens LinearMouse hidden at login.
- `Command+Arrow` focuses neighboring windows; yabai keeps `mouse_follows_focus on` so the cursor moves to the focused window center.
- `Command+Shift+Arrow` swaps the focused window in that direction.
- `Command+=` / `Command+-` grows or shrinks focused window width by `RICE_YABAI_RESIZE_STEP` pixels, default `80`.
- `HyprMod+F` toggles the focused window between floating and tiled. `HyprMod+Shift+F` toggles fullscreen. `Command+F` is intentionally left to apps for native Find/search.
- `Command+1..9` switches workspaces.
- `Command+Shift+1..9` moves the focused window to a workspace.
- Right Command is HyprMod through Karabiner.
- zsh completion stack: `zsh-autocomplete` provides the clean live menu, `zsh-autosuggestions` provides grey ghost text, `carapace` expands command-specific completions, and `zsh-syntax-highlighting` colors valid/invalid commands. Completion colors are controlled in `~/.zshrc` plus `~/Library/Application Support/carapace/styles.json`.
- fastfetch is shown once per new interactive terminal via `RICE_FASTFETCH_SHOWN`; set `FASTFETCH_DISABLE=1` before launching zsh to suppress it.
- `copilot` is wrapped in zsh to launch as `copilot --allow-all`, and `COPILOT_ALLOW_ALL=true` is exported for tool approvals.
- SketchyBar uses a transparent bar background and solid EVA widget bubbles at the `window` layer, above app windows but below macOS system UI, so the auto-hidden native menu bar can reveal above it and receive clicks. Its layout has a left-side workspace circle pill beside compact date/time and a roomy fixed-width CPU/RAM/SSD capsule, followed by weather and the rightmost battery bubble. Workspace circles are purple except the active one, which is green. Brightness, Wi-Fi, network traffic, and volume remain hidden. CPU, RAM, and SSD usage refresh every two seconds and use equal 56-column metric cells with equal outer margins and approximately four-pixel visible inter-cell spacing. Values are zero-padded below 10% so their labels do not jump. Any metric at 80% or higher turns its icon and percentage orange. All pills use the same six-pixel visual gap. Battery text is green at 70% or higher, orange while charging below 95% or below 30%, and purple otherwise. Plug/unplug changes trigger the battery script immediately through SketchyBar's `power_source_change` event, with a 10-second fallback poll.
- The top-left power bubble opens `~/.local/bin/rice-power-dashboard`, a Ghostty EVA terminal grid with status telemetry, lock, display off, sleep, caffeinate 30 minutes, restart rice services, armed logout/restart/shutdown confirmations, tile clicks, letter shortcuts, Escape/Q close, toggle close from the power bubble, and outside-close through a temporary yabai focus signal.
- Power-menu design references live in `docs/inspiration/`; implementation notes live in `docs/developer-guide.md`.
- Pastel EVA-01 palette is applied to Ghostty, btop, Starship, SketchyBar, focused borders, VS Code, and wallpaper rotation.
- The macOS pointer is intentionally left stock. Mousecape did not reliably replace the core Arrow/IBeam on this Apple Silicon/macOS setup, and the Swift overlay experiment was rejected.
- VS Code defaults keep the activity bar on top, smooth scrolling enabled for the editor, lists, and terminal, smooth caret animation on, and cursor blinking smooth.
- macOS uses the closest supported system-level Pastel EVA-01 settings: dark mode, purple accent, purple selection highlight, and enabled transparency/wallpaper tint.
- Desktop icons are hidden and screenshot shortcuts are disabled.
- yabai animation features need the partial-SIP scripting-addition steps in `docs/yabai-migration.md`.

## yabai quick configuration

Edit `~/.yabairc`, then reload with:

```sh
yabai --restart-service
```

Common values:

| What to change | Setting in `~/.yabairc` |
| --- | --- |
| Space for SketchyBar | `external_bar all:34:0` |
| Top margin | `top_padding 2` |
| Bottom margin | `bottom_padding 10` |
| Left margin | `left_padding 10` |
| Right margin | `right_padding 10` |
| Gap between windows | `window_gap 10` |
| Layout mode | `layout bsp` |
| Auto-balance windows | `auto_balance off` |
| New window placement | `window_placement second_child` |
| Split ratio | `split_ratio 0.50` |
| Mouse follows keyboard focus | `mouse_follows_focus on` |
| Focus follows mouse hover | `focus_follows_mouse autofocus` |
| Animation duration | `window_animation_duration 0.18` |
| Animation easing | `window_animation_easing ease_out_circ` |
| Window opacity | `window_opacity off` |

`Command+1..9` ensures the target Space exists through yabai, then focuses it directly for the fastest switch. Native macOS Desktop shortcuts and a fake overlay transition were tested, but neither produced a useful visible animation on this setup.

Rules for apps that should float/unmanage are near the bottom of `~/.yabairc`, for example:

```sh
yabai -m rule --add app="^System Settings$" manage=off
```

After changing rules or margins, run `scripts/start-services.sh` if you also want SketchyBar and borders restarted.

## Pastel EVA-01 theme map

Palette reference:

- `docs/eva01-palette.png`
- `docs/eva01-palette.svg`

Main colors:

| Role | Color |
| --- | --- |
| Background | `#0F1020` |
| Panel/base | `#191724` |
| Surface | `#1F1D2E` |
| Overlay/border | `#26233A` |
| Identity purple | `#7C5FB8` |
| Pastel lavender | `#C4A7E7` |
| Focus purple | `#7C5FB8` |
| Active/signal green | `#A3D977` |
| Soft green | `#6FAF6E` |
| Warning/number orange | `#F6C177` |
| Rose/error accent | `#D98BC4` |
| Main text | `#E0DEF4` |
| Muted lavender | `#9A86B8` |

VS Code token reasoning:

| Syntax category | Color family |
| --- | --- |
| Markdown headings, JSON keys, Python/control keywords | Purple, because it is the main identity color |
| Functions, methods, links, list markers | Green, because it signals action/live items |
| Strings/prose | Deeper pastel purple `#B48DDB`, because Python/JSON/Markdown strings should read as distinctly violet |
| Numbers/constants | Orange, because they need contrast but should stay rare |
| Comments/quotes | Muted lavender, because they should recede |
| Errors/invalid tokens | Rose/magenta, reserved for attention |

Focus accents use purple (`#7C5FB8`) for selected surfaces, active tabs, toolbar hover states, and inline chat borders. VS Code Git/SCM graph colors are pinned to orange, green, pink, and purple so branch refs do not fall back to blue. Added diffs use EVA green (`#A3D977`), deleted diffs use rose (`#D98BC4`), and all tab/header/toolbar backgrounds stay on the dark `#0F1020` surface family. Focused windows use a thicker JankyBorders gradient between EVA green shades (`#A3D977` to `#6FAF6E`) for stronger Linux-rice feedback.

macOS apps such as Finder and System Settings only expose limited public theming. The rice applies the palette to supported controls and selection states via `AppleAccentColor`, `AppleHighlightColor`, dark mode, and transparency; full background recoloring of Settings/Finder would require fragile private patching and is intentionally avoided.

## Wallpaper rotation

Wallpapers live in `wallpapers/`. The installed helper:

```sh
rice-random-wallpaper
```

sets one randomly across all desktops. `scripts/start-services.sh` applies one immediately at startup, and the display-route helper reapplies the cached wallpaper after display changes so plugged-in monitors repaint correctly. Automatic rotation is handled by the hidden SketchyBar item `wallpaper_rotation` every 1800 seconds instead of a LaunchAgent, so macOS does not show a separate “background activity” notification for the rice helper.

## Spotlight replacement

Native Spotlight did not expose a reliable scriptable way to show the search panel from inside skhd mode on this macOS build, so `Command+Space`, then `Space`, opens Raycast instead.

| Tool | Best for | Notes |
| --- | --- | --- |
| Raycast | Current replacement | Fast keyboard launcher with extensions, snippets, quicklinks, hotkeys, aliases, window tools, and optional AI. Best overall fit for this rice. |
| Alfred | Mature power-user workflows | Excellent app/file/web search; advanced workflows and clipboard/snippets require the paid Powerpack. |
| LaunchBar | Classic keyboard-first launcher | Strong file browsing, indexing rules, actions, and scripts; paid and more traditional. |
| Quicksilver | Free open-source launcher | Keyboard launcher with plugins, actions, triggers, theming, and smart learning; good if open source matters more than modern polish. |
| Monarch | Polished commercial launcher | Calculator, system controls, clipboard history, notes, custom commands, and bookmarks; newer and paid after trial. |

Current choice: keep the lightweight Karabiner leader for rice shortcuts, and use Raycast as the full search layer behind the double-space fallback.

## Screenshot capture

The region screenshot shortcut uses macOS built-in `screencapture`:

```sh
/usr/sbin/screencapture -i -s -c -x
```

`-i` starts interactive capture, `-s` keeps it in region-selection mode, `-c` copies to the clipboard, and `-x` suppresses the camera sound.

Third-party options researched:

| Tool | Notes |
| --- | --- |
| Shottr | Lightweight Mac screenshot app with annotation, scrolling screenshots, measurement tools, and auto-copy settings. Good upgrade if built-in capture feels too basic. |
| CleanShot X | Polished commercial screenshot/recording suite with overlay, annotation, sharing, and clipboard workflows. Best paid option. |
| Flameshot | Great Linux-style annotating screenshot tool, but its macOS story is less native than the built-in command for this simple clipboard workflow. |

## Trusted unverified downloads

For trusted files that macOS blocks with “Apple could not verify this is free of malware”, use the per-file helper instead of disabling Gatekeeper globally:

```sh
rice-open-trusted-download ~/Downloads/file-name
```

The helper only works on files in `~/Downloads` or `~/Desktop`; it removes the quarantine flag from that one file, makes Mach-O/script files executable, then opens it. Do not use it on files you do not trust.
