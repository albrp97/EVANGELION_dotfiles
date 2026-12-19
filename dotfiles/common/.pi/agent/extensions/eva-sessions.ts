import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { CustomEditor, getAgentDir, SessionManager, type ExtensionAPI, type ExtensionContext, type SessionInfo } from "@earendil-works/pi-coding-agent";
import {
  HStack, Input, TuiAltScreen, isKeyRelease, isKeyRepeat, matchesKey, replaceControlCharacters, sliceByColumn, stripTerminalSequences,
  truncateToWidth, visibleWidth,
  type Component, type TUI, type TuiMouseEvent,
} from "@earendil-works/pi-tui";

const toggleKey = "ctrl+alt+s";
const heartbeatMs = 10_000;

type Presence = { path: string; running: boolean };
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

async function liveSessions(root: string): Promise<Map<string, boolean>> {
  const files = await readdir(root).catch(() => []);
  const records = await Promise.all(files.filter((file) => /^\d+\.json$/.test(file)).map(async (file) => {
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
  const sessions = new Map<string, boolean>();
  for (const record of records) {
    if (record) sessions.set(record.path, Boolean(sessions.get(record.path) || record.running));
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
  let lastRecorded: string | undefined;
  let activeClose: (() => void) | undefined;

  function recordPresence(): void {
    const file = ctx?.sessionManager.getSessionFile();
    if (!file) return;
    try {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const temp = `${presenceFile}.tmp`;
      writeFileSync(temp, JSON.stringify({ path: resolve(file), running }), { mode: 0o600 });
      renameSync(temp, presenceFile);
      const id = ctx?.sessionManager.getSessionId();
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
  pi.on("agent_start", () => { running = true; recordPresence(); });
  pi.on("agent_settled", () => { running = false; recordPresence(); });
  pi.on("session_shutdown", () => {
    activeClose?.();
    clearInterval(heartbeat);
    if (ctx) {
      try { rmSync(presenceFile, { force: true }); } catch { /* heartbeat expires */ }
    }
    ctx = undefined;
    lastRecorded = undefined;
    running = false;
  });

  // Shortcut activation has no command context. Dispatching the selected ID
  // through this command gives the switch Pi's native resume and trust flow.
  let selectionToOpen: SessionInfo | undefined;
  pi.registerCommand("sessions", {
    description: "Toggle the EVA session sidebar (Ctrl+Alt+S)",
    handler: async (args, command) => {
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
    const current = currentFile ? resolve(currentFile) : undefined;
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
    let presence = new Map<string, boolean>();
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
        const unique = [...new Map([...global, ...project].map((session) => [resolve(session.path), session])).values()];
        const dated = await Promise.all(unique.map(async (session) => {
          const recent = /^[\w-]+$/.test(session.id)
            ? await stat(join(recentDir, session.id)).catch(() => undefined) : undefined;
          return { session, time: Math.max(session.modified.getTime(), recent?.mtimeMs ?? 0) };
        }));
        if (closed) return;
        sessions = dated.sort((a, b) => b.time - a.time).map(({ session }) => session);
        if (!sessions.some((session) => session.path === selected)) selected = sessions[0]?.path;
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

    function resume(session: SessionInfo): void {
      if (resolve(session.path) === current) return close();
      if (!context.isIdle() || presence.has(resolve(session.path))) {
        status = !context.isIdle() ? "Wait for the current run" : "Open in another Pi window";
        return;
      }
      selectionToOpen = session;
      close();
      pi.sendUserMessage(`/sessions open ${session.id}`, { expandPromptTemplates: true });
    }

    async function change(session: SessionInfo, newName?: string): Promise<void> {
      const path = resolve(session.path);
      try {
        const live = await liveSessions(stateDir);
        if (closed) return;
        if (path !== current && live.has(path)) {
          status = "Open in another Pi window";
        } else if (newName !== undefined && newName.trim()) {
          if (path === current) pi.setSessionName(newName.trim());
          else SessionManager.open(session.path).appendSessionInfo(newName.trim());
          status = "";
        } else if (newName === undefined && path !== current) {
          const folder = join(dirname(session.path), ".eva-trash");
          mkdirSync(folder, { recursive: true, mode: 0o700 });
          renameSync(session.path, join(folder, `${randomUUID()}-${basename(session.path)}`));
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
          const isRunning = presence.get(path) || (path === current && running);
          const activity = theme.fg(isRunning ? "success" : "dim", isRunning ? "●" : "·");
          const marker = path === current ? theme.fg("warning", "◆") + (isRunning ? activity : "") : activity;
          const cursor = path === selected ? theme.fg("accent", "›") : " ";
          const name = theme.fg(path === selected ? "accent" : "text", row.label);
          lines.push(`${cursor}${marker} ${name}`);
        }
        while (lines.length < height - 2) lines.push("");
        const hints = trash ? "Enter to trash · Esc to cancel" : "↵ Open   r Rename   ⌫ Trash";
        lines.push(editing ? editing.render(Math.max(1, width - 3))[0]
          : theme.fg(status ? "warning" : "dim", label(status || (trash ? title(trash) : "→ / Esc Close"))));
        lines.push(theme.fg("dim", hints));
        return lines.map((line) => {
          const text = " " + truncateToWidth(line, Math.max(1, width - 3), "…");
          return split ? text : theme.bg("selectedBg", text.padEnd(text.length + Math.max(0, width - visibleWidth(text))));
        });
      },
      handleInput(data) {
        if (editing) { editing.handleInput(data); return; }
        if (trash) {
          if (matchesKey(data, "enter")) void change(trash);
          if (matchesKey(data, "enter") || matchesKey(data, "escape")) trash = undefined;
          return;
        }
        status = "";
        const session = sessions.find((item) => item.path === selected);
        if (matchesKey(data, "escape") || matchesKey(data, "right")) close();
        else if (matchesKey(data, "up")) move(-1);
        else if (matchesKey(data, "down")) move(1);
        else if (session && matchesKey(data, "enter")) resume(session);
        else if (session && matchesKey(data, "r")) {
          const input = new Input({ prompt: "Rename " });
          input.focused = true;
          editing = input;
          input.onEscape = () => { editing = undefined; };
          input.onSubmit = (name) => { editing = undefined; void change(session, name); };
        } else if (session && matchesKey(data, "backspace")) {
          if (resolve(session.path) === current) status = "Switch sessions before trashing this one";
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
