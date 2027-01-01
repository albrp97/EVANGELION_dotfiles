import type { ExtensionContext, ThemeColor } from "@earendil-works/pi-coding-agent";
import { visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { icons, type Route, type Settings } from "./policy.js";

export type StatusOptions = { reason: string; pending?: string; details?: { skills: string[]; tools: string[] } };
type ObservationStats = {
  route: Route; state: string; check: number; covered: number; eligible: number;
  pending: number; batch: number; tail: number; pool: number; checkpoint?: number;
  notes: number; noteChars: number; sourceChars: number; combined: number;
  usage?: { input: number; output: number }; warning?: string;
  reflection?: { trigger: number; target: number; active: number; running: boolean; cycles: number; input: number; output: number };
};
type MemoryStatus = {
  model: string; target?: number; preparation: string; last: string;
  activity: string; observer?: ObservationStats;
};
const number = (n: number) => n.toLocaleString("en-US");

// A command snapshot, not a live widget: no recurring renders, focus changes or model calls.
export function contextStatus(ctx: ExtensionContext, settings: Settings, options: StatusOptions, memory: MemoryStatus,
  width = Math.max(20, (process.stdout.columns || 80) - 4)) {
  const ink = (color: ThemeColor, s: string) => ctx.hasUI ? ctx.ui.theme.fg(color, s) : s;
  const rows: string[] = [];
  const line = (s: string) => rows.push(...wrapTextWithAnsi(s, width));
  const info = (label: string, value: string) => line(`${ink("accent", label.padEnd(13))}${value}`);
  function meter(label: string, n: number, total: number, unit: string, estimate = false) {
    if (!total) return info(label, "No eligible entries yet");
    const ratio = Math.min(1, Math.max(0, n / total));
    const percent = ratio < 1 ? Math.min(99, Math.round(100 * ratio)) : 100;
    const value = `${estimate ? "~" : ""}${number(n)} / ${number(total)} ${unit}`;
    const cells = Math.min(22, width - 13 - 8 - Math.max(24, visibleWidth(value)));
    const size = cells >= 8 ? cells : Math.min(22, width - 19);
    const filled = Math.round(ratio * size);
    const bar = ink("success", "━".repeat(filled)) + ink("dim", "─".repeat(size - filled));
    const score = ink("success", `${percent}%`.padStart(4));
    if (cells >= 8) info(label, `${bar}  ${score}  ${value}`);
    else { info(label, `${bar}  ${score}`); line(`  ${value}`); }
  }
  const { mode } = settings;
  const title = `${icons[mode]}  ${mode[0].toUpperCase() + mode.slice(1)}`;
  const why = `${settings.choice === "auto" ? "Auto · " : ""}${options.reason}`;
  line(`${ink("success", title)}  ·  ${why}  ·  Delegation ${settings.delegation}`);
  if (options.pending) line(ink("warning", `Queued mode: ${options.pending}`));
  const usage = ctx.getContextUsage();
  if (usage?.tokens == null) info("Context", "Usage pending until the next reply");
  else meter("Context", usage.tokens, usage.contextWindow, "tokens");
  const o = memory.observer;
  if (o) {
    meter("Coverage", o.covered, o.eligible, "entries");
    if (o.checkpoint !== undefined) meter("Checkpoint", o.checkpoint, o.pool, "tokens", true);
    else if (o.state === "idle" && o.covered && o.pending < o.batch) meter("Next batch", o.pending, o.batch, "tokens", true);
    const model = o.route.model.replace(/^openai-codex\//, "");
    const next = o.state === "idle" && usage?.tokens != null && usage.tokens < o.check ? ` · next check ~${number(o.check)}` : "";
    info("Observer", `${model} · ${o.route.effort} · ${o.state}${next}`);
    const saved = Math.ceil(o.noteChars / 4);
    const reduction = o.sourceChars ? Math.floor(100 * (1 - o.noteChars / o.sourceChars)) : 0;
    const ratio = reduction > 0 ? ` · ~${reduction}% smaller than source` : "";
    const r = o.reflection;
    info(r?.cycles ? "Active notes" : "Saved notes", `${number(o.notes)} ${o.notes === 1 ? "note" : "notes"} · ~${number(saved)} tokens${ratio}`);
    if (o.usage) info("Observer I/O", `${number(o.usage.input)} input · ${number(o.usage.output)} output tokens`);
    else if (o.combined) info("Observer I/O", `${number(o.combined)} tokens · split unavailable`);
    if (r) {
      info("Reflector", `${r.running ? "reflecting" : "idle"} · ${r.cycles} ${r.cycles === 1 ? "cycle" : "cycles"} · ~${number(r.active)} eligible`);
      if (r.input || r.output) info("Reflect I/O", `${number(r.input)} input · ${number(r.output)} output tokens`);
      if (options.details) info("Reflection", `${number(r.trigger)} trigger → ${number(r.target)} target tokens`);
    }
  } else line("Observer off");
  const target = memory.target === undefined ? "manual" : `target ~${number(memory.target)}`;
  info("Compaction", `${target} · ${memory.model} backup ${memory.preparation}`);
  if (o?.warning) line(ink("warning", `! ${o.warning}`));
  if (memory.activity) info("Active", memory.activity);
  if (options.details) {
    if (o) {
      info("Batch", `~${number(o.pending)} pending · ${number(o.batch)} token target`);
      info("Retention", `${number(o.tail)} recent · ${number(o.pool)} checkpoint budget`);
    }
    if (memory.last) info("Last event", memory.last);
    info("Last skills", options.details.skills.join(", ") || "none");
    info("Last tools", options.details.tools.join(", ") || "none");
  }
  return rows.join("\n");
}
