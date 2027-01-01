import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { renderOverlayLines, renderOverlayPlainLines, shouldShowOverlay, wrapPanelText } from "./format.js";
import { getTodos } from "./store.js";
import { WIDGET_KEY } from "./types.js";
import { truncateToWidth } from "@earendil-works/pi-tui";

type WorkerRow = { id: string; role: string; model: string; stage: string; activity: string };
const active = (w: WorkerRow) => w.stage === "running" || w.stage === "blocked";

export class TodoOverlay {
  private ui: ExtensionUIContext | undefined;
  private interactive = false;
  private panel: { close: () => void; redraw: () => void } | undefined;
  private plainPayload: string | undefined;
  private workers: WorkerRow[] = [];
  private waiting = false;

  setWaiting(waiting: boolean): void {
    this.waiting = waiting;
    this.panel?.redraw();
  }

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
    void ui.custom<void>((tui, theme, _keys, done) => {
      const panel = { close: () => done(), redraw: () => tui.requestRender() };
      this.panel = panel;
      return {
        render: (width) => {
          const count = this.workers.length;
          // Split the available rows when busy; either section can use space the other leaves free.
          const budget = Math.min(18, Math.floor(tui.terminal.rows * 0.4));
          const details = this.workers.filter(w => active(w) && w.activity).length;
          const reserve = count ? Math.min(Math.floor(budget / 2), 1 + count + 2 * details) : 0;
          const lines = renderOverlayLines(getTodos(), theme, width - 1, { maxLines: budget - reserve });
          if (count) {
            if (lines.length && budget - lines.length > count + details + 1) lines.push("");
            const ready = this.workers.filter(w => w.stage === "ready").length;
            lines.push(theme.fg("accent", theme.bold("Workers")) + theme.fg("muted", ` ${ready}/${count} ready`));
            const slots = budget - lines.length;
            const shown = count <= slots ? this.workers : [...this.workers]
              .sort((a, b) => Number(active(b)) - Number(active(a))).slice(0, slots - 1);
            let spare = slots - shown.length - Number(count > shown.length);
            let remaining = details;
            for (const w of shown) {
              const color = w.stage === "blocked" ? "warning" : w.stage === "ready" ? "success" : "accent";
              const model = w.model.split(" · ")[0].split("-").at(-1);
              const detail = active(w) && w.activity;
              const suffix = detail && !spare ? detail : `${model} · ${w.role}`;
              lines.push(`  ${theme.bold(w.id)} · ${theme.fg(color, w.stage)}` + theme.fg("muted", ` · ${suffix}`));
              if (detail && spare) {
                const parts = wrapPanelText(detail, width - 5, spare > remaining ? 2 : 1);
                for (const part of parts) lines.push(theme.fg("text", `    ${part}`));
                spare -= parts.length;
                remaining--;
              }
            }
            if (count > shown.length) lines.push(theme.fg("dim", `  +${count - shown.length} more`));
          }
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
        width: "42%",
        minWidth: 36,
        margin: { right: 1, bottom: 4 },
        visible: (columns, rows) => !this.waiting && columns >= 76 && rows >= 16,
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
