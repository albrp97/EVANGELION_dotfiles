import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

export type WorkspaceAction = "reload" | "quit";

// TMUX identifies the socket, server PID, and session. Only the private EVA
// workspace coordinates actions; don't send keystrokes to other panes.
export function workspaceControl(root: string, receive: (action: WorkspaceAction) => void) {
  const workspace = process.env.TMUX;
  if (!workspace || basename(workspace.split(",")[0]) !== "eva-pi") return;
  const filename = "workspace-command.json";
  const path = join(root, filename);
  mkdirSync(root, { recursive: true, mode: 0o700 });

  function read(): string | undefined {
    try { return readFileSync(path, "utf8"); } catch { return undefined; }
  }

  // Ignore requests from before startup, including the one that reloaded us.
  let last = read();
  const watcher = watch(root, { persistent: false }, (_event, file) => {
    if (file && file !== filename) return;
    const text = read();
    if (!text || text === last) return;
    last = text;
    let request;
    try { request = JSON.parse(text); } catch { return; }
    if (request?.workspace === workspace && (request.action === "reload" || request.action === "quit")) {
      receive(request.action);
    }
  });

  return {
    broadcast(action: WorkspaceAction) {
      const id = randomUUID();
      const text = JSON.stringify({ workspace, action, id });
      const temp = join(root, `${id}.tmp`);
      writeFileSync(temp, text, { mode: 0o600 });
      renameSync(temp, path);
      last = text;
      receive(action);
    },
    close() { watcher.close(); },
  };
}
