import {
  compact, DEFAULT_COMPACTION_SETTINGS, estimateTokens, findCutPoint, prepareBranchEntries, SettingsManager,
  type CompactionResult, type ExtensionAPI, type ExtensionContext, type SessionEntry,
} from "@earendil-works/pi-coding-agent";

// Pi 1.12 exposes compact() and findCutPoint(), but not prepareCompaction().
// Use its edited, active projection, not the raw JSONL or an earlier checkpoint's history.
function prepare(ctx: ExtensionContext, settings: ReturnType<SettingsManager["getCompactionSettings"]>, tokensBefore: number) {
  const projection = ctx.sessionManager.buildSessionProjection().entries;
  const prior = projection[0]?.sourceEntry;
  const previous = prior?.type === "compaction" ? prior : undefined;
  const entries = projection.flatMap(({ sourceEntry, messages }) => sourceEntry.type === "compaction" ? [] :
    messages.filter(m => m.role !== "system").map(message => ({ ...sourceEntry, type: "message" as const, message })));
  const { firstKeptEntryIndex: cut, isSplitTurn, turnStartIndex } = findCutPoint(entries, 0, entries.length, settings.keepRecentTokens);
  if (!cut || !entries[cut]) return;
  const prefix = entries.slice(0, cut);
  const { fileOps } = prepareBranchEntries(prefix);
  const files = previous?.details as { readFiles?: string[]; modifiedFiles?: string[] } | undefined;
  if (Array.isArray(files?.readFiles)) for (const path of files.readFiles) fileOps.read.add(path);
  if (Array.isArray(files?.modifiedFiles)) for (const path of files.modifiedFiles) fileOps.edited.add(path);
  const messages = prefix.map(e => e.message);
  const split = isSplitTurn ? turnStartIndex : cut;
  return { firstKeptEntryId: entries[cut].id, tokensBefore, settings, fileOps, previousSummary: previous?.summary,
    messagesToSummarize: messages.slice(0, split), turnPrefixMessages: messages.slice(split), isSplitTurn };
}

// Only a candidate, never a new transcript entry. The foreground owns installation
// at a normal Pi boundary. Later messages remain behind the original retained ID.
export function preventiveSummary(pi: ExtensionAPI, paint: (ctx: ExtensionContext) => void) {
  let pending: AbortController | undefined;
  let ready: CompactionResult | undefined;
  let valid: ((ctx: ExtensionContext, branch: SessionEntry[]) => boolean) | undefined;
  let failed = false;
  function reset() {
    pending?.abort(); pending = ready = valid = undefined; failed = false;
  }
  function settingsFor(ctx: ExtensionContext) {
    const { compaction } = pi.getSettings();
    return compaction ? SettingsManager.inMemory({ compaction }).getCompactionSettings(ctx.model) : DEFAULT_COMPACTION_SETTINGS;
  }
  function check(ctx: ExtensionContext, target: number | undefined, batch: number, needed: (nearLimit: boolean) => boolean) {
    const model = ctx.model;
    if (valid && !valid(ctx, ctx.sessionManager.getBranch())) reset();
    if (!model || model.provider !== "openai-codex" || pending || ready || failed) return;
    const used = ctx.getContextUsage()?.tokens;
    if (!used) return;
    const settings = settingsFor(ctx);
    const threshold = model.contextWindow - settings.reserveTokens;
    const start = Math.min(threshold * 0.85, target === undefined ? Infinity : target - batch);
    if (!settings.enabled || used < start || used >= threshold || !needed(used >= threshold * 0.9)) return;
    const sol = ctx.modelRegistry.find("openai-codex", "gpt-6.2-sol");
    if (!sol?.reasoning || !ctx.modelRegistry.hasConfiguredAuth(sol)) return;
    const preparation = prepare(ctx, settings, used);
    if (!preparation) return;
    const branch = ctx.sessionManager.getBranch(), index = branch.length - 1;
    const leaf = branch[index]?.id, session = ctx.sessionManager.getSessionId();
    if (!leaf) return;
    // Pi entries are immutable and append-only. An edit or newer checkpoint can
    // change the visible prefix even though the old leaf is still an ancestor.
    valid = (live, entries) => live.sessionManager.getSessionId() === session && live.model?.id === model.id &&
      live.model.provider === model.provider && entries[index]?.id === leaf &&
      !entries.slice(index + 1).some(e => e.type === "context_edit" || e.type === "compaction");
    const controller = new AbortController();
    pending = controller; paint(ctx);
    void compact(preparation, sol, undefined, undefined, undefined, controller.signal, "medium",
      async (m, input, options) => {
        const stream = ctx.modelRegistry.streamSimple(m, input, options);
        // Check each response before Pi adds file lists or split-turn headings.
        const response = await stream.result();
        if (response.stopReason !== "stop" || !response.content.some(p => p.type === "text" && p.text.trim())) {
          throw new Error("Incomplete preventive summary");
        }
        return stream;
      }).then(result => {
      if (pending === controller && valid?.(ctx, ctx.sessionManager.getBranch())) ready = result;
    }).catch(() => { if (pending === controller) failed = true; }).finally(() => {
      if (pending === controller) { pending = undefined; paint(ctx); }
    });
  }
  function get(ctx: ExtensionContext, branch: SessionEntry[]) {
    const candidate = ready;
    if (!candidate || !ctx.model || !valid?.(ctx, branch)) return;
    const index = branch.findIndex(e => e.id === candidate.firstKeptEntryId);
    if (index < 0) return;
    // A very large late tool result can make an otherwise valid cut insufficient.
    const kept = branch.slice(index).reduce((n, e) => n + (e.type === "message" ? estimateTokens(e.message) : 0), 0);
    const settings = settingsFor(ctx);
    if (!settings.enabled || kept + candidate.summary.length / 3 >= ctx.model.contextWindow - settings.reserveTokens) return;
    return candidate;
  }
  return { get, reset, running: () => !!pending,
    threshold(ctx: ExtensionContext) {
      const settings = settingsFor(ctx);
      return settings.enabled && ctx.model ? ctx.model.contextWindow - settings.reserveTokens : undefined;
    },
    check(...args: Parameters<typeof check>) {
      // Speculative preparation must not break session startup or Observer settlement.
      try { check(...args); } catch { reset(); failed = true; }
    },
    status: () => pending ? "preparing" : ready ? "prepared" : failed ? "failed; traditional fallback available" : "idle" };
}
