import { randomUUID } from "node:crypto";
import { mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { CustomEditor, getAgentDir, SessionManager, type ExtensionAPI, type ExtensionContext, type SessionInfo } from "@earendil-works/pi-coding-agent";
import {
  HStack, Input, TuiAltScreen, isKeyRelease, isKeyRepeat, matchesKey, mixColors, replaceControlCharacters, sliceByColumn, stripTerminalSequences,
  truncateToWidth, visibleWidth,
  type Component, type TUI, type TuiMouseEvent,
} from "@earendil-works/pi-tui";
import {
  focusSessionTerminal, isConversationVisible, launchSessionTerminal, notifySession, sessionTerminal,
  type SessionTerminal,
} from "./eva-shared/session-terminal.js";
import { workspaceControl, type WorkspaceAction } from "./eva-shared/workspace-control.js";

const toggleKey = "ctrl+alt+s";
const heartbeatMs = 10_000;
const sidebarFrameMs = 80;
const cometPeriodMs = 960;

type Presence = { path: string; running: boolean; terminal?: SessionTerminal; id?: string; cwd?: string; name?: string };
type Row = { label: string; session?: SessionInfo };

function label(value: string): string {
  return replaceControlCharacters(stripTerminalSequences(value.replace(/\s+/gu, " "))).trim();
}

function title(session: SessionInfo): string {
  return label(session.name || session.firstMessage) || "Untitled session";
}

function notificationTitle(context: ExtensionContext): string {
  const manager = context.sessionManager;
  let name = label(manager.getSessionName() ?? "");
  if (!name) {
    // Match the sidebar's first-message label for unnamed conversations.
    for (const entry of manager.getEntries()) {
      if (entry.type !== "message" || entry.message.role !== "user") continue;
      const content = entry.message.content;
      name = label(typeof content === "string" ? content : content.find((part) => part.type === "text")?.text ?? "");
      if (name) break;
    }
  }
  return truncateToWidth(name || `Session ${manager.getSessionId().slice(-8)}`, 64, "…");
}

function directory(cwd: string): string {
  if (!cwd) return "Unknown directory";
  const local = relative(homedir(), cwd);
  return label(local === "" ? "~" : local === ".." || local.startsWith(`..${sep}`) ? cwd : `~/${local}`);
}

function fitDirectory(value: string, width: number): string {
  const cells = visibleWidth(value);
  if (cells <= width) return value;
  const prefix = Math.min(7, Math.floor(width / 3));
  const suffix = width - prefix - 1;
  return sliceByColumn(value, 0, prefix) + "…" + sliceByColumn(value, cells - suffix, suffix);
}

function sessionPath(path: string): string {
  try { return realpathSync(path); } catch { return resolve(path); }
}

function trashSession(path: string): void {
  const folder = join(dirname(path), ".eva-trash");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  renameSync(path, join(folder, `${randomUUID()}-${basename(path)}`));
}

async function liveSessions(root: string, excludePid?: number): Promise<Map<string, Presence>> {
  const files = await readdir(root).catch(() => []);
  const records = await Promise.all(files.filter((file) => /^\d+\.json$/.test(file) && file !== `${excludePid}.json`).map(async (file) => {
    try {
      process.kill(Number.parseInt(file, 10), 0);
      const path = join(root, file);
      if (Date.now() - (await stat(path)).mtimeMs > heartbeatMs * 3) return;
      const record = JSON.parse(await readFile(path, "utf8")) as Presence;
      if (typeof record.path === "string" && typeof record.running === "boolean") return record;
    } catch {
      return undefined;
    }
  }));
  const sessions = new Map<string, Presence>();
  for (const record of records) {
    if (record && (!sessions.has(record.path) || record.running)) sessions.set(record.path, record);
  }
  return sessions;
}

export default function sessionSidebar(pi: ExtensionAPI): void {
  const stateDir = join(getAgentDir(), "eva-session-state");
  const recentDir = join(stateDir, "recent");
  const unreadDir = join(stateDir, "unread");
  const presenceFile = join(stateDir, `${process.pid}.json`);
  let ctx: ExtensionContext | undefined;
  let ui: TUI | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let running = false;
  let completed = false;
  let terminal: SessionTerminal | undefined;
  const launching = new Map<string, number>();
  let activeClose: (() => void) | undefined;
  let workspace: ReturnType<typeof workspaceControl>;
  let pendingReload = false;

  function markUnread(id: string, unread: boolean): void {
    if (!/^[\w-]+$/.test(id)) return;
    try {
      if (unread) {
        mkdirSync(unreadDir, { recursive: true, mode: 0o700 });
        writeFileSync(join(unreadDir, id), "", { mode: 0o600 });
      } else {
        rmSync(join(unreadDir, id), { force: true });
      }
    } catch { /* Optional local status must not interfere with the conversation. */ }
  }

  function markRecent(id: string | undefined): void {
    if (!id || !/^[\w-]+$/.test(id)) return;
    try {
      mkdirSync(recentDir, { recursive: true, mode: 0o700 });
      writeFileSync(join(recentDir, id), "");
    } catch { /* Fall back to the session's last modification time. */ }
  }

  function applyWorkspaceAction(action: WorkspaceAction): void {
    if (!ctx) return;
    if (action === "quit") {
      pendingReload = false;
      if (!ctx.isIdle()) ctx.abort();
      ctx.shutdown();
      return;
    }
    if (!ctx.isIdle()) {
      pendingReload = true;
      ctx.ui.notify("Workspace reload queued until this answer finishes.", "info");
      return;
    }
    pi.sendUserMessage("/sessions reload-local", { expandPromptTemplates: true });
  }

  function recordPresence(): void {
    const file = ctx?.sessionManager.getSessionFile();
    if (!file) return;
    try {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const temp = `${presenceFile}.tmp`;
      const id = ctx?.sessionManager.getSessionId();
      writeFileSync(temp, JSON.stringify({ path: sessionPath(file), running, terminal, id, cwd: ctx?.cwd, name: pi.getSessionName() }), { mode: 0o600 });
      renameSync(temp, presenceFile);
    } catch {
      // Session history remains usable if the optional local activity state cannot be written.
    }
  }

  pi.on("session_start", (event, context) => {
    if (context.mode !== "tui" || context.ui.theme.name !== "eva-01") return;
    ctx = context;
    terminal = sessionTerminal();
    workspace = workspaceControl(stateDir, applyWorkspaceAction);
    // Reloading all panes must not reorder conversations by reload speed.
    if (event.reason !== "reload") {
      markRecent(context.sessionManager.getSessionId());
      markUnread(context.sessionManager.getSessionId(), false);
    }
    recordPresence();
    heartbeat = setInterval(recordPresence, heartbeatMs);
    heartbeat.unref();
    context.ui.setWidget("eva-session-sidebar-host", (tui) => {
      ui = tui;
      return {
        render: () => [],
        invalidate() {},
        dispose() {
          activeClose?.();
          if (ui === tui) ui = undefined;
        },
      };
    }, { placement: "belowEditor" });
    context.ui.onTerminalInput((data) => {
      // Built-in /reload and /quit run before extension commands. Intercept
      // only an exact submission from the composer, never dialogs or pastes.
      if (workspace && matchesKey(data, "enter") && !isKeyRelease(data) && !isKeyRepeat(data)) {
        const editor = (ui as TuiAltScreen | undefined)?.getFocusedComponent?.();
        if (editor instanceof CustomEditor && !editor.disableSubmit) {
          const text = editor.getText().trim();
          if (text === "/reload" || text === "/quit") {
            editor.setText("");
            try {
              workspace.broadcast(text === "/quit" ? "quit" : "reload");
            } catch (error) {
              context.ui.notify(error instanceof Error ? error.message : "Could not reach the workspace", "error");
            }
            return { consume: true };
          }
        }
      }
      if (matchesKey(data, toggleKey)) {
        if (!isKeyRelease(data) && !isKeyRepeat(data)) toggle();
        return { consume: true };
      }

      const arrow = activeClose ? "right" : "left";
      if (!matchesKey(data, arrow) || isKeyRelease(data) || isKeyRepeat(data)) return;
      if (typeof (ui as TuiAltScreen | undefined)?.getFocusedComponent !== "function") return;
      const editor = (ui as TuiAltScreen).getFocusedComponent();
      if (!(editor instanceof CustomEditor) || editor.isShowingAutocomplete()) return;

      const cursor = editor.getCursor();
      const lines = editor.getLines();
      const atEdge = arrow === "left" ? cursor.line === 0 && cursor.col === 0
        : cursor.line === lines.length - 1 && cursor.col === lines[cursor.line]?.length;
      if (!atEdge) return;
      toggle();
      return { consume: true };
    });
  });
  function alert(context: ExtensionContext, kind: "input" | "answer") {
    void notifySession(notificationTitle(context), kind).catch((error) => {
      context.ui.notify(error instanceof Error ? error.message : String(error), "warning");
    });
  }
  pi.events.on("eva:input", waiting => {
    if (waiting && ctx) alert(ctx, "input");
  });
  pi.on("agent_start", () => {
    running = true;
    completed = false;
    markRecent(ctx?.sessionManager.getSessionId());
    if (ctx) markUnread(ctx.sessionManager.getSessionId(), false);
    recordPresence();
  });
  pi.on("agent_before_settle", ({ outcome }) => { completed = outcome === "completed"; });
  pi.on("agent_settled", ({ aborted }, context) => {
    const finished = completed && !aborted;
    running = false;
    completed = false;
    if (finished) markRecent(ctx?.sessionManager.getSessionId());
    recordPresence();
    if (pendingReload) {
      pendingReload = false;
      pi.sendUserMessage("/sessions reload-local", { expandPromptTemplates: true });
    }
    if (!finished || context.mode !== "tui") return;
    const id = context.sessionManager.getSessionId();
    if (terminal) {
      void isConversationVisible(terminal).then((visible) => markUnread(id, !visible)).catch(() => {});
    }
    alert(context, "answer");
  });
  pi.on("session_shutdown", () => {
    activeClose?.();
    clearInterval(heartbeat);
    workspace?.close();
    workspace = undefined;
    pendingReload = false;
    if (ctx) {
      try { rmSync(presenceFile, { force: true }); } catch { /* heartbeat expires */ }
    }
    ctx = undefined;
    running = false;
  });

  function newTerminal(context: ExtensionContext) {
    return launchSessionTerminal(context.cwd, ["--agent-dir", getAgentDir(), "--session-dir", context.sessionManager.getSessionDir()]);
  }

  // Shortcut activation has no command context. Dispatching the selected ID
  // through this command gives the switch Pi's native resume and trust flow.
  let selectionToOpen: SessionInfo | undefined;
  let confirmedTrash: string | undefined;
  pi.registerCommand("sessions", {
    description: "Toggle the session sidebar, or use /sessions new or /sessions parallel",
    handler: async (args, command) => {
      if (args === "reload-local") {
        if (!command.isIdle()) pendingReload = true;
        else await command.reload();
        return;
      }
      if (args === "notify-test") {
        try {
          await notifySession(notificationTitle(command), "test");
          command.ui.notify("Sent a test desktop notification", "info");
        } catch (error) {
          command.ui.notify(error instanceof Error ? error.message : String(error), "warning");
        }
        return;
      }
      if (args === "parallel" || (args === "new" && (terminal || !command.isIdle()))) {
        try { await newTerminal(command); }
        catch (error) { command.ui.notify(error instanceof Error ? error.message : String(error), "error"); }
        return;
      }
      if (args === "new" || args === "trash-current") {
        if (!command.isIdle()) {
          command.ui.notify("Wait for the current run", "warning");
          return;
        }
        if (args === "new") {
          await command.newSession();
          return;
        }
        const file = command.sessionManager.getSessionFile();
        if (!file) return;
        const path = sessionPath(file);
        const confirmed = confirmedTrash === path;
        confirmedTrash = undefined;
        if (!confirmed && !(await command.ui.confirm("Trash this session?", "Move this conversation to trash and start a new one."))) return;
        if ((await liveSessions(stateDir, process.pid)).has(path)) {
          command.ui.notify("Open in another Pi window", "warning");
          return;
        }
        await command.newSession({ withSession: async (replacement) => {
          try {
            if ((await liveSessions(stateDir, process.pid)).has(path)) throw new Error("Open in another Pi window");
            trashSession(path);
            replacement.ui.notify("Previous session moved to trash", "info");
          } catch (error) {
            replacement.ui.notify(`Could not trash previous session: ${error instanceof Error ? error.message : String(error)}`, "warning");
          }
        } });
        return;
      }
      const session = selectionToOpen;
      if (session && args === `open ${session.id}`) {
        selectionToOpen = undefined;
        await command.switchSession(session.path);
      } else {
        toggle();
      }
    },
  });

  function toggle(): void {
    if (activeClose) {
      activeClose();
      return;
    }
    if (ctx && ui) show(ctx, ui);
  }

  function show(context: ExtensionContext, tui: TUI): void {
    const currentFile = context.sessionManager.getSessionFile();
    const current = currentFile ? sessionPath(currentFile) : undefined;
    const currentId = context.sessionManager.getSessionId();
    markUnread(currentId, false);
    const isCurrent = (session: SessionInfo) => session.path === current || session.id === currentId;
    const theme = context.ui.theme;
    const abort = new AbortController();
    const viewport = tui instanceof TuiAltScreen && tui.terminal.columns >= 58 ? tui : undefined;
    const previousRoot = viewport ? Reflect.get(viewport, "layoutRoot") as Component | undefined : undefined;
    const previousFocus = "getFocusedComponent" in tui
      ? (tui as TuiAltScreen).getFocusedComponent() : null;
    let split: HStack | undefined;
    let finishOverlay: (() => void) | undefined;
    let closed = false;
    let sessions: SessionInfo[] = [];
    let groupedRows: Row[] = [];
    let animationTimer: ReturnType<typeof setTimeout> | undefined;
    let found = false;
    let selected: string | undefined = current;
    let presence = new Map<string, Presence>();
    let unread = new Set<string>();
    let opening = false;
    let visibleRows: Row[] = [];
    let firstRow = 0;
    let lastWheelStep = -Infinity;
    let wheelDirection = 0;
    let refreshPending = false;
    let editing: Input | undefined;
    let trash: SessionInfo | undefined;
    let status = "";

    function close(): void {
      if (closed) return;
      closed = true;
      abort.abort();
      clearTimeout(animationTimer);
      clearInterval(refreshTimer);
      if (split && viewport && Reflect.get(viewport, "layoutRoot") === split) {
        viewport.setLayoutRoot(previousRoot);
        if (viewport.getFocusedComponent() === sidebar) viewport.setFocus(previousFocus);
      }
      finishOverlay?.();
      if (activeClose === close) activeClose = undefined;
      tui.requestRender();
    }

    async function refresh(): Promise<void> {
      if (closed || refreshPending) return;
      refreshPending = true;
      const signal = abort.signal;
      try {
        const [global, project, live, unseen] = await Promise.all([
          SessionManager.listAll(undefined, undefined, signal),
          SessionManager.listAll(context.sessionManager.getSessionDir(), undefined, signal),
          liveSessions(stateDir),
          readdir(unreadDir).catch(() => []),
        ]);
        const unique = new Map([...global, ...project].map((session) => {
          const path = sessionPath(session.path);
          return [path, { ...session, path }] as const;
        }));
        // Pi may not have persisted a fresh conversation yet. Its live pane
        // must still be reachable without opening a second copy of the session.
        for (const [path, record] of live) {
          if (unique.has(path) || !record.id || !record.cwd || record.terminal?.socket !== terminal?.socket || !terminal) continue;
          // An unsaved pane has no file timestamp. Use its recorded activity,
          // not the time the sidebar happened to be opened.
          unique.set(path, { path, id: record.id, cwd: record.cwd, name: record.name || "New conversation",
            created: new Date(0), modified: new Date(0), messageCount: 0, firstMessage: "", allMessagesText: "" });
        }
        const dated = await Promise.all([...unique.values()].map(async (session) => {
          const recent = /^[\w-]+$/.test(session.id)
            ? await stat(join(recentDir, session.id)).catch(() => undefined) : undefined;
          return { session, time: Math.max(session.modified.getTime(), recent?.mtimeMs ?? 0) };
        }));
        if (closed) return;
        // The first occurrence of a directory sets its group position in rows().
        // Sorting first puts the newest group first and keeps its sessions newest-first.
        sessions = dated.sort((a, b) => b.time - a.time || b.session.created.getTime() - a.session.created.getTime()
          || a.session.path.localeCompare(b.session.path)).map(({ session }) => session);
        groupedRows = groupSessions();
        if (!sessions.some((session) => session.path === selected)) selected = (sessions.find(isCurrent) ?? sessions[0])?.path;
        if (!found && groupedRows.findIndex((row) => row.session?.path === selected) >= tui.terminal.rows - (split ? 3 : 5)) {
          selected = sessions[0]?.path;
        }
        presence = live;
        unread = new Set(unseen);
        found = true;
        tui.requestRender();
      } catch {
        if (!closed) { status = "Could not load sessions"; tui.requestRender(); }
      } finally {
        refreshPending = false;
      }
    }

    function move(delta: number): void {
      if (!sessions.length) return;
      // Directory groups can change the order relative to the global timestamp sort.
      const ordered = groupedRows.flatMap((row) => row.session ? [row.session] : []);
      const index = Math.max(0, ordered.findIndex((session) => session.path === selected));
      selected = ordered[Math.max(0, Math.min(ordered.length - 1, index + delta))]?.path;
    }

    function groupSessions(): Row[] {
      const groups = new Map<string, Row[]>();
      for (const session of sessions) {
        const group = groups.get(session.cwd) ?? [{ label: directory(session.cwd) }];
        group.push({ label: title(session), session });
        groups.set(session.cwd, group);
      }
      return [...groups.values()].flat();
    }

    async function openInTerminal(action: () => Promise<void>): Promise<void> {
      if (opening || closed) return;
      opening = true;
      try {
        await action();
        close();
      } catch (error) {
        status = error instanceof Error ? error.message : "Could not open conversation";
        context.ui.notify(status, "warning");
        tui.requestRender();
      } finally {
        opening = false;
      }
    }

    function resume(session: SessionInfo): void {
      if (isCurrent(session)) return close();
      void openInTerminal(async () => {
        const live = (await liveSessions(stateDir, process.pid)).get(session.path);
        if (closed) return;
        if (live) {
          await focusSessionTerminal(live.terminal, terminal);
          markUnread(session.id, false);
          markRecent(session.id);
          return;
        }
        if (Date.now() - (launching.get(session.path) ?? 0) < 8_000) throw new Error("This conversation is opening in another terminal.");
        if (context.isIdle() && !terminal) {
          selectionToOpen = session;
          close();
          pi.sendUserMessage(`/sessions open ${session.id}`, { expandPromptTemplates: true });
          return;
        }
        await launchSessionTerminal(session.cwd || context.cwd, ["--agent-dir", getAgentDir(), "--session", session.path]);
        launching.set(session.path, Date.now());
      });
    }

    async function change(session: SessionInfo, newName?: string): Promise<void> {
      const path = resolve(session.path);
      try {
        const live = await liveSessions(stateDir);
        if (closed) return;
        if (!isCurrent(session) && live.has(path)) {
          status = "Open in another Pi window";
        } else if (newName !== undefined && newName.trim()) {
          if (isCurrent(session)) pi.setSessionName(newName.trim());
          else SessionManager.open(session.path).appendSessionInfo(newName.trim());
          status = "";
        } else if (newName === undefined && !isCurrent(session)) {
          trashSession(session.path);
          markUnread(session.id, false);
          sessions = sessions.filter((item) => item.path !== session.path);
          groupedRows = groupSessions();
          status = "Moved to trash";
        }
      } catch (error) {
        status = error instanceof Error ? error.message : "Could not update session";
      }
      tui.requestRender();
      void refresh();
    }

    const sidebar: Component = {
      invalidate() {},
      render(width) {
        const height = Math.max(5, tui.terminal.rows - (split ? 0 : 2));
        const bodyHeight = height - 3;
        const all = groupedRows;
        const index = all.findIndex((row) => row.session?.path === selected);
        firstRow = Math.max(0, Math.min(firstRow, Math.max(0, all.length - bodyHeight)));
        if (index >= 0 && index < firstRow) firstRow = index;
        if (index >= firstRow + bodyHeight) firstRow = index - bodyHeight + 1;
        if (index > 0 && firstRow === index && !all[index - 1].session && bodyHeight > 1) firstRow--;
        visibleRows = all.slice(firstRow, firstRow + bodyHeight);
        // Schedule only from a visible render. Hidden sidebars stop requesting frames.
        if (!closed && visibleRows.length && !animationTimer) {
          animationTimer = setTimeout(() => {
            animationTimer = undefined;
            if (!closed) tui.requestRender();
          }, sidebarFrameMs);
          animationTimer.unref();
        }
        const phase = performance.now() * Math.PI / cometPeriodMs;
        const pulse = (1 + Math.cos(phase)) / 2;
        const colors = theme.colors;
        const rail = theme.style("▎", { fg: mixColors(colors.accent, colors.text, pulse * 0.55, "srgb") });
        const highlight = mixColors(colors.selectedBg, colors.accent, 0.23, "srgb");
        const currentMark = theme.style("❯", { fg: mixColors(colors.selectedBg, colors.warning, 0.68 + pulse * 0.32, "srgb") });
        const lines = [theme.fg("accent", theme.bold("Sessions"))];
        if (!all.length) lines.push(theme.fg("muted", found ? "No saved sessions" : "Loading…"));
        for (const row of visibleRows) {
          if (!row.session) {
            lines.push(theme.fg("muted", fitDirectory(row.label, Math.max(1, width - 3))));
            continue;
          }
          const { path, id } = row.session;
          const currentRow = isCurrent(row.session);
          const focused = path === selected;
          const isRunning = currentRow ? running : presence.get(path)?.running;
          // Reserve the same three cells when idle. Offset simultaneous comets by session.
          let activity = theme.fg("dim", " · ");
          if (isRunning) {
            const head = 1 + Math.cos(2 * phase + id.charCodeAt(0));
            activity = [0, 1, 2].map((cell) => {
              const light = 0.28 + 0.72 * Math.exp(-2 * (cell - head) ** 2);
              return theme.style("•", { fg: mixColors(colors.selectedBg, colors.success, light, "srgb") });
            }).join("");
          }
          const cursor = focused ? theme.fg("accent", "›") : " ";
          const name = !currentRow && unread.has(id) ? theme.fg("success", theme.bold(row.label))
            : theme.fg(focused ? "accent" : "text", row.label);
          lines.push(`${cursor}${currentRow ? currentMark : " "} ${activity} ${name}`);
        }
        while (lines.length < height - 2) lines.push("");
        const trashingCurrent = trash && isCurrent(trash);
        const hints = trash ? (trashingCurrent ? "↵ Trash + new · Esc Cancel" : "↵ Trash · Esc Cancel") : "n New t Parallel ↵ Open ⌫";
        lines.push(editing ? editing.render(Math.max(1, width - 3))[0]
          : theme.fg(status ? "warning" : "dim", label(status || (trash ? title(trash) : "Esc Close · r Rename"))));
        lines.push(theme.fg("dim", hints));
        return lines.map((line, i) => {
          const focused = i > 0 && i <= visibleRows.length && firstRow + i - 1 === index;
          const text = (focused ? rail : " ") + truncateToWidth(line, Math.max(1, width - 3), "…");
          if (!focused && split) return text;
          const padded = text + " ".repeat(Math.max(0, width - visibleWidth(text)));
          return focused ? theme.style(padded, { bg: highlight }) : theme.bg("selectedBg", padded);
        });
      },
      handleInput(data) {
        if (editing) { editing.handleInput(data); return; }
        if (trash) {
          if (matchesKey(data, "enter")) {
            if (isCurrent(trash)) {
              confirmedTrash = current;
              close();
              pi.sendUserMessage("/sessions trash-current", { expandPromptTemplates: true });
              return;
            }
            void change(trash);
          }
          if (matchesKey(data, "enter") || matchesKey(data, "escape")) trash = undefined;
          return;
        }
        status = "";
        const session = sessions.find((item) => item.path === selected);
        if (matchesKey(data, "escape") || matchesKey(data, "right")) close();
        else if (matchesKey(data, "t") || (matchesKey(data, "n") && (terminal || !context.isIdle()))) {
          void openInTerminal(() => newTerminal(context));
        } else if (matchesKey(data, "n")) {
          close();
          pi.sendUserMessage("/sessions new", { expandPromptTemplates: true });
          return;
        } else if (matchesKey(data, "up")) move(-1);
        else if (matchesKey(data, "down")) move(1);
        else if (session && matchesKey(data, "enter")) resume(session);
        else if (session && matchesKey(data, "r")) {
          const input = new Input({ prompt: "Rename " });
          input.focused = true;
          editing = input;
          input.onEscape = () => { editing = undefined; };
          input.onSubmit = (name) => { editing = undefined; void change(session, name); };
        } else if (session && matchesKey(data, "backspace")) {
          if (isCurrent(session) && !context.isIdle()) status = "Wait for the current run";
          else trash = session;
        }
        tui.requestRender();
      },
      handleMouse(event: TuiMouseEvent) {
        if (editing || trash) return;
        if (event.type === "wheel") {
          const direction = Math.sign(event.wheelDelta ?? 0);
          const now = performance.now();
          if (direction && (direction !== wheelDirection || now - lastWheelStep >= 40)) {
            wheelDirection = direction;
            lastWheelStep = now;
            move(direction);
          }
          return { handled: true };
        }
        const session = visibleRows[event.y - 1]?.session;
        if (session && event.type === "click" && event.button === "left") {
          selected = session.path;
          resume(session);
          return { handled: true };
        }
        return undefined;
      },
    };

    activeClose = close;
    const refreshTimer = setInterval(async () => {
      const [live, unseen] = await Promise.all([liveSessions(stateDir), readdir(unreadDir).catch(() => [])]);
      if (closed) return;
      if (unseen.length !== unread.size || unseen.some((id) => !unread.has(id)) ||
          live.size !== presence.size || [...live].some(([path, record]) => presence.get(path)?.running !== record.running)) {
        await refresh();
      }
    }, 2_000);
    refreshTimer.unref();
    if (viewport && previousRoot) {
      const divider: Component = {
        invalidate() {},
        render: () => Array.from({ length: tui.terminal.rows }, () => theme.fg("dim", "│")),
      };
      split = new HStack([
        { component: sidebar, basis: 31, minSize: 22, maxSize: 31, shrink: 1 },
        { component: divider, basis: 1, minSize: 1, maxSize: 1 },
        { component: previousRoot, basis: 45, minSize: 24, grow: 1 },
      ]);
      viewport.setLayoutRoot(split);
      tui.setFocus(sidebar);
    } else {
      void context.ui.custom<void>((_tui, _theme, _keys, done) => {
        finishOverlay = () => done();
        return sidebar;
      }, {
        overlay: true,
        overlayOptions: { anchor: "top-left", width: "65%", minWidth: 18, margin: { top: 1, bottom: 1 } },
      }).catch(close);
    }
    void refresh();
  }
}
