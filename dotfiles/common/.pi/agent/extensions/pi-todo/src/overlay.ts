import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { renderOverlayLines, renderOverlayPlainLines, shouldShowOverlay } from "./format.js";
import { getTodos } from "./store.js";
import { WIDGET_KEY } from "./types.js";
import { truncateToWidth } from "@earendil-works/pi-tui";

type WorkerRow = { id: string; model: string; stage: string; activity: string };

export class TodoOverlay {
  private ui: ExtensionUIContext | undefined;
  private interactive = false;
  private panel: { close: () => void; redraw: () => void } | undefined;
  private plainPayload: string | undefined;
  private workers: WorkerRow[] = [];

  setWorkers(rows: WorkerRow[]): void {
    this.workers = rows.filter(row => row.stage !== "accepted" && row.stage !== "correcting");
    this.update();
  }

  setUICtx(ui: ExtensionUIContext, interactive: boolean): void {
    if (ui === this.ui && interactive === this.interactive) return;
    this.dispose();
    this.ui = ui;
    this.interactive = interactive;
  }

  update(): void {
    const ui = this.ui;
    if (!ui) return;
    const todos = getTodos();
    if (!shouldShowOverlay(todos) && !this.workers.length) {
      this.clear();
    } else if (!this.interactive) {
      // RPC hosts use a plain widget because they cannot render a TUI overlay.
      const lines = [...renderOverlayPlainLines(todos), ...this.workers.map(w => `  ${w.id} · ${w.model} · ${w.stage}`)];
      const payload = lines.join("\n");
      if (payload === this.plainPayload) return;
      this.plainPayload = payload;
      ui.setWidget(WIDGET_KEY, lines, { placement: "aboveEditor" });
    } else if (this.panel) {
      this.panel.redraw();
    } else {
      this.openPanel(ui);
    }
  }

  private openPanel(ui: ExtensionUIContext): void {
    const maxLines = 7;
    void ui.custom<void>((tui, theme, _keys, done) => {
      const panel = { close: () => done(), redraw: () => tui.requestRender() };
      this.panel = panel;
      return {
        render: (width) => {
          const count = this.workers.length;
          const lines = renderOverlayLines(getTodos(), theme, width - 1, { maxLines: count ? 3 : 5 });
          if (count && !lines.length) lines.push(theme.fg("accent", theme.bold("Workers")));
          const slots = maxLines - lines.length;
          const shown = this.workers.slice(0, count > slots ? slots - 1 : slots);
          for (const w of shown) {
            const color = w.stage === "blocked" ? "warning" : w.stage === "ready" ? "success" : "muted";
            const model = w.model.split(" · ")[0].split("-").at(-1);
            lines.push(theme.fg(color, `  ${w.id} · ${model} · ${w.stage === "running" && w.activity ? w.activity : w.stage}`));
          }
          if (count > shown.length) lines.push(theme.fg("dim", `  +${count - shown.length} more`));
          return lines.map(line => truncateToWidth(` ${line}`, width, "…"));
        },
        invalidate() {},
        dispose: () => {
          if (this.panel === panel) this.panel = undefined;
        },
      };
    }, {
      overlay: true,
      overlayOptions: {
        anchor: "bottom-right",
        width: 36,
        maxHeight: maxLines,
        margin: { right: 1, bottom: 4 },
        visible: (columns, rows) => columns >= 76 && rows >= 16,
        nonCapturing: true,
      },
    }).catch(() => {
      this.panel = undefined;
    });
  }

  private clear(): void {
    this.panel?.close();
    this.panel = undefined;
    if (this.plainPayload !== undefined) this.ui?.setWidget(WIDGET_KEY, undefined);
    this.plainPayload = undefined;
  }

  dispose(): void {
    this.clear();
    this.ui = undefined;
    this.workers = [];
  }
}
