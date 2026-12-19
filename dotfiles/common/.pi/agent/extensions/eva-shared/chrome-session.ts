import { execFile } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { truncateHead } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";

const run = promisify(execFile);
const evaData = join(homedir(), ".local", "share", "eva");
const bundledAgent = join(evaData, "agent-browser", "node_modules", ".bin", "agent-browser");
const localChrome = join(homedir(), ".local", "bin", "google-chrome");
const playwrightPackage = join(evaData, "playwright", "node_modules", "playwright-core");
const runner = fileURLToPath(new URL("./playwright-runner.cjs", import.meta.url));

export function webUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Provide a complete HTTP or HTTPS URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Provide an HTTP or HTTPS URL.");
  return url.href;
}

export function chromeText(result: string): string {
  const limited = truncateHead(result, { maxLines: 160, maxBytes: 16_000 });
  return limited.truncated ? `${limited.content}\n[Output truncated. Narrow the observation or return fewer results.]`
    : limited.content || "Done";
}

async function runPlaywright(endpoint: string, targetId: string, code: string, signal?: AbortSignal): Promise<string> {
  const url = new URL(endpoint);
  if (url.protocol !== "ws:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("Playwright requires the local Chrome debugging endpoint.");
  }
  await access(playwrightPackage).catch(() => {
    throw new Error(`Install Playwright with npm install --prefix "${join(evaData, "playwright")}" --ignore-scripts playwright-core@1.66.1`);
  });
  const scratch = await mkdtemp(join(tmpdir(), "eva-playwright-"));
  const platformReads = process.platform === "linux"
    ? ["--allow-fs-read=/proc/sys/fs/binfmt_misc/WSLInterop", "--allow-fs-read=/run/WSL"] : [];
  try {
    return await new Promise((resolve, reject) => {
      const subprocess = execFile(process.execPath, [
        "--permission", `--allow-fs-read=${runner}`, `--allow-fs-read=${playwrightPackage}`,
        `--allow-fs-read=${scratch}`, `--allow-fs-write=${scratch}`, ...platformReads,
        runner, playwrightPackage, endpoint, targetId,
      ], {
        cwd: scratch, signal, timeout: 30_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
        env: {
          SystemRoot: process.env.SystemRoot, TMPDIR: scratch, TEMP: scratch, TMP: scratch,
          PLAYWRIGHT_BROWSERS_PATH: join(scratch, "browsers"),
        },
      }, (error, stdout, stderr) => {
        if (signal?.aborted) return reject(signal.reason);
        if (error?.killed) return reject(new Error("Playwright timed out. Check the page state before retrying."));
        if (error) return reject(new Error(stripTerminalSequences(stderr).trim().slice(0, 3_000) || "Playwright failed."));
        resolve(stripTerminalSequences(stdout).trim());
      });
      subprocess.stdin?.on("error", () => { /* The process callback reports failures. */ });
      subprocess.stdin?.end(code);
    });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export function createChromeSession(profile: string, namespace: string, headed: boolean) {
  let pending: Promise<unknown> = Promise.resolve();

  async function command(args: string[], signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    const binary = await access(bundledAgent).then(() => bundledAgent, () => "agent-browser");
    const chrome = await access(localChrome).then(() => localChrome, () => "google-chrome");
    try {
      const { stdout } = await run(binary, [
        "--namespace", namespace, "--session", "pi", "--headed", String(headed), "--no-auto-connect", "--no-webmcp",
        "--executable-path", chrome, "--profile", profile, ...args,
      ], { cwd: profile, signal, timeout: 30_000, maxBuffer: 2 * 1024 * 1024 });
      return stripTerminalSequences(stdout).trim();
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      const failure = error as NodeJS.ErrnoException & { stderr?: string; stdout?: string };
      const message = failure.code === "ENOENT" ? "Install Google Chrome and agent-browser to use Chrome tools."
        : stripTerminalSequences(failure.stderr?.trim() || failure.stdout || "").trim().slice(0, 2_000) || "Chrome did not respond.";
      throw new Error(message);
    }
  }

  function sequence<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }

  return {
    run: (args: string[], signal?: AbortSignal) => sequence(() => command(args, signal)),
    script: (kind: "javascript" | "playwright", code: string, signal?: AbortSignal, url?: string) => sequence(async () => {
      if (url) await command(["open", webUrl(url)], signal);
      if (kind === "javascript") {
        return command(["eval", "--base64", Buffer.from(code).toString("base64")], signal);
      }
      const endpoint = JSON.parse(await command(["--json", "get", "cdp-url"], signal)).data?.cdpUrl;
      const tabs: { active: boolean; targetId: string }[] =
        JSON.parse(await command(["--json", "tab", "list"], signal)).data?.tabs ?? [];
      const target = tabs.find((tab) => tab.active)?.targetId;
      if (!endpoint || !target) throw new Error("Open a Chrome tab before running Playwright.");
      return runPlaywright(endpoint, target, code, signal);
    }),
  };
}
