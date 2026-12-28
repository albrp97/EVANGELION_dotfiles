import { randomUUID } from "node:crypto";
import { mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { CustomEditor, getAgentDir, SessionManager, type ExtensionAPI, type ExtensionContext, type SessionInfo } from "@earendil-works/pi-coding-agent";
import {
  HStack, Input, TuiAltScreen, isKeyRelease, isKeyRepeat, matchesKey, replaceControlCharacters, sliceByColumn, stripTerminalSequences,
  truncateToWidth, visibleWidth,
  type Component, type TUI, type TuiMouseEvent,
} from "@earendil-works/pi-tui";
import {
  focusSessionTerminal, launchSessionTerminal, notifySessionFinished, sessionIsHidden, sessionTerminal, watchTerminalFocus,
  type SessionTerminal,
} from "./eva-shared/session-terminal.js";

const toggleKey = "ctrl+alt+s";
const heartbeatMs = 10_000;

type Presence = { path: string; running: boolean; terminal?: SessionTerminal; id?: string; cwd?: string; name?: string };
type Row = { label: string; session?: SessionInfo };

function label(value: string): string {
  return replaceControlCharacters(stripTerminalSequences(value.replace(/\s+/gu, " "))).trim();
}

function title(session: SessionInfo): string {
  return label(session.name || session.firstMessage) || "Untitled session";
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
  const presenceFile = join(stateDir, `${process.pid}.json`);
  let ctx: ExtensionContext | undefined;
  let ui: TUI | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let running = false;
  let focused = true;
  let completed = false;
  let warnedAboutNotifications = false;
  let stopWatchingFocus: (() => void) | undefined;
  let terminal: SessionTerminal | undefined;
  const launching = new Map<string, number>();
  let lastRecorded: string | undefined;
  let activeClose: (() => void) | undefined;

  function recordPresence(): void {
    const file = ctx?.sessionManager.getSessionFile();
    if (!file) return;
    try {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const temp = `${presenceFile}.tmp`;
      const id = ctx?.sessionManager.getSessionId();
      writeFileSync(temp, JSON.stringify({ path: sessionPath(file), running, terminal, id, cwd: ctx?.cwd, name: pi.getSessionName() }), { mode: 0o600 });
      renameSync(temp, presenceFile);
      if (id && /^[\w-]+$/.test(id) && lastRecorded !== file) {
        mkdirSync(recentDir, { recursive: true, mode: 0o700 });
        writeFileSync(join(recentDir, id), "");
        lastRecorded = file;
      }
    } catch {
      // Session history remains usable if the optional local activity state cannot be written.
    }
  }

  pi.on("session_start", (_event, context) => {
    if (context.mode !== "tui" || context.ui.theme.name !== "eva-01") return;
    ctx = context;
    terminal = sessionTerminal();
    stopWatchingFocus = watchTerminalFocus((value) => { focused = value; });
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
  pi.on("agent_start", () => { running = true; completed = false; recordPresence(); });
  pi.on("agent_before_settle", ({ outcome }) => { completed = outcome === "completed"; });
  pi.on("agent_settled", ({ aborted }) => {
    const currentContext = ctx;
    const finished = completed && !aborted;
    running = false;
    completed = false;
    recordPresence();
    if (!currentContext || !finished) return;
    void (async () => {
      const hidden = terminal ? await sessionIsHidden(terminal) : false;
      if (ctx !== currentContext || running || (focused && !hidden)) return;
      try {
        await notifySessionFinished();
        warnedAboutNotifications = false;
      } catch (error) {
        if (ctx === currentContext && !warnedAboutNotifications) {
          warnedAboutNotifications = true;
          ctx.ui.notify(error instanceof Error ? error.message : String(error), "warning");
        }
      }
    })();
  });
  pi.on("session_shutdown", () => {
    activeClose?.();
    clearInterval(heartbeat);
    stopWatchingFocus?.();
    stopWatchingFocus = undefined;
    if (ctx) {
      try { rmSync(presenceFile, { force: true }); } catch { /* heartbeat expires */ }
    }
    ctx = undefined;
    lastRecorded = undefined;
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
      if (args === "notify-test") {
        try {
          await notifySessionFinished(true);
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
    let found = false;
    let selected: string | undefined = current;
    let presence = new Map<string, Presence>();
    let opening = false;
    let visibleRows: Row[] = [];
    let firstRow = 0;
    let refreshPending = false;
    let editing: Input | undefined;
    let trash: SessionInfo | undefined;
    let status = "";

    function close(): void {
      if (closed) return;
      closed = true;
      abort.abort();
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
        const [global, project, live] = await Promise.all([
          SessionManager.listAll(undefined, undefined, signal),
          SessionManager.listAll(context.sessionManager.getSessionDir(), undefined, signal),
          liveSessions(stateDir),
        ]);
        const unique = new Map([...global, ...project].map((session) => {
          const path = sessionPath(session.path);
          return [path, { ...session, path }] as const;
        }));
        // Pi may not have persisted a fresh conversation yet. Its live pane
        // must still be reachable without opening a second copy of the session.
        for (const [path, record] of live) {
          if (unique.has(path) || !record.id || !record.cwd || record.terminal?.socket !== terminal?.socket || !terminal) continue;
          const now = new Date();
          unique.set(path, { path, id: record.id, cwd: record.cwd, name: record.name || "New conversation",
            created: now, modified: now, messageCount: 0, firstMessage: "", allMessagesText: "" });
        }
        const dated = await Promise.all([...unique.values()].map(async (session) => {
          const recent = /^[\w-]+$/.test(session.id)
            ? await stat(join(recentDir, session.id)).catch(() => undefined) : undefined;
          return { session, time: Math.max(session.modified.getTime(), recent?.mtimeMs ?? 0) };
        }));
        if (closed) return;
        sessions = dated.sort((a, b) => b.time - a.time).map(({ session }) => session);
        if (!sessions.some((session) => session.path === selected)) selected = (sessions.find(isCurrent) ?? sessions[0])?.path;
        presence = live;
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
      const ordered = rows().flatMap((row) => row.session ? [row.session] : []);
      const index = Math.max(0, ordered.findIndex((session) => session.path === selected));
      selected = ordered[Math.max(0, Math.min(ordered.length - 1, index + delta))]?.path;
    }

    function rows(): Row[] {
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
        if (live) return focusSessionTerminal(live.terminal, terminal);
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
          sessions = sessions.filter((item) => item.path !== session.path);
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
        const all = rows();
        const index = all.findIndex((row) => row.session?.path === selected);
        firstRow = Math.max(0, Math.min(firstRow, Math.max(0, all.length - bodyHeight)));
        if (index >= 0 && index < firstRow) firstRow = index;
        if (index >= firstRow + bodyHeight) firstRow = index - bodyHeight + 1;
        if (index > 0 && firstRow === index && !all[index - 1].session && bodyHeight > 1) firstRow--;
        visibleRows = all.slice(firstRow, firstRow + bodyHeight);
        const lines = [theme.fg("accent", theme.bold("Sessions"))];
        if (!all.length) lines.push(theme.fg("muted", found ? "No saved sessions" : "Loading…"));
        for (const row of visibleRows) {
          if (!row.session) {
            lines.push(theme.fg("muted", fitDirectory(row.label, Math.max(1, width - 3))));
            continue;
          }
          const path = resolve(row.session.path);
          const isRunning = presence.get(path)?.running || (isCurrent(row.session) && running);
          const activity = theme.fg(isRunning ? "success" : "dim", isRunning ? "●" : "·");
          const marker = isCurrent(row.session) ? theme.fg("warning", "◆") + (isRunning ? activity : "") : activity;
          const cursor = path === selected ? theme.fg("accent", "›") : " ";
          const name = theme.fg(path === selected ? "accent" : "text", row.label);
          lines.push(`${cursor}${marker} ${name}`);
        }
        while (lines.length < height - 2) lines.push("");
        const trashingCurrent = trash && isCurrent(trash);
        const hints = trash ? (trashingCurrent ? "↵ Trash + new · Esc Cancel" : "↵ Trash · Esc Cancel") : "n New t Parallel ↵ Open ⌫";
        lines.push(editing ? editing.render(Math.max(1, width - 3))[0]
          : theme.fg(status ? "warning" : "dim", label(status || (trash ? title(trash) : "Esc Close · r Rename"))));
        lines.push(theme.fg("dim", hints));
        return lines.map((line) => {
          const text = " " + truncateToWidth(line, Math.max(1, width - 3), "…");
          return split ? text : theme.bg("selectedBg", text.padEnd(text.length + Math.max(0, width - visibleWidth(text))));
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
          move((event.wheelDelta ?? 0) < 0 ? -3 : 3);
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
      const live = await liveSessions(stateDir);
      if (closed) return;
      presence = live;
      tui.requestRender();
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
