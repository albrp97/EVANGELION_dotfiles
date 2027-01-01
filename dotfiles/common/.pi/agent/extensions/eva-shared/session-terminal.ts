import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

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

export async function isConversationVisible(source: SessionTerminal): Promise<boolean> {
  const { stdout } = await tmux(source.socket, ["display-message", "-p", "-t", source.pane,
    "#{session_attached} #{window_active} #{pane_active}"]);
  const [attached, window, pane] = stdout.trim().split(" ");
  return Number(attached) > 0 && window === "1" && pane === "1";
}

export async function notifySession(sessionName: string, kind: "input" | "answer" | "test"): Promise<void> {
  const title = `Pi — ${sessionName}`;
  const body = { input: "Your input is needed.", answer: "Your answer is ready.", test: "Desktop notification test." }[kind];

  try {
    if (process.platform === "darwin") {
      const sender = join(homedir(), ".local/share/eva/notifications/Pi.app/Contents/MacOS/terminal-notifier");
      const activation = env.TERM_PROGRAM === "ghostty" || env.GHOSTTY_RESOURCES_DIR ? ["-activate", "com.mitchellh.ghostty"] : [];
      await exec(sender, ["-title", title, "-message", body, "-sound", "default", ...activation], { timeout: 10_000 });
    } else if (process.platform === "linux") {
      const icon = fileURLToPath(new URL("../../assets/pi.png", import.meta.url));
      await exec("notify-send", ["--app-name=Pi", "--icon", icon, title, body], { timeout: 5_000 });
    } else {
      throw new Error("Desktop notifications are configured for macOS and Linux.");
    }
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
    if (failure.code === "ENOENT") {
      throw new Error(process.platform === "darwin"
        ? "Run scripts/install-pi-notifier.sh from your dotfiles to install Pi notifications."
        : "Install libnotify for Pi desktop notifications.");
    }
    const message = failure.stderr?.trim() || (failure.killed ? "The notification request timed out." : "Could not send the desktop notification.");
    throw new Error(process.platform === "darwin"
      ? `${message} Check System Settings → Notifications → Pi.`
      : message);
  }
}
