# macOS desktop development

`dotfiles/macos/` is the only macOS source layer. Use [the configuration map](manual-config.md) for individual files and [the keyboard map](macos-keybindings.md) for behavior.

- AeroSpace manages tiling, virtual workspaces and the grid. Yabai provides hover focus only; keep `layout float` and `mouse_follows_focus off`.
- `scripts/install-dotfiles.sh macos` installs shared files and macOS overrides, renders the Ghostty template with the installed Fish path and copies wallpapers. It does not activate services.
- `scripts/macos/install-desktop.sh` runs that installer, builds the native helpers, applies the VS Code background and activates the desktop. Karabiner merges the launcher rule into the selected profile instead of replacing user settings.
- The installed `rice-v2-*` helpers, `macbook-rice-v2` paths and LaunchAgent identifiers are stable names used by existing installations. They do not refer to another source tree.
- SketchyBar loads `~/.config/macbook-rice-v2/sketchybar/sketchybarrc`. Its power item uses `rice-v2-power-menu`. Keep the stock macOS pointer; use the [theme guide](guides/theme-system.md) for shared colors.

## Verification

Run `./scripts/test-macos-install.sh` for an isolated file install, upgrade, backup and Karabiner merge. `./scripts/test-pi-theme.sh` checks that appearance-only installation stays independent of the desktop and Pi runtime.

The `scripts/macos/test-*.sh` checks target an installed desktop. Review each script before running it: some interact with windows, workspaces, the display or the clipboard. They are not sandbox tests.
