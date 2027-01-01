# EVA Context Benchmark

A development-only **fixed-history replay** for the EVA memory decision. It does not change installed extensions. Nothing runs at startup, in normal chats or in CI. It uses Pi 1.12.0's SDK, not a second interactive Pi process. The runner measures replay usage, not final billed spend; see [Platform reconciliation](#platform-reconciliation).

## Start offline

**No bundled scenarios.** Use original published tasks and answer keys, not invented questions, padding or synthetic conversations. Unit-test fixtures in `test.mjs` check software only and are not selectable benchmark cases. Both `plan` and `run` require an explicit dataset, format and `--limit` or `--id`. A source label alone cannot verify a file's provenance.

For a human-authored research input, use `qasper-dev-v0.3.json` from [AllenAI's official QASPER release](https://qasper-dataset.s3.us-west-2.amazonaws.com/qasper-train-dev-v0.3.tgz) ([dataset card and license](https://huggingface.co/datasets/allenai/qasper), [paper](https://arxiv.org/abs/2105.03011)). From the repository root, when ready:

```sh
node --test benchmarks/eva/test.mjs
node benchmarks/eva/cli.mjs plan --file /path/qasper-dev-v0.3.json --format qasper --limit 1 --models luna
```

These are instructions, not completed checks. No command above should need credentials or model traffic. The default command is `plan`; it uses synthetic responses and the same projection, batching, compaction and selection paths as the replay. `--help` lists options. Requires modern Node (target: the local Node 26 installation) and Pi's installed `node_modules` including Jiti. Defaults to `$PI_CODING_AGENT_DIR/install/releases/1.12.0/node_modules` (agent directory defaults to `~/.pi/agent`); set `PI_NODE_MODULES` for another location. `prepareCompaction` and OAuth storage are version-specific internal imports. Recheck on Pi upgrades.

## What the comparison measures

| Arm | History sent to the final answer model | Work before answering |
|---|---|---|
| `raw` | Original messages, only when they fit | No memory processing; never silently truncate |
| `pi` | Pi summary and retained messages, or full history before threshold | Pi `prepareCompaction` + `compact` using the main model |
| `eva` (C) | Current EVA checkpoint and raw tail, or traditional fallback | Repository Observer, pressure-triggered Reflector, evidence validation and deterministic checkpoint assembly |
| `filtered` (D) | Same as C, including reflection | Only the Observer's input changes: exact within-batch duplicate references, routine todo markers, bounded tool previews with diagnostic or citation lines. Users, assistant text, explicit failures, original entry IDs, tool pairs, and batch sizes stay intact. |

C and D use the same memory worker for observation and reflection. On 272K, eligible notes trigger reflection around 16K Coding or 20K Research with targets of 10K or 12.5K. `case.reflections` records estimated sizes before/after and the last source ID; `reflectionIncomplete` flags remaining pressure. A short case may have no reflection at all. The replay waits for memory work, unlike the interactive background pipeline. Never compare a pre-Reflector `eva` run as though it were this configuration.

`filtered` is an experimental candidate, not an installed filter. It can miss evidence. A different filter is a different experiment; keep the original traces and prompts unchanged. Standard mode has no Observer, so C and D are controls there. No filtering is applied to native fallback summaries.

- **Provenance:** QASPER dev contains 1,005 questions on 281 papers. The adapter replays actual paper text and checks the answer against human references. This is a text-only exact-match diagnostic, **not** the official QASPER answer/evidence F1. Papers may not trigger a cut and have no tool outputs. Do not use this dataset to claim filtering gains.
- **`--schedule paired` (default):** if a managed arm has not yet compacted and the fixture is at least the Observer engagement size, force a cut at the end of the trace before posing the question. This is equivalent to testing a manual checkpoint; it is not evidence that Pi normally compacts that early. B and C/D retain their own tail sizes. Long traces can also trigger earlier natural cuts. `raw` is never forced.
- **`--schedule natural`:** no artificial end cut. Keep the unfiltered context thresholds and Pi reserve. A very large next event may force a safety cut. Small histories can produce no compaction at all. LongMemEval-S averages ~115K tokens, so use both schedules to avoid mistaking full-context performance for successful memory. Use longer traces for repeated compaction. Default `--window 272000` is shared across models; use the smallest supported common window. The runner rejects incompatible live profiles rather than silently giving one a different window. An out-of-window case is a skip, not a wrong answer or a reason to drop the earliest messages.
- **Profiles:** `luna`, `terra`, `sol`, `astra` use that model for **every** role. `mixed` uses Astra for final answers and stock Pi summaries, Sol for EVA observation, reflection and fallback. `--worker` changes only EVA memory, so compare `--models astra --worker luna` and `--models astra --worker sol` to isolate the worker. `--effort medium` is the common default; `high` changes all roles. Availability and effort support are checked on the selected route. Never switch to a different model automatically.
- **Outputs:** each run records configuration, case ID/category, profile, arm, round, cut types, estimated pre/post context, per-call model/role, input/output/cache usage, price equivalents, milliseconds, strict match and live prediction. `--out` creates a **new** private JSONL file, never overwriting an existing file. Store it outside Git. Results contain generated text; treat it as sensitive and untrusted. A failed operation stops the sweep; completed rows and any available partial calls are retained. The final table reports skips and exact matches separately. See the accounting rules below before comparing arms.
- **Limits:** replay generates the final answer, not the historical assistant/tool actions. Tools are never executed. No judge model, active `eva_recall`, agentic patch generation, repository tests, provider cache warming or speculative background race is included. The runner waits for Observer batches at the evaluation boundary and records fallback when a checkpoint cannot be made. Timing measures serial replay work, **not** real user-visible stalls or proof of faster coding. Use a separate, authorized end-to-end evaluation with disposable worktrees and hidden tests before choosing a production policy. For meaningful results, repeat matched cases, separate forced vs natural cuts and compare quality before spend. Check that the histories actually exercise the mechanism being measured.

## Reading the efficiency report

The unit of comparison is **all model calls made by the replay**, not just the final context or Observer payload. The CLI shows totals for each arm within a profile, the profile, and the complete sweep. The model lines break down the profile total; they are not additional charges.

- **Input** (`totalInput`) = uncached `input` + `cacheRead` + `cacheWrite`. **Output** (`output`) includes reported reasoning. **Total** (`totalTokens`) = `totalInput` + `output`. Repeated input to different calls counts on each request. Do not add `sourceTokens`, `activeTokens` or stored notes again.
- **API USD** (`usd`) and **credits** are separate estimates. Sum each request at its own model, cache and context rates. In a mixed profile this includes Astra answers and stock summaries, Sol observations and fallback summaries, including both halves of a split turn. A local checkpoint has no model fee. **USD/hit** (`usdPerCorrect`) divides total API-equivalent spend, including unsuccessful work, by exact matches. It is unavailable for forecasts or zero hits.
- **Savings** = `(baseline − candidate) / baseline × 100` on completed pairs with identical profile, case ID and round. Positive means lower usage; negative means higher. A zero baseline is shown as `—`. All selected arm pairs are compared. Wins and losses count changes in exact correctness, not speed. Fewer tokens can cost more if the remaining calls use a more expensive model or generate more output.
- **JSONL:** `case.totals`, `arm`, `profile` and `totals` include `byModel` and `byRole` (`answer`, `observer`, `reflector`, `summary`). Each is an alternative breakdown of the same calls, not additive. `comparison` rows contain absolute `saved` and relative `percent` fields for total input, output, total tokens, Observer input, USD and credits. Skipped and interrupted cases contribute any recorded spend but not matched savings. A replay error with partial usage writes `partial-totals`. Unreported provider work cannot be counted.

These totals describe this replay workload only. They do not include the original cost of producing the frozen history or predict the total cost of an interactive coding session.

## Local data only

The harness does not download datasets, extract archives or inspect saved conversations. No benchmark material is added to ordinary Pi prompts. Before a live run use only authorized, sanitized data: raw and traditional arms send the supplied history, not just the portion the Observer accepts. Do not supply real credentials, private browser output or unrelated conversations.

For coding, [SWE-bench Verified](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified) provides 500 human-verified GitHub issue tasks. Its outcome is whether a patch passes repository tests. This replay tool does **not** implement that evaluator. [JetBrains' release](https://huggingface.co/datasets/JetBrains-Research/the-complexity-trap) records actual agent runs, not human work sessions, and does not document independent recall questions. Do not invent labels to fill this gap. Generic JSONL and trajectory adapters require `--source` identifying the original release and assume independently supplied reference answers.

- **Excluded from non-synthetic evaluations:** [LongMemEval's paper](https://proceedings.iclr.cc/paper_files/paper/2025/file/d813d324dbf0598bbdc9c8e79740ed01-Paper-Conference.pdf) describes simulated, human-edited evidence sessions. The optional importer remains for compatibility only. **[LongMemEval](https://github.com/xiaowu0162/LongMemEval) · [data](https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned):** stream the original top-level JSON array, one question at a time. Combine dated `haystack_sessions` as one local research history, excluding answer labels and gold session IDs. Use `--mode coding|research|standard` to override. The question and question date are supplied only after processing the history. This adapts the dataset to session-local memory; it is not [Mastra’s original methodology](https://mastra.ai/research/observational-memory). Scoring is a whitespace- and case-normalized **exact match**, deliberately stricter than semantic QA for prose, not the official score. To run official evaluation later, map `id` and `prediction` for one arm/round to their prediction format and budget the external judge separately. For the full set use `--limit 500` explicitly. `--limit` selects the first matching records, not a stratified sample.
- **Custom JSONL:** one object per line with original `id`, `mode`, `events`, `question` and `answer`. Events support `user`, `assistant`, or a recorded `tool` with `name`, optional `args`, `isError` and output `text`. Assistant tool calls and results are reconstructed as pairs. Mix in sanitized research material from a fixed corpus such as [BrowseComp-Plus](https://github.com/texttron/BrowseComp-Plus). Do not include an answer key, future patch or later correction in an earlier checkpoint.
- **SWE-style trajectories:** supply JSONL rows with `id`, `task`, `trajectory: [{action, observation, isError?}, ...]`, exclusive `beforeStep` count, independent `question` and `answer`. Only earlier steps are replayed. Adapt selected [JetBrains trajectories](https://huggingface.co/datasets/JetBrains-Research/the-complexity-trap) to this schema after checking their version. This is not a native archive/Parquet reader, full SWE-bench runner or a claim of test-based solve rate.

## Billing and the offline forecast

`plan` assumes cold input (~four characters per token), `--note-ratio 0.08` for Observer output, `--summary-tokens 3000` per reflection or summary call (a split turn may call twice), and `--answer-tokens 512` per question. These are forecasting assumptions, **not** output caps. Vary them and the repeat count to get a range. Real tokenization, provider instructions, reasoning, cache hits, rate changes and failed calls affect spend. A plan forecast is neither an invoice nor an upper bound. Forecast values are placeholders, not accuracy or speed scores.

Prices are editable in `prices.mjs`. Reference [OpenAI Standard text pricing](https://developers.openai.com/api/docs/pricing?context-length=short&latest-pricing=standard) and [ChatGPT credit rate card](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business). Verify before paying. Per million tokens, in **input / cached input / output** order:

| Profile | Model | API USD, short | ChatGPT overage credits |
|---|---|---|---|
| Luna | `gpt-6-luna` | 0.10 / 0.01 / 0.50 | 2.5 / 0.25 / 12.5 |
| Terra | `gpt-6.1-terra` | 1 / 0.05 / 5 | 25 / 1.25 / 125 |
| Sol | `gpt-6.2-sol` | 2 / 0.10 / 10 | 50 / 2.5 / 250 |
| Astra | `gpt-6.3-astra` | 8 / 0.40 / 40 | 200 / 10 / 1,000 |

For **one request** above 272,000 input tokens including cache, [long API rates](https://developers.openai.com/api/docs/pricing?context-length=long&latest-pricing=standard) apply to the whole request (2× input and cached input, 1.5× output). The card treats reported writes as 30-minute writes (1.25× ordinary input); the runner requests no caching. Credit estimates use the flat reference rates, no cache-write charge assumed and no verified Pro long-context multiplier. Reasoning is already part of provider output. Do not add it twice.

**Illustration only, not a run:** suppose one round across the four arms totals 4M uncached input and 200K output tokens, all short requests. That would be $0.50 with Luna, $5 with Terra, $10 with Sol or $40 with Astra. A mixed run with 2M input + 50K output on Astra and 2M input + 150K output on Sol would be $23.50. Multiply by rounds only if the workload stays comparable. The actual planner counts calls from the selected traces rather than assuming this example. For scale, 500 × 115K of raw LongMemEval-S history alone is 57.5M input tokens **per profile**, before output, other arms, memory calls or a judge.

### Platform reconciliation

After a direct API run, compare the local count and price estimate with [OpenAI CLI](https://github.com/openai/openai-cli/blob/main/docs/usage-reports.md) project reporting. This is separate from inference: the runner never needs an Admin key. Use a dedicated benchmark project and **read-only** reporting access where available. Do not export the Admin key globally, put it in a command argument or give it to the benchmark. You can also use an existing `openai usage summary --format json` export without any credentials.

```fish
# RUN is a new API run JSONL with timestamps, or a parallel archive containing config.json and summary.json.
node benchmarks/eva/reconcile.mjs $RUN
# Use the printed from/to UTC dates (end exclusive) and your benchmark project ID.
# macOS: only the official CLI receives the Keychain credential. No model requests.
begin
    set -lx OPENAI_ADMIN_KEY (security find-generic-password -a "$USER" -s eva-openai-reporting -w)
    and openai usage summary --project-id "$PROJECT_ID" --from "$FROM" --to "$TO" --timezone UTC --format json
end | node benchmarks/eva/reconcile.mjs $RUN -
# Or offline, using a previously saved project report:
node benchmarks/eva/reconcile.mjs $RUN platform-summary.json
```

Costs cover **all activity for that project over whole UTC days**, not individual requests. `usage-mismatch` means request or token totals differ; check scope, other runs and reporting delay. `cost-unresolved` means usage matches but spend is missing or differs from the estimate. Even a complete CLI response can lag. Recheck later; `matches` means numerical agreement, not a finalized invoice, promotional balance or proof of per-run attribution. Keep exported reports outside Git.

### Live execution is a separate decision

These are examples for later, **not required to plan**. Start with one case. A live invocation must specify `run`, `--models`, one `--billing` path, `--confirm`, a positive `--max-calls` and a new `--out` path. The limit covers model request dispatches across the entire invocation, not dollars, provider-internal network attempts, tokens or all account activity. There is no automatic second route or continuation. The examples below are alternatives, not successive steps:

```sh
# Pay-per-use, with OPENAI_API_KEY already exported securely (never pass the key as an argument)
node benchmarks/eva/cli.mjs run --file /path/qasper-dev-v0.3.json --format qasper --billing api --confirm --models luna --limit 1 --max-calls 20 --out /tmp/eva-api-one.jsonl

# Only if permitted for your plan and supported by your Pi sign-in
node benchmarks/eva/cli.mjs run --file /path/qasper-dev-v0.3.json --format qasper --billing subscription --confirm --models luna --limit 1 --max-calls 20 --out /tmp/eva-plan-one.jsonl
```

- `api`: Pi `openai` with an isolated API-key credential store, independent of Pi's saved OAuth logins. Billed to the API organization, **not** the monthly ChatGPT subscription. A key, balance, model or rate-limit failure stops the run, not a fallback to Pro. Account-level API auto-recharge is independent of this runner.
- `subscription`: Pi `openai-codex` using existing `/login openai-codex` OAuth. No API key fallback. Pi may refresh the saved OAuth credential. [Codex plan usage](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) counts against included limits. **Already purchased ChatGPT credits may be consumed automatically when included usage runs out**, even with auto-reload off. Review the credit balance and reload setting first. The harness cannot guarantee included-only use or infer the remaining Pro 100 percentage from tokens. Check whether your plan permits your intended automated workload. Prefer the API for a controlled automated sweep.
- Both routes use Pi's model runtime and the local catalog, not your workspace or tools. Catalog refresh/download is not requested. Missing models or unsupported reasoning are errors, never substitutions. Stop on provider failure and review the partial output before any new run. Pricing columns are alternative estimates, never two simultaneous payments. [API and ChatGPT billing are separate](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
