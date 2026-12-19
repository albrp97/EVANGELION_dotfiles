import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { SessionManager, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, replaceControlCharacters, sliceByColumn, stripTerminalSequences, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

function clean(text: string): string {
  return replaceControlCharacters(stripTerminalSequences(text));
}

function shortPath(path: string): string {
  const local = relative(homedir(), path);
  if (!local) return "~";
  return local === ".." || local.startsWith(`..${sep}`) ? path : `~/${local}`;
}

function resolveTarget(args: string, cwd: string): string {
  const first = args[0];
  const last = args.at(-1);
  const path = args.length >= 2 && (first === '"' || first === "'") && first === last ? args.slice(1, -1) : args;
  if (path === "~") return homedir();
  return path.startsWith("~/") ? resolve(homedir(), path.slice(2)) : resolve(cwd, path);
}

async function subdirectories(path: string, hidden: boolean): Promise<string[]> {
  const entries = (await readdir(path, { withFileTypes: true }))
    .filter((entry) => hidden || !entry.name.startsWith("."));
  const directories = await Promise.all(entries.map(async (entry) => {
    if (entry.isDirectory()) return entry.name;
    if (entry.isSymbolicLink() && (await stat(join(path, entry.name)).catch(() => undefined))?.isDirectory()) {
      return entry.name;
    }
  }));
  return directories.filter((name): name is string => name !== undefined)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function browse(ctx: ExtensionCommandContext): Promise<string | undefined> {
  return ctx.ui.custom<string | undefined>((tui, theme, _keys, done) => {
    let path = ctx.cwd;
    let folders: string[] = [];
    let preview: string[] = [];
    let selected = 0;
    let first = 0;
    let hidden = false;
    let error = "";
    let loading = true;
    let navigation = 0;
    let previewVersion = 0;
    let disposed = false;
    const target = () => selected === 0 ? path : join(path, folders[selected - 1]);

    async function refreshPreview(): Promise<void> {
      const version = ++previewVersion;
      preview = [];
      if (selected === 0) return;
      const children = await subdirectories(target(), hidden).catch(() => []);
      if (disposed || version !== previewVersion) return;
      preview = children;
      tui.requestRender();
    }

    async function visit(next: string, focusName?: string): Promise<void> {
      const version = ++navigation;
      loading = true;
      error = "";
      tui.requestRender();
      try {
        const children = await subdirectories(next, hidden);
        if (disposed || version !== navigation) return;
        path = next;
        folders = children;
        selected = focusName ? children.indexOf(focusName) + 1 : 0;
        first = 0;
        void refreshPreview();
      } catch {
        if (!disposed && version === navigation) error = `Cannot read ${clean(shortPath(next))}`;
      } finally {
        if (!disposed && version === navigation) {
          loading = false;
          tui.requestRender();
        }
      }
    }

    function move(delta: number): void {
      const next = Math.min(folders.length, Math.max(0, selected + delta));
      if (selected !== next) {
        selected = next;
        void refreshPreview();
      }
    }

    void visit(path);
    return {
      invalidate() {},
      dispose() { disposed = true; },
      render(width) {
        const rowWidth = Math.max(1, width - 2);
        const limit = Math.max(1, Math.min(12, tui.terminal.rows - 8));
        if (selected < first) first = selected;
        if (selected >= first + limit) first = selected - limit + 1;
        const heading = clean(shortPath(path));
        const pathWidth = Math.max(1, rowWidth - 3);
        const shortHeading = visibleWidth(heading) > pathWidth
          ? "…" + sliceByColumn(heading, visibleWidth(heading) - pathWidth + 1, pathWidth - 1) : heading;
        const rows = [theme.fg("accent", theme.bold(`cd ${shortHeading}`))];
        const split = rowWidth >= 64 && selected > 0;
        const leftWidth = split ? Math.floor(rowWidth / 2) : rowWidth;
        const names = [".  Use this directory", ...folders.map((name) => `${clean(name)}/`)];
        const shown = names.slice(first, first + limit);
        const height = split ? Math.min(limit, Math.max(shown.length, preview.length, 1)) : shown.length;
        for (let i = 0; i < height; i++) {
          const index = first + i;
          const name = shown[i] ?? "";
          const left = truncateToWidth(index === selected ? theme.fg("warning", `› ${name}`) : `  ${name}`, leftWidth - (split ? 1 : 0));
          if (!split) {
            rows.push(left);
          } else {
            const right = preview[i] ? `${clean(preview[i])}/` : i === 0 && !preview.length ? "No subfolders" : "";
            rows.push(left + " ".repeat(leftWidth - visibleWidth(left))
              + theme.fg("dim", "│ ") + theme.fg("muted", truncateToWidth(right, rowWidth - leftWidth - 2)));
          }
        }
        if (loading || error) rows.push(theme.fg(error ? "warning" : "muted", error || "Loading…"));
        rows.push(theme.fg("dim", "↑↓ Browse  ← Parent  → Open  ↵ Choose  . Hidden  Esc Close"));
        return rows.map((row) => {
          const text = " " + truncateToWidth(row, rowWidth, "…");
          return theme.bg("selectedBg", text + " ".repeat(Math.max(0, width - visibleWidth(text))));
        });
      },
      handleInput(data) {
        if (matchesKey(data, "escape")) { done(undefined); return; }
        if (loading) return;
        if (matchesKey(data, "up")) move(-1);
        else if (matchesKey(data, "down")) move(1);
        else if (matchesKey(data, "left") && dirname(path) !== path) void visit(dirname(path), basename(path));
        else if (matchesKey(data, "right") && selected > 0) void visit(target());
        else if (matchesKey(data, "enter")) done(target());
        else if (data === ".") {
          hidden = !hidden;
          void visit(path, selected > 0 ? folders[selected - 1] : undefined);
        }
        tui.requestRender();
      },
    };
  }, {
    overlay: true,
    overlayOptions: { anchor: "center", width: "74%", minWidth: 22, maxHeight: "85%" },
  });
}

async function openDirectory(ctx: ExtensionCommandContext, path: string): Promise<void> {
  if (!(await stat(path)).isDirectory()) throw new Error("Choose a directory");
  if (path === ctx.cwd) return;
  // Pi resumes in the working directory recorded in the session header.
  const sourceDir = ctx.sessionManager.getSessionDir();
  const defaultDir = SessionManager.create(ctx.cwd).getSessionDir();
  const session = SessionManager.create(path, sourceDir && sourceDir !== defaultDir ? sourceDir : undefined);
  const file = session.getSessionFile();
  const header = session.getHeader();
  if (!file || !header) throw new Error("Could not start a session in this directory");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(header) + "\n", { flag: "wx", mode: 0o600 });
  const result = await ctx.switchSession(file);
  if (result.cancelled) await rm(file, { force: true });
}

export default function directoryPicker(pi: ExtensionAPI): void {
  pi.registerCommand("cd", {
    description: "Browse for a working directory or use /cd <path>",
    handler: async (args, ctx) => {
      if (!ctx.isIdle()) {
        ctx.ui.notify("Wait for the current run to finish before changing directories", "warning");
        return;
      }
      const input = args.trim();
      if (!input && ctx.mode !== "tui") {
        ctx.ui.notify("Use /cd <path> in this mode", "warning");
        return;
      }
      try {
        const target = input ? resolveTarget(input, ctx.cwd) : await browse(ctx);
        if (target) await openDirectory(ctx, target);
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : "Could not change directories", "error");
      }
    },
  });
}
