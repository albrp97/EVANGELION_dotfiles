# EVA-01 Cross-Platform Rice

Reproducible Pastel EVA-01 dotfiles for macOS and Arch-based Linux, with a shared terminal and application theme plus an OS-specific desktop layer.

![Evangelion Dotfiles: the shell, theme and desktop shown as three layers in the EVA-01 palette](./evangelion-dotfiles-banner.svg)

## Layout

```text
dotfiles/common/   Shared Starship, Yazi, btop, Fastfetch, Kitty, Copilot,
                   VS Code theme/icons, and Zen browser styling.
dotfiles/macos/    legacy yabai/skhd, SketchyBar, Karabiner, macOS helpers,
                   macOS application settings, and launch agents.
dotfiles/macos-v2/ AeroSpace, float-only Yabai hover focus, SketchyBar,
                   JankyBorders, and the v2 desktop installer.
dotfiles/linux/    Hyprland, Noctalia, Fish, Kitty/Ghostty, Code OSS,
                   qBittorrent, Vivaldi, staged updates,
                   clipboard/screenshot helpers, and UWSM.
scripts/           Platform bootstrap, installation, Zen, and transparency tools.
```

The installer applies `common` first and the selected platform layer second. A platform file can therefore override a shared default without duplicating the whole home directory.

## Install

Run the bootstrap for the current operating system:

```sh
./scripts/bootstrap.sh
```

The platform can also be selected explicitly:

```sh
./scripts/bootstrap.sh macos
./scripts/bootstrap.sh linux
```

Install the dotfiles with a timestamped backup:

```sh
./scripts/install-dotfiles.sh
```

On Linux, finish the Code OSS transparency bundle after Code OSS is installed:

```sh
./scripts/linux/apply-code-transparency.sh
```

The generated Code OSS bundle stays in `~/.local/share/rice-code-transparent` and is not tracked. Re-run the script after Code OSS updates.

On macOS, apply the system settings and start the rice services:

```sh
./scripts/apply-macos-defaults.sh
./scripts/start-services.sh
```

Zen profiles are detected automatically by the installer. If Zen was installed after the dotfiles, run:

```sh
./scripts/configure-zen.sh
```

## Pi: appearance only

`./scripts/install-dotfiles.sh --pi-only` installs the EVA-01 theme, terminal renderer and display preferences. It does not choose a model, install skills or configure a workspace. See the [Pi presentation guide](docs/guides/theme-system.md#pi-cli).

The [HarmonicCoding runtime](https://github.com/albrp97/HarmonicCoding#install-eva-for-pi) now owns Pi sessions, notifications, tools, memory, delegation and benchmarks. To keep the full setup, run `./scripts/install-pi.sh` from **HarmonicCoding** as well. Either installation order works. Existing Pi installations are not pruned: theme updates neither remove nor upgrade previously installed runtime files.

## Shared behavior

- Pastel EVA-01 colors are used by Ghostty, Kitty, btop, Starship, Yazi, Fastfetch, VS Code, Zen, qBittorrent, Vivaldi, and Copilot.
- Launch `codex` in Ghostty for EVA-01 colors and a transparent input. Use `codex-classic` for the regular CLI. See the [theme guide](docs/guides/theme-system.md#codex-cli).
- Launch `agy` in Ghostty for the matching [Antigravity CLI theme](docs/guides/theme-system.md#antigravity-cli). Use `agy-classic` for the regular CLI.
- `~/bin/copilot` forces the Copilot CLI into the terminal's EVA ANSI palette and enables the existing approval behavior.
- The local VS Code/Code OSS extension provides the `EVA-01 Pastel` color theme and icons.
- Yazi plugins, archive helpers, the Starship header, and Git metadata are shared between both systems.
- Linux uses `~/bin/update` for categorized pacman, AUR, and Flatpak reports. Non-important packages wait three days after first observation; important system packages are due immediately.

## macOS layer

The legacy macOS configuration uses yabai/skhd for tiling and bindings.
MacBook Rice v2 uses AeroSpace for tiling and virtual workspaces, keeps Yabai
in float-only mode for hover focus, and uses Karabiner for the right-Command
HyprMod, SketchyBar for the top bar, JankyBorders for focus borders, and
Ghostty for the terminal. Apply v2 with
`scripts/macos-v2/bootstrap-tools.sh` and
`scripts/macos-v2/install-desktop.sh`; v2 removes the legacy skhd service so
the old Yabai workspace bindings cannot compete with AeroSpace.

After installation, grant Accessibility/Input Monitoring permissions to the applications macOS requests. See [docs/user-guide.md](docs/user-guide.md), [docs/manual-config.md](docs/manual-config.md), and [docs/yabai-migration.md](docs/yabai-migration.md).

## Linux layer

The Linux configuration targets CachyOS/Arch with Hyprland under UWSM, Noctalia, Fish, Kitty or Ghostty, Solaar, Satty, Vivaldi, and the EVA geometry-aware window grid. The bootstrap installs the available repository dependencies and uses `paru` or `yay` for `zen-browser-bin` when possible.

The Linux Code OSS launcher is `~/bin/code`. It uses the system Code OSS CLI and Electron while loading a patched, user-owned main bundle so package updates do not modify `/usr/lib/code`. The Linux installer also adds the `tomoki1207.pdf` Open VSX extension so PDF files render inside Code OSS. From any terminal, run `notes` to open `~/code/notes/txt/Todo.md` in Code OSS.

See [docs/user-guide.md](docs/user-guide.md) for the shared workflow and OS-specific shortcuts. The detailed configuration map is in [docs/manual-config.md](docs/manual-config.md), and the complete Linux feature and behavior reference is in [docs/linux-features.md](docs/linux-features.md).

## Backups and safety

Every dotfile installation preserves existing target files under:

```text
~/.macbook-linux-rice-backup/<platform>/<timestamp>/
```

The repository does not contain generated Code OSS bundles, browser profiles, package caches, or secrets.

Theme roles and the palette update workflow are documented in
[docs/guides/theme-system.md](docs/guides/theme-system.md). Zen browser
chrome and website styling are documented in
[docs/guides/web-styling.md](docs/guides/web-styling.md).
