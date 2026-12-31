import { execFile, spawn } from "node:child_process";
import { constants, statSync } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  AssistantMessageComponent,
  BashExecutionComponent,
  CustomEditor,
  ToolExecutionComponent,
  UserMessageComponent,
  VERSION,
  generateDiffString,
  getLanguageFromPath,
  highlightCode,
  keyText,
  renderDiff,
  type ExtensionAPI,
  type KeybindingsManager,
  type Theme,
  type ThemeColor,
  type ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import {
  CURSOR_MARKER,
  foregroundAnsi,
  getCapabilities,
  Image,
  isAppleTerminalSession,
  matchesKey,
  mixColors,
  renderFakeCursor,
  replaceControlCharacters,
  rgbColor,
  Spacer,
  stripTerminalSequences,
  Container,
  Text,
  TuiAltScreen,
  truncateToWidth,
  visibleWidth,
  type Component,
  type EditorTheme,
  type TUI,
  type TuiMouseEvent,
} from "@earendil-works/pi-tui";

const themeName = "eva-01";
const promptWidth = 2;
const transcriptGutter = 3;
const disclosureArrow = (open: boolean) => open ? "▾" : "▸";
const disclosureGray = rgbColor(143, 138, 150);
const codexProvider = "openai-codex";
const workingFrameMs = 40;
const workingSweepMs = 1_360;
const workingPauseMs = 520;
const logoDurationMs = 1_400;
const writeDiffMaxBytes = 256 * 1024;
// Pixel silhouette from Pi's upstream pi-logo.ts, enlarged for the EVA header.
const logoPixels = ["ppp ", "g p ", "gg a", "g  a"] as const;
const logoColors: Record<string, ThemeColor> = {
  p: "mdLink",
  g: "success",
  a: "warning",
};
type Marker = readonly [symbol: string, color: ThemeColor];

function disclosureText(theme: Theme, text: string): string {
  return `${foregroundAnsi(disclosureGray, theme.getColorMode())}${text}\x1b[39m`;
}

const toolMarkers: Record<string, Marker> = {
  bash: ["»", "warning"],
  powershell: ["»", "warning"],
  read: ["▤", "success"],
  edit: ["✎", "success"],
  write: ["+", "accent"],
  grep: ["/", "muted"],
  find: ["/", "muted"],
  ls: ["≡", "mdLink"],
  codex_web: ["⌕", "mdLink"],
  search_page: ["⌕", "mdLink"],
  browser: ["▣", "mdLink"],
  desktop: ["▧", "mdLink"],
};
const readMarkers: Record<string, Marker> = {
  python: ["PY", "success"],
  javascript: ["JS", "warning"],
  typescript: ["TS", "mdLink"],
  json: ["{}", "warning"],
  markdown: ["MD", "accent"],
};

function toolMarker(name: string, args: unknown): Marker {
  if (name === "read" && args && typeof args === "object") {
    const input = args as Record<string, unknown>;
    const path = input.file_path ?? input.path;
    const language = typeof path === "string" ? getLanguageFromPath(path) : undefined;
    if (language && Object.hasOwn(readMarkers, language)) return readMarkers[language];
  }
  if (/^(?:todo|task)(?:_|$)/.test(name)) return ["☑", "success"];
  return Object.hasOwn(toolMarkers, name) ? toolMarkers[name] : ["◇", "accent"];
}

function genericToolCall(name: string, args: unknown, expanded: boolean, theme: Theme): Component {
  const title = theme.fg("toolTitle", theme.bold(name));
  const json = JSON.stringify(args, null, expanded ? 2 : undefined);
  if (!json || json === "{}") return new Text(title, 0, 0);
  const preview = expanded ? `\n${json}` : ` ${truncateToWidth(json, 100)}`;
  return new Text(title + theme.fg("muted", preview), 0, 0);
}

function editedPath(args: unknown, cwd: string): string {
  const input = args && typeof args === "object" ? args as Record<string, unknown> : {};
  const path = input.file_path ?? input.path;
  if (typeof path !== "string" || !path) return "…";
  const local = isAbsolute(path) ? relative(cwd, path) : path;
  return replaceControlCharacters(local === ".." || local.startsWith(`..${sep}`) ? path : local || path);
}

function fileChangeResult(
  action: string,
  path: string,
  diff: string | undefined,
  written: string | undefined,
  expanded: boolean,
  padding: number,
  theme: Theme,
): Component {
  let added = 0;
  let removed = 0;
  for (const line of diff?.split("\n") ?? []) {
    if (line.startsWith("+")) added++;
    if (line.startsWith("-")) removed++;
  }
  const counts = diff !== undefined && (diff || written !== undefined)
    ? ` (${theme.fg("toolDiffAdded", `+${added}`)} ${theme.fg("toolDiffRemoved", `-${removed}`)})`
    : written === undefined ? "" : ` (${written.match(/[^\n]*\n|[^\n]+/g)?.length ?? 0} lines)`;
  const title = theme.fg("toolTitle", theme.bold(action));
  const hasDetails = Boolean(diff || (diff === undefined && written));
  const details = expanded && hasDetails ? new Text(diff
    ? editHighlights(diff, path, theme)
    : highlightCode(displayFileText(written ?? ""), getLanguageFromPath(path)).join("\n"), padding, 0) : undefined;
  return detailRow(theme, padding, (width) => {
    const pathWidth = Math.max(0, width - visibleWidth(title + counts) - 1);
    const file = pathWidth > 0 ? ` ${truncateToWidth(path, pathWidth)}` : "";
    return title + file + counts;
  }, hasDetails ? expanded : undefined, details);
}

function displayFileText(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n")
    .map((line) => replaceControlCharacters(stripTerminalSequences(line)).replaceAll("\t", "    ")).join("\n");
}

function localWritePath(path: string, cwd: string): string {
  const input = path.replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ").replace(/^@/, "");
  if (input === "~" || /^~[/\\]/.test(input)) return resolve(homedir(), input.slice(2));
  return resolve(cwd, input.startsWith("file://") ? fileURLToPath(input) : input);
}

async function previousWriteText(path: string): Promise<string | undefined> {
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > writeDiffMaxBytes) return;
      const bytes = Buffer.alloc(info.size + 1);
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
      if (bytesRead !== info.size || bytes.subarray(0, bytesRead).includes(0)) return;
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, bytesRead));
    } finally {
      await file.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    return undefined;
  }
}

function editHighlights(diff: string, path: string, theme: Theme): string {
  const normal = theme.getFgAnsi("text");
  return renderDiff(diff, { filePath: path }).split("\n").map((line) => {
    if (!line.includes("\x1b[7m")) return line;
    const color = theme.getFgAnsi(stripTerminalSequences(line).startsWith("+") ? "toolDiffAdded" : "toolDiffRemoved");
    return line.replaceAll(color, normal).replaceAll("\x1b[7m", color).replaceAll("\x1b[27m", normal);
  }).join("\n");
}

function detailRow(
  theme: Theme,
  padding: number,
  summary: (width: number) => string,
  expanded?: boolean,
  details?: Component,
): Component {
  return {
    invalidate() { details?.invalidate(); },
    render(width) {
      const inset = Math.min(padding, Math.max(0, Math.floor((width - 1) / 2)));
      const available = width - inset * 2;
      const pad = " ".repeat(inset);
      const heading = truncateToWidth(summary(available), available, "...");
      const lines = [pad + heading];
      if (expanded !== undefined) {
        const label = `${disclosureArrow(expanded)} ${expanded ? "Hide details" : "Show details"}`;
        const indent = " ".repeat(Math.min(2, Math.max(0, available - 1)));
        lines.push(pad + truncateToWidth(indent + disclosureText(theme, label), available));
      }
      if (details) lines.push(...details.render(width));
      return lines;
    },
  };
}

function shellHeading(command: unknown, language: string): string {
  const text = typeof command === "string" ? replaceControlCharacters(stripTerminalSequences(command)).trim() : "";
  const [highlighted] = highlightCode(text || "...", language);
  return highlighted ?? text;
}

function shellCommand(args: unknown): unknown {
  return args && typeof args === "object" && "command" in args ? args.command : undefined;
}

function compactShellRenderers(name: string, native: ToolRenderers | undefined): ToolRenderers {
  const padding = native?.renderShell === "self";
  return {
    ...native,
    renderCall(args, theme, context) {
      if (theme.name !== themeName) {
        return native?.renderCall?.(args, theme, context) ?? genericToolCall(name, args, context.expanded, theme);
      }
      if (!context.isPartial) return new Text("", 0, 0);
      const heading = shellHeading(shellCommand(args), name);
      return detailRow(theme, padding ? context.outputPad : 0, () => heading);
    },
    renderResult(result, options, theme, context) {
      if (theme.name !== themeName && native?.renderResult) {
        return native.renderResult(result, options, theme, context);
      }
      let output: Component | undefined;
      if (options.isPartial || options.expanded) {
        output = native?.renderResult?.(result, { ...options, expanded: true }, theme, {
          ...context,
          lastComponent: context.state.evaShellOutput,
        }) ?? new Text(result.content.flatMap((item) =>
          item.type === "text" ? [stripTerminalSequences(item.text)] : []).join("\n"), 0, 0);
        context.state.evaShellOutput = output;
      }
      if (options.isPartial) return output ?? new Text("", 0, 0);
      const heading = shellHeading(shellCommand(context.args), name);
      return detailRow(theme, padding ? context.outputPad : 0, () => heading, options.expanded, output);
    },
  };
}

function compactFileRenderers(name: "edit" | "write", native: ToolRenderers | undefined): ToolRenderers {
  const padding = native?.renderShell === "self";
  return {
    ...native,
    renderCall(args, theme, context) {
      if (theme.name !== themeName) {
        return native?.renderCall?.(args, theme, context) ?? genericToolCall(name, args, context.expanded, theme);
      }
      const heading = context.isPartial ? `${name === "edit" ? "Editing" : "Writing"} ${editedPath(args, context.cwd)}` : "";
      return new Text(theme.fg("toolTitle", heading), padding ? context.outputPad : 0, 0);
    },
    renderResult(result, options, theme, context) {
      if (theme.name !== themeName && native?.renderResult) {
        return native.renderResult(result, options, theme, context);
      }
      if (options.isPartial) return new Text("", 0, 0);
      const path = editedPath(context.args, context.cwd);
      const inset = padding ? context.outputPad : 0;
      if (context.isError) {
        const error = result.content.flatMap((item) => item.type === "text" ? [stripTerminalSequences(item.text)] : []);
        return new Text(theme.fg("error", [`${name === "edit" ? "Edit" : "Write"} failed ${path}`, ...error].join("\n")), inset, 0);
      }
      const diff = typeof result.details?.diff === "string" ? result.details.diff : undefined;
      const args = context.args as { content?: unknown } | undefined;
      const content = name === "write" && typeof args?.content === "string" ? args.content : undefined;
      return fileChangeResult(name === "edit" ? "Edited" : "Wrote", path, diff, content,
        options.expanded, inset, theme);
    },
  };
}

const inspectionLabels = {
  read: "Read",
  grep: "Search",
  find: "Find",
  ls: "List",
  todo_write: "Todo list",
  todo_update: "Todo updated",
  todo_read: "Todo list",
} as const;
type InspectionTool = keyof typeof inspectionLabels;

function isInspectionTool(name: string): name is InspectionTool {
  return Object.hasOwn(inspectionLabels, name);
}

function inspectionTarget(name: InspectionTool, args: unknown, cwd: string): string {
  const input = args as { path?: string; pattern?: string; glob?: string } | undefined;
  if (name.startsWith("todo_")) return "";
  const path = input?.path ? editedPath(input, cwd) : name === "read" ? "…" : ".";
  if (name === "read" || name === "ls") return path;
  const pattern = typeof input?.pattern === "string" ? JSON.stringify(input.pattern) : "…";
  const glob = typeof input?.glob === "string" && input.glob ? ` (${replaceControlCharacters(input.glob)})` : "";
  return `${pattern} in ${path}${glob}`;
}

function inspectionStatus(
  name: InspectionTool,
  output: string,
  args: unknown,
  details: {
    todos?: { status: string }[];
    unchanged?: boolean;
    truncation?: { truncated: boolean; outputLines: number };
    matchLimitReached?: number;
    resultLimitReached?: number;
    entryLimitReached?: number;
    linesTruncated?: boolean;
  } | undefined,
): string {
  if (details?.unchanged) return "No change";
  if (Array.isArray(details?.todos)) {
    const done = details.todos.filter(({ status }) => status === "completed").length;
    return `${done}/${details.todos.length} done`;
  }
  if (output === "No matches found" || output === "No files found matching pattern") return output;
  if (output === "(empty directory)") return output;
  const limited = details?.truncation?.truncated || details?.matchLimitReached
    || details?.resultLimitReached || details?.entryLimitReached || details?.linesTruncated;
  const body = limited ? output.replace(/\n\n\[[^\n]*\]\s*$/, "")
    : name === "read" ? output.replace(/\n\n\[\d+ more lines in file\. Use offset=\d+ to continue\.\]$/, "")
    : output;
  const lines = body ? body.replace(/\n$/, "").split("\n") : [];
  const count = details?.truncation?.outputLines ?? lines.length;
  if (name === "read") {
    const offset = Number((args as { offset?: number } | undefined)?.offset ?? 1);
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 1;
    const range = count > 0 ? `L${start}${count > 1 ? `–${start + count - 1}` : ""} · ` : "";
    return `${range}${count} ${count === 1 ? "line" : "lines"}${limited ? " shown" : ""}`;
  }
  if (name === "grep") {
    const matches = lines.filter((line) => /^.*?:\d+: /.test(line)).length;
    return `${matches} ${matches === 1 ? "match" : "matches"}${limited ? " shown" : ""}`;
  }
  if (name === "find") return `${count} ${count === 1 ? "result" : "results"}${limited ? " shown" : ""}`;
  if (name === "ls") return `${count} ${count === 1 ? "entry" : "entries"}${limited ? " shown" : ""}`;
  return "";
}

function compactInspectionRenderers(name: InspectionTool, native: ToolRenderers | undefined): ToolRenderers {
  const padding = native?.renderShell === "self";
  const isTodo = name.startsWith("todo_");
  return {
    ...native,
    renderCall(args, theme, context) {
      if (theme.name !== themeName) {
        return native?.renderCall?.(args, theme, context) ?? genericToolCall(name, args, context.expanded, theme);
      }
      if (!context.isPartial) return new Text("", 0, 0);
      const target = inspectionTarget(name, args, context.cwd);
      const title = theme.fg("toolTitle", theme.bold(inspectionLabels[name]));
      return detailRow(theme, padding ? context.outputPad : 0, () => [title, target].filter(Boolean).join(" "));
    },
    renderResult(result, options, theme, context) {
      if (theme.name !== themeName) {
        return native?.renderResult?.(result, options, theme, context) ?? new Text("", 0, 0);
      }
      if (options.isPartial) return new Text("", 0, 0);
      const output = stripTerminalSequences(result.content.flatMap((item) => item.type === "text" ? [item.text] : []).join("\n"));
      const error = context.isError || typeof result.details?.error === "string";
      const title = theme.fg(error ? "error" : "toolTitle", theme.bold(inspectionLabels[name]));
      const target = inspectionTarget(name, context.args, context.cwd);
      const status = error ? replaceControlCharacters(output.trim().split("\n")[0] || "Failed")
        : result.content.some((item) => item.type === "image") ? "Image"
        : inspectionStatus(name, output, context.args, result.details);
      const hasDetails = Boolean(output.trim()) && (error || output !== status);
      let details: Component | undefined;
      if (options.expanded && hasDetails) {
        const outputComponent = !isTodo && native?.renderResult
          ? native.renderResult(result, options, theme, { ...context, lastComponent: context.state.evaInspectionOutput })
          : new Text(displayFileText(output), 0, 0);
        context.state.evaInspectionOutput = outputComponent;
        details = {
          invalidate: () => outputComponent.invalidate(),
          render(width) {
            const lines = outputComponent.render(width);
            return lines.length > 1 && !stripTerminalSequences(lines[0]).trim() ? lines.slice(1) : lines;
          },
        };
      }
      return detailRow(theme, padding ? context.outputPad : 0, (width) => {
        const tail = status ? theme.fg(error ? "error" : "muted", ` · ${status}`) : "";
        const room = width - visibleWidth(title + tail) - 1;
        const subject = target && room > 0 ? ` ${truncateToWidth(target, room, "…")}` : "";
        return title + subject + tail;
      }, hasDetails ? options.expanded : undefined, details);
    },
  };
}

function compactInteractionRenderers(name: "codex_web" | "search_page" | "browser" | "desktop", native: ToolRenderers | undefined): ToolRenderers {
  const heading = (args: unknown, theme: Theme, error = false) => {
    const input = args as { question?: string; action?: string; target?: string; url?: string; app?: string; window?: string } | undefined;
    const subject = name === "codex_web" ? input?.question ?? ""
      : [input?.action?.replace(/[_-]/g, " "), input?.target ?? input?.url ?? input?.app ?? input?.window].filter(Boolean).join(" ");
    const label = name === "desktop" ? "Desktop" : name === "browser" ? "Browser" : "Web";
    const title = theme.fg(error ? "error" : "toolTitle", theme.bold(label));
    return `${title} ${displayFileText(subject).replace(/\s+/g, " ").trim()}`.trimEnd();
  };
  return {
    ...native,
    renderCall(args, theme, context) {
      if (theme.name !== themeName) {
        return native?.renderCall?.(args, theme, context) ?? genericToolCall(name, args, context.expanded, theme);
      }
      return context.isPartial ? detailRow(theme, 0, () => heading(args, theme)) : new Text("", 0, 0);
    },
    renderResult(result, options, theme, context) {
      const output = result.content.flatMap((item) => item.type === "text" ? [item.text] : []).join("\n");
      const activity = Array.isArray(result.details?.activity) ? result.details.activity.join("\n") : "";
      const details = displayFileText([activity, output].filter(Boolean).join("\n\n"));
      if (theme.name !== themeName) {
        return native?.renderResult?.(result, options, theme, context) ?? new Text(details, 0, 0);
      }
      if (options.isPartial) return new Text(theme.fg("muted", details), 2, 0);
      return detailRow(theme, 0, () => heading(context.args, theme, context.isError),
        details ? options.expanded : undefined, options.expanded ? new Text(details, 2, 0) : undefined);
    },
  };
}

function promptMarks(lines: readonly string[]): string {
  return lines.flatMap((line) => line.match(/\x1b\]133;[^\x07\x1b]*(?:\x07|\x1b\\)/g) ?? []).join("");
}

function endsWithMessageMargin(component: Component): boolean {
  return component instanceof UserMessageComponent
    || (component instanceof AssistantMessageComponent && Reflect.get(component, "hasToolCalls") === false);
}

type MessageMargins = { withoutLeading: WeakSet<Component>; withoutTrailing: WeakSet<Component> };

type TurnTime = { elapsedMs?: number; finishedAt?: number };

function finalReply(component: Component): boolean {
  if (!(component instanceof AssistantMessageComponent) || Reflect.get(component, "isStreaming")
      || Reflect.get(component, "hasToolCalls")) return false;
  const message = Reflect.get(component, "lastMessage");
  return message != null && message.stopReason !== "aborted" && message.stopReason !== "error"
    && message.content.some((part: { type: string; text?: string }) => part.type === "text" && part.text?.trim());
}

function messageTime(component: Component): number | undefined {
  const stamp: unknown = Reflect.get(component, "timestamp");
  const time = typeof stamp === "string" ? Date.parse(stamp) : NaN;
  return Number.isFinite(time) ? time : undefined;
}

function workedLabel({ elapsedMs, finishedAt }: TurnTime): string {
  const seconds = elapsedMs === undefined ? undefined : Math.max(0, Math.round(elapsedMs / 1_000));
  const duration = seconds === undefined ? "" : seconds < 60 ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const clock = finishedAt === undefined ? "" : new Date(finishedAt).toLocaleTimeString([], {
    hour: "numeric", minute: "2-digit",
  });
  return [duration ? `Worked for ${duration}` : "Turn activity", clock].filter(Boolean).join(" · ");
}

function trackMessageNeighbors(
  tui: TUI,
  margins: MessageMargins,
  getTheme: () => Theme,
  isWorking: () => boolean,
  replyTimes: ReadonlyMap<number, TurnTime>,
) {
  // Pi mounts the transcript document first and the queued prompts second.
  // The chat is the last child of the document, after the header and resources.
  const [document, pending] = tui.children;
  const chat = document instanceof Container ? document.children.at(-1) : undefined;
  const times = new WeakMap<Component, TurnTime>();
  const disclosures = new WeakMap<Component, Component & { expanded: boolean }>();

  function visibleTranscript(children: Component[]): Component[] {
    const visible: Component[] = [];
    for (let start = 0; start < children.length;) {
      const prompt = children[start];
      if (!(prompt instanceof UserMessageComponent)) {
        visible.push(prompt);
        start++;
        continue;
      }
      let end = start + 1;
      let reply = -1;
      while (end < children.length && !(children[end] instanceof UserMessageComponent)) {
        if (finalReply(children[end])) reply = end;
        end++;
      }
      const hasActivity = reply > start + 1 && children.slice(start + 1, reply).some((child) =>
        child instanceof ToolExecutionComponent || (child instanceof AssistantMessageComponent && finalReply(child)));
      const currentReply = children[reply];
      if (!hasActivity || (end === children.length && isWorking()
          && !times.has(currentReply) && !disclosures.has(currentReply))) {
        for (let index = start; index < end; index++) visible.push(children[index]);
        start = end;
        continue;
      }
      const answer = currentReply;
      let disclosure = disclosures.get(answer);
      if (!disclosure) {
        const finishedAt = messageTime(answer);
        const beganAt = messageTime(prompt);
        const replyTimestamp: unknown = Reflect.get(answer, "lastMessage")?.timestamp;
        const timing = typeof replyTimestamp === "number" ? replyTimes.get(replyTimestamp) : undefined;
        const label = workedLabel(timing ?? times.get(answer) ?? {
          finishedAt,
          elapsedMs: beganAt !== undefined && finishedAt !== undefined ? finishedAt - beganAt : undefined,
        });
        disclosure = {
          expanded: false,
          invalidate() {},
          render(width) {
            return [truncateToWidth(disclosureText(getTheme(), `${disclosureArrow(this.expanded)}   ${label}`), width)];
          },
          handleMouse(event) {
            if (event.type !== "click" || event.button !== "left") return undefined;
            this.expanded = !this.expanded;
            tui.requestRender();
            return { handled: true };
          },
        };
        disclosures.set(answer, disclosure);
      }
      visible.push(prompt, disclosure);
      for (let index = start + 1; index < end; index++) {
        const child = children[index];
        if (index >= reply || disclosure.expanded
            || !(child instanceof ToolExecutionComponent || child instanceof AssistantMessageComponent)) visible.push(child);
      }
      start = end;
    }
    return visible;
  }

  const restore: (() => void)[] = [];
  for (const container of [chat, pending]) {
    if (!(container instanceof Container)) continue;
    const render = container.render;
    const descriptor = Object.getOwnPropertyDescriptor(container, "render");
    const handleMouse = container.handleMouse;
    const mouseDescriptor = Object.getOwnPropertyDescriptor(container, "handleMouse");
    let renderedChildren: Component[] | undefined;
    container.render = function (width) {
      const children = this.children;
      const visible = this === chat && getTheme().name === themeName ? visibleTranscript(children) : children;
      renderedChildren = visible;
      for (const [index, child] of visible.entries()) {
        const previous = visible[index - 1];
        const next = visible[index + 1];
        // Pi already inserts a spacer before later prompts. Let it supply the
        // entire gap when it sits between two conversation messages.
        if (previous instanceof Spacer || (previous && endsWithMessageMargin(previous))) {
          margins.withoutLeading.add(child);
        } else {
          margins.withoutLeading.delete(child);
        }
        if (next instanceof Spacer) margins.withoutTrailing.add(child);
        else margins.withoutTrailing.delete(child);
      }
      this.children = visible;
      try {
        return render.call(this, width);
      } finally {
        this.children = children;
      }
    };
    if (container === chat) {
      container.handleMouse = function (event) {
        const children = this.children;
        this.children = renderedChildren ?? children;
        try {
          return handleMouse.call(this, event);
        } finally {
          this.children = children;
        }
      };
    }
    restore.push(() => {
      if (descriptor) Object.defineProperty(container, "render", descriptor);
      else Reflect.deleteProperty(container, "render");
      if (mouseDescriptor) Object.defineProperty(container, "handleMouse", mouseDescriptor);
      else Reflect.deleteProperty(container, "handleMouse");
    });
  }
  return {
    finished(time: TurnTime) {
      if (!(chat instanceof Container)) return;
      for (let index = chat.children.length - 1; index >= 0; index--) {
        const child = chat.children[index];
        if (child instanceof UserMessageComponent) return;
        if (finalReply(child)) {
          times.set(child, time);
          disclosures.delete(child);
          return;
        }
      }
    },
    dispose() { for (const unpatch of restore) unpatch(); },
  };
}

// Keep the native Markdown parser and tool components. Compact their rendered
// rows, then translate mouse coordinates back to their original layout.
function compactTranscript(
  prototype: Component,
  getTheme: () => Theme,
  getMarker: (component: Component) => Marker,
  margins?: MessageMargins,
) {
  const originalRender = prototype.render;
  const originalMouse = prototype.handleMouse;
  const mouseDescriptor = Object.getOwnPropertyDescriptor(prototype, "handleMouse");
  const layouts = new WeakMap<Component, {
    source: readonly string[];
    lines: readonly string[];
    width: number;
    gutter: number;
    start: number;
    badge: string;
    leading: number;
    trailing: boolean;
  }>();

  prototype.render = function (width) {
    const theme = getTheme();
    if (theme.name !== themeName) {
      layouts.delete(this);
      return originalRender.call(this, width);
    }

    const gutter = width > transcriptGutter + 1 ? transcriptGutter : 0;
    const innerWidth = width - gutter;
    const source = originalRender.call(this, innerWidth);
    const [symbol, color] = getMarker(this);
    const badge = gutter ? theme.fg(color, symbol) + " ".repeat(gutter - visibleWidth(symbol)) : "";
    const leading = margins && !margins.withoutLeading.has(this) ? 1 : 0;
    const trailing = margins !== undefined && !margins.withoutTrailing.has(this) && endsWithMessageMargin(this);
    const cached = layouts.get(this);
    if (cached?.source === source && cached.width === innerWidth && cached.badge === badge
        && cached.leading === leading && cached.trailing === trailing) return cached.lines;
    if (source.some((line) => line.includes("\x1b_G") || line.includes("\x1b]1337;File="))) {
      layouts.delete(this);
      return originalRender.call(this, width);
    }

    const plain = source.map(stripTerminalSequences);
    const first = plain.findIndex((line) => line.trim());
    if (first < 0) {
      layouts.delete(this);
      return source;
    }
    let end = plain.length;
    while (end > first + 1 && !plain[end - 1].trim()) end--;
    const pad = " ".repeat(gutter);
    let openFence = false;
    const lines = source.slice(first, end).map((line, row) => {
      const index = first + row;
      const fence = margins && line.includes(theme.getFgAnsi("mdCodeBlockBorder"))
        ? /^([ \t]*)```([^`]*?)\s*$/.exec(plain[index])
        : undefined;
      if (fence) {
        const label = fence[2] ? ` ${fence[2]}` : "";
        const border = openFence ? "╰─" : `╭─${label}`;
        line = promptMarks([line]) + fence[1] + theme.fg("mdCodeBlockBorder", border);
        openFence = !openFence;
      }
      const prefix = index === first ? badge : pad;
      return prefix + line;
    });
    lines[0] = promptMarks(source.slice(0, first)) + lines[0];
    lines[lines.length - 1] += promptMarks(source.slice(end));
    if (leading) lines.unshift("");
    if (trailing) lines.push("");
    layouts.set(this, { source, lines, width: innerWidth, gutter, start: first, badge, leading, trailing });
    return lines;
  };

  if (originalMouse) {
    prototype.handleMouse = function (event) {
      const layout = layouts.get(this);
      if (!layout) return originalMouse.call(this, event);
      if (event.x < layout.gutter || event.y < layout.leading
          || (layout.trailing && event.y === layout.lines.length - 1)) return undefined;
      return originalMouse.call(this, {
        ...event,
        x: event.x - layout.gutter,
        y: event.y + layout.start - layout.leading,
        width: layout.width,
        height: layout.source.length,
      });
    };
  }

  return () => {
    prototype.render = originalRender;
    if (mouseDescriptor) Object.defineProperty(prototype, "handleMouse", mouseDescriptor);
    else delete prototype.handleMouse;
  };
}

// Pi renders user-entered ! commands through a separate component. Reuse its
// live output, status and truncation notices under the same compact header.
function compactManualShell(getTheme: () => Theme, redraw: () => void) {
  const prototype = BashExecutionComponent.prototype;
  const surface: Component = prototype;
  const originalRender = prototype.render;
  const render = Object.getOwnPropertyDescriptor(prototype, "render");
  const mouse = Object.getOwnPropertyDescriptor(prototype, "handleMouse");
  const originalMouse = prototype.handleMouse;
  type ShellRow = {
    contentContainer: Container;
    status: "running" | "complete" | "error" | "cancelled";
    expanded: boolean;
    outputPad: number;
  };
  const state = (component: Component) => component as unknown as ShellRow;

  prototype.render = function (this: BashExecutionComponent, width: number) {
    const theme = getTheme();
    const row = state(this);
    if (theme.name !== themeName || !row.contentContainer) return originalRender.call(this, width);
    const running = row.status === "running";
    const heading = shellHeading(this.getCommand(), "bash");
    const details = running || row.expanded ? new Container() : undefined;
    if (details) {
      const outputChildren = row.contentContainer.children.slice(1);
      const output = outputChildren[0];
      if (output && this.getOutput()) {
        details.addChild({
          invalidate: () => output.invalidate(),
          render: (width) => output.render(width).map((line) =>
            line.replaceAll(theme.getFgAnsi("muted"), theme.getFgAnsi("text"))),
        });
        for (const child of outputChildren.slice(1)) details.addChild(child);
      } else {
        for (const child of outputChildren) details.addChild(child);
      }
    }
    return detailRow(theme, row.outputPad, () => heading, running ? undefined : row.expanded, details).render(width);
  };
  surface.handleMouse = function (event) {
    const component = this as BashExecutionComponent;
    const row = state(this);
    if (getTheme().name === themeName && row.contentContainer && row.status !== "running"
        && event.type === "click" && event.button === "left" && event.y === 1) {
      component.setExpanded(!row.expanded);
      redraw();
      return { handled: true };
    }
    if (getTheme().name !== themeName) return originalMouse.call(component, event);
    return undefined;
  };
  const restoreGutter = compactTranscript(prototype, getTheme, (component) => {
    const status = state(component).status;
    return status === "error" ? ["×", "error"] : status === "cancelled" ? ["×", "warning"] : ["»", "warning"];
  });
  return () => {
    restoreGutter();
    if (mouse) Object.defineProperty(prototype, "handleMouse", mouse);
    else Reflect.deleteProperty(prototype, "handleMouse");
    if (render) Object.defineProperty(prototype, "render", render);
    else Reflect.deleteProperty(prototype, "render");
  };
}

type QuotaWindow = { windowDurationMins: number; usedPercent: number };
type QuotaSnapshot = { primary?: QuotaWindow | null; secondary?: QuotaWindow | null };
type QuotaResponse = {
  id?: number;
  error?: unknown;
  result?: {
    rateLimits?: QuotaSnapshot;
    rateLimitsByLimitId?: Record<string, QuotaSnapshot> | null;
  };
};

function readCodexQuota(signal: AbortSignal): Promise<Map<number, number> | undefined> {
  return new Promise((resolve) => {
    const process = spawn("codex", ["app-server", "--listen", "stdio://"], {
      stdio: ["pipe", "pipe", "ignore"],
      signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
    });
    const lines = createInterface({ input: process.stdout });
    let finished = false;
    const finish = (remaining?: Map<number, number>) => {
      if (finished) return;
      finished = true;
      lines.close();
      process.kill();
      resolve(remaining);
    };
    const send = (message: object) => process.stdin.write(JSON.stringify(message) + "\n");
    process.on("error", () => finish());
    process.on("close", () => finish());
    process.stdin.on("error", () => finish());
    lines.on("line", (line) => {
      let reply: QuotaResponse;
      try {
        reply = JSON.parse(line);
      } catch {
        return;
      }
      if (reply?.id === 0 && !reply.error) {
        send({ method: "initialized" });
        send({ id: 1, method: "account/rateLimits/read" });
      } else if (reply?.id === 1 || (reply?.id === 0 && reply.error)) {
        const result = reply.result;
        const snapshot = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
        if (reply.error || !snapshot) return finish();
        const remaining = new Map<number, number>();
        for (const window of [snapshot?.primary, snapshot?.secondary]) {
          if (window && Number.isFinite(window.usedPercent)) {
            const percent = Math.max(0, Math.min(100, 100 - Math.round(window.usedPercent)));
            remaining.set(window.windowDurationMins, percent);
          }
        }
        finish(remaining);
      }
    });
    send({ id: 0, method: "initialize", params: { clientInfo: { name: "eva_pi", version: VERSION } } });
  });
}

function directoryLabel(cwd: string): string {
  const home = homedir();
  return cwd === home || cwd.startsWith(home + sep) ? `~${cwd.slice(home.length)}` : cwd;
}

function capacityLabel(tokens: number | undefined): string {
  if (!tokens) return "—";
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(2))}M`;
  if (tokens >= 1_000) return `${Number((tokens / 1_000).toFixed(1))}k`;
  return String(tokens);
}

function evaHeader(tui: TUI, theme: Theme, cwd: string) {
  const wordmark = theme.bold(theme.fg("text", "Pi")) + theme.fg("muted", ` (v${VERSION})`);
  const path = theme.fg("muted", cwd);
  let startedAt: number | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  function dispose() {
    clearInterval(timer);
    timer = undefined;
  }

  return {
    dispose,
    invalidate() {},
    render(width: number): string[] {
      if (tui.terminal.rows < 12) {
        return [truncateToWidth(`  ${wordmark}`, width)];
      }
      if (width < 24 || isAppleTerminalSession()) {
        return ["", truncateToWidth(`  ${wordmark}`, width), truncateToWidth(`  ${path}`, width)];
      }

      const now = performance.now();
      if (startedAt === undefined) {
        startedAt = now;
        timer = setInterval(() => {
          if (performance.now() - now >= logoDurationMs) dispose();
          tui.requestRender();
        }, 42);
        timer.unref();
      }

      const progress = Math.min(1, (now - startedAt) / logoDurationMs);
      const sweep = progress * 24 - 4;
      const colorMode = theme.getColorMode();
      const logo = logoPixels.map((pixels, row) => {
        let line = "";
        for (const [index, pixel] of [...pixels].entries()) {
          if (pixel === " ") {
            line += "  ";
            continue;
          }
          const base = logoColors[pixel];
          for (let column = index * 2; column < index * 2 + 2; column++) {
            if (progress === 1) {
              line += theme.fg(base, "█");
              continue;
            }
            const distance = sweep - column - row * 2;
            const reveal = Math.max(0, Math.min(1, (distance + 3) / 5));
            const highlight = Math.max(0, 1 - Math.abs(distance - 2) / 3) * 0.8;
            const color = mixColors(theme.colors.selectedBg, theme.colors[base], reveal, "srgb");
            const lit = mixColors(color, theme.colors.text, highlight, "srgb");
            line += `${foregroundAnsi(lit, colorMode)}█\x1b[39m`;
          }
        }
        return line;
      });

      const labels = ["", wordmark, path, ""];
      return ["", ...logo.map((line, row) => truncateToWidth(`  ${line}   ${labels[row]}`, width))];
    },
  };
}

function footerRows(fields: string[], width: number): string[] {
  const rows = [];
  let row = "";
  for (const field of fields) {
    const joined = row ? `${row} · ${field}` : field;
    if (row && visibleWidth(joined) + 2 > width) {
      rows.push(row);
      row = field;
    } else {
      row = joined;
    }
  }
  rows.push(row);
  return rows.map((line) => truncateToWidth(`  ${line}`, width));
}

function amberWaveFrames(theme: Theme): string[] {
  const heights = "▁▂▃▄▅▆▇█";
  const frames = 36;
  const mode = theme.getColorMode();
  return Array.from({ length: frames }, (_, frame) => {
    const phase = frame * 2 * Math.PI / frames;
    return Array.from({ length: 3 }, (_, column) => {
      const amplitude = (1 + Math.cos(phase - column * Math.PI / 2)) / 2;
      const ink = mixColors(theme.colors.selectedBg, theme.colors.warning, 0.45 + amplitude * 0.55, "srgb");
      const block = heights[Math.round(amplitude * (heights.length - 1))];
      return `${foregroundAnsi(ink, mode)}${block}\x1b[39m`;
    }).join("");
  });
}

function amberWorkingText(theme: Theme, elapsedMs: number): string {
  const word = "Working";
  const phase = elapsedMs % (workingSweepMs + workingPauseMs);
  if (phase >= workingSweepMs) return theme.fg("muted", word);

  const radius = 1.45;
  const center = -radius + (word.length - 1 + 2 * radius) * phase / workingSweepMs;
  const mode = theme.getColorMode();
  return Array.from(word, (letter, index) => {
    const distance = Math.min(1, Math.abs(index - center) / radius);
    const intensity = (1 + Math.cos(distance * Math.PI)) / 2;
    const ink = mixColors(theme.colors.muted, theme.colors.warning, intensity, "srgb");
    const glyph = intensity >= 0.7 ? theme.bold(letter) : letter;
    return `${foregroundAnsi(ink, mode)}${glyph}\x1b[39m`;
  }).join("");
}

type ClipboardImage = { path: string; mimeType: string };
const imageMarker = /\[Image #(\d+)\]/g;
const runFile = promisify(execFile);

function draftImages(text: string, images: ReadonlyMap<number, ClipboardImage>): ClipboardImage[] {
  const ids = new Set([...text.matchAll(imageMarker)].map((match) => Number(match[1])));
  return [...ids].flatMap((id) => images.get(id) ?? []);
}

function imagePreviews(tui: TUI, theme: Theme, getImages: () => ClipboardImage[]) {
  let visible = "";
  let previews: Image[] = [];
  let disposed = false;
  const style = { fallbackColor: (text: string) => theme.fg("muted", text) };

  async function load(images: ClipboardImage[], key: string) {
    const next: Image[] = [];
    for (let index = 0; index < images.length; index += 4) {
      const row = images.slice(index, index + 4);
      try {
        const { stdout } = await runFile("magick", ["montage", ...row.map(({ path }) => path),
          "-thumbnail", "120x70", "-background", "#151126", "-geometry", "120x70+4+3",
          "-tile", `${row.length}x1`, "png:-"], { encoding: "buffer", maxBuffer: 2_000_000 });
        next.push(new Image(stdout.toString("base64"), "image/png", style, {
          maxWidthCells: row.length * 15, maxHeightCells: 4,
        }));
      } catch {
        for (const { path, mimeType } of row) {
          const bytes = await readFile(path).catch(() => undefined);
          if (bytes) next.push(new Image(bytes.toString("base64"), mimeType, style, {
            maxWidthCells: 15, maxHeightCells: 4,
          }));
        }
      }
    }
    if (disposed || visible !== key) return;
    previews = next;
    tui.requestRender();
  }

  return {
    dispose() { disposed = true; },
    invalidate() { for (const preview of previews) preview.invalidate(); },
    render(width: number): readonly string[] {
      if (!getCapabilities().images) return [];
      const images = getImages();
      const key = images.map(({ path }) => path).join("\n");
      if (key !== visible) {
        visible = key;
        previews = [];
        if (images.length) void load(images, key);
      }
      return previews.flatMap((preview) => [...preview.render(width)]);
    },
  };
}

function enableSmoothWheel(tui: TUI) {
  type Wheel = { x: number; y: number; button: number; direction: number };
  if (!(tui instanceof TuiAltScreen)) return () => {};
  const route: unknown = Reflect.get(tui, "routeWheel");
  const input: unknown = Reflect.get(tui, "handleViewportInput");
  const parse: unknown = Reflect.get(tui, "parseWheelEvent");
  if (typeof route !== "function" || typeof input !== "function" || typeof parse !== "function") return () => {};
  const previous = Object.getOwnPropertyDescriptor(tui, "routeWheel");
  const previousInput = Object.getOwnPropertyDescriptor(tui, "handleViewportInput");
  // While tmux repaints rows, keep the visible cursor in the editor frame.
  // Outside the gesture Ghostty owns the cursor, including its trail shader.
  let restoreTimer: ReturnType<typeof setTimeout> | undefined;
  function restoreCursor() {
    if (!restoreTimer) return;
    clearTimeout(restoreTimer);
    restoreTimer = undefined;
    tui.setShowHardwareCursor(true);
  }
  // Pace reports before Pi dispatches them, including those handled directly
  // by menus, overlays and the sidebar. Never build up a queue of wheel events.
  const frameMs = 16;
  let frame: ReturnType<typeof setTimeout> | undefined;
  let lastStep = -Infinity;
  let direction = 0;
  let lastScroll = -Infinity;
  let fastSince = 0;

  function resetGesture() {
    clearTimeout(frame);
    frame = undefined;
    lastStep = lastScroll = -Infinity;
  }

  const step = (data: string) => {
    frame = undefined;
    lastStep = performance.now();
    input.call(tui, data);
  };
  Reflect.set(tui, "handleViewportInput", (data: string) => {
    const event: Wheel | undefined = parse.call(tui, data);
    if (!event) {
      if (!data.startsWith("\x1b[<") && !data.startsWith("\x1b[M")) {
        resetGesture();
        restoreCursor();
      }
      return input.call(tui, data);
    }
    if (direction !== event.direction) resetGesture();
    direction = event.direction;
    if (!frame) {
      const delay = frameMs - (performance.now() - lastStep);
      if (delay > 0) frame = setTimeout(() => step(data), Math.ceil(delay));
      else step(data);
    }
    return { consume: true };
  });

  // Only accelerate scrollable text, never menu or session selections.
  Reflect.set(tui, "routeWheel", (event: Wheel, delta: number) => {
    if (!delta) return;
    if (process.env.TMUX && (restoreTimer || tui.getShowHardwareCursor())) {
      if (!restoreTimer) tui.setShowHardwareCursor(false);
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(restoreCursor, 160);
    }
    const now = performance.now();
    if (now - lastScroll > 32) fastSince = now;
    lastScroll = now;
    const sustained = now - fastSince;
    const lines = sustained < 160 ? 1 : sustained < 340 ? 2 : 3;
    route.call(tui, event, (event.button & 8) ? delta : Math.sign(delta) * lines);
  });
  return () => {
    resetGesture();
    restoreCursor();
    if (previousInput) Object.defineProperty(tui, "handleViewportInput", previousInput);
    else Reflect.deleteProperty(tui, "handleViewportInput");
    if (previous) Object.defineProperty(tui, "routeWheel", previous);
    else Reflect.deleteProperty(tui, "routeWheel");
  };
}

// Derive the marker from Pi so the cursor cell can contain any grapheme.
const cursorEnd = renderFakeCursor(" ").split(" ")[1];

// Keep Pi's editor layout and cursor handling. Render its autocomplete above
// the prompt and map mouse events back to the editor's original coordinates.
class EvaEditor extends CustomEditor {
  private bottomBorder = "";
  private editorRows = 0;
  private menuRows = 0;
  private inset = 0;

  constructor(
    tui: TUI,
    theme: EditorTheme,
    keybindings: KeybindingsManager,
    private readonly getTheme: () => Theme,
    private readonly isBusy: () => boolean,
    private readonly clipboardImages: Map<number, ClipboardImage>,
  ) {
    super(tui, theme, keybindings);
  }

  private imageMarker(text: string): string | undefined {
    const pasted = text.trim();
    if (!isAbsolute(pasted) || /\p{Cc}/u.test(pasted) || this.getText().trimStart().startsWith("!")) return;

    const path = resolve(pasted);
    const parent = dirname(path);
    const extensions: Record<string, string> = { ".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp", ".gif": "gif" };
    const format = extensions[extname(path).toLowerCase()];
    const temp = resolve(tmpdir());
    const piClipboard = parent === temp && /^pi-clipboard-[\da-f-]{36}\./i.test(basename(path));
    const riceScreenshot = process.platform === "darwin" && dirname(parent) === temp
      && /^rice-screenshot\.[\da-z]+$/i.test(basename(parent)) && basename(path) === "region.png";
    if (!format || (!piClipboard && !riceScreenshot)) return;
    try {
      if (!statSync(path).isFile()) return;
    } catch { return; }

    const id = this.clipboardImages.size + 1;
    this.clipboardImages.set(id, { path, mimeType: `image/${format}` });
    const { line, col } = this.getCursor();
    const current = this.getLines()[line] ?? "";
    return `${col > 0 && !/\s/.test(current[col - 1]) ? " " : ""}[Image #${id}] `;
  }

  insertTextAtCursor(text: string): void {
    super.insertTextAtCursor(this.imageMarker(text) ?? text);
  }

  handleInput(data: string): void {
    // Terminal paste (Cmd+V in Ghostty) delivers screenshot paths as bracketed text.
    if (data.startsWith("\x1b[200~") && data.indexOf("\x1b[201~") === data.length - 6) {
      const marker = this.imageMarker(data.slice(6, -6));
      if (marker) {
        super.insertTextAtCursor(marker);
        return;
      }
    }
    if (matchesKey(data, "tab") && this.isBusy() && !this.isShowingAutocomplete()) {
      const draft = this.getText().trim();
      const queue = this.actionHandlers.get("app.message.followUp");
      if (queue && draft && !/^\/[\w:-]*$/.test(draft)) {
        queue();
        return;
      }
    }
    super.handleInput(data);
  }

  protected renderTopBorder(width: number, hiddenLines: number): string {
    return hiddenLines ? super.renderTopBorder(width, hiddenLines) : "";
  }

  protected renderBottomBorder(width: number, hiddenLines: number): string {
    this.bottomBorder = hiddenLines ? super.renderBottomBorder(width, hiddenLines) : "";
    // Mark the boundary between the editor and its autocomplete. Strip the
    // marker before returning any lines to the terminal.
    return `\0${this.bottomBorder}`;
  }

  render(width: number): string[] {
    this.inset = width >= 10 ? promptWidth : 0;
    const lines = super.render(Math.max(1, width - this.inset));
    const borderIndex = lines.findIndex((line) => line.startsWith("\0"));
    if (borderIndex < 0) {
      this.inset = 0;
      this.menuRows = 0;
      return super.render(width);
    }

    lines[borderIndex] = this.bottomBorder;
    this.editorRows = borderIndex + 1;
    this.menuRows = lines.length - this.editorRows;
    const theme = this.getTheme();
    const pad = " ".repeat(this.inset);
    if (!this.tui.getShowHardwareCursor() && this.focused) {
      const row = lines.findIndex((line) => line.includes(CURSOR_MARKER));
      if (row >= 0) {
        const line = lines[row];
        const start = line.indexOf(CURSOR_MARKER);
        const end = line.indexOf(cursorEnd, start);
        if (end >= 0) {
          const after = end + cursorEnd.length;
          lines[row] = line.slice(0, start) + theme.fg("warning", line.slice(start, after)) + line.slice(after);
        }
      }
    }
    const editor = lines.slice(0, this.editorRows).map((line) => pad + line);
    if (this.inset > 0) {
      const empty = !this.getText() && this.menuRows === 0;
      const input = empty ? lines[1].trimEnd() + theme.fg("muted", "Ask Pi to do anything") : lines[1];
      editor[1] = truncateToWidth(theme.fg("muted", "› ") + input, width);
    }
    return [...lines.slice(this.editorRows).map((line) => pad + line), ...editor];
  }

  handleMouse(event: TuiMouseEvent) {
    const inMenu = event.y < this.menuRows;
    return super.handleMouse({
      ...event,
      x: event.x - this.inset,
      y: inMenu ? event.y + this.editorRows : event.y - this.menuRows,
      width: Math.max(1, event.width - this.inset),
    });
  }
}

export default function eva(pi: ExtensionAPI) {
  const clipboardImages = new Map<number, ClipboardImage>();
  let startedAt: number | undefined;
  let promptStartedAt: number | undefined;
  const replyTimes = new Map<number, TurnTime>();
  let workingTimer: ReturnType<typeof setInterval> | undefined;
  let outputTokens = 0;
  let speed: number | undefined;
  let refreshFooter: (() => void) | undefined;
  let header: ReturnType<typeof evaHeader> | undefined;
  let transcriptTheme: (() => Theme) | undefined;
  let restoreTranscript: (() => void)[] = [];
  let transcript: ReturnType<typeof trackMessageNeighbors> | undefined;
  const toolBadges = new Map<string, Marker>();
  const fileChanges = new Map<string, { path: string; overlapping: boolean; previous?: string }>();
  let quota = new Map<number, number>();
  let quotaRequest: AbortController | undefined;
  let quotaTimer: ReturnType<typeof setInterval> | undefined;

  pi.on("input", async (event, ctx) => {
    if (event.source !== "interactive") return;
    const images = draftImages(event.text, clipboardImages);
    if (!images.length) return;
    try {
      const files = await Promise.all(images.map(async ({ path, mimeType }) => ({
        type: "image" as const, data: (await readFile(path)).toString("base64"), mimeType,
      })));
      return { action: "transform", text: event.text, images: [...event.images ?? [], ...files] };
    } catch {
      if (!ctx.ui.getEditorText()) ctx.ui.setEditorText(event.text);
      ctx.ui.notify("Could not read the pasted image", "error");
      return { action: "handled" };
    }
  });

  pi.registerToolRenderer((name, next) => {
    const native = next();
    const renderers = name === "edit" || name === "write" ? compactFileRenderers(name, native)
      : name === "bash" || name === "powershell" ? compactShellRenderers(name, native)
      : name === "codex_web" || name === "search_page" || name === "browser" || name === "desktop"
        ? compactInteractionRenderers(name, native)
      : isInspectionTool(name) ? compactInspectionRenderers(name, native)
      : native;
    const renderCall = renderers?.renderCall;
    if (!renderCall && transcriptTheme?.().name !== themeName) return renderers;
    return {
      ...renderers,
      renderCall(args, theme, context) {
        if (theme.name === themeName) {
          toolBadges.set(context.toolCallId, context.isError ? ["×", "error"] : toolMarker(name, args));
        }
        return renderCall?.(args, theme, context) ?? genericToolCall(name, args, context.expanded, theme);
      },
    };
  });

  pi.on("tool_call", async (event, ctx) => {
    if (transcriptTheme?.().name !== themeName || (event.toolName !== "write" && event.toolName !== "edit")) return;
    if (typeof event.input.path !== "string") return;
    let path: string;
    try {
      path = localWritePath(event.input.path, ctx.cwd);
    } catch {
      return;
    }
    path = await realpath(path).catch(() => path);
    const change = { path, overlapping: false, previous: undefined as string | undefined };
    for (const other of fileChanges.values()) {
      if (other.path !== path) continue;
      other.overlapping = change.overlapping = true;
    }
    fileChanges.set(event.toolCallId, change);
    if (event.toolName === "write" && typeof event.input.content === "string"
      && Buffer.byteLength(event.input.content) <= writeDiffMaxBytes && !change.overlapping) {
      change.previous = await previousWriteText(path);
    }
  });

  pi.on("tool_result", (event) => {
    const change = fileChanges.get(event.toolCallId);
    fileChanges.delete(event.toolCallId);
    if (event.toolName !== "write" || event.isError || change?.overlapping || change?.previous === undefined
      || typeof event.input.content !== "string") return;
    const before = change.previous.replace(/\r\n?/g, "\n");
    const after = event.input.content.replace(/\r\n?/g, "\n");
    if (before && after && (before.split("\n", 4_001).length > 4_000 || after.split("\n", 4_001).length > 4_000)) return;
    return { details: { diff: displayFileText(generateDiffString(before, after).diff) } };
  });

  async function refreshQuota(provider: string | undefined) {
    if (!refreshFooter || provider !== codexProvider || quotaRequest) return;
    const request = new AbortController();
    quotaRequest = request;
    const remaining = await readCodexQuota(request.signal);
    if (quotaRequest !== request) return;
    quotaRequest = undefined;
    if (remaining !== undefined) {
      quota = remaining;
      refreshFooter?.();
    }
  }

  pi.on("session_start", (_event, ctx) => {
    if (!ctx.hasUI || ctx.ui.theme.name !== themeName) return;

    transcriptTheme = () => ctx.ui.theme;
    ctx.ui.setWorkingIndicator({
      frames: amberWaveFrames(ctx.ui.theme),
      intervalMs: workingFrameMs,
    });
    const margins: MessageMargins = { withoutLeading: new WeakSet(), withoutTrailing: new WeakSet() };
    restoreTranscript = [
      compactTranscript(UserMessageComponent.prototype, transcriptTheme, () => ["●", "accent"], margins),
      compactTranscript(AssistantMessageComponent.prototype, transcriptTheme,
        (component) => finalReply(component) ? ["●", "success"] : ["◦", "accent"], margins),
      compactTranscript(ToolExecutionComponent.prototype, transcriptTheme, (component) => {
        // Match Pi's tool row to the render context that supplied its badge.
        const id: unknown = Reflect.get(component, "toolCallId");
        return (typeof id === "string" ? toolBadges.get(id) : undefined) ?? ["◇", "accent"];
      }),
      compactManualShell(transcriptTheme, () => refreshFooter?.()),
    ];
    const cwd = directoryLabel(ctx.cwd);
    ctx.ui.setHeader((tui, theme) => {
      restoreTranscript.push(enableSmoothWheel(tui));
      transcript = trackMessageNeighbors(
        tui, margins, () => ctx.ui.theme, () => startedAt !== undefined || !ctx.isIdle(), replyTimes,
      );
      header = evaHeader(tui, theme, cwd);
      return header;
    });

    if (!ctx.ui.getEditorComponent()) {
      ctx.ui.setEditorComponent((tui, theme, keybindings) =>
        new EvaEditor(tui, theme, keybindings, () => ctx.ui.theme, () => !ctx.isIdle(), clipboardImages));
      ctx.ui.setWidget("eva-image-previews", (tui, theme) =>
        imagePreviews(tui, theme, () => draftImages(ctx.ui.getEditorText(), clipboardImages)));
    }

    ctx.ui.setFooter((tui, theme, data) => {
      refreshFooter = () => tui.requestRender();
      let previousTitle = "";
      const unsubscribe = data.onBranchChange(refreshFooter);
      return {
        dispose() {
          unsubscribe();
          refreshFooter = undefined;
        },
        invalidate() {},
        render(width) {
          const title = [basename(ctx.cwd) || ctx.cwd, data.getGitBranch(), pi.getSessionName()]
            .filter(Boolean).join(" | ").replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
          if (previousTitle !== title) {
            ctx.ui.setTitle(title);
            previousTitle = title;
          }

          const model = ctx.model ? `${ctx.model.id} ${pi.getThinkingLevel()}` : "Pi";
          const usage = ctx.getContextUsage();
          const used = usage?.percent == null ? "—" : `${Math.round(usage.percent)}%`;
          const context = `${used} / ${capacityLabel(usage?.contextWindow ?? ctx.model?.contextWindow)}`;
          const throughput = speed === undefined ? "— tok/s" : `~${speed.toFixed(1)} tok/s avg`;
          const limits = ctx.model?.provider === codexProvider
            ? [300, 10_080].flatMap((minutes) => {
              const remaining = quota.get(minutes);
              return remaining === undefined ? [] : [theme.fg("success", `${remaining}%`)];
            })
            : [];
          const extensionStatuses = data.getExtensionStatuses();
          const mode = extensionStatuses.get("eva-context");
          const fields = [
            theme.fg("accent", model),
            theme.fg("accent", cwd),
            ...(mode ? [mode] : []),
            theme.fg("success", context),
            ...limits,
            theme.fg("warning", throughput),
          ];
          const statuses = [...extensionStatuses].filter(([key]) => key !== "eva-context").map(([, value]) => value).join("  ");
          const rows = footerRows(fields, width);
          if (statuses) rows.push(truncateToWidth(`  ${statuses}`, width));
          return rows;
        },
      };
    });
    void refreshQuota(ctx.model?.provider);
    quotaTimer = setInterval(() => void refreshQuota(ctx.model?.provider), 60_000);
    quotaTimer.unref();
  });

  pi.on("model_select", (_event, ctx) => void refreshQuota(ctx.model?.provider));

  pi.on("before_agent_start", (_event, ctx) => {
    if (!refreshFooter || startedAt !== undefined) return;
    const start = performance.now();
    startedAt = start;
    promptStartedAt = start;
    outputTokens = 0;
    let previousWorkingMessage = "";
    const updateWorkingMessage = () => {
      const age = performance.now() - start;
      const seconds = Math.floor(age / 1_000);
      const elapsed = `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
      const theme = ctx.ui.theme;
      const key = keyText("app.interrupt").replace(/\bescape\b/gi, "esc");
      const interrupt = theme.fg("text", theme.bold(key));
      const working = amberWorkingText(theme, age);
      const message = `${working} ${theme.fg("dim", `(${elapsed} · `)}${interrupt}${theme.fg("dim", " to interrupt)")}`;
      if (message !== previousWorkingMessage) {
        ctx.ui.setWorkingMessage(message);
        previousWorkingMessage = message;
      }
    };
    updateWorkingMessage();
    workingTimer = setInterval(updateWorkingMessage, workingFrameMs);
    workingTimer.unref();
  });

  pi.on("message_start", ({ message }) => {
    if (startedAt !== undefined && message.role === "user") promptStartedAt = performance.now();
  });

  pi.on("message_end", ({ message }) => {
    if (startedAt !== undefined && message.role === "assistant") {
      outputTokens += message.usage.output;
      if (message.stopReason !== "toolUse" && message.stopReason !== "aborted" && message.stopReason !== "error"
          && message.content.some((part) => part.type === "text" && part.text.trim())) {
        replyTimes.set(message.timestamp, {
          elapsedMs: performance.now() - (promptStartedAt ?? startedAt),
          finishedAt: Date.now(),
        });
      }
    }
  });

  pi.on("agent_settled", ({ aborted }, ctx) => {
    fileChanges.clear();
    if (workingTimer !== undefined) {
      clearInterval(workingTimer);
      workingTimer = undefined;
      ctx.ui.setWorkingMessage();
    }
    if (!aborted && startedAt !== undefined) {
      const elapsedMs = performance.now() - startedAt;
      transcript?.finished({ elapsedMs, finishedAt: Date.now() });
      if (outputTokens > 0) speed = outputTokens / Math.max(0.001, elapsedMs / 1_000);
    }
    startedAt = undefined;
    promptStartedAt = undefined;
    refreshFooter?.();
    void refreshQuota(ctx.model?.provider);
  });

  pi.on("session_shutdown", () => {
    fileChanges.clear();
    transcript?.dispose();
    transcript = undefined;
    clearInterval(workingTimer);
    workingTimer = undefined;
    for (const restore of restoreTranscript) restore();
    restoreTranscript = [];
    toolBadges.clear();
    replyTimes.clear();
    transcriptTheme = undefined;
    header?.dispose();
    header = undefined;
    clearInterval(quotaTimer);
    quotaRequest?.abort();
    quotaRequest = undefined;
    quota.clear();
    startedAt = undefined;
    speed = undefined;
  });
}
