# EVA Pi development log

Rollback point: `8d44429`. [Design and rationale](eva-pi-memory.md) · [Research](eva-pi-memory-research.md). This file tracks delivery, not a prompt loaded by Pi.

## Scope and order

| Step | Scope | Exit check | State |
| --- | --- | --- | --- |
| 0 | Snapshot all pending workspace, skill and design work | Clean tree after checkpoint | Done |
| 1 | Verify Pi 1.12 API, project layout and user boundaries | Pi 1.12 structured prompt, event bus, model registry, JSONL entries and compaction hooks inspected | Done |
| 2 | Session-local Auto / Standard / Coding / Research, footer, on-demand skills, `/review` and tool filtering | Router, review guard, six skills and footer verified with isolated CLI and TUI sessions | Done |
| 3 | Decisions, model routing, isolated workers, dependencies, progress, cancellation and parent acceptance | Isolated model contexts, dependency scheduling, model picker, todo panel and cancellation wired. Workers propose changes; the parent edits. Offline fake-provider worker loop passed. | Done |
| 4 | Incremental observations, deterministic checkpoints, branch-local recall and native fallback | Observer, native fallback, boundary checkpoint and source lookup wired. Offline branch, fallback and repeated checkpoint checks passed. | Done |
| 5 | Run small isolated fixtures and Pi smoke tests; synchronize installed files | 16 installed files compared byte-for-byte; see validation below | Done |
| 6 | Audit docs, diff and tracked files; commit after development | This log is included in the second local commit. No push. | Done |

## Shipped behavior

- [`eva-intelligence.ts`](../dotfiles/common/.pi/agent/extensions/eva-intelligence.ts) owns the commands, session policy, per-request prompt sections and tool restrictions. The [usage guide](guides/theme-system.md) describes the controls. Auto uses local intent rules, not an LLM classifier. It can miss unusual phrasing; `/context` overrides it. `/review` restricts tools, while risk detection, red/green discipline and documentation decisions are guidance for the model.
- [`workers.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/workers.ts) schedules dependencies within one plan, with independent model transcripts, not new Pi sessions. Web research uses an ephemeral Codex process. Local workers get project-rooted read tools and no shell or writer. This is not an OS sandbox. Implementation proposals go back to the parent for edits and verification. Use `/subagents off` to disable delegation and Codex web calls. `/subagents models` configures role defaults for this conversation. Worker results are temporary until accepted, corrected or released at settlement. The tool transcript remains in Pi. The decision picker is synchronous; deferred questions and direct worker writes are not enabled.
- [`memory.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/memory.ts) schedules model-backed observation after the engagement threshold. Coding and Research include visible branch-local text, tool calls/results and labelled images. Earlier skipped IDs are filled before new batches without re-observing saved sources. There is no credential or tool-name veto. Edits, invalid batches and genuinely oversized handoffs can still require traditional compaction. Pi keeps the raw tail; the previous traditional handoff is carried once, outside the new observation budget, not fed to the Observer. Manual instructions and overflow recovery always use Pi’s summarizer, routed to Sol Medium for Codex chats. There is no global index or cross-session lookup.
- [`reflection.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/reflection.ts) validates pressure-triggered background memory edits. `memory.ts` saves the active prefix on the current branch and keeps the recent raw tail. Offline regressions exercise repeated cycles, invalid and stale output, exact recall and disk-backed resume. Benchmark C now includes this step.
- [`preventive.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/preventive.ts) prepares traditional summaries in the background for Standard and as a fallback for Coding and Research. See [timing and limitations](guides/theme-system.md#background-compaction).

## Validation

- `node scripts/test-eva-pi.mjs` uses a disposable agent directory. Set `PI_NODE_MODULES` to another compatible Pi installation if necessary. It checks intent routing, safe cuts and repeated checkpoints, stale jobs, gaps, manual instructions, source retrieval, dependency release, cancellation, the question picker, and a real Pi CLI transcript and worker read loop with a fake provider. It also checks preventive summary reuse, late messages, split turns, edits, failed preparation and deterministic precedence. It does not need live API calls.
- Ran strict TypeScript checks against Pi 1.12.0, plus an isolated macOS tmux smoke test for all three footer icons, context and model menus, delegation off, reloading settings and typing. The resume test caught and fixed temporary tool restrictions leaking into the next request.
- Not measured: live Sol observation accuracy or latency, live Terra web availability, real-provider model selection and correction quality, or Linux rendering. The compaction targets are experimental. Live reflection fidelity and efficiency remain unmeasured; cross-session memory is out of scope.

## Rollback

Revert the development commit with `git revert <development-commit>` if it is still the only change after `8d44429`. Git does not restore installed copies. The initial local install saved the previous files under `~/.macbook-linux-rice-backup/macos/eva-8d44429-<timestamp>/`, relative to `~/.pi/agent/`. Restore those files and move aside the paths listed in `new-paths.txt` after checking for local edits. Do not delete saved sessions. Future installs use `./scripts/install-dotfiles.sh --pi-only`; this copies files but does not prune removed extensions. Run `/reload` to apply changed copies.

## Boundaries

- Keep the selected chat model and reasoning. No per-request classifier, unrequested delivery workflow, permanent worker sessions, global memory or automatic publication.
- Keep skill guidance separate from runtime enforcement. The parent owns shared edits, acceptance and meaningful documentation. Avoid broad checks unless needed.
- Use disposable session data and fake model output to exercise risky or costly paths. Never use private chats as model test fixtures. Report limitations instead of claiming gains from unmeasured latency or quality.
