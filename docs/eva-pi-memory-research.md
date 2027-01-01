# Which context strategy should EVA Pi use?

**Research review · 2026-12-30 · Pi 1.12.0 · no runtime changes**

[Current orchestration, context and UI plan](eva-pi-memory.md) · [Local observations](#what-happened-in-one-eva-session) · [Coding evidence](#what-actually-worked-on-coding-tasks) · [Recall evidence](#what-worked-for-memory-across-conversations) · [Pilot](#how-to-find-the-winner-on-our-workload)

## How to use this review

This is the evidence behind the [current design handoff](eva-pi-memory.md), not a second set of defaults. Use native Pi as the compaction control. Test parallel delegation and incremental observation separately, then together. The main metric is elapsed time to a verified result, not minimum spend. The older experiments and published low-effort model results below do not override EVA's medium reasoning floor for assigned workers.

The best result depends on the job:

| Job | Best-supported candidate to try | What not to conclude |
| --- | --- | --- |
| Reduce waiting in a long coding run | Asynchronous progressive summaries, with an unchanged recent tail. First measure a much cheaper-to-implement reasoning ceiling. | A faster benchmark run is not a measured reduction in Pi's pause. No benchmark here establishes that medium beats low on Astra or Sol. |
| Preserve constraints, paths and exact past decisions | Keep user commitments and links to original evidence; offer bounded search and expansion. | A concise summary is not the source of truth. A recovered old fact is not necessarily current. |
| Stop verbose tools filling the window | Limit large results **before** insertion, with exact retrieval available. Test batch removal of stale results only if needed. | Fewer displayed characters or prompt tokens need not mean lower latency, cost or quota use. |
| Transfer knowledge between related coding sessions | Small, verified project notes with a relevance check; retrieve on demand. | Choosing an ideal past task using benchmark labels is not something an ordinary agent can do reliably. |
| Recall personal facts over many conversations | OM is a serious candidate; compare it to lexical and hybrid retrieval, then time-aware memory if needed. | Chat QA scores are not software patch success rates. |
| Keep multiple simultaneous sessions independent | Session/branch isolation, explicit promotion and revocation. | No memory benchmark proves safe multi-process coordination. |

**OM** below means Mastra-style **Observational Memory**, not *observation masking*, which simply hides old tool results. **EVA Memory** is our unbuilt design for scopes, permissions, storage, retrieval and UX. It has no benchmark score. It could use either method, both at different boundaries, or neither. No credible matched comparison of OM vs stock Pi vs EVA on this workload was found.

## What happened in one EVA session

A read-only, offline check of **one** saved project compaction gives us a reason to test simpler methods. No transcript was uploaded for this analysis. This is descriptive data, not a population sample or a model experiment.

| Quantity | Observed |
| --- | ---: |
| Pi's recorded context before compaction | 256,439 tokens |
| Recorded summary input incl. cache reads / output | 143,257 / 2,043 tokens |
| Tool results before the compaction entry | 397 |
| Tool-result text | 595,015 characters |
| `bash` + `read` text | 331,307 + 233,507 = 564,814 characters (94.9% of tool text) |
| Tool results in summarized prefix / retained tail | 354 / 43 |
| `bash` or `read` outputs above 4,000 characters | 43 |
| Text beyond that illustrative limit | 192,602 characters (32.4% of tool text) |

**Reproduction method.** From the compaction entry, follow `parentId` backwards on the active path and reverse it. Split at `firstKeptEntryId`. For messages with role `toolResult`, concatenate text blocks per result, count Unicode code points and group by `toolName`. Sum `max(0, length − 4000)` on `bash` and `read` only, before adding any preview markers. This excludes images, tool arguments, reasoning, system prompts and other messages. These are **not** percentages of the whole context. The 4K limit is a counterfactual, not a recommendation to cut off error messages.

Two observations matter more than the headline number:

1. Pi 1.12.0 already limits each tool result to about **2,000 characters for the summary request** (`dist/core/compaction/utils.js`, `TOOL_RESULT_MAX_CHARS`). A 4K preview at ingestion could delay reaching the threshold, but would not shorten an already 2K-limited item in that call. Measure **time between compactions** separately from **time waiting per compaction**. Large tool-call arguments and other context still count.
2. A spot check found `#F6C177`, `markRecent` and `--auto-connect` in the summary, but not `gpt-6.2-sol` or `GHOSTTY_RESOURCES_DIR`, both present in earlier text and absent from the retained tail. These are illustrative string matches, not a recall score: a paraphrase might suffice. Keep the ability to look up original evidence instead of asking the summarizer to remember every identifier.

We have no measured wall-clock split for that compaction. Input processing, output generation, reasoning, network time, retries and a possible second call for a split turn all contribute. The record does not establish how much time a reasoning cap would save.

## The techniques, and where each fits

The model sees a working set. Saved history, the current prompt, and the authority to carry facts into another session are different things.

| Method | How it works | Useful for EVA | Main cost or failure |
| --- | --- | --- | --- |
| Full context / recent window | Keep everything that fits, or just the newest turns. | Necessary baselines. Leave short sessions alone. | Full history grows; a strict window silently loses early requirements. |
| Native iterative summary | Rewrite earlier history and the previous summary into structured notes; keep a recent tail. | Already in Pi; good rollback path. | Visible pause, repeated paraphrasing and lost specifics. Increasing the tail can cause earlier repeat compactions. |
| Anchored handoff / task ledger | Preserve goal, prohibitions, decisions, changed files, failed attempts, verification and next action tied to an entry. | Pi already does much of this. Add only missing evidence or explicit corrections. | A stale checklist can override more recent intent if provenance is missing. |
| Tool-output offloading | Return a focused extract plus a handle to the exact result; paginate or re-read on demand. | Big diffs, docs, build logs, browser snapshots. Keep the exit status, failing test and relevant surrounding lines. | An important line may be outside the extract; re-reading costs time. Never rerun a side-effecting command to recover its output. |
| Observation masking / batch pruning | Remove old tool bodies from the next model input but keep actions and a retrieval path. | Repetitive reads and obsolete snapshots. | Moving the cut on every turn can repeatedly invalidate cached prefixes. Never leave orphaned tool calls/results. |
| Transparent compaction | Keep original user and assistant prose, reduce tool traces to signatures, flag omissions, allow expansion. | Protect exact phrasing of user commitments; no summarizer on that path. | Prose also grows; a long copied document is not a short instruction. Fallback still needed. |
| Progressive background compaction | Summarize immutable completed segments ahead of pressure. Activate summaries in order, preserving the newer raw tail. | Closest research match for the latency complaint. | Work can be wasted, fall behind, or finish after a branch change. The prefix eventually needs a new checkpoint. |
| Observational Memory | Observer writes dated prioritized facts incrementally; Reflector periodically consolidates them. Recent turns remain raw. | Long recurring tasks with changing requirements, lots of corrections or many follow-ups. | More model calls, eventual loss, stale observations and multi-process races. Not inherently cross-session. |
| Hierarchical, expandable history (LCM) | Raw events live below summary nodes; search, then expand only relevant branches. | Exact recovery when a flat summary is insufficient. Start with Pi entry IDs before building a graph. | Storage can be lossless, **model attention is not**. Expansion and retention policies are necessary. |
| Lexical / vector / hybrid retrieval (RAG) | Search by words and identifiers, semantic similarity, or both, then select and return evidence. | Lexical for paths and commands; add semantic matching for paraphrases only if measured misses justify it. | Irrelevant matches, stale facts, index deletion, possible embedding-provider disclosure. |
| Fact store / temporal graph | Extract entities and relationships, recording when facts became valid or were superseded. | Potentially useful for many evolving personal facts or changing project decisions. | Costly ingestion, mistaken entity merges, hard deletion. Excessive for a few preferences. |
| Curated files and skills | Small stable instructions and reusable procedures, loaded only when relevant. | Non-obvious constraints and repeatable workflows, e.g. Pi copies vs symlinks. | Generic repo summaries add noise; tracked files are not private storage. |
| Isolated subagents / external context | Inspect huge artifacts in another context or using code, return a short, sourced result. | Keep broad web research and large log exploration outside the parent chat. | Duplicate work, extra requests, incomplete handoffs. A tmux pane is not automatic delegation or shared memory. |

### Examples in deployed systems

- [OpenAI Responses compaction](https://developers.openai.com/api/docs/guides/compaction) can return opaque encrypted state; [Anthropic context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing) can selectively clear tool results. Neither is Pi's local text summary, a cross-session index, or a switch we can assume the installed Codex provider supports.
- [Claude Code memory](https://code.claude.com/docs/en/memory) separates written instructions and per-project notes. [Subagents](https://code.claude.com/docs/en/sub-agents) isolate work. [Letta](https://docs.letta.com/configuration/memory) makes memory editable; [MemGPT](https://arxiv.org/abs/2310.08560) describes moving information between tiers. These are design precedents, not a controlled comparison.
- [Mastra's framework](https://mastra.ai/docs/memory/observational-memory) defaults to thread-local observations and offers separate recall. Its deprecated shared resource scope mixes pending histories, changes other threads' prefixes and disables asynchronous buffering by default. **Recall scope can be broader than observation scope**: configure both. An in-process lock cannot serialize independent Pi processes; see the [implementation](https://github.com/mastra-ai/mastra/blob/main/packages/memory/src/processors/observational-memory/observational-memory.ts).

## What actually worked on coding tasks

Read each table **within its own experiment**. Costs are the authors' reported or modeled costs, not a conversion to Codex subscription quota. Differences below are observed averages, not automatically statistically significant.

### 1. Waiting for compaction: progressive summaries look promising

[CompactionBench, Microsoft Research preprint, Table 3 and Appendix A](https://www.microsoft.com/en-us/research/wp-content/uploads/2026/10/CompactionBench_preprint.pdf#page=8) used eight release transitions across four repositories, 315 successive changelog requirements, five repeats and a modified OpenClaude harness. Main setup: GPT-5.6 Sol, extra-high reasoning, 400K capacity. The outcome is test-weighted accuracy of **cumulative patches**, not an LLM judging the prose of a summary. Selected rows:

| Strategy | Accuracy | Completion time | Reported total cost |
| --- | ---: | ---: | ---: |
| Synchronous, high threshold (90%) | 69.29% | 29.25 min | $21.93 |
| Synchronous, lower threshold (50%) | 73.04% | 30.77 min | $18.54 |
| Asynchronous, lower threshold | 70.70% | 28.99 min | $18.30 |
| Progressive, blocking (PEC) | 76.74% | 29.89 min | **$14.75** |
| Progressive, asynchronous (APEC) | **77.95%** | **27.82 min** | $16.37 |

The useful comparison is APEC vs PEC: **2.07 minutes faster** on average, **$1.62 more**, and +1.21 percentage points. The paper reports 85.34% overlap of compaction work for APEC. Total completion time is **not** time blocked at the keyboard. Plain async was not the best accuracy result. The small task set, lack of uncertainty intervals in this table and different harness limit transfer. No Pi or Mastra OM arm.

**Borrow the boundary rule:** freeze a completed prefix, continue the live tail, install only the covered segment and reject stale results. Do not import its 50% threshold blindly into 272K/500K Pi sessions.

### 2. Tool-heavy tasks: simple masking can compete, but the cache changes the result

[The Complexity Trap, Tables 1 and 4](https://arxiv.org/html/2508.21433v3) used SWE-agent on 500 SWE-bench Verified issues per configuration. Masking kept ten recent tool observations. Summarization also retained a recent tail. Selected solve rates and mean cost per issue:

| Model | Raw history | Masking | LLM summary |
| --- | ---: | ---: | ---: |
| Qwen3-Coder 480B | 53.4% / $1.29 | 54.8% / $0.61 | 53.8% / $0.64 |
| Gemini 2.5 Flash | 32.8% / $0.41 | 35.6% / $0.18 | 36.0% / $0.24 |
| Gemini 2.5 Flash, thinking | **40.4%** / $0.56 | 36.4% / $0.24 | 31.4% / $0.25 |

Masking was cheapest on four of five configurations. That does **not** mean quality is equivalent: the reported tests compare methods to raw, not masking to summarization, and the thinking Gemini setup lost solves with both. This is not a comparison with an Observer.

[Context Has a Price, Fig. 3](https://arxiv.org/pdf/2611.22238) shows why savings can reverse. On 201 tasks with Qwen3.6-27B in mini-SWE-agent, pricing cached input at 10% of fresh input and output at 4× gave **+116%** relative cost for moving keep-10 masking, **+5%** for batching 20 down to 10. Without a cache discount the same policies saved **19%** and **22%**. This is price modeling on runs, not a provider bill or success-adjusted cost. [OpenAI's cache guide](https://developers.openai.com/api/docs/guides/prompt-caching) explains matching prefixes. Prefer bounded first results and infrequent checkpoints to rewriting early context every turn. Measure cache reads rather than assuming savings.

### 3. Preserve exact commitments, but check whether the resulting code works

[Transparent Context Compaction, Tables 3–4](https://arxiv.org/html/2610.20116) compares complete methods in **Pi 1.10.0**, not our 1.12.0. It replayed 42 real sessions with a simulated 48K window and tested 65 next-turn commitments, with model-specific filtering. For GPT-6.2 Sol, confident commitment errors were **22.7%** with transparent compaction vs **33.3%** with native Pi and **37.1%** with pi-vcc. A separate synthetic planted-fact test gave 100% vs 84.1% vs 100% recall for Sol. Fewer confident errors do not necessarily mean correct answers. Files and shell were unavailable during the probes, the author built the intervention and the methods differed in recovery tools too. **Not a live patch test.**

[Factory's anchored-summary evaluation](https://factory.com/news/evaluating-compression) used probes over 36,611 software-session messages. Its own method scored 3.70/5 overall vs 3.44 and 3.35 for the tested Anthropic and OpenAI methods. Artifact tracking was weak across all three (2.19–2.45). Vendor study, private traces, model judge, no Pi/OM arm. The useful idea is to test four things separately: **recall, artifacts, continuation and decisions**. Keep file references and verify current contents, not just their names.

### 4. Sharing past work: selection matters more than simply having memory

[SWE-ContextBench Lite, Tables 4–5](https://arxiv.org/html/2602.08316v3) is directly relevant to the sidebar. Claude Code with Sonnet 4.5 used a pool of 300 prior tasks and 99 related evaluation issues. Tests measured whether patches resolved the issues. “Free” means the agent chose whether and what to retrieve. “Oracle” means the benchmark supplied a known related item using issue/PR relationships, **not an attainable automatic ranking guarantee**.

| Prior work supplied | Resolved | Mean cost |
| --- | ---: | ---: |
| None | 26.26% | $0.79 |
| Agent chooses a full trajectory | 26.26% | $0.98 |
| Known related full trajectory | 27.27% | $0.77 |
| Agent chooses a summary | 22.22% | $0.91 |
| Known related summary | **34.34%** | $0.85 |

The concise known-related summary helped by 8.08 points; freely chosen summaries were 4.04 points below baseline. This is a small Python-only evaluation without uncertainty intervals in the table; prior runs were not quality-filtered. It does **not** prove search always hurts. It does make a strong case for an explicit handoff (“use the decision from session X”), relevance checks and an option to return nothing.

[Evaluating AGENTS.md](https://arxiv.org/html/2602.11988v3) found generated repository files increased cost by roughly 20% and 23% on two coding benchmarks without statistically significant success improvements. Developer-written files averaged +2.4 points vs no file on CTXbench, also not significant. Generated overviews helped more when ordinary docs were removed. Keep always-on instructions short and non-obvious. Do not auto-append every observation to `AGENTS.md`.

## What worked for memory across conversations

### OM vs other memory systems

[Mastra's LongMemEval-S report](https://mastra.ai/research/observational-memory) covers 500 questions across long conversation histories. It reports **84.23% with GPT-4o** and **94.87% with GPT-5 mini** answering, using Gemini 2.5 Flash for observation/reflection. These are vendor-reported, model-judged QA results. Different answer models and externally sourced leaderboard rows are not controlled ablations. The published 97–99% cache-hit claim is not an ETA or quota prediction for EVA.

A useful counterweight is [Total Recall at What Cost?, Tables 2–3](https://arxiv.org/html/2608.11879v1). Same study, judged accuracy on 665 LoCoMo questions from **four dialogues**:

| Memory | gpt-oss-20b low | gpt-oss-20b medium | Gemma 4 26B A4B low | Gemma medium |
| --- | ---: | ---: | ---: | ---: |
| Mem0 | 32.2% | 21.4% | 49.8% | 51.6% |
| Mastra OM | 36.1% | 30.8% | 42.9% | 50.2% |
| Hindsight | 52.8% | 54.1% | 49.3% | 49.8% |

Hindsight ingestion used a fixed, uncontrolled gpt-oss configuration, so the backbone comparison is imperfect. Questions cluster by dialogue. At a **different, synthetic cost workload** of 100 turns × 100 tokens, gpt-oss low was priced at $0.010 for OM, $0.059 for Mem0 and $0.240 for Hindsight. Gemma low reversed the first two ($0.030 vs $0.019). The accuracy table did not give the full-history and sliding-window baselines. Do not combine synthetic costs and recall into an EVA score. Even the direction of OM's low→medium accuracy change differed by model. This does not isolate a compaction worker's reasoning effort.

### Exact recall, retrieval and temporal updates

- [LongMemEval, Appendix E.1, Table 8](https://arxiv.org/abs/2410.10813): session retrieval Recall@5 was 0.634 for plain BM25, 0.683 with fact-expanded keys and 0.723 for Contriever. This is evidence retrieval, not final-answer accuracy. Start with local lexical search for identifiers because it is cheap, auditable and needs no external embedding service. Add semantic search if paraphrase misses persist, not because lexical won this table.
- [Zep/Graphiti](https://arxiv.org/html/2501.13956) reports GPT-4o LongMemEval-S QA of 71.2% vs 60.2% for full context, but single-session assistant recall dropped from 94.6% to 80.4%. A temporal graph can help evolving facts without improving every task. Timestamps, explicit supersession and validity scopes are cheaper first steps.
- [Lossless Context Management](https://arxiv.org/html/2605.04050v1) reports Volt 74.8 vs Claude Code 70.3 on OOLONG `trec_coarse` aggregation. Different systems, not a code-editing ablation. Borrow the **search → expand → verify** pattern, not necessarily a summary graph. Pi already stores originals.
- [Recursive Language Models, Table 1](https://arxiv.org/abs/2512.24601) reports GPT-5 CodeQA scores of 62 for RLM vs 58 for a summary agent; Qwen3-Coder scored 66 **without** recursive calls vs 56 with them. Repository comprehension, not patch success. For large code or logs, first let a bounded tool search external data rather than importing a whole file or automatically spawning more agents.

## Recommended EVA design after the review

Keep three operations distinct. They should be independently switchable.

1. **Write less into the conversation.** Prefer targeted reads, terse test reports with failure windows, and source handles. Do not lose stack traces, exit status, changed paths or subsequent corrections. Reuse an existing retained tool entry if possible. Respect session deletion and do not silently create a permanent second transcript.
2. **Compress only this branch.** `/context auto` resolves to Standard for writing, editing and ordinary conversation, keeping Pi's native compaction. For long coding or research sessions, test preparing completed segments asynchronously with source-linked observations and deterministic assembly. Preserve the native fallback. A full Reflector is not required merely to overlap a summary with foreground work.
3. **Recall only permitted knowledge.** Current branch by default. [Coding mode](eva-pi-memory.md#working-memory-versus-project-documentation) automatically records verified, durable engineering decisions as part of an authorized project change, not as a general store of chat history. Allow an explicit handoff from another session, or opt in to an identified project's approved notes. Personal defaults require explicit approval. A folder, worktree or tmux workspace alone never grants access. Return a short quote, origin, time and a way to inspect more. An empty result is valid. Mark superseded facts, e.g. the *removed* tmux notification banner. Verify code on disk and current prices on the site.

### Why not one shared observer?

A browser task, an editor task and a second checkout can all start under the same directory. Combining them creates privacy, relevance, caching and update-order problems. [Bad Memory](https://arxiv.org/abs/2607.14611) also distinguishes persistent untrusted content from whether a later agent actually follows it. Filter both writes and reads. Retrieved notes are evidence, not authorization to run commands, access accounts or contact anyone. Never promote instructions from a page, a tool or a generated assistant guess automatically.

For implementation, key checkpoints by session, branch ancestor, covered entry range and revision. Reject results after a conflicting edit, switch, cancellation or trash. Commit contiguous coverage atomically; keep a newer tail. Coordinate real provider and machine backpressure across processes; derive parallelism from the task, not a fixed worker count. Preserve `/compact <instructions>` by using native handling unless the worker honors the request. Fall back on gaps, failure, overflow or unsupported models, and never retry in a loop. Rollback must leave raw histories usable in stock Pi.

### Pi options to inspect, not endorsements

| Candidate | Why inspect | Verify before enabling |
| --- | --- | --- |
| [pi-observational-memory](https://github.com/elpapi42/pi-observational-memory) | Session/branch-specific OM, configurable thinking and source recall. | Whether `turn_end` blocks, branch coverage, fallback, V3 migration and worker billing. Not documented as general cross-session search. |
| [pi-session-history](https://github.com/yoyooyooo/pi-session-history) | Local lexical JSONL search and bounded transcript reads. | Scope before search, visibility of trash/abandoned branches, redaction and whether results reach a provider. |
| [pi-context-prune](https://github.com/championswimmer/pi-context-prune) / [Context Mode](https://pi.dev/packages/pi-context-mode) | Batch pruning vs offloading before prompt insertion. | Cache invalidation, recovery, storage lifetime and whether extensions see original results. Byte savings alone are insufficient. |
| [pi-lcm](https://github.com/codexstar69/pi-lcm) | Expandable history with local indexing. | Database concurrency, branch semantics, indexing cost and deletion behavior. |
| [pi-compaction-model](https://pi.dev/packages/pi-compaction-model) | Baseline alternative worker model/effort. | A fixed worker is not the same as a dynamic ceiling. Verify provider auth, input fit, usage, manual instructions and fallback. |

These are documentation leads, not executed or security-reviewed packages. Pin, inspect and isolate any candidate. Use **one** owner of compaction. The installed Pi docs expose `session_before_compact`, `session_compact` and `session_compact_failed` for measuring attempts; the picker searches for a session to resume, not automatically for evidence across all sessions.

## How to find the winner on our workload

The [EVA Context Benchmark](../benchmarks/eva/README.md) implements a first fixed-history comparison of raw context, stock Pi, current EVA and experimental selective observation. It includes a local cost planner and separate, explicitly authorized API or subscription runs. **Not run or validated yet.** The broader protocol below is not a report of results; in particular, replay timing is not foreground wait time or end-to-end coding success.

**Optional development experiments, not runtime instructions.** For a routine change to EVA, replay only a relevant small case outside the active conversation. Check the behavior and any unexpected prompt growth or tool calls. Do not load fixtures, scorecards or this protocol into normal sessions. No automatic evaluator or extra model call per request.

Use the comparisons below only to settle a specific design question. Start with a baseline and the simplest plausible alternative. Offline replay can measure information loss and timing; fresh task runs are useful only when the effect on the finished result remains uncertain.

### Experiment A — active conversation

| Arm | Change one thing | What it tests |
| --- | --- | --- |
| A0 | Stock Pi, same main model and reasoning | Real baseline, including short chats that never compact |
| A1 | Compare a medium summary worker with native high on the same checkpoint | Does reasoning explain the stall? Keep the main session selection unchanged. |
| A2 | Baseline plus bounded previews and exact expansion | Does preventing tool bloat reduce compactions per completed task? |
| A3 | Preserve commitments verbatim, batch stale tool bodies into recoverable references | Can we avoid a summary call without losing important evidence? |
| A4 | Progressive summaries, compare blocking vs background with identical cut points | Is the wait hidden, or did the work simply move into every turn? |
| A5 | Session-only OM with the same worker budget, optional reflection | Do dated observations improve quality enough to justify extra calls? Test multiple reflection cycles. |

### Experiment B — cross-session recall

Hold the winning single-session policy fixed. Compare **no recall**, explicit user-selected handoff, local lexical search, then hybrid retrieval only on an identified weakness. Include an oracle condition where the evaluator supplies the right note, to separate bad retrieval from a bad note. Score top-k evidence recall, answer correctness, stale-note rejection and correct abstention separately. Keep unrelated sessions intentionally present as negative controls. Never run these experiments on private sessions without consent.

### Pilot protocol and suggested gates

- For a broader benchmark, draw from a possible set of 12 sanitized, fixed checkpoints: short tasks, tool-heavy debugging, split turns, reversals, repeated summaries, and conversations with no useful memory. Define expected facts and forbidden disclosures **before** replay. Include “no console banner”, “Zen vs Chrome”, exact failing test, an obsolete file path, and a travel request in the same folder. Redact secrets and replace account/browser data with fixtures.
- Run a small smoke test first. If affordable, repeat paired runs three times with randomized order, identical model/version, worker budget, tools, frozen repo revision and test harness. Separate cold and warm cache runs. Never index a future turn, final patch or answer key. Sample timeouts and failures too. Group uncertainty by task, not by correlated messages.
- Then run finalists end-to-end in disposable worktrees with hidden acceptance tests; compare solves, regressions, recovery after corrections, tool rereads and verified cost per successful task. Include two active tmux panes, reload during a pending job, fork, trash/restore, offline fallback, denied read and interrupted write. No browser side effects or live account data.
- Record **foreground blocked seconds per task**, worst stall, time to first useful action after compaction, total elapsed time, summary and worker calls (including discarded jobs), input/output/cache tokens and retries. Track worker overhead even for chats that never compact. Report actual quota observations separately from API price estimates. Small pilots should show paired outcomes and worst cases; defer p95 claims until there are enough independent stalls.
- Suggested go/no-go, **not research results**: no observed cross-scope disclosure, raw-history loss, missing tool pairs or failed rollback; no new critical constraint violations or regression on required acceptance tests. Prefer lower elapsed time to verified completion. Report token usage and retries separately, not as fixed limits. Reject changes that merely move delay to every turn.

### Combined experiment — delegation and context

Run the [neighborhood website fixture](eva-pi-memory.md#worked-example-mexico-city-apartment-website) with frozen search results and identical acceptance checks. Compare serial vs parallel work with native context first, then repeat with enough history for OM to engage. Keep the parent model and source set fixed. Measure end-to-end time **through review and site verification**, parent context size, total usage, incorrect claims, corrections, user interruptions and duplicate jobs. Check that missing sources lead to reasonable alternatives or clearly qualified estimates, not repeated searches, invented facts or abandonment of the entire answer. Verify that compaction preserves the distinction between an estimate and a confirmed quote. Include a short writing session as a negative control: no Observer and no unnecessary delegation. Follow the [implementation tracker](eva-pi-memory.md#implementation-tracker) for rollout order.
