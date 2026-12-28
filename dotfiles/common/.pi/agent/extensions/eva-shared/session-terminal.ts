import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { StdinBuffer } from "@earendil-works/pi-tui";

const exec = promisify(execFile);
const env = process.env;

export type SessionTerminal = { kind: "tmux"; socket: string; pane: string };

export function sessionTerminal(): SessionTerminal | undefined {
  if (env.TMUX && env.TMUX_PANE) {
    return { kind: "tmux", socket: env.TMUX.split(",")[0], pane: env.TMUX_PANE };
  }
}

const tmux = (socket: string, args: string[]) => exec("tmux", ["-S", socket, ...args], { timeout: 5_000 });

export async function launchSessionTerminal(cwd: string, args: string[]): Promise<void> {
  const source = sessionTerminal();
  if (!source) throw new Error("To switch while Pi is working, start the same-terminal workspace with eva-pi.");
  // Reuse the running Pi version and its Node executable, even if the workspace's PATH differs.
  const command = [process.execPath, ...process.argv.slice(1, 2), ...args];
  const { stdout } = await tmux(source.socket, ["display-message", "-p", "-t", source.pane, "#{session_id}:#{window_id}"]);
  await tmux(source.socket, ["new-window", "-a", "-t", stdout.trim(), "-c", cwd, "--", ...command]);
}

export async function focusSessionTerminal(target: SessionTerminal | undefined, source: SessionTerminal | undefined): Promise<void> {
  if (target?.kind !== "tmux" || !source || target.socket !== source.socket || !/^%\d+$/.test(target.pane)) {
    throw new Error("This conversation is already open outside this terminal workspace.");
  }
  const { stdout } = await tmux(source.socket, ["display-message", "-p", "-t", source.pane, "#{session_id}"]);
  const session = stdout.trim();
  const { stdout: windows } = await tmux(source.socket, ["list-panes", "-s", "-t", session, "-F", "#{pane_id} #{window_id}"]);
  const window = windows.trim().split("\n").find((line) => line.startsWith(`${target.pane} `))?.split(" ")[1];
  if (!window) throw new Error("This conversation is already open outside this terminal workspace.");
  await tmux(source.socket, ["select-window", "-t", `${session}:${window}`]);
  await tmux(source.socket, ["select-pane", "-t", target.pane]);
}

export async function sessionIsHidden(source: SessionTerminal): Promise<boolean> {
  try {
    const { stdout } = await tmux(source.socket, ["display-message", "-p", "-t", source.pane,
      "#{session_attached} #{window_active} #{pane_active}"]);
    const [clients, window, pane] = stdout.trim().split(" ");
    return clients === "0" || window === "0" || pane === "0";
  } catch { return false; }
}

export function watchTerminalFocus(onChange: (focused: boolean) => void): () => void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return () => {};
  // The full-screen renderer consumes focus events before extension input listeners.
  // Decode the same stdin stream without consuming Pi's input or pasted text.
  const buffer = new StdinBuffer();
  buffer.on("data", (sequence) => {
    if (sequence === "\x1b[I") onChange(true);
    else if (sequence === "\x1b[O") onChange(false);
  });
  const input = (data: string | Buffer) => buffer.process(data);
  process.stdin.on("data", input);
  process.stdout.write("\x1b[?1004h");
  return () => {
    process.stdin.off("data", input);
    buffer.destroy();
    process.stdout.write("\x1b[?1004l");
  };
}

export async function notifySessionFinished(test = false): Promise<void> {
  const title = "Pi";
  const body = test ? "Desktop notification test." : "A conversation has an answer ready.";
  try {
    if (process.platform === "darwin") {
      // A native sender can show a banner even if the outer Ghostty window is
      // focused on a different conversation. Terminal OSC notifications cannot.
      const activation = env.TERM_PROGRAM === "ghostty" ? ["-activate", "com.mitchellh.ghostty"] : [];
      await exec("terminal-notifier", ["-title", title, "-message", body, "-group",
        test ? "eva-pi-test" : `eva-pi-${process.pid}`, ...activation], { timeout: 10_000 });
    } else if (process.platform === "linux") {
      await exec("notify-send", ["--app-name=Pi", title, body], { timeout: 5_000 });
    } else {
      throw new Error("Desktop notifications are configured for macOS and Linux.");
    }
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string };
    if (failure.code === "ENOENT") {
      throw new Error(process.platform === "darwin"
        ? "Install terminal-notifier (brew install terminal-notifier) for Pi notifications."
        : "Install libnotify for Pi desktop notifications.");
    }
    const message = failure.stderr?.trim() || (failure.killed ? "The notification request timed out." : "Could not send the desktop notification.");
    throw new Error(process.platform === "darwin"
      ? `${message} Check System Settings → Notifications → terminal-notifier.`
      : message);
  }
}
