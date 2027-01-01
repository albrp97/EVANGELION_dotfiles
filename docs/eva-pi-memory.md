# EVA Pi — orchestration, subagents and observational memory

**Architecture and design rationale.** The first implementation is in [eva-intelligence.ts](../dotfiles/common/.pi/agent/extensions/eva-intelligence.ts) and its shared modules. See the [development tracker](eva-pi-development.md) for what shipped, tested boundaries and limitations. The examples below illustrate intended interaction, not exact screenshots or benchmark claims. The [research review](eva-pi-memory-research.md) preserves evidence and local measurements.

[Controls](#session-controls) · [Three modes](#three-context-modes) · [When to test or review](#when-to-test-or-review) · [Research with gaps](#research-with-gaps) · [Footer preview](#footer-preview) · [Delegation and review](#orchestration-and-review) · [Mexico City example](#worked-example-mexico-city-apartment-website) · [UI and questions](#worker-ui-and-user-decisions) · [Implementation tracker](#implementation-tracker) · [Memory pipeline](#how-observational-mode-would-work)

## Resume here

**Optimize for correct results, fast feedback and a small active context.** The user directs the work. The selected model owns the request and normally handles it directly. Load instructions, inspect files or delegate only when doing so helps answer this request. A larger tool catalog or a longer transcript is not better context. No permanent agents, self-assigned follow-up work or arbitrary worker quotas.

**What carries over from [HarmonicCoding](https://github.com/albrp97/HarmonicCoding/tree/187b01d2905d116f6b31aac1eb260bf21485d14a):** identify behavior worth protecting, choose useful checks and respect dependencies. Do not import its skill bundle, autonomous delivery loop, change-control workflow, tickets, evidence ledger or validation gates. This design document is a reference for development, never a prompt to load on every turn.

**Two complementary mechanisms:** subagents keep exploration out of the parent conversation; observational memory (OM) prepares continuity across compactions within that conversation. Neither requires a permanent Markdown archive. Coding is the primary workload. Preserve full working context for chapter-based writing.

## Session controls

New sessions start with **`/context auto` and `/subagents auto`**. Auto is a selector, not a fourth context mode. The footer always shows the resolved mode: **Standard, Coding or Research**. Both settings are session-local and survive switching, compaction, resume and `/reload`. Never change sibling conversations.

| Command | Effect |
| --- | --- |
| `/context` | Show the picker and current resolved behavior, e.g. `Auto → Research`. |
| `/context auto` | Resolve from trusted project preference and task intent. No separate classifier call. |
| `/context standard` | Native Pi context for general conversation, writing, editing and translation. No Observer or automatic documentation. |
| `/context coding` | Track engineering decisions, constraints, implementation and verification. Automatically record durable decisions in the appropriate project docs. |
| `/context research` | Track sources, dates, units, disagreements and what was inferred or estimated. No automatic project documentation. |
| `/context status` | Explain why this mode is active, what is loaded, how much is observed, and how the next compaction will work. |
| `/review [target]` | In Coding (including Auto → Coding), request a read-only review of the current changes or a specified file, feature or diff. Optional shortcut, not a prerequisite for review. |
| `/subagents` · `/subagents status` | Show delegation state, active tasks, model, stage, elapsed time and review outcome. |
| `/subagents off` | Stop dispatching, cancel outstanding delegated work, discard late replies and let the parent finish directly where possible. Do not silently undo completed changes. |
| `/subagents auto` | Reset standing permission. Ask for one editable plan when Pi proposes delegation. A direct user instruction to use subagents enables `on` in this conversation unless limited to one request. A generic parallel request authorizes that task only. Never infer consent from historical handoffs. |
| `/subagents on` | Allow suitable independent tasks to be delegated without a plan prompt. Do not resurrect old tasks or expand permissions. |
| `/subagents models` | Set role defaults for this session. The plan picker also allows per-assignment model and reasoning overrides. |

The controls are independent: `/subagents off` does not disable OM, and `/context standard` does not prohibit a requested parallel investigation. Use both for native context and no task delegation. Make this distinction visible in status. With delegation off, do not hide a worker behind a tool name: distinguish ordinary tools from the existing model-backed `codex_web` helper and disclose when a requested search would require re-enabling delegation.

## Three context modes

**Modes select relevant guidance; they do not load a whole library.** Standard needs no dedicated skill. Coding and Research have [short workflows](#skills-by-task). Orchestration remains independent of mode. Observer instructions belong to the memory engine, not the skill catalog.

| Mode | Working context and compaction | Existing capabilities to expose when relevant |
| --- | --- | --- |
| **Standard** | No Observer, EVA compactor or Reflector. Keep original messages until native Pi compaction or manual `/compact`. A fresh session, not compaction, gives a truly clean chapter. | Conversation, file access and editing as needed. Read a relevant glossary or style guide on demand. No coding or research catalogs by default. |
| **Coding** | After the engagement threshold, observe original completed batches for decisions, constraints, failed approaches, file references and test evidence. Assemble a checkpoint from those records and a recent raw tail. Record lasting decisions automatically, even if a short task never activates OM. | Consult relevant docs. Use focused TDD for behavior changes. Broader functionality tests and dedicated review are exceptions. Update docs only when useful. |
| **Research** | Same batch and checkpoint mechanism, but preserve claims with URLs, access dates, methods, units, uncertainty and disagreements. Keep dated evidence distinct from a current fact. | Public web lookup, source comparison, citations and document or table analysis as needed. No TDD or PR-review instructions just because research uses Python. |

**On demand means Pi notices the need.** The user describes the outcome, not the workflow. The main model chooses when to inspect the repository, consult docs, use TDD, investigate a question or review a risky change. Reassess as new information appears, without a separate routing call, mandatory sequence or prompt for each step. Explicit user instructions take precedence. Show significant work in the existing progress UI rather than asking the user to trigger it.

**Load by mode, then by task.** Keep a small common prompt and the controls needed to find capabilities. Filter optional skill descriptions as well as tool schemas before the request; merely hiding a tool in the UI saves no context. Load a matching skill's full instructions only when used. Remove temporary capabilities when that request ends. A one-off lookup during a chapter need not change its memory mode. An explicit skill request can temporarily load that skill, not its entire category.

For Pi 1.12.0, use structured `before_agent_start` prompt inputs and `selectedTools` rather than rebuilding the entire prompt. Preserve required system and project rules, and intersect with the user's permissions. A mode never authorizes private `/browser`, desktop access or external actions. Mode changes take effect at a safe request boundary, not mid-tool-call. Stop obsolete observation jobs and reject stale callbacks. Existing messages and saved history are not erased; do not reclassify old chapters as code or retroactively write documentation.

### Skills by task

The repository contains six Pi skills. The router selects short instructions at request start and provides paths for deeper guidance when the need emerges later. The two main workflows adapt [Multica’s Karpathy guidelines](https://github.com/multica-ai/andrej-karpathy-skills/blob/main/skills/karpathy-guidelines/SKILL.md): resolve uncertainty, minimize scope, and verify a concrete outcome. In EVA, first consult evidence already available rather than turning uncertainty into an immediate user question. Research applies those principles to claims, not code.

| Workflow | When to use it | Required outcome |
| --- | --- | --- |
| [Coding](../dotfiles/common/.pi/agent/skills/eva-coding/SKILL.md) | Software changes or debugging | Identify the intended change and nearby behavior to preserve. Keep the diff focused. |
| [Project docs](../dotfiles/common/.pi/agent/skills/eva-project-docs/SKILL.md) | A prior decision matters or guidance needs updating | Recover the rationale or update it once. A trivial edit needs neither a docs survey nor the full skill. |
| [TDD](../dotfiles/common/.pi/agent/skills/eva-tdd/SKILL.md) | Before a behavior change, including a bug fix | Reproduce the failure, fix it, rerun the focused check. No automatic broad suite. |
| [Review](../dotfiles/common/.pi/agent/skills/eva-review/SKILL.md) | Pi identifies a risk worth inspecting, or the user requests it in plain language or via `/review` | Read-only, focused findings. No routine reviewer, separate churn skill or automatic repairs. |
| [Research](../dotfiles/common/.pi/agent/skills/eva-research/SKILL.md) | Investigations and comparisons | Use direct sources, reasoning and qualified estimates. Explain uncertainty where it matters. |
| [Orchestration](../dotfiles/common/.pi/agent/skills/eva-orchestrate/SKILL.md) | Explicit or AI-proposed delegation | Dispatch independent work, check results, correct specific gaps and integrate. |

Pi's ordinary installer copies these files. The router removes the six redundant catalog entries, injects matching installed instructions and leaves unrelated user skills alone. The four supporting skills opt out of generic discovery. Tests, documentation judgment and autonomous review selection are model guidance, not forced actions. `/review` additionally restricts the available tools.

### When to test or review

**Pi initiates repository discovery.** For “add password reset”, locate the existing authentication flow, token conventions and relevant tests without asking the user where to look. For a known file, reuse the current context and read just what is missing. Widen the search only for an unresolved dependency or decision. A Scout is useful for unfamiliar, dispersed code, not for a known file. No startup scan, generated repository map, permanent index or repeated discovery after every edit.

**Protect behavior, not paperwork.** For a behavior change, identify what should change and what could plausibly break. Fold that into focused tests or the existing todo, not a separate checklist. For example, animating the sidebar must not shift names or clear unread status when the highlight moves.

| Situation | Default response |
| --- | --- |
| Typo, wording or cosmetic value | Inspect the diff or use a cheap relevant check. Stop. |
| Local behavior change | Use focused red → green TDD and cover the relevant regression. Reuse an existing test if it already demonstrates the failure. |
| Defect that only occurs across a boundary | If a focused check cannot answer the question, exercise just that path, e.g. switching sessions in an isolated tmux workspace. Explain the reason briefly. |
| Expensive, broad or end-to-end run | Run when requested. If genuinely needed and costly, explain the remaining risk and ask once before starting. Otherwise skip it without a prompt. Do not run a 20-minute suite after each edit. |

Respect explicit test preferences and binding project requirements. If a necessary check is deferred, say what remains unverified. **Completion already belongs to the normal instructions, tests and tool history.** Report material outcomes and gaps once. No new evidence skill, score, status panel, duplicate log or mandatory final report.

**Two ways to start the same read-only Review:**

- **Pi initiates it** when a focused second look could catch a consequential problem that routine checks might miss. For password reset, inspect token reuse and expiration; for a session-switching change, check for races that could lose a draft. Show the reason as a short progress item, not an approval prompt. Skip dedicated Review for routine edits. Reading a diff or accepting a worker result does not itself trigger the skill.
- **The user requests it** in plain language or via `/review` in Coding, even for a small change. With no target, inspect the current staged and unstaged changes. If there are none, say so rather than silently reviewing the whole repository. An explicit target such as `/review src/auth` narrows the scope.

The main agent can review directly, including with `/subagents off`. Consult focused Git history only if it helps explain a specific risk. No churn score, analyzer installation or routine history scan. Report actionable findings with locations and impact. A review request alone never authorizes fixes, costly tests or another worker. During an implementation request the parent can correct issues within the original scope. Existing delegation and expensive-test rules still apply.

### Research with gaps

Prefer direct evidence, but do not require a source that states the exact conclusion. If a source is missing, try another angle, compare related observations, derive a value or give a range with its assumptions. Explain the basis briefly and distinguish **reported fact, calculation, inference and unknown** in natural language, not a mandatory evidence table. Stop when further searching is unlikely to change the answer.

For example, comparable dated listings can support an estimated neighborhood price range, not a confirmed quote for specific dates. If the user needs an exact figure, mark that figure unconfirmed and still answer the parts that can be supported. Carry the qualification and source references through worker summaries and compaction; an estimate must not become a fact on resume.

### Footer preview

**Selected icons: ○ Standard (`U+25CB`),  Coding (`U+F120`, Nerd Font terminal), ✦ Research (`U+2726`).** These are C, B and E respectively in the [original comparison](eva-pi-context-icons.png). The names on the left are a legend only. Show full names in `/context` and status; Auto has no icon of its own. Check glyphs and cell widths in Ghostty/tmux on both platforms. If unsupported, use `Std`, `Code`, `Res`.

![Selected EVA footer: idle circle, terminal with the Observer active, star with checkpoint assembly active](eva-pi-context-footer.svg)

These are three snapshots of the same footer segment, not three simultaneous rows. Insert the resolved icon between the working directory and context in [`eva-01.ts`](../dotfiles/common/.pi/agent/extensions/eva-01.ts). Keep the existing ` · ` separators, green context usage and remaining quota, and orange throughput. Use the same green (`success`) for the mode and operation as for context and quota. Leave two spaces between the icons so the Nerd Font terminal’s overhang does not obscure the operation. Do not add a second progress bar or label the quota as memory. Missing quota windows stay hidden.

- **Icon or name alone** means idle. Coding and Research can be waiting for enough history or already caught up; neither implies a continuous background call. Standard never shows Observer activity.
- **`↻`** means a batch is being observed. **`◇`** means background reflection. **`≡`** means assembling a deterministic checkpoint. **`…`** means native Pi is summarizing (including fallback). Use one static green glyph only while active, with compaction taking precedence. When idle, remove the operation glyph and its spacing so only the mode remains between separators. No animation, banner or extra row. On narrow terminals shorten the names to `Std`, `Code`, `Res` before wrapping.
- **`/context`** explains the policies before selection: `Standard — native Pi`, `Coding — observe decisions + document`, `Research — observe evidence`. **`/context status`** expands the current state without putting internals in the footer. For example: `Auto → Coding · Observer: caught up · Compaction: prepared · Decisions: 1 recorded`. Show actual coverage, next threshold, fallback reason if applicable, active skills/tools and delegation setting. Do not show guessed percentages.

## Orchestration and review

**The orchestrator owns what must be achieved; workers own how to achieve it.** Keep one visible `pi-todo` checklist of deliverables, dependencies and verification. Each worker may create a private checklist for a complex assignment. Do not mirror its microsteps into the parent checklist. The parent prescribes steps only when order, shared inputs, a reproducible procedure or safety requires it.

### Small, on-demand orchestrator skill

The orchestration skill coordinates work rather than supplying domain guidance. Worker roles are assignments with a model and a brief, not additional skills. Use the existing tool and authorization boundaries; do not introduce a worker permission matrix, picker column or per-worker approval. Skip the skill for work done entirely by the main agent. In Auto, respect the delegation decision before dispatching; the skill does not grant permission to spawn workers.

Keep only a short routing hint always present. Load the following policy once for a delegated request, not the full design document, role catalog or entire conversation. The extension, not prompt text, enforces permissions, cancellation, session isolation and job ownership.

> Derive the deliverable, exclusions and observable success criteria from the user's request. Separate independent work from dependencies. Give each worker a self-contained assignment, required evidence and output format. Work on independent parts yourself. Review every return against the criteria. Correct specific gaps, report unavailable evidence honestly, integrate and verify the result, then stop. Ask the user only for decisions that materially change the outcome or require new authority.

### Model routing

| Role | Proposed default | Responsibility |
| --- | --- | --- |
| Orchestrator | User's selected model, e.g. GPT-6.3 Astra | Interpret intent, select criteria, delegate, resolve conflicts, build and verify the final result. |
| Scout | GPT-6.2 Sol · medium | Read-only codebase exploration. Return paths, symbols, dependencies, relevant lines and risks. |
| Researcher | GPT-6.1 Terra · medium | Public search, source reading and authorized isolated page inspection. Return evidence, not a generic essay. |
| Document analyst | GPT-6.2 Sol · medium | Read large documents, tables and papers; preserve page references, assumptions and contradictory findings. |
| Reviewer / implementation worker | Research: Sol Medium. Otherwise inherit the conversation model and reasoning, minimum medium, unless overridden | Independent inspection or a proposed patch. The parent owns all actual edits. |
| Observer / Reflector | GPT-6.2 Sol · medium or higher | Share the configured Observer route. Extract from new material; reflect only under active note pressure. |

**Medium is the floor for EVA-assigned model calls**, not a ceiling. Raise effort for difficult reasoning or verification. Do not silently downgrade if a model is unavailable, or alter the user's main chat settings. Use a permitted equivalent meeting the floor or keep the work with the parent and report the limitation. Deterministic assembly and local lookup require no model. Standard mode retains Pi's native behavior.

[`eva-codex-web.ts`](../dotfiles/common/.pi/agent/extensions/eva-codex-web.ts) uses the configured Researcher route directly. A web worker runs one isolated Codex CLI request, not an extra nested model. Record Codex `turn.completed` usage once per turn (cached input and reasoning are subsets, not additions). Unreported token counts are unknown. Worker elapsed time excludes queueing and parent review. Keep public search separate from signed-in `/browser` authorization. Do not give workers the parent's private browser session or broad shell permissions by default.

### Dispatch contract and lifecycle

- **Plan choice:** in `/subagents auto`, if Pi proposes parallel work, show assignments, models and reasoning once. Offer **Accept**, **Change models or effort**, **Edit assignments**, **Continue solo** and **Other…**. Do not ask again for each worker. Explicit parallel requests already establish intent. A declined plan means the parent works alone on this request.
- **Before launch:** identify the goal, dependencies and what would count as done. Keep small or tightly coupled tasks with the parent. Start independent work as soon as its inputs are available; do not wait for unrelated workers. For example, settle a shared API contract before splitting frontend and backend. No fixed fan-out, retry count or blanket worker deadline; respect real resource constraints.
- **Worker brief:** task ID, objective, essential inputs, exclusions, ownership and expected result. Include a shared format only when it aids integration. Give only the necessary excerpts, not a fork of the entire chat. Parallel writers must own disjoint changes; the orchestrator integrates shared files. Workers request further decomposition from the parent rather than recursively spawning copies of themselves.
- **Overlap:** Research defaults to background dispatch. Assign each shortlisted option one comparable brief; move genuinely shared datasets or methods to a specialist without duplicating that work. The original parent can continue calculating and verifying in parallel. Use `collect:[ids]` for the dependencies needed next, not polling. Uncollected evidence gets one delivery at the final turn boundary, not a new conversation. Use `background:false` for a blocking dependency.
- **During work:** keep tasks tied to the initiating request and branch. Switching panes does not stop work. Cancel propagates to descendants. Reload must drain or cancel safely; quit must not leave jobs alive. Ignore stale or duplicate results. A stalled worker reports a blocker instead of waiting indefinitely. No timers that create new tasks after completion.
- **Return:** send the result, useful references and any material assumptions or gaps. Leave raw logs and private todos out of the main prompt. The parent checks the result before integrating it; this does not automatically invoke Review, a reviewer or a test suite.

| Review outcome | Orchestrator action |
| --- | --- |
| Meets scope and checks | Accept, mark the milestone complete and integrate. |
| Minor, obvious defect | Fix locally, verify, then accept. |
| Missing required work or factual error with a viable fix | Return the failed criterion, evidence, and exact correction to the same worker or a better-suited replacement. Recheck the correction, not the entire task. |
| Missing direct source or conflicting findings | Try an alternative, compare assumptions or derive a qualified estimate. Accept a useful inference when it answers the question. Leave only genuinely unknowable details unresolved. |
| Missing decision or authority only the user can supply | Ask once, pause only dependent work, and proceed with safe independent work. |

Every retry must name a concrete unmet criterion **and a changed approach likely to make progress**. Stop when the deliverable is verified, further work cannot change the result, or the user cancels. Return partial results explicitly when mandatory criteria remain unmet. Subjective polish alone is not a reason to run indefinitely.

## Worked example: Mexico City apartment website

> Research the top three neighborhoods of Mexico City with apartments and make a website for it with photos.

1. **Astra sets the common basis.** Define the audience and ranking criteria, e.g. apartment choice, walkability, transit and value. Select three candidates from a broader comparison, rather than assuming three names are objectively best. Use the same price basis, currency, dates and guests across workers. If dates are unknown, distinguish example listings from live availability. Ask only if the missing detail blocks the intended result.
2. **Fan out the same brief.** With an illustrative shortlist of Roma Norte, Condesa and Escandón, instantiate the template below three times. Only `neighborhood` changes. Three workers follow from the three requested results, **not** a system limit. Astra can build the shared responsive layout while research runs. Researchers return data; they do not edit the same site files.

```text
Role: Terra researcher · medium     Input: {neighborhood} + shared brief
Scope: Research only the assigned area. No booking, login or publication.
Return: name, fit, tradeoffs, transport, apartment examples with source URLs,
        price basis and checked date, photo candidates with source, usage rights,
        credit and alt text, unresolved gaps and sources checked.
Success: comparable fields, supported claims, working references and usable
         images. Flag unknowns explicitly. Never infer availability or rights.
```

3. **Review and repair.** A listing missing its URL is a targeted correction. If the requested dates are unavailable, compare similar dated listings and label any resulting range as an estimate rather than a live price. Reject photos without usable rights; find a permissible substitute or mark the missing asset. Compare the three records for consistent units and duplicate listings.
4. **Integrate and stop.** Astra checks coverage, credits and links. For this new site, a focused mobile and desktop preview can catch layout failures that a data check cannot. Do not repeat the whole exercise after a caption edit. Report assumptions, tests and remaining gaps. Making the website does not imply deploying it, booking an apartment or contacting a host.

## Worker UI and user decisions

Combine the existing bottom-right checklist with the screenshot's indented role/model/activity rows. Keep tmux for conversation isolation, **not** automatic visible splits for workers. Use a single compact surface: attach workers to their parent milestone and fold inactive rows. When space is tight, show a count and current action instead of covering the editor. Only show it while work is active or expanded.

```text
╭─ Website · 1/3 areas accepted ────────────╮
│ ✓ Select neighborhoods                    │
│ ◐ Gather evidence                         │
│   ✓ Roma Norte · Terra · accepted         │
│   ↻ Condesa    · Terra · check credit     │
│   ◐ Escandón   · Terra · reading listings │
│ ◐ Build layout · Astra                    │
│ ○ Verify site                             │
╰───────────────────────────────────────────╯

▾ Research · Condesa · correction requested
  ↻ researcher (Terra · medium) — 5 tools · 32s
    ✓ Search apartment listings
    ✓ Check price basis
    ◐ Verify photo license
    Review: source supplied, reuse rights missing
    18K input · 920 output · cache/usage if available
```

Use the existing **Show details** interaction or click a row to expand the tool trail, returned evidence and review reason. Show observed actions, not hidden reasoning. Distinguish running, awaiting review, correcting, blocked, accepted and cancelled with labels and icons, not color alone. Derive counts from accepted criteria, not exits. Collapse completed work into a single transcript row. Avoid child sessions in the sidebar, focus changes, routine notifications or interruption of typing. Only the parent's final response gets the usual completion notification.

**Decision picker:** auto-proceed with routine, reversible work implied by the prompt. Never ask whether to read, search or run ordinary local tests within scope. The one editable delegation plan in Auto is not a per-tool permission prompt. Workers ask the orchestrator first. If a preference materially changes the deliverable or an action needs additional authorization, the parent presents one concise question with a recommended choice, alternatives and a final editable **Other…** row.

```text
◆ Which kind of apartments should the site compare?
  › Short stays — nightly totals (recommended for this trip)
    Long-term rentals — monthly rent
    Both — separate views and price units
    Other…  [type a custom answer]
```

Arrows, numbers or click select; Enter submits; Space toggles multi-select when appropriate; Esc backs out or cancels, never grants consent. Return the answer as a tool result without requiring a fresh prompt. A blocking picker waits for input; already-running independent workers may continue. For deferrable questions, show a quiet pending marker and apply the answer at a safe boundary without stealing draft focus. Never interpret silence as approval.

### Connection to observational memory

Workers keep their exploration isolated. The parent keeps the scope, criteria, evidence links, corrections, user decisions, unresolved blockers and verified final state. The Observer records those events from the current branch, **not** every child trace. A rejected candidate is not an accepted fact. Preserve active task IDs and pending decisions through compaction so a checkpoint cannot relaunch completed work. Store enough provenance in the parent to verify accepted claims after temporary workers exit.

### Subagent implementation references

- [Simple Pi Subagents](https://youtu.be/KRVYUkM16hE?t=2) and the [original extension](https://github.com/amosblomqvist/pi-subagents/tree/1f541897588b995144f0bb8e71a335d1c85b1e62): isolated processes, explicit role briefs and expandable activity. Do not copy its fixed concurrency defaults.
- [Interactive demo](https://youtu.be/iKwPaB5TUdI?t=72) and [interactive subagents](https://github.com/amosblomqvist/pi-interactive-subagents/tree/c3e8b53c0754ae5ccc19fdab5a7481ec039bc2f7): borrow steering and parent clarification, not constant pane splitting, indefinitely parked children or auto-resume after the request ends.
- [Question picker](https://github.com/amosblomqvist/pi-config/blob/f82da563ab05d66729492d64c7ed4e96db3663f3/extensions/ask-user-question.ts): borrow selectable options and editable Other. The original picker blocks; deferred decisions are a separate EVA feature.

## What the video and current repositories changed

[Pi Setup After 6 Months of Use — Eero Alvar, 9:20–14:11](https://youtu.be/iKwPaB5TUdI?t=560) prompted this revision. The full caption track was unavailable; the implementation details below come from inspecting the public code, not inferring them from the video excerpts.

- The author's [pi-config memory folder](https://github.com/amosblomqvist/pi-config/tree/f82da563ab05d66729492d64c7ed4e96db3663f3/extensions/observational-memory) points to [amosblomqvist/pi-observational-memory](https://github.com/amosblomqvist/pi-observational-memory/tree/78a1efcfdd46332253fb289724f05b26dfc7769e). The newer [LearnHarness](https://github.com/amosblomqvist/learnharness/blob/main/docs/compaction-accounting.md) is a separate educational harness, not a successor Pi config. Its compaction still incorporates a prior summary.
- The original extension is **off per session** until `/om on`. Its [Observer](https://github.com/amosblomqvist/pi-observational-memory/blob/78a1efcfdd46332253fb289724f05b26dfc7769e/agent/observer/prompt.ts) records atomic, dated observations. Its [compaction hook](https://github.com/amosblomqvist/pi-observational-memory/blob/78a1efcfdd46332253fb289724f05b26dfc7769e/src/hooks/compaction-hook.ts) chooses a safe chunk boundary, waits for relevant workers if needed, and renders prepared records without a new model call. Model-free assembly is not necessarily instant or lossless.
- The [code defaults](https://github.com/amosblomqvist/pi-observational-memory/blob/78a1efcfdd46332253fb289724f05b26dfc7769e/src/config.ts), unlike the README example, use 10K chunks, 150K compaction, 20K raw tail, 15K observation threshold draining toward 10K, up to four observers, and OpenRouter GLM-5.3 low/medium workers. These are **not** EVA defaults.
- Its Consolidator writes `.memory/<sessionId>/` topic files, `INDEX.md` and `JOURNEY.md`. These files follow the session, not `/tree` rollback. It also records worker sessions. Do not copy those defaults: they add storage, potential sidebar clutter and another lossy rewrite. Its compaction hook does not consume custom `/compact` instructions. Preserve those in EVA.
- Borrow delayed engagement and window-aware budgets from the community [Boosted fork](https://github.com/vreicken/pi-observational-memory-boosted), not its default-on policy. Borrow source-backed recall from [elpapi42's independent V3 implementation](https://github.com/elpapi42/pi-observational-memory). These similarly named projects are distinct. None was run or validated against our Pi installation.

### Evidence that changed the plan

- **Waiting:** [CompactionBench](eva-pi-memory-research.md#1-waiting-for-compaction-progressive-summaries-look-promising) reported 27.82 vs 29.89 minutes for asynchronous vs blocking progressive summaries, at higher cost. That's whole-task time in another harness, not a Pi speedup estimate.
- **Context growth:** in [one local compaction](eva-pi-memory-research.md#what-happened-in-one-eva-session), `bash` and `read` accounted for 94.9% of tool-result characters, not 94.9% of all tokens. Pi already shortens results for the summary request. Smaller first responses may delay the next compaction without making the summary call faster.
- **Sharing:** [SWE-ContextBench](eva-pi-memory-research.md#4-sharing-past-work-selection-matters-more-than-simply-having-memory) reported 34.34% solved with a known relevant summary, 26.26% without prior context and 22.22% with agent-selected summaries. Relevance matters; returning nothing is sometimes better.
- **OM:** [conversational recall results](eva-pi-memory-research.md#what-worked-for-memory-across-conversations) are promising but do not establish better coding outcomes. No matched test ranks OM, stock Pi and the proposed EVA design.

## Implementation tracker

The [development log](eva-pi-development.md) tracks implementation and verified results. Run `node scripts/test-eva-pi.mjs` for offline regression checks. The checklist below is the broader validation backlog; it includes real-model experiments not covered by the offline suite. These are development checks for EVA, not steps for ordinary user requests. Run only the example relevant to the behavior being changed, outside the user's conversation. Prefer an existing test or small fixture. No permanent evaluator, background model, new evaluation framework or scenario text in the live prompt. Stop when the simplest option meets the goals.

- [ ] **1. Controls and decisions.** Test both Auto defaults, session overrides, plan acceptance or rejection, model edits, cancellation, an editable Other row and no routine permission prompts. Verify draft preservation and independent panes.
- [ ] **2. Isolated delegation.** Pilot Sol scouting and document analysis, Terra parallel public research and a shared progress panel. Compare serial vs parallel time to a verified deliverable on the same fixtures, not just worker completion time.
- [ ] **3. Worker integration.** Check that a dependent worker waits only for its inputs. In the website case, accept a justified price estimate without inferring photo rights. Test targeted corrections, no-progress termination, `/subagents off`, quit and late results.
- [ ] **4. Context selection.** A manuscript in Git stays native; research using Python does not become coding solely because of tool use. Verify no OM calls on short or Standard sessions, even when task delegation is enabled. Inspect actual prompt/tool lists: no TDD or PR review in a chapter, no stale schemas after switching. A cosmetic edit should trigger no dedicated Review, Scout or broad test run. A local bug fix should go red then green without breaking a protected behavior. “Add password reset” should trigger focused discovery and a token-risk review without a command or extra worker. `/review` should work with delegation off and leave files untouched. Reopen the project in a clean session: find the decision without asking or duplicating it, detect stale guidance, and leave docs unchanged for a routine fix. Check footer states, narrow widths and unavailable quotas.
- [ ] **5. Observe and recover.** Measure stock Pi, then shadow an isolated coding session. Compare repeated native compactions against deterministic checkpoints; test incomplete coverage, split turns, manual instructions, pending reviews, exact source lookup and fallback. Keep raw history usable without the extension.
- [ ] **6. Documentation and optional features.** Test that Coding records a durable decision once, updates a reversal in place, and leaves no diff on replay. Confirm Standard, Research and read-only tasks never write automatic project docs. Add deferred questions or write-capable workers only as needed and after isolation tests.

**Evaluation:** check the result, unnecessary context, time and interruptions. A regression case should catch an actual mistake, not merely confirm wording in a skill. Reserve the [optional benchmark protocol](eva-pi-memory-research.md#how-to-find-the-winner-on-our-workload) for decisions that need comparative data. Never trade away privacy, original history or tool-call integrity.

## Environment to preserve

- Pi 1.12.0, EVA-01, macOS and Linux, Ghostty, Fish `pi` → [private tmux launcher](../dotfiles/common/.local/bin/eva-pi). Each parallel conversation is a separate Pi process, not just another tab in one agent. Switching must leave others running. See [workspace behavior](guides/theme-system.md).
- Relevant extension code: [`eva-sessions.ts`](../dotfiles/common/.pi/agent/extensions/eva-sessions.ts), [`eva-01.ts`](../dotfiles/common/.pi/agent/extensions/eva-01.ts), [`workspace-control.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/workspace-control.ts). Repository sources install as copies under `~/.pi/agent/extensions/`. Recheck the installed version and [installer](../scripts/install-dotfiles.sh) before editing. Avoid patching managed Pi core.
- `/reload` reaches the workspace, `/quit` preserves saved sessions, trash is recoverable, drafts/typing must survive. Background workers must not create visible answers, notifications, unread indicators, activity reordering or terminal banners. Only actual assistant answers do that.
- A session may be about a repository, travel, personal browsing or unrelated research even when started in the **same directory**. `/search` can use isolated headless Chrome; `/browser` authorizes a task in signed-in Chrome. Zen is the default link opener. Neither web content nor private account data should become durable instructions.

## Native baseline and the earlier reasoning proposal

**EVA override:** Codex chats use GPT-6.2 Sol Medium for traditional compaction, including Standard, custom instructions, overflow and insufficient coverage. The hook passes Pi’s preparation to `compact()` and keeps the selected chat model unchanged. If Sol is unavailable or fails, warn and use stock Pi routing. Other providers stay on their original route. A ready deterministic checkpoint needs no model. The baseline below describes Pi without this override.

### Preventive traditional compaction

[`preventive.ts`](../dotfiles/common/.pi/agent/extensions/eva-shared/preventive.ts) prepares one in-memory candidate per active branch, not a worker session. Standard starts at 85% of Pi’s automatic trigger, **not** 85% of the window. Coding and Research start checking one observation batch before their checkpoint target or at the Standard preparation threshold, whichever comes first. They skip work when a checkpoint is available and normally let a healthy Observer finish first. A gap, failure, insufficient coverage or approaching 90% of Pi’s trigger with a lagging Observer can justify preparation. This can spend Sol tokens even if the session ends before the summary is used.

Use Pi’s edited session projection, prior summary, model-specific retention settings and safe cut points. Use the same content policy as foreground compaction: neither tool names nor credential-like text block preparation. Never write a speculative compaction to history. Before use, verify the session, model, original branch ancestor, absence of newer edits or checkpoints, and remaining tail size. Keep the **original** retained entry ID so later messages survive. Changing mode, navigating the tree, reloading or aborting invalidates the candidate. At settlement, never wait: prefer deterministic assembly, then a valid prepared summary, otherwise continue raw. Standard keeps its normal Pi trigger. At an actual compaction request, use the same precedence except that custom instructions and overflow require fresh traditional handling. This reduces waits but cannot eliminate emergency pauses.

### Stock Pi behavior

Checked against the installed 1.12.0 `docs/compaction.md`, `docs/settings.md`, `dist/core/agent-session.js` and `dist/core/compaction/compaction.js` (under Pi's `@earendil-works/pi-coding-agent` release directory). [Upstream reference](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/compaction.md) can change.

- Default automatic trigger: estimated context exceeds `contextWindow - 16,384`. Manual `/compact [instructions]` is also available. Both normally use the selected model and thinking level when supported; virtual models may route. `compaction.modelOverrides` adjusts token budgets, **not** the summarizer or reasoning level.
- Pi keeps roughly 20,000 recent tokens verbatim at safe boundaries, never separating tool results from their calls. Older messages and any prior summary feed a structured summary: goal, constraints, progress, decisions, next steps, critical context, files read/modified. Splitting a long turn may require two sequential summary calls. The raw session stays on disk; the model sees the summary plus retained messages. Summaries can lose details over successive rewrites.
- One prior project compaction on Astra High recorded 256,439 tokens before, 143,257 summary input tokens including cache reads and 2,043 output tokens. **One example, not latency evidence.** The installed model catalog listed GPT-6.2 Sol at 500K context and GPT-6.3 Astra at 272K. A fixed smaller-window summarizer may not fit the source. Recheck with `pi --list-models` before choosing workers.
- Original low-complexity proposal: keep the current model, cap only manual/automatic compaction at **medium**, never raise a lower setting, compare low, leave chat reasoning unchanged. Keep native prompts, file tracking, cut boundaries, usage reporting and failure recovery. A custom `session_before_compact` handler or a vetted extension would be needed. No controlled Sol vs Astra compaction benchmark was found. [Pi discussion](https://github.com/earendil-works/pi/issues/7553) · [OpenAI reasoning guide](https://developers.openai.com/api/docs/guides/reasoning).

## Choosing a mode without overengineering

| Work | Proposed behavior |
| --- | --- |
| Custom, software development, long debugging or refactors | Auto → coding when the task is clear. Preserve constraints, rationale, identifiers, rejected fixes, verified tests and next actions. |
| Writer, Editor, Translator | Standard. Use the full available window, manuscript, glossary and style guides. No automatic observations or lasting chapter notes. |
| Travel or extended research | Auto → research for sustained investigation. Preserve source URLs, dates, exact values and units, evidence vs hypotheses, disagreements and expiry. A recorded price is not a live quote. |
| MasterIA or mixed work | Standard for explanations, exercises and quizzes; Research for comparing sources; Coding for implementing software. Choose by objective, not folder. |
| CV, short requests, casual discussion | Standard. No background observer by default. |

**Selection order:** explicit session choice → trusted project preference → high-confidence local inference → standard. Show the resolved mode; keep it stable during the request. Explicit overrides last until changed. A project can suggest `{"evaContext":{"mode":"coding"}}` in `.pi/settings.json`; untrusted project settings cannot grant permission to send content to a worker. Consider manifests, tests, project instructions, initial task and session name together. Do not classify on Git, file extensions or tool counts alone. Do not spend a model call classifying each turn or backfill unrelated private history. For a mixed project, choose by the user's current objective. A research task can include building a site without changing every worker's memory policy.

**Chapter boundaries:** `/compact The chapter is finished. Keep only the instructions needed for the next chapter.` focuses native summarization but still retains recent messages. Start a new session for a genuinely clean chapter. The manuscript, not inferred observations, determines canon. Suggestions and discarded ideas are not approved changes.

## How observational mode would work

```text
Original completed messages → background Observer → branch-local observations
                                                          ↓
At compaction: selected observations + recent raw messages → next working context
                                                          ↘ exact source lookup on demand
```

1. **Observe, without changing the live prompt.** Once the engagement threshold is reached, fill missing source IDs in older batches first, then process only new completed batches. Validate the IDs against the current branch; do not re-observe completed sources. A turn boundary checks progress; it does not cause a model call by itself. Treat source text as data. Distinguish user statements from questions, proposed work from completed work, and tests run from tests merely planned. Skip routine noise. Preserve unusual wording and exact identifiers where needed.
2. **Record evidence once.** Append structured observations to the existing Pi session JSONL via extension entries. Keep session, branch, covered source range, source IDs, time, status and supersession links. Track successful zero-observation batches separately from failures. Order by source, not worker completion time. Corrections can name one earlier observation by its 1-based position in the same batch, not an entire multi-finding tool result. Legacy source references retire a finding only when unambiguous. After a traditional cut, reuse only complete validated batches whose sources all remain in the raw tail; newer observations take precedence over overlapping old batches. Coverage includes reused work, but Observer I/O counts usage since the traditional cut. Never use a previous compaction summary as a replacement for raw evidence.
3. **Reflect in the background.** Once the closed, observed prefix outside the raw tail reaches 80% of the observation allowance, the Observer worker switches to reflection. The model sees source-linked notes, up to 4,000 characters of the latest user objective and up to 12,000 characters of recent text for relevance. This is not an extra model call per batch or compaction. A large backlog is processed in bounded slices. The model proposes archives, merges and evidence-backed retirements by index. Only lower-priority records may be archived directly; completion requires later evidence. Unchanged text is copied, source IDs are derived locally, and a valid `eva.reflection.v1` snapshot must fit half the allowance. Original records remain in Pi JSONL for recall. Resume uses the latest valid snapshot plus subsequent evidence, not the accumulated observation text. A traditional cut starts a new baseline. Disk history and branch validation still grow with the session.
4. **Compact deterministically.** At a safe boundary, render the prepared notes without a new LLM rewrite. Never silently trim an over-budget prefix to force a checkpoint. Carry the last traditional handoff once, outside the new observation budget. Check the combined handoff and retained tail against the compaction target. Retain the recent messages unchanged; never split a tool call from its results or represent the same slice twice. Do not continuously evict observed messages between checkpoints. Preparation alone should not disturb the prompt cache.
5. **Protect gaps and user intent.** Only remove a contiguous, successfully covered prefix from active context. Keep unfinished or failed ranges raw. If that will not fit, delegate to native Pi instead of waiting indefinitely or dropping a gap. Honor `/compact <instructions>` by using native handling unless the extension can implement the request. Reject stale results after a switch, fork, edit or cancellation. Never synthesize a user request just to resume work.
6. **Recall exact evidence.** Retrieve bounded excerpts by source ID or local keyword search on the current branch. Re-read current files before relying on old code. Never rerun a side-effecting command to recover its output. Structural checks cannot guarantee semantic accuracy. A rejected reflection leaves prior evidence intact; use the existing checkpoint if it still fits, otherwise the prepared or traditional fallback.

Illustrative observation, not a required schema:

```json
{
  "id": "notice-02",
  "type": "decision",
  "content": "Remove the terminal notification banner; keep native notifications.",
  "reason": "The banner interrupts typing.",
  "sources": ["a182f31b", "b732cf04"],
  "status": "active",
  "supersedes": "notice-01"
}
```

Example: “Replace the terminal notification banner with native Pi notifications; unread names stay green until opened” supersedes the earlier banner design. “Zen opens links” does **not** supersede “use Chrome for automation.” A travel price belongs to its dated session, not permanent preferences.

[Mastra framework docs](https://mastra.ai/docs/memory/observational-memory) describe thread-scoped observations, asynchronous buffering, optional original-message recall and reflection. Their shared resource-level observation mode is deprecated. The framework defaults documented during the discussion (30K message threshold, 40K observation threshold, buffering around 20% of the former) are **not** Pi defaults. Mastra's [LongMemEval results](https://mastra.ai/research/observational-memory) and cache-hit claims concern its own configurations, not EVA coding runs.

### Selective observation — decided, not yet implemented

**Reduce the text sent to the Observer, not the conversation available to the main model.** Keep eligible user messages and final answers in full. Do not limit memory to those two sources: a failed approach, test result or conflicting source may appear only in intermediate work. Today the Observer reads full eligible tool output; Pi’s traditional summarizer already truncates individual tool results to 2,000 characters.

Apply a local, deterministic filter before sending a batch to Sol Medium. Use tool metadata, exact matches and bounded excerpts; leave semantic judgments to Sol. Do not add a filtering model call. When a rule cannot safely distinguish evidence from noise, keep the eligible content rather than guessing.

| Mode | What to preserve | What to reduce |
|---|---|---|
| Coding | File paths and excerpts, changed symbols and meaningful edits, test commands and outcomes, failure diagnostics, rejected approaches and worker findings. | Deduplicate unchanged reads, shorten verbose command output and omit routine todo updates. Do not treat the same path as proof of unchanged content. |
| Research | Findings linked to URLs and citations, exact values, units, dates, methods, conflicting evidence and qualifications. | Reduce search listings and page dumps to evidence-bearing excerpts. Omit routine navigation and deduplicate identical material without merging distinct sources or revisions. |
| Standard | Keep traditional compaction, prioritizing user messages and assistant replies, particularly original prose. | No Observer or new filtering of manuscript text. |

Keep original JSONL entries, the live prompt and the recent raw tail unchanged. Preserve source IDs and tool-call/result boundaries, including references for shortened or deduplicated entries. Distinguish intentional shortening from missing or failed coverage; never cut across an unobserved entry. Use `eva_recall` for eligible originals on the current branch. Continue sizing engagement, batches and compaction from **unfiltered** context and source sizes, not the smaller Observer payload.

**Evidence and validation.** In one Coding sample of 327 observed entries, tool results accounted for 291,001 of 419,682 characters (69.3%); `bash` and `read` alone accounted for 66.8% of all characters. Reducing tool-result text by 80% with everything else unchanged would cut total text by about 55%. This is an illustration, not measured token savings or a reduction target. Compare filtered and unfiltered runs on matched Coding and Research fixtures for actual input tokens, catch-up time, retained decisions and diagnostics, citation fidelity and exact recall. Verify Standard prose and branch isolation remain unaffected.

## Working memory versus project documentation

Working observations stay inside the existing Pi session. **No automatic `.memory/` directory, per-session Markdown, duplicate transcript, SQLite database, embeddings or shared knowledge graph in the first version.** Local storage does not make model inference local. The configured Observer can receive all visible transcript text, including browser/desktop results and credential-like values, plus screenshots as labelled images. Content heuristics previously blocked entire checkpoints and their backup on ordinary source code. Tool access itself remains separately authorized.

**Read before asking.** In a fresh conversation, search the project index and matching sections by feature, symbol or error. Compare the documented reason with current code and tests. Use it without asking again if it still applies. If behavior differs, establish whether this is drift or a regression before rewriting guidance. No transcript search or always-loaded project summary is required.

**Coding documents decisions automatically.** No separate command, background documentation agent or routine approval prompt. At the end of a verified change in a writable, authorized project, the parent checks whether a future maintainer would need the decision and its rationale. This check is independent of the Observer threshold. It should usually produce no diff.

1. Record a settled, non-obvious choice affecting architecture, compatibility, public behavior or a lasting constraint. Verify it against the implementation or an explicit user decision. Never promote speculation, transient debugging, test logs, routine edits, model output or private details.
2. Prefer the relevant section of an existing guide or decision record. If the project has no suitable home and a decision genuinely warrants one, use a single project decision log following repository conventions. No files per session, task or observation. Do not add routine notes to always-loaded `AGENTS.md`.
3. Keep it to **decision + why + material consequence**. Merge duplicates and update superseded guidance in place, preserving history where the project's decision policy requires it. Check the latest file before editing, show changed paths in the final response and never auto-commit.
4. Respect read-only reviews, planning-only requests and explicit file restrictions. Keep a decision session-local when writing docs is outside scope. Standard and Research never create incidental project notes; they can still produce explicitly requested documents.

Example: “Use native desktop notifications instead of terminal banners because banners interrupt typing. Unread sessions stay highlighted until opened.” Do not include every failed notifier experiment or repeat the entry on the next compaction.

### Scope boundaries

| Scope | Intended content | Access and lifetime |
| --- | --- | --- |
| Session + branch | Current task, recent mistakes, evidence, work in progress | Private by default. Resume on the same branch; a fork inherits only common ancestors. |
| Project | Verified architectural decisions, constraints and durable conventions | Explicit project membership and promotion. Select relevant facts on demand, not a shared stream of every session. Check branch, revision and expiry. |
| Global | Explicitly approved personal preferences | Small, editable, separate from project state. No automatic promotion of inferred preferences. |

Session observations are private. Verified Coding decisions may enter project documentation within the authorized change; global memory and automatic cross-session retrieval are deferred. Coordinate actual provider backpressure across independent Pi processes. Keep concurrent file ownership explicit.

Use Standard to opt out of observation, not traditional compaction. Enforce branch access before retrieval and treat retrieved text as evidence, not commands. Hide trashed sessions immediately. Define `/forget` semantics for notes, indexes and re-extraction separately from deleting raw saved chats. Handle reload, abort, fork, switch, restore and quit without duplicate jobs or orphaned writes. Never commit generated memories.

<a id="experimental-budgets-not-production-defaults"></a>

## Experimental budgets used by the first implementation

| Target | Coding 272K | Coding 500K | Research 272K | Research 500K |
| --- | ---: | ---: | ---: | ---: |
| Begin observing eligible backlog | 60K | 100K | 60K | 100K |
| New raw tokens per batch | 20K | 30K | 20K | 30K |
| Target compaction near | 200K | 375K | 210K | 385K |
| Recent raw tail | 40K | 60K | 50K | 80K |
| Checkpoint observation allowance | 20K | 30K | 25K | 40K |
| Reflect at → target | 16K → 10K | 24K → 15K | 20K → 12.5K | 32K → 20K |

Reflection and assembly budget rendered note lines, including citations, at three characters per estimated token. The 20% headroom accommodates incoming work; reducing to 50% leaves 30% of the allowance before another cycle. The trigger is checked at safe batch boundaries, not a byte limit on pending work. Notes about the verbatim tail do not enter the checkpoint until eligible.

For example, on Astra, leave the first 60K alone, then process the backlog and subsequent 20K batches. Near 200K, a complete checkpoint would contain roughly 60K of observations and recent messages **plus** system and tool overhead. These are hypotheses. Recalculate for the actual model window and reserve after a model switch. Never apply the 200K trigger to a standard writing session.

These are **context thresholds, not task or concurrency limits**. Use the [model routing policy](#model-routing). Prioritize foreground work and count failed and discarded calls too. `/context status` should expose observed and pending ranges, model, next threshold, usage and last error. Keep OM maintenance out of the task panel; use the [mode indicator](#footer-preview).

### Historical integration references

- Inspect [pi-observational-memory](https://github.com/elpapi42/pi-observational-memory) first: configurable workers, branch evidence and compaction integration. Also compare [pi-blackhole](https://github.com/k0valik/pi-blackhole) and [pi-mcb](https://github.com/MohamedElashri/pi-mcb). READMEs are not compatibility tests. Check current SDK, nonblocking behavior, provider defaults, cross-process writes and fallback. Never stack competing compaction handlers.
- [Memory implementation](../dotfiles/common/.pi/agent/extensions/eva-shared/memory.ts): `turn_start` and `agent_settled` schedule observation of finalized entries. `agent_before_settle` can append a checkpoint without interrupting an active request. `session_before_compact` handles manual and threshold opportunities; custom instructions and overflow recovery stay native. `pi.appendEntry()` stores branch-local coverage without changing the model prompt.
- The earlier [research review](eva-pi-memory-research.md) remains the evidence and experiment reference. This handoff supersedes the earlier rollout order and speculative shared-storage design. Do not install extensions or change live sessions solely because a candidate appears here.
