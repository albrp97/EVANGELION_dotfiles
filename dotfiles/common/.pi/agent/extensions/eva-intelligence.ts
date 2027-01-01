import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getCurrentSystemMessage } from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { delegationIntent, delegationSetting, icons, inferMode, initial, isChoice, legacyMode, modes, noDelegation, projectMode, restore, settingsKey, type Mode } from "./eva-shared/policy.js";
import { createMemory } from "./eva-shared/memory.js";
import { createWorkers } from "./eva-shared/workers.js";
import { registerDecision } from "./eva-shared/decision.js";

const run = promisify(execFile);
const reviewTools = new Set(["read", "find", "grep", "ls", "eva_diff", "eva_recall", "eva_decide"]);
const labels = ["Auto — follow the task", "○ Standard — native Pi", " Coding — decisions and tests", "✦ Research — sources and inferences"];

export default function intelligence(pi: ExtensionAPI) {
  let settings = initial();
  let project: Mode | undefined;
  let reason = "default";
  let loaded: string[] = [], active: string[] = [], previousTools: string[] = [];
  let review = false, pendingReview: string | undefined;
  let noWorkers = false, recorded = false;
  let suppressed: string[] = [];
  let pendingMode: typeof settings.choice | undefined;
  const get = () => settings;
  const persist = () => { pi.appendEntry(settingsKey, structuredClone(settings)); recorded = true; };
  const memory = createMemory(pi, get, paint);
  const workers = createWorkers(pi, get, persist);
  registerDecision(pi);

  function paint(ctx: ExtensionContext) {
    if (!ctx.hasUI) return;
    const theme = ctx.ui.theme;
    // Leave room for the Nerd Font terminal's overhang plus a visible gap.
    const activity = memory.activity();
    ctx.ui.setStatus("eva-context", theme.fg("success", icons[settings.mode] + (activity ? `  ${activity}` : "")));
  }
  function sync(ctx: ExtensionContext) {
    const branch = ctx.sessionManager.getBranch();
    settings = restore(branch);
    recorded = branch.some(e => e.type === "custom" && e.customType === settingsKey);
    // Pi restores the last transmitted tool set on resume, including temporary
    // exclusions. Restore only tools we previously hid, never private tools.
    const hidden = branch.findLast(e => e.type === "custom" && e.customType === "eva.hidden-tools");
    suppressed = hidden?.type === "custom" && Array.isArray(hidden.data) ? hidden.data.filter(t =>
      ["bash", "read", "write", "edit", "codex_web", "todo_read", "todo_update", "todo_write"].includes(t)) : [];
    if (suppressed.length) pi.setActiveTools([...new Set([...pi.getActiveTools().filter(t => !t.startsWith("eva_")), ...suppressed])]);
    project = projectMode(ctx);
    if (!recorded && !project) settings.mode = legacyMode(branch);
    if (settings.choice === "auto" && project && project !== settings.mode) { settings.mode = project; recorded = false; }
    reason = settings.choice !== "auto" ? "session override" : project ? "trusted project" : "session default or last objective";
    review = noWorkers = false;
    pendingReview = pendingMode = undefined;
    loaded = []; active = []; previousTools = [];
    workers.reset(); memory.reset(); paint(ctx); memory.start(ctx);
  }
  function change(choice: typeof settings.choice, ctx: ExtensionContext) {
    settings.choice = choice;
    settings.mode = choice === "auto" ? project ?? "standard" : choice;
    reason = choice === "auto" ? project ? "trusted project" : "awaiting objective" : "session override";
    memory.reset(); persist(); paint(ctx); memory.start(ctx);
  }
  pi.on("session_start", (_, ctx) => sync(ctx));
  pi.on("session_tree", (_, ctx) => sync(ctx));
  pi.on("session_shutdown", (_, ctx) => {
    workers.reset(); memory.reset();
    if (ctx.hasUI) ctx.ui.setStatus("eva-context", undefined);
  });
  pi.registerCommand("context", {
    description: "Context mode: auto, standard, coding, research or status [details]",
    async handler(args, ctx) {
      let choice = args.trim().toLowerCase();
      if (choice === "status" || choice === "status details") {
        const details = choice === "status details" ? { skills: loaded, tools: active } : undefined;
        ctx.ui.notify(memory.status(ctx, { reason, pending: pendingMode, details }), "info");
        return;
      }
      if (!choice) {
        if (!ctx.hasUI) return;
        const answer = await ctx.ui.select(`Context · ${settings.choice} → ${settings.mode}`, labels);
        if (!answer) return;
        choice = modes[labels.indexOf(answer)];
      }
      if (!isChoice(choice)) return ctx.ui.notify("Use /context auto | standard | coding | research | status [details]", "warning");
      if (!ctx.isIdle()) {
        pendingMode = choice;
        return ctx.ui.notify(`Context ${choice} queued until this request finishes`, "info");
      }
      change(choice, ctx);
      ctx.ui.notify(`Context: ${choice} → ${settings.mode}`, "info");
    },
  });

  pi.registerCommand("review", {
    description: "Read-only Coding review of current changes or a specified target",
    async handler(args, ctx) {
      if (!ctx.isIdle()) return ctx.ui.notify("Finish the current request before starting a review.", "warning");
      if (settings.choice !== "auto" && settings.choice !== "coding") return ctx.ui.notify("Use /context coding for /review.", "info");
      pendingReview = "Review only; do not make changes. " + (args.trim() ? `Target: ${args.trim()}` :
        "Inspect the staged and unstaged changes with eva_diff. If empty, stop and say there are no tracked changes.");
      pi.sendUserMessage(pendingReview);
      if (ctx.mode !== "tui") {
        await new Promise<void>(resolve => setImmediate(resolve));
        await ctx.waitForIdle();
      }
    },
  });
  pi.registerTool({
    name: "eva_diff", label: "Review diff", defaultActive: false,
    description: "Read a Git diff: working tree, index, or one commit. No external diff drivers.",
    parameters: Type.Object({ staged: Type.Optional(Type.Boolean()), commit: Type.Optional(Type.String({ pattern: "^(HEAD(?:~[0-9]+)?|[0-9a-fA-F]{7,64})$" })), path: Type.Optional(Type.String()), offset: Type.Optional(Type.Integer({ minimum: 0 })) }),
    async execute(_, args, signal, _update, ctx) {
      const opts = ["--no-ext-diff", "--no-textconv", "--no-color"];
      const diff = async (staged: boolean) => (await run("git", ["--no-pager", "--literal-pathspecs", ...(args.commit ? ["show", ...opts, args.commit] : ["diff", ...opts, ...(staged ? ["--cached"] : [])]), "--", ...(args.path ? [args.path] : [])], { cwd: ctx.cwd, signal, maxBuffer: 8 * 1024 * 1024 })).stdout;
      const text = args.commit || args.staged !== undefined ? await diff(!!args.staged) : [await diff(true), await diff(false)].filter(Boolean).join("\n");
      const start = args.offset ?? 0;
      return { content: [{ type: "text", text: (text.slice(start, start + 16000) || "No diff here.") + (text.length > start + 16000 ? `\nContinue at offset ${start + 16000}` : "") }], details: undefined };
    },
  });

  pi.on("before_agent_start", (event, ctx) => {
    const prompt = event.messageType === "user" ? event.prompt : "";
    const requestedReview = pendingReview !== undefined && prompt === pendingReview;
    pendingReview = undefined;
    review = requestedReview || /^(?:please\s+)?(?:code review\b|review (?:this|the|my|our) (?:code|diff|commit|pull request|pr|changes|implementation)\b)/i.test(prompt.trim()) && !/\b(?:and|then) (?:fix|apply|edit|implement|update)\b/i.test(prompt);
    const previous = settings.mode;
    if (settings.choice === "auto" && prompt) {
      settings.mode = review ? "coding" : project ?? inferMode(prompt, previous);
      reason = review ? "review request" : project ? "trusted project" : "task intent or continuation";
    }
    if (previous !== settings.mode) memory.reset();
    const mode = settings.mode;
    const before = settings.delegation;
    const intent = review ? "none" : delegationIntent(prompt);
    const wantWorkers = intent !== "none";
    if (!review) settings.delegation = delegationSetting(prompt, before, intent);
    if (before !== settings.delegation || previous !== mode || (!recorded && mode !== "standard")) persist();
    noWorkers = settings.delegation === "off" || noDelegation(prompt);
    workers.begin(wantWorkers, noWorkers);
    const options = event.systemPromptOptions;
    const skills = options.skills.filter(s => s.filePath === join(getAgentDir(), "skills", s.name, "SKILL.md"));
    const rules: string[] = [];
    loaded = [];
    function include(name: string) {
      const skill = skills.find(s => s.name === `eva-${name}`);
      if (!skill) return;
      try {
        const body = readFileSync(skill.filePath, "utf8").replace(/^---[\s\S]*?\n---\s*/, "").trim();
        rules.push(body.replace(/\[([^\]]+)\]\(\.\.\/(eva-[\w-]+)\/SKILL.md\)/g, "$1"));
        loaded.push(name);
      } catch { /* Missing optional guidance never prevents a request. */ }
    }
    const coding = mode === "coding";
    const risky = /\b(migration|password|credential|auth(?:entication|orization)?|race condition|concurren\w*|data loss|backward compatib\w*)\b/i.test(prompt);
    const mutate = /\b(fix|add|implement|change|update|refactor|build|develop|write|create|modify|remove|patch|bug|debug|ship|support|integrate)\b/i.test(prompt);
    const docsOnly = /\b(typo|spelling|documentation only|docs only|wording|update (?:the )?(?:plan|docs|readme))\b/i.test(prompt);
    if (review || coding) {
      if (!review) include("coding");
      if (!review && mutate && !docsOnly) include("tdd");
      if (!review && /\b(architecture|convention|rationale|documentation|design decision|compatibility)\b/i.test(prompt)) include("project-docs");
      if (review || risky) include("review");
      if (review) rules.push("Read-only review. Do not edit or execute code. Give findings with paths, impact and verification gaps.");
      else rules.push("Protect nearby behavior. If a change or risk emerges later, read the relevant sibling skill before acting: " +
        skills.filter(s => ["eva-tdd", "eva-project-docs", "eva-review"].includes(s.name) && !loaded.includes(s.name.slice(4))).map(s => `${s.name}: ${s.filePath}`).join("; ") + ". Review guidance applies only to the inspection step, not the implementation. No routine broad tests.");
    } else if (mode === "research") include("research");
    options.skills = options.skills.filter(s => !/^eva-(coding|review|project-docs|research|tdd|orchestrate)$/.test(s.name) &&
      (coding || !/\b(tdd|pr-review|code-review|migration)\b/i.test(s.name)));
    const registered = new Set(pi.getAllTools().map(t => t.name));
    const base = [...new Set([...options.selectedTools, ...pi.getActiveTools().filter(t => ["desktop", "browser", "search_page"].includes(t))])];
    const allowWeb = !noWorkers && (mode !== "standard" || /https?:|\b(web|online|look up|search|sources|browse)\b/i.test(prompt));
    const canDelegate = !review && !noWorkers && (coding || mode === "research" || wantWorkers || settings.delegation === "on");
    const tools = new Set(base.filter(t => (!review || reviewTools.has(t)) && (t !== "codex_web" || allowWeb) && !t.startsWith("eva_")));
    const enable = (name: string) => { if (registered.has(name) && base.length) tools.add(name); };
    if (review) for (const t of ["grep", "find", "ls", "eva_diff"]) enable(t);
    if (ctx.mode === "tui" && (mode !== "standard" || wantWorkers || /\b(quiz|ask me|choose|options|questions)\b/i.test(prompt))) enable("eva_decide");
    if (mode !== "standard") enable("eva_recall");
    if (canDelegate) {
      enable("eva_workers");
      if (wantWorkers || settings.delegation === "on") {
        rules.push(wantWorkers ? "The user requested delegation. Use workers for independent work now; do not ask again." :
          "The user has authorized delegation in this conversation. Use workers for substantial independent work without asking again, not for simple follow-ups.");
        include("orchestrate");
      } else {
        const skill = skills.find(s => s.name === "eva-orchestrate");
        if (skill) rules.push(`For useful independent, context-heavy tasks only, read ${skill.filePath} before delegation. Otherwise work directly.`);
      }
    }
    if (noWorkers) rules.push("Delegation and model-backed Codex web search are disabled. Do not bypass this with shell commands.");
    if (rules.length) options.sections.eva = rules.join("\n\n");
    previousTools = base.filter(t => !["browser", "desktop", "search_page"].includes(t) && !t.startsWith("eva_"));
    const hidden = previousTools.filter(t => !tools.has(t));
    if (JSON.stringify(hidden) !== JSON.stringify(suppressed)) {
      suppressed = hidden;
      pi.appendEntry("eva.hidden-tools", hidden);
    }
    active = options.selectedTools = [...tools];
    paint(ctx);
  });
  pi.on("context_with_system", ({ messages }) => {
    // Pi replays section patches. Collapse superseded instructions only across
    // policy changes, not on each tool call or every stable-mode request.
    if (!messages.some((m, i) => i > 0 && m.role === "system" && m.sections && "eva" in m.sections)) return;
    const head = getCurrentSystemMessage(messages);
    if (head) return { messages: [head, ...messages.filter(m => m.role !== "system")] };
  });
  pi.on("tool_call", e => {
    if (review && !reviewTools.has(e.toolName)) return { block: true, reason: "Read-only EVA review" };
    if ((noWorkers || settings.delegation === "off") && ["eva_workers", "codex_web"].includes(e.toolName)) return { block: true, reason: "Delegation is disabled" };
  });
  pi.on("agent_settled", (event, ctx) => {
    review = false;
    if (previousTools.length) pi.setActiveTools(previousTools);
    previousTools = [];
    workers.finish();
    if (pendingMode) { change(pendingMode, ctx); pendingMode = undefined; }
    else memory.settled(ctx, event.aborted);
  });
}
