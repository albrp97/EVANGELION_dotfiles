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

export const noDelegation = (text: string) => /\b(?:no|without|avoid|don['’]t (?:use|spawn)|do not (?:use|spawn)) (?:any )?(?:sub-?agents?|workers?|delegation|parallelism)|\b(?:work|continue) (?:solo|alone)\b/i.test(text);
export function explicitDelegation(text: string): boolean {
  if (noDelegation(text)) return false;
  // Require a direct instruction, not a quoted example or a question about agents.
  const request = text.trim().replace(/^(?:please |(?:can|could|would) you (?:please )?)/i, "");
  return /^(?:(?:use|run|launch|spawn|dispatch|start|create|send|work with) (?:[\w-]+ ){0,3}(?:sub-?agents?|workers?|parallel agents?)\b|delegate (?:this|the|to)\b|parallelize (?:this|the)\b|(?:research|investigate|work|run|do|execute) [^\n.]{0,80}\bin parallel\b)/i.test(request);
}

export function route(role: Role, ctx: ExtensionContext, settings: Settings): Route {
  const custom = settings.routes[role];
  if (custom) return custom;
  if (role === "researcher") return { model: "openai-codex/gpt-6.1-terra", effort: "medium" };
  if (["scout", "analyst", "observer"].includes(role)) return { model: "openai-codex/gpt-6.2-sol", effort: "medium" };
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
