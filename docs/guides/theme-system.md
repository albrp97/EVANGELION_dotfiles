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

## Pi CLI

Launch `pi` in Ghostty to use the EVA-01 palette, the transparent composer,
and the compact footer. The pixel Pi logo in the header lights up in violet,
green, and amber when the session opens or reloads. The composer accepts input
while the animation plays. The footer shows the selected model, reasoning level,
working directory, context use, and average output speed after a completed
request. With an OpenAI Codex model selected, the two percentages after context
use show the five-hour and weekly allowances remaining, in that order, for the
account signed in to the local Codex CLI. The terminal title shows the project,
Git branch, and session name.

The transcript uses EVA-colored markers for user prompts, assistant messages,
and tool calls. Read calls can show a language badge, and failed calls use a
pink cross. Consecutive tool calls stay together, with a blank line around user
prompts and final replies. Markdown uses Pi's native renderer, with language
labels and corner markers for code blocks.
Completed turns with tool activity fold into a **Worked for…** row between
the prompt and final reply. Click its arrow to reopen the activity.
Completed edits show the file and changed-line counts in green and violet.
The indented **Show details** control expands the diff, and **Hide details**
collapses it.
Shell commands show live output below a one-line command while running. After
the command finishes, the indented **Show details** control reopens its output.
The `write` tool uses the same disclosure and shows added and removed lines
when the previous file contents are available.
File reads, searches, directory listings, and todo updates show one-line
summaries. Open **Show details** to inspect the returned content.
Folding a result changes its display, not what the model remembers. The
[EVA assistant design](../eva-pi-memory.md) describes the intent behind the
[worker panel and question picker](../eva-pi-memory.md#worker-ui-and-user-decisions).
See the [development log](../eva-pi-development.md) for verified behavior, boundaries and rollback.

Use `/context` to select **Auto** (default), **○ Standard**, ** Coding** or
**✦ Research** for this conversation. Auto uses local intent rules, not a second
model. Short follow-ups retain the previous mode. `/context standard` keeps
native Pi compaction and stops background observation. It does not erase history.
`/review [target]` in Coding or Auto runs a read-only review of the target or the
current staged and unstaged changes. A normal implementation request can use the
same review guidance for a particular risk without a separate reviewer.

Coding and Research automatically catch up on eligible messages in the current
branch once over the engagement threshold (60K on Astra 272K). This includes
messages retained from Standard or before EVA was installed. On resume without
a saved mode or project preference, Auto looks at recent user requests. A prior
traditional summary is carried forward, not sent to the Observer. The Observer
receives visible text, tool calls/results (including browser and desktop) and
labelled images. It fills old omissions without resending covered entries. Standard
disables observation, not traditional summarization. Neither path filters credentials.

### Reading `/context status`

This is a local snapshot, not a live meter or another model call. Run it again
to refresh. `/context status details` adds retention settings, the last event,
skills and tools.

- **Context** is the active conversation’s token usage. **Coverage** counts
  eligible entries observed, not tokens. A checkpoint requires a contiguous
  observed prefix and an intact recent tail.
- **Next batch** estimates pending tokens toward the next observation. When an
  EVA checkpoint is available, **Checkpoint** instead shows its estimated size
  against the combined budget: the earlier summary plus a separate allowance
  for new observations (20K Coding, 25K Research on Astra 272K).
- **Saved notes** (**Active notes** after reflection) estimates current note lines with citations at four
  characters per token. The reduction compares character counts with covered
  source text, not actual context savings. **Observer I/O** is separate: input
  (including cache) and output (including reasoning and formatting) reported for
  recorded batches since the last traditional compaction. Older records without
  the split show their combined count. Neither figure is added to active context.
- **Reflector** shows successful cycles since the last traditional cut and the
  estimated notes eligible outside the recent tail. It uses the Observer route
  only under pressure. **Reflect I/O** reports its usage separately. On Astra,
  reflection starts at ~16K Coding or ~20K Research and targets ~10K or ~12.5K
  respectively (three characters per token for checkpoint budgeting). The
  original evidence stays available via `eva_recall`; Standard does neither job.

### Background compaction

In Codex chats, **GPT-6.2 Sol Medium** can prepare a traditional summary while
you keep working. This is separate from task delegation and does not change your
chat model. With Astra's 272K window and default Pi settings:

| Mode | Background preparation | When context changes |
|---|---|---|
| Standard | From ~217K, without running the Observer | At Pi's normal threshold (~256K) or `/compact` |
| Coding | From 180K only if an EVA checkpoint is at risk | At a safe request boundary from 200K, or `/compact` |
| Research | From 190K only if an EVA checkpoint is at risk | At a safe request boundary from 210K, or `/compact` |

`/context status` shows whether a preventive summary is preparing or prepared.
The footer shows `↻` for observation, `◇` for reflection, `…` for traditional summarization and `≡`
for checkpoint assembly. A valid EVA checkpoint always wins. Otherwise plain
`/compact` or automatic compaction can reuse a prepared summary. Later messages
stay verbatim. Preparation alone does not shorten the conversation.

A fresh `/compact <instructions>`, overflow, or reaching the limit without a
safe summary can still pause the chat. If foreground Sol is unavailable or fails,
EVA warns and falls back to Pi's default. Other providers keep their own routing.
Prepared summaries are temporary; `/reload` discards them. Applied checkpoints
and session-local observations remain in Pi's JSONL.

### Delegation and terminal controls

`/subagents auto` asks before launching an AI-proposed plan. Accepting one plan
is not blanket permission. A direct “use subagents” or “you can use subagents”
in a new message switches this conversation to `/subagents on`, including after
resume. Say “use subagents for this request only” for a one-off, or “work solo
this time” to skip a turn. `/subagents auto` clears standing permission.
`/subagents off` cancels active delegation and disables model-backed web lookup,
not memory; change it explicitly to re-enable. Existing conversations are not
opted in retroactively. Use `/subagents on` once to opt one in.

In Research, the parent can run calculations while Terra checks public sources.
The parent collects findings before finishing and owns edits. For comparisons,
start with one researcher per option; use shared specialists only for genuinely
cross-cutting evidence. Other Research workers default to Sol Medium.
Use `/subagents models` to choose role defaults or `/subagents status` to see
routes and activity. The corner panel gives todos and workers separate headings,
wraps long tasks and shows live worker activity. It uses 42% of the terminal width
(minimum 36 columns) and up to 40% of its height, capped at 18 rows. On smaller
screens, active tasks and running or blocked workers take priority. Expand tool
output for details. The parent applies edits; local workers cannot run a shell or
spawn agents. Each proposed assignment has a heading and a separate brief.
Use **←/→** or **Page Up/Down** to read a long prompt, **↑/↓** to choose, and
**Enter** to submit. **Esc** cancels; **Other…** lets you type an answer. The
corner panel hides while a question is open.

The working indicator displays elapsed time and the key to interrupt the run.
While Pi is working, press **Tab** to queue the draft as a follow-up. Tab
continues to select suggestions when the autocomplete menu is open.
Pasted images appear as thumbnails above the composer in terminals with
image support. Fullscreen wheel input is paced across Pi, including menus and
the session sidebar. Short gestures move one line at a time. Sustained fast
scrolling ramps up to three lines per frame in text views only. Slowing down
or reversing direction immediately restores precision.
In fullscreen Pi, single-click an underlined web link or a linked URL to open
it in the system browser (Zen). Drag to select text instead. Pi keeps the link
target even if the tmux workspace starts before a terminal attaches.
Pi's slash commands and model picker use Pi's own workflows.

The bundled `@nguyenquangthai/pi-todo` extension shows a compact checklist in the
bottom-right corner with the current task in green. Pi can use the checklist on its own
for multi-step work. Use `/todo <request>` to explicitly ask Pi to track the
work. Use `/todo` or `/todos` to reopen the list after the widget disappears.

Open the session sidebar with **Left** at the start of the draft, **Ctrl+Alt+S**,
or `/sessions`. Sessions are grouped
by working directory and ordered by recent use. A lavender highlight and
pulsing left rail follow the row you’re browsing. The amber `❯` stays beside
the open conversation. Three green dots light up in sequence while a session
is working. **Bold green names** mark unread answers until you open them;
moving the highlight alone does not clear them. Use the arrow keys to browse,
**Enter** or a click to resume, **n** to start a new session, and **r** to rename.
In Fish, run `pi` to open the same-terminal workspace. In other shells, run
`eva-pi`. Use `pi -r` in Fish to resume a saved conversation when starting a
workspace. In the sidebar, **n** starts a fresh conversation and
**Enter** switches to the selected one without interrupting the previous run.
`/reload` reloads every open conversation in this workspace.
Busy conversations reload after they finish answering. `/quit` stops active runs
and exits all Pi sessions in the workspace without deleting saved conversations.
To leave them running instead, press **Ctrl+B**, then **d**; run `pi` in Fish to return.

The workspace uses a private tmux server with its status bar hidden. In Fish,
`command pi` bypasses the workspace if you want inline image previews on
terminals where tmux doesn't support them. Pi sends a desktop notification for
each model question or delegation approval and for every successful final answer,
even while the conversation is focused. Editing a plan doesn't repeat the alert. The title
uses the session name or, for unnamed conversations, a short excerpt of the
first message. Use **r** in the sidebar to choose a different name. Run
`/sessions notify-test` to test the desktop notice. Notifications never replace
the terminal prompt.

On macOS, the installer creates a Pi-branded copy of Homebrew's
`terminal-notifier` in `~/.local/share/eva/notifications/Pi.app`. To rebuild it,
run `scripts/install-pi-notifier.sh`. Under System Settings → Notifications → Pi,
allow notifications and set Show Previews to **When Unlocked** to see names.
If alerts appear only in history, add **Pi** under System Settings → Focus →
your active Focus → Allowed Apps. On Linux, Pi uses `notify-send` from `libnotify`.

**Backspace** then **Enter** moves the selected session to its directory's
`.eva-trash` folder. Trashing the open session also starts a fresh one.
From the composer, use `/sessions new` or `/sessions trash-current`.
**Right** or **Esc**
closes it. If you click back into the composer, **Right** closes the sidebar at
the end of the draft.

Use `/cd` to browse directories or `/cd <path>` to go directly to one. In the
picker, **Up/Down** select a folder, **Right** enters it, **Left** goes to its
parent, and **Enter** opens a fresh Pi session in the selected directory.

Pi can choose to search the web or read a public page from a normal prompt.
Use `/search <question or URL>` to explicitly request a lookup. The
`codex_web` tool uses the installed Codex CLI and its existing ChatGPT login.
It uses the Researcher route (Terra medium by default) in an ephemeral
Codex turn and returns findings with source links. Only send public queries.
The Web row shows activity while the lookup runs. Expand it to see the lookup
and findings again.

`/search` also enables `search_page` for JavaScript and Playwright inspection.
It opens pages in a temporary headless Chrome profile that closes after the
request. Ordinary prompts can continue to use `codex_web` for lookups.

On macOS or Linux, `/browser` connects to your running Chrome so it can use
existing tabs and sign-ins. In Chrome 144 or later, open
`chrome://inspect/#remote-debugging`, enable remote debugging, and approve
Chrome's connection prompt when Pi connects. Bare `/browser` checks the
connection; `/browser <task>` grants Pi browser control for that request.
`/browser close` disconnects Pi without quitting Chrome. Disable remote debugging
in Chrome when you no longer need it. On macOS, if Chrome shows the server
running but Pi reports that access is blocked, allow **Google Chrome** access
for your terminal app (e.g. Ghostty) in **System Settings → Privacy & Security
→ Files & Folders**, then retry `/browser`.

Both modes require `agent-browser`. For the isolated `/search` browser, Pi
looks for Chrome in the macOS Applications folders, then checks
`~/.local/bin/google-chrome` and Chrome or Chromium on `PATH`.

Its JavaScript and Playwright actions run in the selected tab. JavaScript
evaluates directly in the page. A Playwright snippet is an async function
body with the `page` object ready to use, such as `return await page.title()`.
Both commands use the same local Playwright runtime installation:

```sh
npm install --prefix "$HOME/.local/share/eva/playwright" --ignore-scripts playwright-core@1.66.1
```

Paste a copied screenshot with `Ctrl+V` inside Pi on macOS or Linux. In macOS
Ghostty, `Cmd+V` also works for screenshots from the rice region shortcut. Pi
shows an `[Image #1]` marker and a thumbnail in image-capable terminals, and
attaches the image when you send the prompt.

Use `/desktop <task>` to work across desktop applications. Pi loads the tool
and instructions for the current OS for that request only. It reads app
accessibility trees and invokes named controls directly. Available actions
depend on what the app and OS expose.

On each Linux, macOS, or Windows computer where Pi runs, install the runtime
from a terminal where `$HOME` points to your home directory (Bash, Zsh, or
PowerShell), then run `/reload` in Pi:

```sh
npm install --prefix "$HOME/.local/share/eva/agent-desktop" --ignore-scripts agent-desktop@1.4.1
```

The command runs in the current graphical session. Grant Accessibility
permission on macOS if Pi reports that access is unavailable.

Run `./scripts/install-dotfiles.sh --pi-only` to apply the Pi files separately.
The installer merges the display preferences into `~/.pi/agent/settings.json`
and backs up the previous file. To switch themes, choose one in Pi's `/settings`
and run `/reload` so Pi also refreshes the header, editor, and footer.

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
