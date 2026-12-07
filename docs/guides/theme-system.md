# EVA-01 theme system guide

The rice uses one shared palette and small platform layers. Shared application
themes live under `dotfiles/common`; Hyprland and macOS desktop colors live
under `dotfiles/linux` and `dotfiles/macos`.

## Palette roles

| Role | Color | Use |
| --- | --- | --- |
| Background | `#0F1020` | Transparent-compatible terminal and editor base |
| Panel/base | `#191724` | Solid panels and terminal ANSI black |
| Surface/overlay | `#1F1D2E` / `#26233A` | Menus, borders, inactive surfaces |
| Identity purple | `#7C5FB8` | Focus, selections, active workspaces, headings |
| Pastel lavender | `#C4A7E7` | Structure, links, types, and secondary emphasis |
| Muted lavender | `#9A86B8` | Inactive labels, comments, hints, and low-priority text |
| Signal green | `#A3D977` | Success, live state, functions, and active borders |
| Soft green | `#6FAF6E` | Secondary green ramps and lower-intensity live state |
| Warning orange | `#F6C177` | Warnings, numbers, cursors, and attention |
| Rose accent | `#D98BC4` | Errors and rare secondary emphasis |

The previous icy blue-gray role was removed. Some APIs still call an ANSI
slot or chart property `blue` because that is the API's protocol name; those
slots now resolve to muted lavender or purple and do not introduce a blue
visual accent.

## Where colors are defined

| Surface | Source |
| --- | --- |
| Starship, Kitty, btop, and Yazi | `dotfiles/common/.config/` |
| Zen browser and websites | `dotfiles/common/zen/` |
| VS Code and Code OSS theme/icons | `dotfiles/common/.vscode/` |
| Codex CLI syntax theme | `dotfiles/common/.codex/themes/eva-01.tmTheme` |
| Antigravity CLI theme and footer | `dotfiles/common/.config/agy/eva-01.json` |
| Linux window borders | `dotfiles/linux/.config/hypr/config/` |
| macOS completion and menu bar | `dotfiles/macos/.zshrc` and `dotfiles/macos/.config/sketchybar/` |
| Palette preview | `theme-preview/` and `docs/eva01-palette.svg` |

The common layer is installed first. The selected OS layer is installed
second, so platform-specific settings can override a shared default without
copying the whole configuration.

## Codex CLI

Launch `codex` in Ghostty for EVA-01 colors and a composer that shares the
terminal's backdrop. The launcher requests ANSI-16 so the composer and user
messages use the default terminal background.
The EVA launcher gives Codex full local access under your user account and
disables command approval prompts.

The footer shows the model, reasoning level, and working directory in
lavender, followed by context usage in green (for example, `50% / 200k`).
The percentages remaining in the five-hour and weekly allowances follow in
the same green.
The last measured turn's average output tokens per second appears in orange.
The average uses Codex's reported
output-token count and sampled turn duration, including time spent on tools
and waits. An em dash appears until the provider observes a turn with
enough data. The terminal title shows the project, branch, and conversation
name.

Fish, Bash, and Zsh resolve the interactive `codex` command to the EVA
launcher through a shell function. The standalone updater manages its own
link in `~/.local/bin`, and the EVA launcher follows the current release.
Resumed and forked sessions default to their last recorded working directory.
Use `codex-classic` to launch the regular CLI with your saved settings.
If you set a custom `CODEX_HOME`, copy
`eva-01.tmTheme` into its `themes` directory.

## Antigravity CLI

Launch `agy` in Ghostty to use the EVA-01 palette and the matching
footer. The green quota percentages show the remaining allowance for
the selected model group when Antigravity reports those quotas. The orange
speed estimate appears after a measured turn. Antigravity can include tool
and wait time in that average. The EVA launcher applies these session settings
with tool auto-approval, access outside the workspace, and the terminal sandbox
disabled. Use `agy-classic` for the original Antigravity CLI with your saved
settings.

## Changing the palette

1. Change the role in every shared consumer that uses it.
2. Update the preview JSON, SVG, and documentation.
3. Update platform aliases, such as the Hyprland color names.
4. Install the selected layer:

   ```sh
   scripts/install-dotfiles.sh linux
   scripts/install-dotfiles.sh macos
   ```

5. Run `scripts/configure-zen.sh` for browser profiles.
6. Restart the affected application. Kitty, btop, Yazi, Zen, and Code OSS
   read most theme files at startup.

For a Linux Code OSS update, rerun
`scripts/linux/apply-code-transparency.sh` only when the application bundle
itself changed. The generated transparency bundle is machine-specific and is
not a palette source.

## Generated and third-party files

Noctalia-generated themes, the user-owned Code OSS bundle, Zen profile
backups, and third-party Sine mods are not authoritative palette sources.
Changing them by hand can be overwritten or can make the result diverge from
the repository. Update the tracked source layer instead, then reinstall or
regenerate the relevant application files.
