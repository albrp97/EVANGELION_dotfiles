import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionContext, SessionEntry } from "@earendil-works/pi-coding-agent";

export const modes = ["auto", "standard", "coding", "research"] as const;
export type Choice = typeof modes[number];
export type Mode = Exclude<Choice, "auto">;
export const icons: Record<Mode, string> = { standard: "○", coding: "", research: "✦" };
export const roles = ["scout", "analyst", "researcher", "implementer", "reviewer", "observer"] as const;
export type Role = typeof roles[number];
export type Route = { model: string; effort: "medium" | "high" | "xhigh" | "max" };
export type Settings = {
  choice: Choice; mode: Mode; delegation: "auto" | "on" | "off";
  routes: Partial<Record<Role, Route>>;
};
export const settingsKey = "eva.policy.v1";
export const initial = (): Settings => ({ choice: "auto", mode: "standard", delegation: "auto", routes: {} });
export const isChoice = (value: unknown): value is Choice => modes.some(m => m === value);
export const isRoute = (value: any): value is Route => typeof value?.model === "string" &&
  /^[\w.-]+(?:\/[\w.-]+)?$/.test(value.model) && ["medium", "high", "xhigh", "max"].includes(value.effort);

export function restore(entries: SessionEntry[]): Settings {
  const entry = entries.findLast(e => e.type === "custom" && e.customType === settingsKey);
  const s = entry?.type === "custom" ? entry.data as Settings : undefined;
  if (!s || !isChoice(s.choice) || !isChoice(s.mode) || !(s.mode in icons) || !["auto", "on", "off"].includes(s.delegation)) return initial();
  return { choice: s.choice, mode: s.mode, delegation: s.delegation,
    routes: Object.fromEntries(roles.filter(r => isRoute(s.routes?.[r])).map(r => [r, s.routes[r]])) };
}

export function projectMode(ctx: ExtensionContext): Mode | undefined {
  if (!ctx.isProjectTrusted()) return;
  try {
    const mode = JSON.parse(readFileSync(join(ctx.cwd, ".pi", "settings.json"), "utf8")).evaContext?.mode;
    if (isChoice(mode) && mode !== "auto") return mode;
  } catch { /* No trusted preference. */ }
}

// Prefer the objective over incidental file types, directory names and tools.
export function inferMode(prompt: string, previous: Mode): Mode {
  const intent = prompt.replace(/```[\s\S]*?```/g, " ").trim().slice(0, 1000);
  if (/\b(translate|translation|proofread|manuscript|rewrite (?:the |this )?(chapter|scene|prose)|write (?:a |the )?(chapter|novel|poem|story)|edit (?:this |the )?chapter|traduce|traducir|novela|capítulo)\b/i.test(intent)) return "standard";
  if (/\b(implement|debug|refactor|write (?:a |the )?(test|function|script)|fix (?:a |the |this )?(bug|crash|regression)|code review|pull request|develop (?:a |the )?(feature|website|app)|add (?:a |the )?(feature|password reset|endpoint)|implementa|programar)\b/i.test(intent)) return "coding";
  if (/\b(research|investigate (?:the )?(?:evidence|sources|prices)|literature review|sources|citations|fact.check|itinerary|compare (?:prices|hotels|apartments|flights)|travel plan|investiga|fuentes|itinerario)\b/i.test(intent)) return "research";
  if (/\b(codebase|unit tests?|bugfix|compiler|stack trace|migration|git diff|typescript error|test suite|repository|repo|deployment|dotfiles|software development)\b/i.test(intent) ||
    /\b(fix|build|develop|add|change|update|review|create|modify|design)\b.{0,150}\b(code|parser|api|component|function|class|script|tests?|website|extension|plugin|app|sidebar|footer|database|configuration|workflow|feature|endpoint|module|cli|server|authentication|login|ui)\b/is.test(intent)) return "coding";
  if (/\b(write (?:an? )?(email|letter)|my cv|just chat|new topic|casual chat|explain this concept)\b/i.test(intent)) return "standard";
  return previous;
}

// Only infer a missing policy from recent user intent in the retained branch.
// A saved policy (including explicit Standard) takes precedence on resume.
export function legacyMode(entries: SessionEntry[]): Mode {
  const cut = entries.findLast(e => e.type === "compaction");
  const start = cut?.type === "compaction" ? entries.findIndex(e => e.id === cut.firstKeptEntryId) : 0;
  if (start < 0 || entries.some(e => e.type === "context_edit")) return "standard";
  const prompts: string[] = [];
  for (let i = entries.length - 1; i >= start && prompts.length < 5; i--) {
    const e = entries[i];
    if (e.type !== "message" || e.message.role !== "user") continue;
    const content = e.message.content;
    prompts.push(typeof content === "string" ? content : content.map(p => p.type === "text" ? p.text : "").join(" "));
  }
  return prompts.reverse().reduce<Mode>((mode, prompt) => inferMode(prompt, mode), "standard");
}

export const noDelegation = (text: string) =>
  /\b(?:no(?: more)?|without|avoid|stop using|(?:don['’]?t|do not|never) (?:use|spawn|launch|run)) (?:any )?(?:sub-?agents?|workers?|delegation|parallelism)\b/i.test(text) ||
  /\b(?:stop delegating|(?:don['’]?t|do not|never) delegate|(?:work|continue) (?:solo|alone))\b/i.test(text) ||
  /\bsub-?agents?\b.*\b(?:don['’]?t|do not) use them\b/is.test(text);

const askFirst = /\b(?:ask (?:me )?(?:first|before (?:delegating|using sub-?agents))|only (?:after|if|when) I (?:approve|confirm)|with my (?:approval|permission))\b/i;
export function delegationSetting(text: string, current: Settings["delegation"], intent: ReturnType<typeof delegationIntent>): Settings["delegation"] {
  if (current === "off") return current;
  if (noDelegation(text) && /\b(?:from now on|anymore|never|no more sub-?agents)\b/i.test(text)) return "off";
  if (/^(?:please )?stop (?:using sub-?agents|delegating)\b/i.test(text.trim()) ||
    (/\b(?:delegat\w*|sub-?agents?)\b/i.test(text) && askFirst.test(text))) return "auto";
  return intent === "session" ? "on" : current;
}

// Only live user instructions carry authority. Do not recover grants from summaries,
// pasted examples, tool output or historical conversations on upgrade.
export function delegationIntent(text: string): "none" | "request" | "session" {
  if (noDelegation(text) || askFirst.test(text)) return "none";
  const direct = text.replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/`[^`\n]*`|^\s*>.*$|"[^"]*"|“[^”]*”|(?:^|\s)'[^']*'/gm, " ");
  if (/\b(?:translate|example|instructions say|quoted?|rewrite)\b[^\n]*:\s*\n/i.test(direct)) return "none";
  for (const part of direct.split(/(?<=[.!?;])\s+|\n+/)) {
    if (/^(?:what|when|where|why|how|should|if|example|imagine|suppose|translate|explain|quote)\b/i.test(part.trim())) continue;
    const task = part.trim().replace(/^(?:please )?(?:compare|research|investigate|implement|build)\b[^?\n]*?\s+(?=(?:please )?use sub-?agents? (?:if needed|anytime|whenever)\b)/i, "");
    for (const clause of task.split(/,\s+|\s+and\s+/i)) {
      const request = clause.trim().replace(/^(?:also |please )?(?:remember (?:that )?)?(?:(?:can|could|would) you (?:please )?|you (?:can|may|should) |feel free to |i want you to )?/i, "");
      if (/\bworker (?:threads?|pools?|processes?)\b/i.test(clause)) continue;
      if (clause.includes("?") && (!/^(?:can|could|would) you /i.test(clause.trim()) || /\bor\b/i.test(clause))) continue;
      if (/^(?:(?:use|run|launch|spawn|dispatch|start|create|send|work with) (?:[\w-]+ ){0,3}(?:sub-?agents?|workers?|parallel agents?)\b|delegate (?:this|the|to)\b)/i.test(request)) {
        return /\b(?:just this|this time|only (?:for )?this|for this (?:request|task|turn) only|once)\b/i.test(text) ? "request" : "session";
      }
      if (/^(?:parallelize (?:this|the)\b|(?:research|investigate|work|run|do|execute) [^\n.]{0,80}\bin parallel\b)/i.test(request)) return "request";
    }
  }
  return "none";
}
export const explicitDelegation = (text: string) => delegationIntent(text) !== "none";

export function route(role: Role, ctx: ExtensionContext, settings: Settings): Route {
  const custom = settings.routes[role];
  if (custom) return custom;
  if (role === "researcher") return { model: "openai-codex/gpt-6.1-terra", effort: "medium" };
  if (settings.mode === "research" || ["scout", "analyst", "observer"].includes(role)) return { model: "openai-codex/gpt-6.2-sol", effort: "medium" };
  return { model: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "unavailable",
    effort: ctx.thinkingLevel === "high" || ctx.thinkingLevel === "xhigh" || ctx.thinkingLevel === "max" ? ctx.thinkingLevel : "medium" };
}

export function modelFor(ctx: ExtensionContext, spec: Route) {
  const [provider, id] = spec.model.includes("/") ? spec.model.split("/") : [ctx.model?.provider ?? "openai-codex", spec.model];
  const model = ctx.modelRegistry.find(provider, id);
  if (!model || !model.reasoning || !ctx.modelRegistry.hasConfiguredAuth(model)) throw new Error(`Unavailable reasoning model: ${spec.model}`);
  return model;
}

export function tuning(mode: Mode, window: number) {
  const research = mode === "research";
  const small = research ? [60, 20, 210, 50, 25] : [60, 20, 200, 40, 20];
  const large = research ? [100, 30, 385, 80, 40] : [100, 30, 375, 60, 30];
  const factor = Math.min(1, Math.max(0, (window - 272000) / 228000));
  const [start, batch, compact, tail, pool] = small.map((n, i) => Math.round((n + factor * (large[i] - n)) * 1000 * Math.min(1, window / 272000)));
  return { start, batch, compact, tail, pool };
}
